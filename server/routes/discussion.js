import express from 'express';
import { prisma as defaultPrisma } from '../db/prisma.js';
import {
  createDiscussionSchema,
  createNotificationSchema,
  forwardToGoogleIntegration,
  normalizeGoogleFormActionUrl,
  updateFormSchema,
  updateSettingSchema,
  upsertCollaboratorSchema,
  validateAndSanitizeAnswers,
  validateGoogleWebhookUrl,
} from '../lib/discussionValidation.js';
import {
  XLSX_MIME_TYPE,
  buildFormWorkbookBuffer,
  syncClubFormSheet,
} from '../lib/formSheetSync.js';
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

function resolveFormAccessRole(form, userId) {
  if (!form || !userId) return null;
  if (form.createdByUserId === userId) return 'OWNER';
  const match = Array.isArray(form.collaborators)
    ? form.collaborators.find((c) => c.userId === userId)
    : null;
  return match?.accessRole || null;
}

function sanitizeNotificationForUser(notification, userId) {
  const isRead =
    Array.isArray(notification.reads) &&
    notification.reads.some((r) => r.userId === userId);
  const rawForm = notification.form;

  let form = null;
  if (rawForm) {
    const myAccessRole = resolveFormAccessRole(rawForm, userId);
    const canViewAnalytics =
      myAccessRole === 'OWNER' || myAccessRole === 'EDITOR' || myAccessRole === 'VIEWER';
    const canEditForm = myAccessRole === 'OWNER' || myAccessRole === 'EDITOR';
    const canManageAccess = myAccessRole === 'OWNER';

    form = {
      id: rawForm.id,
      title: rawForm.title,
      description: rawForm.description,
      fields: rawForm.fields,
      isClosed: rawForm.isClosed,
      createdByUserId: rawForm.createdByUserId,
      createdBy: rawForm.createdBy || null,
      myAccessRole,
      canViewAnalytics,
      canEditForm,
      canManageAccess,
      myResponse:
        Array.isArray(rawForm.responses) && rawForm.responses.length > 0
          ? {
              id: rawForm.responses[0].id,
              answers: rawForm.responses[0].answers,
              submittedAt: rawForm.responses[0].submittedAt,
              updatedAt: rawForm.responses[0].updatedAt,
            }
          : null,
      hasGoogleLink: Boolean(
        rawForm.googleFormActionUrl || rawForm.googleWebhookUrl,
      ),
      ...(canEditForm
        ? {
            googleFormActionUrl: rawForm.googleFormActionUrl,
            googleWebhookUrl: rawForm.googleWebhookUrl,
          }
        : {}),
      ...(canViewAnalytics && rawForm.sheet
        ? {
            sheet: {
              filename: rawForm.sheet.filename,
              rowCount: rawForm.sheet.rowCount,
              visitCount: rawForm.sheet.visitCount,
              updatedAt: rawForm.sheet.updatedAt,
            },
          }
        : {}),
    };
  }

  return {
    id: notification.id,
    title: notification.title,
    message: notification.message,
    priority: notification.priority,
    reminderAt: notification.reminderAt,
    createdAt: notification.createdAt,
    createdByUserId: notification.createdByUserId,
    createdBy: notification.createdBy || null,
    isRead,
    form,
  };
}

/**
 * Notifications, Reminders Settings, Google-Form-style Club Forms with Ownership,
 * Editor/Viewer sharing, linked Excel (.xlsx) spreadsheet generation/download,
 * and Club Discussions API.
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
              createdBy: { select: USER_BADGE_SELECT },
              collaborators: {
                where: { userId: req.user.id },
                select: { userId: true, accessRole: true },
              },
              sheet: {
                select: {
                  id: true,
                  filename: true,
                  rowCount: true,
                  visitCount: true,
                  updatedAt: true,
                },
              },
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
        sanitizeNotificationForUser(n, req.user.id),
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
          form: {
            include: {
              createdBy: { select: USER_BADGE_SELECT },
              collaborators: true,
            },
          },
        },
      });

      if (notification.form) {
        const syncedSheet = await syncClubFormSheet(tx, notification.form.id);
        if (syncedSheet) {
          notification.form.sheet = syncedSheet;
        }
      }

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
      notification: sanitizeNotificationForUser(created, req.user.id),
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
      select: { id: true, title: true, isActive: true, createdByUserId: true },
    });
    if (!existing || !existing.isActive) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    if (existing.createdByUserId && existing.createdByUserId !== req.user.id) {
      return res.status(403).json({
        error: 'Only the creator/owner of this notification can archive it.',
      });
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

  // 2. Forms: Visits, Responses, Owner/Editor Editing, Owner Access Sharing, & Excel Sheet Download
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
    const visit = await prisma.$transaction(async (tx) => {
      const record = await tx.clubFormVisit.upsert({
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
      await syncClubFormSheet(tx, formId);
      return record;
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

      await syncClubFormSheet(tx, formId);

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

  // Form Owner & Shared Editor ONLY: edit form questions, title, Google config, or closed status
  router.patch('/forms/:formId', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: { collaborators: true },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }

    const accessRole = resolveFormAccessRole(form, req.user.id);
    if (accessRole !== 'OWNER' && accessRole !== 'EDITOR') {
      return res.status(403).json({
        error: 'Only the form Owner or an assigned Editor can edit this form.',
      });
    }

    const parsed = updateFormSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Invalid form update payload.',
      });
    }

    const updates = {};
    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.fields !== undefined) updates.fields = parsed.data.fields;
    if (parsed.data.isClosed !== undefined) updates.isClosed = parsed.data.isClosed;

    if (parsed.data.googleFormActionUrl !== undefined) {
      if (!parsed.data.googleFormActionUrl) {
        updates.googleFormActionUrl = null;
      } else {
        const gfCheck = normalizeGoogleFormActionUrl(parsed.data.googleFormActionUrl);
        if (gfCheck?.error) return res.status(400).json({ error: gfCheck.error });
        updates.googleFormActionUrl = gfCheck?.url ?? null;
      }
    }

    if (parsed.data.googleWebhookUrl !== undefined) {
      if (!parsed.data.googleWebhookUrl) {
        updates.googleWebhookUrl = null;
      } else {
        const whCheck = validateGoogleWebhookUrl(parsed.data.googleWebhookUrl);
        if (whCheck?.error) return res.status(400).json({ error: whCheck.error });
        updates.googleWebhookUrl = whCheck?.url ?? null;
      }
    }

    const updatedForm = await prisma.$transaction(async (tx) => {
      const saved = await tx.clubForm.update({
        where: { id: formId },
        data: updates,
      });
      await syncClubFormSheet(tx, formId);
      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'FORM_UPDATED',
          entityType: 'CLUB_FORM',
          entityId: formId,
          metadata: {
            accessRoleUsed: accessRole,
            fieldsUpdated: Object.keys(updates),
          },
        },
      });
      return saved;
    });

    return res.status(200).json({ form: updatedForm });
  });

  router.patch('/forms/:formId/status', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: { collaborators: true },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }

    const accessRole = resolveFormAccessRole(form, req.user.id);
    if (accessRole !== 'OWNER' && accessRole !== 'EDITOR') {
      return res.status(403).json({
        error: 'Only the form Owner or an assigned Editor can change form status.',
      });
    }

    const isClosed = Boolean(req.body?.isClosed);
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.clubForm.update({
        where: { id: formId },
        data: { isClosed },
      });
      await syncClubFormSheet(tx, formId);
      return saved;
    });
    return res.status(200).json({ form: updated });
  });

  // Form Access Sharing: STRICTLY Form OWNER ONLY (can grant EDITOR or VIEWER to any active user)
  router.get('/forms/:formId/access', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: {
        createdBy: { select: USER_BADGE_SELECT },
        collaborators: {
          orderBy: { updatedAt: 'desc' },
          include: {
            user: { select: USER_BADGE_SELECT },
          },
        },
      },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    if (form.createdByUserId !== req.user.id) {
      return res.status(403).json({
        error: 'Only the form Owner can view or share collaborator access.',
      });
    }

    const activeUsers = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { displayName: 'asc' },
      select: USER_BADGE_SELECT,
    });

    return res.status(200).json({
      owner: form.createdBy,
      collaborators: form.collaborators,
      availableUsers: activeUsers.filter((u) => u.id !== form.createdByUserId),
    });
  });

  router.put('/forms/:formId/access', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
    });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    if (form.createdByUserId !== req.user.id) {
      return res.status(403).json({
        error: 'Only the form Owner can grant Editor or Viewer access.',
      });
    }

    const parsed = upsertCollaboratorSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Invalid collaborator access payload.',
      });
    }

    if (parsed.data.userId === form.createdByUserId) {
      return res.status(409).json({ error: 'Owner already holds full control over this form.' });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: parsed.data.userId },
      select: { ...USER_BADGE_SELECT, isActive: true },
    });
    if (!targetUser || !targetUser.isActive) {
      return res.status(404).json({ error: 'Target user not found or inactive.' });
    }

    const collaborator = await prisma.$transaction(async (tx) => {
      const saved = await tx.clubFormCollaborator.upsert({
        where: { formId_userId: { formId, userId: parsed.data.userId } },
        create: {
          formId,
          userId: parsed.data.userId,
          accessRole: parsed.data.accessRole,
          grantedByUserId: req.user.id,
        },
        update: {
          accessRole: parsed.data.accessRole,
          grantedByUserId: req.user.id,
        },
        include: {
          user: { select: USER_BADGE_SELECT },
        },
      });

      await syncClubFormSheet(tx, formId);

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'FORM_ACCESS_GRANTED',
          targetUserId: targetUser.id,
          entityType: 'CLUB_FORM',
          entityId: formId,
          afterState: {
            username: targetUser.username,
            accessRole: parsed.data.accessRole,
          },
          metadata: {
            formTitle: form.title,
            accessRole: parsed.data.accessRole,
          },
        },
      });

      return saved;
    });

    return res.status(200).json({ collaborator });
  });

  router.delete('/forms/:formId/access/:targetUserId', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const targetUserId = (req.params.targetUserId || '').trim();

    const form = await prisma.clubForm.findUnique({ where: { id: formId } });
    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    if (form.createdByUserId !== req.user.id) {
      return res.status(403).json({
        error: 'Only the form Owner can revoke collaborator access.',
      });
    }

    const existing = await prisma.clubFormCollaborator.findUnique({
      where: { formId_userId: { formId, userId: targetUserId } },
      include: { user: { select: USER_BADGE_SELECT } },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Collaborator entry not found.' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.clubFormCollaborator.delete({
        where: { formId_userId: { formId, userId: targetUserId } },
      });
      await syncClubFormSheet(tx, formId);
      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'FORM_ACCESS_REVOKED',
          targetUserId,
          entityType: 'CLUB_FORM',
          entityId: formId,
          beforeState: {
            username: existing.user?.username,
            accessRole: existing.accessRole,
          },
          metadata: { formTitle: form.title },
        },
      });
    });

    return res.status(200).json({ revoked: true, userId: targetUserId });
  });

  // Visitors & Replies Analytics: STRICTLY OWNER, EDITOR, or VIEWER
  router.get('/forms/:formId/analytics', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: {
        createdBy: { select: USER_BADGE_SELECT },
        collaborators: {
          include: { user: { select: USER_BADGE_SELECT } },
        },
        sheet: {
          select: {
            id: true,
            filename: true,
            rowCount: true,
            visitCount: true,
            updatedAt: true,
          },
        },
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

    const accessRole = resolveFormAccessRole(form, req.user.id);
    if (!accessRole) {
      return res.status(403).json({
        error: 'Only the form Owner, Editors, or Viewers can view visitors and replies.',
      });
    }

    const responderIds = new Set(form.responses.map((r) => r.userId));
    return res.status(200).json({
      myAccessRole: accessRole,
      form: {
        id: form.id,
        title: form.title,
        description: form.description,
        fields: form.fields,
        isClosed: form.isClosed,
        owner: form.createdBy,
        sheet: form.sheet || null,
        ...(accessRole === 'OWNER' || accessRole === 'EDITOR'
          ? {
              googleFormActionUrl: form.googleFormActionUrl,
              googleWebhookUrl: form.googleWebhookUrl,
            }
          : {}),
      },
      collaborators: accessRole === 'OWNER' ? form.collaborators : undefined,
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

  // Linked Backend Excel Spreadsheet (.xlsx) Download: OWNER, EDITOR, or VIEWER
  router.get('/forms/:formId/sheet', async (req, res) => {
    const formId = (req.params.formId || '').trim();
    const form = await prisma.clubForm.findUnique({
      where: { id: formId },
      include: {
        createdBy: { select: USER_BADGE_SELECT },
        collaborators: { include: { user: { select: USER_BADGE_SELECT } } },
        visits: { orderBy: { lastVisitedAt: 'desc' }, include: { user: { select: USER_BADGE_SELECT } } },
        responses: { orderBy: { submittedAt: 'desc' }, include: { user: { select: USER_BADGE_SELECT } } },
        sheet: true,
      },
    });

    if (!form) {
      return res.status(404).json({ error: 'Form not found.' });
    }

    const accessRole = resolveFormAccessRole(form, req.user.id);
    if (!accessRole) {
      return res.status(403).json({
        error: 'Only the form Owner, Editors, or Viewers can download this Excel spreadsheet.',
      });
    }

    let filename = form.sheet?.filename;
    let workbookBuffer = form.sheet?.workbookData ? Buffer.from(form.sheet.workbookData) : null;

    if (!workbookBuffer || workbookBuffer.length === 0) {
      const built = buildFormWorkbookBuffer({
        form,
        owner: form.createdBy,
        visits: form.visits || [],
        responses: form.responses || [],
        collaborators: form.collaborators || [],
      });
      filename = built.filename;
      workbookBuffer = built.buffer;
    }

    const safeFilename = (filename || 'soluper-form-sheet.xlsx').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', XLSX_MIME_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(workbookBuffer);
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
