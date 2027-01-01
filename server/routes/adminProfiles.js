import express from 'express';
import { prisma as defaultPrisma } from '../db/prisma.js';
import {
  PROFILE_ADMIN_SELECT,
  adminProfilePatchSchema,
  parseProfileIdParam,
  serializeAdminProfile,
} from '../lib/profileValidation.js';
import {
  requireAuth as defaultRequireAuth,
  requireRole as defaultRequireRole,
} from '../middleware/auth.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createAdminProfilesRouter({
  prisma = defaultPrisma,
  requireAuth = defaultRequireAuth,
  requireRole = defaultRequireRole,
} = {}) {
  const router = express.Router();

  router.use(requireAuth, requireRole('ADMIN', 'SUPERADMIN'));

  router.get('/', async (_req, res) => {
    const records = await prisma.soluperProfile.findMany({
      orderBy: { orderIndex: 'asc' },
      select: PROFILE_ADMIN_SELECT,
    });
    return res.status(200).json({
      profiles: records.map(serializeAdminProfile),
    });
  });

  router.patch('/:id', async (req, res) => {
    const profileId = parseProfileIdParam(req.params.id);
    if (!profileId) {
      return res.status(400).json({ error: 'Invalid profile ID.' });
    }

    const parsed = adminProfilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0];
      return res.status(400).json({
        error: firstIssue?.message || 'Invalid admin profile update payload.',
      });
    }

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const target = await tx.soluperProfile.findUnique({
          where: { id: profileId },
          select: PROFILE_ADMIN_SELECT,
        });
        if (!target) {
          throw new HttpError(404, 'Team profile not found.');
        }

        if (parsed.data.userId !== undefined && parsed.data.userId !== null) {
          const userExists = await tx.user.findUnique({
            where: { id: parsed.data.userId },
            select: { id: true },
          });
          if (!userExists) {
            throw new HttpError(404, 'User account not found.');
          }

          const linkedElsewhere = await tx.soluperProfile.findUnique({
            where: { userId: parsed.data.userId },
            select: { id: true },
          });
          if (linkedElsewhere && linkedElsewhere.id !== profileId) {
            throw new HttpError(
              409,
              'That user account is already linked to another team profile.',
            );
          }
        }

        const updates = {};
        if (parsed.data.userId !== undefined) updates.userId = parsed.data.userId;
        if (parsed.data.role !== undefined) updates.role = parsed.data.role;
        if (parsed.data.roleGroup !== undefined) updates.roleGroup = parsed.data.roleGroup;
        if (parsed.data.category !== undefined) updates.category = parsed.data.category;
        if (parsed.data.status !== undefined) updates.status = parsed.data.status;
        if (parsed.data.featured !== undefined) updates.featured = parsed.data.featured;
        if (parsed.data.personalAchievements !== undefined) {
          updates.personalAchievements = parsed.data.personalAchievements;
        }

        const saved = await tx.soluperProfile.update({
          where: { id: profileId },
          data: updates,
          select: PROFILE_ADMIN_SELECT,
        });

        await tx.auditLog.create({
          data: {
            actorUserId: req.user.id,
            actorRole: req.user.role,
            action: 'ADMIN_PROFILE_UPDATED',
            targetUserId: saved.userId ?? target.userId ?? null,
            entityType: 'SOLUPER_PROFILE',
            entityId: String(profileId),
            beforeState: {
              userId: target.userId ?? null,
              role: target.role,
              roleGroup: target.roleGroup ?? null,
              category: target.category,
              status: target.status,
              featured: target.featured,
              personalAchievementsCount: Array.isArray(target.personalAchievements)
                ? target.personalAchievements.length
                : 0,
            },
            afterState: {
              userId: saved.userId ?? null,
              role: saved.role,
              roleGroup: saved.roleGroup ?? null,
              category: saved.category,
              status: saved.status,
              featured: saved.featured,
              personalAchievementsCount: Array.isArray(saved.personalAchievements)
                ? saved.personalAchievements.length
                : 0,
            },
            metadata: {
              profileId,
              fields: Object.keys(updates),
            },
          },
        });

        return saved;
      });

      return res.status(200).json({
        profile: serializeAdminProfile(updated),
      });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      if (err?.code === 'P2002') {
        return res.status(409).json({
          error: 'That user account is already linked to another team profile.',
        });
      }
      throw err;
    }
  });

  return router;
}
