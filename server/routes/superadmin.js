import express from 'express';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../db/prisma.js';
import { SITE_SECTION_META } from '../lib/siteContentValidation.js';
import {
  requireAuth as defaultRequireAuth,
  requireRole as defaultRequireRole,
} from '../middleware/auth.js';

const entityActionSchema = z
  .object({
    entityType: z.enum(['BLOG_POST', 'SITE_SECTION', 'SITE_MEDIA', 'USER']),
    id: z.string().min(1).max(128),
  })
  .strict();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Exclusive SUPERADMIN governance router:
 * - Complete audit trail (who changed/allotted/deleted what and when)
 * - View & one-click revert ADMIN changes to Solupers Portfolio content
 * - View deleted items (including member-deleted posts) & restore or permanently purge any data
 */
export function createSuperAdminRouter({
  prisma = defaultPrisma,
  requireAuth = defaultRequireAuth,
  requireRole = defaultRequireRole,
} = {}) {
  const router = express.Router();

  router.use(requireAuth, requireRole('SUPERADMIN'));

  router.get('/overview', async (_req, res) => {
    const [
      totalUsers,
      activeSuperAdmins,
      activeAdmins,
      activeMembers,
      removedUsers,
      unrevertedAdminRevisions,
      deletedPosts,
      deletedSections,
      deletedMedia,
      pendingPosts,
      auditCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'SUPERADMIN', isActive: true } }),
      prisma.user.count({ where: { role: 'ADMIN', isActive: true } }),
      prisma.user.count({ where: { role: 'MEMBER', isActive: true } }),
      prisma.user.count({ where: { isActive: false } }),
      prisma.siteContentRevision.count({
        where: { editorRole: 'ADMIN', revertedAt: null },
      }),
      prisma.blogPost.count({ where: { isDeleted: true } }),
      prisma.siteContentSection.count({ where: { isDeleted: true } }),
      prisma.siteMedia.count({ where: { isDeleted: true } }),
      prisma.blogPost.count({ where: { status: 'SUBMITTED', isDeleted: false } }),
      prisma.auditLog.count(),
    ]);

    return res.status(200).json({
      summary: {
        totalUsers,
        activeSuperAdmins,
        activeAdmins,
        activeMembers,
        removedUsers,
        unrevertedAdminRevisions,
        deletedItemsTotal: deletedPosts + deletedSections + deletedMedia + removedUsers,
        pendingPosts,
        auditCount,
      },
    });
  });

  router.get('/audit-logs', async (req, res) => {
    const limitParam = Number(req.query.limit);
    const limit = Number.isFinite(limitParam) && limitParam > 0 && limitParam <= 200
      ? Math.floor(limitParam)
      : 80;
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const entityType =
      typeof req.query.entityType === 'string' ? req.query.entityType.trim() : '';
    const actorRole =
      typeof req.query.actorRole === 'string' ? req.query.actorRole.trim() : '';

    const where = {
      ...(action ? { action } : {}),
      ...(entityType ? { entityType } : {}),
      ...(actorRole ? { actorRole } : {}),
    };

    const logs = await prisma.auditLog.findMany({
      where,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: {
          select: { id: true, username: true, displayName: true, role: true },
        },
        target: {
          select: { id: true, username: true, displayName: true, role: true },
        },
        revertedBy: {
          select: { id: true, username: true, displayName: true, role: true },
        },
      },
    });

    return res.status(200).json({ logs });
  });

  router.get('/revisions', async (req, res) => {
    const unrevertedOnly = req.query.unrevertedOnly === 'true';
    const editorRole =
      typeof req.query.editorRole === 'string' ? req.query.editorRole.trim() : '';

    const revisions = await prisma.siteContentRevision.findMany({
      where: {
        ...(unrevertedOnly ? { revertedAt: null } : {}),
        ...(editorRole ? { editorRole } : {}),
      },
      take: 80,
      orderBy: { createdAt: 'desc' },
      include: {
        editor: {
          select: { id: true, username: true, displayName: true, role: true },
        },
        revertedBy: {
          select: { id: true, username: true, displayName: true, role: true },
        },
      },
    });

    return res.status(200).json({ revisions });
  });

  router.post('/revisions/:revisionId/revert', async (req, res) => {
    const revisionId = (req.params.revisionId || '').trim();
    if (!revisionId) {
      return res.status(400).json({ error: 'Revision ID is required.' });
    }

    try {
      const outcome = await prisma.$transaction(
        async (tx) => {
          const revision = await tx.siteContentRevision.findUnique({
            where: { id: revisionId },
            include: {
              editor: { select: { id: true, username: true, displayName: true, role: true } },
            },
          });

          if (!revision) {
            throw new HttpError(404, 'Revision not found.');
          }
          if (revision.revertedAt) {
            throw new HttpError(409, 'This revision has already been reverted.');
          }

          const currentSection = await tx.siteContentSection.findUnique({
            where: { sectionKey: revision.sectionKey },
          });

          const now = new Date();
          const title =
            currentSection?.title ||
            SITE_SECTION_META[revision.sectionKey]?.title ||
            revision.sectionKey;

          const restoredSection = await tx.siteContentSection.upsert({
            where: { sectionKey: revision.sectionKey },
            create: {
              sectionKey: revision.sectionKey,
              title,
              data: revision.previousData,
              isDeleted: false,
              updatedByUserId: req.user.id,
            },
            update: {
              data: revision.previousData,
              isDeleted: false,
              deletedAt: null,
              deletedByUserId: null,
              updatedByUserId: req.user.id,
            },
          });

          const markedRevision = await tx.siteContentRevision.update({
            where: { id: revision.id },
            data: {
              revertedAt: now,
              revertedByUserId: req.user.id,
            },
          });

          const compensatingRevision = await tx.siteContentRevision.create({
            data: {
              sectionKey: revision.sectionKey,
              editorUserId: req.user.id,
              editorRole: req.user.role,
              summary: `Reverted change by @${revision.editor?.username || 'admin'} (${revision.summary})`,
              previousData: currentSection?.data ?? revision.newData,
              newData: revision.previousData,
            },
          });

          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'SITE_CONTENT_REVERTED',
              targetUserId: revision.editorUserId ?? null,
              entityType: 'SITE_SECTION',
              entityId: revision.sectionKey,
              beforeState: currentSection?.data ?? revision.newData,
              afterState: revision.previousData,
              metadata: {
                revertedRevisionId: revision.id,
                compensatingRevisionId: compensatingRevision.id,
                originalEditorRole: revision.editorRole,
                originalEditorUsername: revision.editor?.username ?? null,
              },
            },
          });

          return {
            section: restoredSection,
            revertedRevision: markedRevision,
            compensatingRevision,
          };
        },
        { isolationLevel: 'Serializable' },
      );

      return res.status(200).json(outcome);
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  router.get('/deleted', async (_req, res) => {
    const [deletedPosts, deletedSections, deletedMedia, removedUsers] = await Promise.all([
      prisma.blogPost.findMany({
        where: { isDeleted: true },
        orderBy: { deletedAt: 'desc' },
        select: {
          id: true,
          title: true,
          slug: true,
          targetSection: true,
          summary: true,
          status: true,
          deletedAt: true,
          createdAt: true,
          author: { select: { id: true, username: true, displayName: true, role: true } },
          deletedBy: { select: { id: true, username: true, displayName: true, role: true } },
        },
      }),
      prisma.siteContentSection.findMany({
        where: { isDeleted: true },
        orderBy: { deletedAt: 'desc' },
        select: {
          sectionKey: true,
          title: true,
          deletedAt: true,
          deletedBy: { select: { id: true, username: true, displayName: true, role: true } },
        },
      }),
      prisma.siteMedia.findMany({
        where: { isDeleted: true },
        orderBy: { deletedAt: 'desc' },
        select: {
          id: true,
          filename: true,
          mimeType: true,
          deletedAt: true,
          uploadedBy: { select: { id: true, username: true, displayName: true, role: true } },
          deletedBy: { select: { id: true, username: true, displayName: true, role: true } },
        },
      }),
      prisma.user.findMany({
        where: { isActive: false },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          isActive: true,
          updatedAt: true,
        },
      }),
    ]);

    return res.status(200).json({
      deletedPosts,
      deletedSections,
      deletedMedia,
      removedUsers,
    });
  });

  router.post('/restore', async (req, res) => {
    const parsed = entityActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid restore request payload.' });
    }

    const { entityType, id } = parsed.data;

    try {
      const restored = await prisma.$transaction(async (tx) => {
        if (entityType === 'BLOG_POST') {
          const existing = await tx.blogPost.findUnique({ where: { id } });
          if (!existing || !existing.isDeleted) {
            throw new HttpError(404, 'Deleted blog post not found.');
          }
          const updated = await tx.blogPost.update({
            where: { id },
            data: { isDeleted: false, deletedAt: null, deletedByUserId: null },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_RESTORED',
              targetUserId: existing.authorUserId,
              entityType: 'BLOG_POST',
              entityId: id,
              afterState: { title: updated.title, isDeleted: false },
              metadata: { title: updated.title },
            },
          });
          return updated;
        }

        if (entityType === 'SITE_SECTION') {
          const existing = await tx.siteContentSection.findUnique({
            where: { sectionKey: id },
          });
          if (!existing || !existing.isDeleted) {
            throw new HttpError(404, 'Deleted site section not found.');
          }
          const updated = await tx.siteContentSection.update({
            where: { sectionKey: id },
            data: {
              isDeleted: false,
              deletedAt: null,
              deletedByUserId: null,
              updatedByUserId: req.user.id,
            },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_RESTORED',
              entityType: 'SITE_SECTION',
              entityId: id,
              afterState: { isDeleted: false },
              metadata: { sectionKey: id },
            },
          });
          return updated;
        }

        if (entityType === 'SITE_MEDIA') {
          const existing = await tx.siteMedia.findUnique({ where: { id } });
          if (!existing || !existing.isDeleted) {
            throw new HttpError(404, 'Deleted media asset not found.');
          }
          const updated = await tx.siteMedia.update({
            where: { id },
            data: { isDeleted: false, deletedAt: null, deletedByUserId: null },
            select: { id: true, filename: true, mimeType: true, isDeleted: true },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_RESTORED',
              entityType: 'SITE_MEDIA',
              entityId: id,
              metadata: { filename: updated.filename },
            },
          });
          return updated;
        }

        const existingUser = await tx.user.findUnique({ where: { id } });
        if (!existingUser || existingUser.isActive) {
          throw new HttpError(404, 'Removed user account not found.');
        }
        const updatedUser = await tx.user.update({
          where: { id },
          data: { isActive: true },
          select: { id: true, username: true, displayName: true, role: true, isActive: true },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: req.user.id,
            actorRole: req.user.role,
            action: 'DATA_RESTORED',
            targetUserId: id,
            entityType: 'USER',
            entityId: id,
            afterState: { isActive: true, role: updatedUser.role },
            metadata: { username: updatedUser.username },
          },
        });
        return updatedUser;
      });

      return res.status(200).json({ entityType, id, restored });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  router.delete('/purge', async (req, res) => {
    const parsed = entityActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid purge request payload.' });
    }

    const { entityType, id } = parsed.data;

    try {
      await prisma.$transaction(async (tx) => {
        if (entityType === 'BLOG_POST') {
          const existing = await tx.blogPost.findUnique({ where: { id } });
          if (!existing) throw new HttpError(404, 'Blog post not found.');
          await tx.blogPost.delete({ where: { id } });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_PURGED',
              targetUserId: existing.authorUserId,
              entityType: 'BLOG_POST',
              entityId: id,
              beforeState: { title: existing.title, status: existing.status },
              metadata: { title: existing.title },
            },
          });
          return;
        }

        if (entityType === 'SITE_SECTION') {
          const existing = await tx.siteContentSection.findUnique({
            where: { sectionKey: id },
          });
          if (!existing) throw new HttpError(404, 'Site section not found.');
          await tx.siteContentSection.delete({ where: { sectionKey: id } });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_PURGED',
              entityType: 'SITE_SECTION',
              entityId: id,
              beforeState: existing.data,
              metadata: { sectionKey: id },
            },
          });
          return;
        }

        if (entityType === 'SITE_MEDIA') {
          const existing = await tx.siteMedia.findUnique({
            where: { id },
            select: { id: true, filename: true, uploadedByUserId: true },
          });
          if (!existing) throw new HttpError(404, 'Media asset not found.');
          await tx.siteMedia.delete({ where: { id } });
          await tx.auditLog.create({
            data: {
              actorUserId: req.user.id,
              actorRole: req.user.role,
              action: 'DATA_PURGED',
              targetUserId: existing.uploadedByUserId,
              entityType: 'SITE_MEDIA',
              entityId: id,
              metadata: { filename: existing.filename },
            },
          });
          return;
        }

        const existingUser = await tx.user.findUnique({
          where: { id },
          select: { id: true, username: true, role: true, isActive: true },
        });
        if (!existingUser) throw new HttpError(404, 'User not found.');
        if (existingUser.id === req.user.id) {
          throw new HttpError(409, 'You cannot permanently delete your own account.');
        }
        if (existingUser.role === 'SUPERADMIN' && existingUser.isActive) {
          const activeCount = await tx.user.count({
            where: { role: 'SUPERADMIN', isActive: true },
          });
          if (activeCount <= 1) {
            throw new HttpError(409, 'Cannot permanently delete the final active SUPERADMIN.');
          }
        }
        await tx.user.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            actorUserId: req.user.id,
            actorRole: req.user.role,
            action: 'DATA_PURGED',
            entityType: 'USER',
            entityId: id,
            beforeState: { username: existingUser.username, role: existingUser.role },
            metadata: { username: existingUser.username, role: existingUser.role },
          },
        });
      });

      return res.status(200).json({ purged: true, entityType, id });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  return router;
}
