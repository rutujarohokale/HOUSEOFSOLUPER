import express from 'express';
import { prisma as defaultPrisma } from '../db/prisma.js';
import {
  createDiscussionSchema,
  createNotificationSchema,
  forwardToGoogleIntegration,
  normalizeGoogleFormActionUrl,
  updateSettingSchema,
  validateAndSanitizeAnswers,
  validateGoogleWebhookUrl,
} from '../lib/discussionValidation.js';
import {
  requireAuth as defaultRequireAuth,
  requireRole as defaultRequireRole,
} from '../middleware/auth.js';

const USER_BADGE_SELECT = {
  id: true,
  username: true,
  displayName: true,
  role: true,
};

function sanitizeNotificationForRole(notification, userId, role) {
  const isRead = Array.isArray(notification.reads) && notification.reads.some((r) => r.userId === userId);
  const form = notification.form
    ? {
        id: notification.form.id,
        title: notification.form.title,
        description: notification.form.description,
        fields: notification.form.fields,
        isClosed: notification.form.isClosed,
        myResponse:
          Array.isArray(notification.form.responses) && notification.form.responses.length > 0
            ? {
                id: notification.form.responses[0].id,
                answers: notification.form.responses[0].answers,
                submittedAt: notification.form.responses[0].submittedAt,
                updatedAt: notification.form.responses[0].updatedAt,
              }
            : null,
        hasGoogleLink: Boolean(
          notification.form.googleFormActionUrl || notification.form.googleWebhookUrl,
        ),
        ...(role === 'SUPERADMIN'
          ? {
              googleFormActionUrl: notification.form.googleFormActionUrl,
              googleWebhookUrl: notification.form.googleWebhookUrl,
            }
          : {}),
      }
    : null;

  return {
    id: notification.id,
    title: notification.title,
    message: notification.message,
    priority: notification.priority,
    reminderAt: notification.reminderAt,
    createdAt: notification.createdAt,
    createdBy: notification.createdBy || null,
    isRead,
    form,
  };
}

/**
 * Notifications, Reminders Settings, Club Web Forms (with optional Google Forms sync),
 * and Discussions API. Restricted strictly to authenticated MEMBER, ADMIN, SUPERADMIN.
 */
export function createDiscussionRouter({
  prisma = defaultPrisma,
  requireAuth = defaultRequireAuth,
  requireRole = defaultRequireRole,
  fetchImpl = globalThis.fetch,
} = {}) {
  const router = express.Router();

  router.use(requireAuth, requireRole('SUPERADMIN', 'ADMIN', 'MEMBER'));

  // 1. Notifications & Reminder Settings
  router.get('/notifications', async (req, res) => {
    const [notifications, setting] = await Promise.all([
      prisma.clubNotification.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: { select: USER_BADGE_SELECT },
          reads: { where: { userId: req.user.id }, select: { userId: true, readAt: true } },
          form: {
            include: {
              responses: {
                where: { userId: req.user.id },
                select: {
                  id: true,
                  answers: true,
                  submittedAt: true,
                  updatedAt: true,
                },
              },
            },
          },
        },
      }),
      prisma.userNotificationSetting.findUnique({
        where: { userId: req.user.id },
      }),
    ]);

    return res.status(200).json({
      notifications: notifications.map((n) =>
        sanitizeNotificationForRole(n, req.user.id, req.user.role),
      ),
      settings: setting || {
        userId: req.user.id,
        remindersEnabled: true,
        urgentOnly: false,
        reminderLeadHours: 24,
        digestMode: 'realtime',
      },
    });
  });

  router.post('/notifications', requireRole('SUPERADMIN'), async (req, res) => {
    const parsed = createNotificationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Invalid notification payload.',
      });
    }

    if (parsed.data.reminderAt === '__INVALID_DATE__') {
      return res.status(400).json({ error: 'Invalid reminder date/time.' });
    }

    let googleFormActionUrl = null;
    let googleWebhookUrl = null;
    if (parsed.data.form) {
      if (parsed.data.form.googleFormActionUrl) {
        const gfCheck = normalizeGoogleFormActionUrl(parsed.data.form.googleFormActionUrl);
        if (gfCheck?.error) return res.status(400).json({ error: gfCheck.error });
        googleFormActionUrl = gfCheck?.url ?? null;
      }
      if (parsed.data.form.googleWebhookUrl) {
        const whCheck = validateGoogleWebhookUrl(parsed.data.form.googleWebhookUrl);
        if (whCheck?.error) return res.status(400).json({ error: whCheck.error });
        googleWebhookUrl = whCheck?.url ?? null;
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const notification = await tx.clubNotification.create({
        data: {
          title: parsed.data.title,
          message: parsed.data.message,
          priority: parsed.data.priority,
          reminderAt: parsed.data.reminderAt ?? null,
          createdByUserId: req.user.id,
          ...(parsed.data.form
            ? {
                form: {
                  create: {
                    title: parsed.data.form.title,
                    description: parsed.data.form.description || '',
                    fields: parsed.data.form.fields,
                    googleFormActionUrl,
                    googleWebhookUrl,
                    createdByUserId: req.user.id,
                  },
                },
              }
            : {}),
        },
        include: {
          createdBy: { select: USER_BADGE_SELECT },
          reads: true,
          form: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: notification.form ? 'NOTIFICATION_FORM_CREATED' : 'NOTIFICATION_CREATED',
          entityType: notification.form ? 'CLUB_FORM' : 'NOTIFICATION',
          entityId: notification.form?.id || notification.id,
          afterState: {
            title: notification.title,
            priority: notification.priority,
            hasForm: Boolean(notification.form),
          },
          metadata: {
            notificationId: notification.id,
            formId: notification.form?.id || null,
          },
        },
      });

      return notification;
    });

    return res.status(201).json({
      notification: sanitizeNotificationForRole(created, req.user.id, req.user.role),
    });
  });

  router.post('/notifications/:id/read', async (req, res) => {
    const notificationId = (req.params.id || '').trim();
    const exists = await prisma.clubNotification.findUnique({
      where: { id: notificationId },
      select: { id: true, isActive: true },
    });
    if (!exists || !exists.isActive) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    await prisma.userNotificationRead.upsert({
      where: { notificationId_userId: { notificationId, userId: req.user.id } },
      create: { notificationId, userId: req.user.id },
      update: { readAt: new Date() },
    });

    return res.status(200).json({ read: true, notificationId });
  });

  router.delete('/notifications/:id', requireRole('SUPERADMIN'), async (req, res) => {
    const notificationId = (req.params.id || '').trim();
    const existing = await prisma.clubNotification.findUnique({
      where: { id: notificationId },
      select: { id: true, title: true, isActive: true },
    });
    if (!existing || !existing.isActive) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    await prisma.$transaction([
      prisma.clubNotification.update({
        where: { id: notificationId },
        data: { isActive: false },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'NOTIFICATION_DELETED',
          entityType: 'NOTIFICATION',
          entityId: notificationId,
          metadata: { title: existing.title },
        },
      }),
    ]);

    return res.status(200).json({ archived: true, id: notificationId });
  });

  router.get('/notifications/settings', async (req, res) => {
    const setting = await prisma.userNotificationSetting.findUnique({
      where: { userId: req.user.id },
    });
    return res.status(200).json({
      settings: setting || {
        userId: req.user.id,
        remindersEnabled: true,
        urgentOnly: false,
        reminderLeadHours: 24,
        digestMode: 'realtime',
      },
    });
  });

  router.patch('/notifications/settings', async (req, res) => {
    const parsed = updateSettingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Invalid reminder settings payload.',
      });
    }

    const updated = await prisma.userNotificationSetting.upsert({
      where: { userId: req.user.id },
      create: {
        userId: req.user.id,
        remindersEnabled: parsed.data.remindersEnabled ?? true,
        urgentOnly: parsed.data.urgentOnly ?? false,
        reminderLeadHours: parsed.data.reminderLeadHours ?? 24,
        digestMode: parsed.data.digestMode ?? 'realtime',
      },
      update: parsed.data,
    });

    return res.status(200).json({ settings: updated });
  });

  // 2. Forms: Visit tracking, Member/Admin Response submission, Superadmin Analytics
  router.post('/forms/:formId/visit', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      select: { id: true },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }

    const now = new Date();
    const visit = await prisma.clubFormVisit.upsert({
      where: { formId_userId: { formId, userId: req.user.id } },
      create: {
        formId,
        userId: req.user.id,
        firstVisitedAt: now,
        lastVisitedAt: now,
        visitCount: 1,
      },
      update: {
        lastVisitedAt: now,
        visitCount: { increment: 1 },
      },
    });

    return res.status(200).json({ visit: { id: visit.id, lastVisitedAt: visit.lastVisitedAt } });
  });

  router.post('/forms/:formId/responses', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    if (form.isClosed) {
      return res.status(409).json({ error: 'This form is closed for responses.' });
    }

    const checked = validateAndSanitizeAnswers(form.fields, req.body?.answers);
    if (!checked.valid) {
      return res.status(400).json({ error: checked.error });
    }

    const syncResult = await forwardToGoogleIntegration({
      form,
      respondent: {
        id: req.user.id,
        username: req.user.username,
        displayName: req.user.displayName,
        role: req.user.role,
      },
      answers: checked.answers,
      fetchImpl,
    });

    const saved = await prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.clubFormVisit.upsert({
        where: { formId_userId: { formId, userId: req.user.id } },
        create: { formId, userId: req.user.id, firstVisitedAt: now, lastVisitedAt: now, visitCount: 1 },
        update: { lastVisitedAt: now },
      });

      const responseRecord = await tx.clubFormResponse.upsert({
        where: { formId_userId: { formId, userId: req.user.id } },
        create: {
          formId,
          userId: req.user.id,
          answers: checked.answers,
          syncedToGoogle: syncResult.syncedToGoogle,
          googleSyncNote: syncResult.googleSyncNote,
        },
        update: {
          answers: checked.answers,
          syncedToGoogle: syncResult.syncedToGoogle,
          googleSyncNote: syncResult.googleSyncNote,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'FORM_RESPONSE_SUBMITTED',
          entityType: 'CLUB_FORM',
          entityId: formId,
          metadata: {
            formTitle: form.title,
            syncedToGoogle: syncResult.syncedToGoogle,
          },
        },
      });

      return responseRecord;
    });

    return res.status(200).json({ response: saved });
  });

  router.get('/forms/:formId/analytics', requireRole('SUPERADMIN'), async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: {
        visits: {
          orderBy: { lastVisitedAt: 'desc' },
          include: { user: { select: USER_BADGE_SELECT } },
        },
        responses: {
          orderBy: { submittedAt: 'desc' },
          include: { user: { select: USER_BADGE_SELECT } },
        },
      },
    });

    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }

    const responderIds = new Set(form.responses.map((r) => r.userId));
    return res.status(200).json({
      form: {
        id: form.id,
        title: form.title,
        description: form.description,
        fields: form.fields,
        isClosed: form.isClosed,
        googleFormActionUrl: form.googleFormActionUrl,
        googleWebhookUrl: form.googleWebhookUrl,
      },
      visits: form.visits.map((v) => ({
        id: v.id,
        user: v.user,
        firstVisitedAt: v.firstVisitedAt,
        lastVisitedAt: v.lastVisitedAt,
        visitCount: v.visitCount,
        hasReplied: responderIds.has(v.userId),
      })),
      responses: form.responses.map((r) => ({
        id: r.id,
        user: r.user,
        answers: r.answers,
        syncedToGoogle: r.syncedToGoogle,
        googleSyncNote: r.googleSyncNote,
        submittedAt: r.submittedAt,
        updatedAt: r.updatedAt,
      })),
    });
  });

  router.patch('/forms/:formId/status', requireRole('SUPERADMIN'), async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const isClosed = Boolean(req.body?.isClosed);
    const existing = await prisma.clubForm.findUnique({ where: { id: formId } });
    if (!existing) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    const updated = await prisma.clubForm.update({
      where: { id: formId },
      data: { isClosed },
    });
    return res.status(200).json({ form: updated });
  });

  // 3. Club Discussion Thread
  router.get('/discussions', async (_req, res) => {
    const messages = await prisma.discussionMessage.findMany({
      where: { isDeleted: false },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        author: { select: USER_BADGE_SELECT },
      },
    });
    return res.status(200).json({ messages });
  });

  router.post('/discussions', async (req, res) => {
    const parsed = createDiscussionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Invalid discussion post payload.',
      });
    }

    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.discussionMessage.create({
        data: {
          authorUserId: req.user.id,
          title: parsed.data.title,
          body: parsed.data.body,
          category: parsed.data.category,
        },
        include: {
          author: { select: USER_BADGE_SELECT },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'DISCUSSION_MESSAGE_CREATED',
          entityType: 'DISCUSSION',
          entityId: created.id,
          metadata: { title: created.title, category: created.category },
        },
      });

      return created;
    });

    return res.status(201).json({ message });
  });

  router.delete('/discussions/:id', async (req, res) => {
    const id = (req.params.id || '').trim();
    const existing = await prisma.discussionMessage.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) {
      return res.status(404).json({ error: 'Discussion message not found.' });
    }
    if (existing.authorUserId !== req.user.id && req.user.role !== 'SUPERADMIN') {
      return res.status(403).json({ error: 'Only the author or SUPERADMIN can remove this post.' });
    }

    await prisma.discussionMessage.update({
      where: { id },
      data: { isDeleted: true },
    });
    return res.status(200).json({ deleted: true, id });
  });

  return router;
}
