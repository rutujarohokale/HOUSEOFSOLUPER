import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma as defaultPrisma } from '../db/prisma.js';
import { verifyDummyPassword, verifyPassword } from '../lib/password.js';
import {
  generateSessionToken,
  getClearSessionCookieOptions,
  getSessionCookieOptions,
  hashSessionToken,
} from '../lib/session.js';
import { normalizeUsername } from '../lib/validation.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { createLoginRateLimiters } from '../middleware/rateLimit.js';

const loginSchema = z
  .object({
    username: z.string().min(1).max(64),
    password: z.string().min(1).max(128),
  })
  .strict();

export function getPostLoginRedirect(role) {
  if (role === 'SUPERADMIN') return '/superadmin';
  if (role === 'ADMIN') return '/admin';
  return '/member';
}

function getRoleIdleTimeoutMs(role, adminIdleTimeoutMs) {
  return role === 'ADMIN' || role === 'SUPERADMIN' ? adminIdleTimeoutMs : null;
}

export function createAuthRouter({
  prisma = defaultPrisma,
  requireAuth = defaultRequireAuth,
  loginRateLimiters = createLoginRateLimiters(),
  adminIdleTimeoutMs = env.adminIdleTimeoutMs,
} = {}) {
  const router = express.Router();

  router.post('/login', ...loginRateLimiters, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid login payload.' });
    }

    const username = normalizeUsername(parsed.data.username);
    const { password } = parsed.data;

    if (!username) {
      await verifyDummyPassword(password);
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        passwordHash: true,
        role: true,
        isActive: true,
        soluperProfile: {
          select: {
            id: true,
            name: true,
            image: true,
          },
        },
      },
    });

    if (!user || !user.isActive) {
      await verifyDummyPassword(password);
      await prisma.auditLog.create({
        data: {
          actorUserId: user?.id ?? null,
          action: 'LOGIN_FAILED',
          targetUserId: user?.id ?? null,
          metadata: {
            username,
            reason: user ? 'account_inactive' : 'unknown_username',
          },
        },
      });
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const validPassword = await verifyPassword(user.passwordHash, password);
    if (!validPassword) {
      await prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'LOGIN_FAILED',
          targetUserId: user.id,
          metadata: {
            username: user.username,
            reason: 'invalid_password',
          },
        },
      });
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.sessionTtlMs);

    await prisma.$transaction([
      prisma.session.create({
        data: {
          tokenHash,
          userId: user.id,
          expiresAt,
          lastSeenAt: now,
        },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'LOGIN_SUCCESS',
          targetUserId: user.id,
          entityType: 'USER',
          entityId: user.id,
          metadata: {
            username: user.username,
            role: user.role,
          },
        },
      }),
    ]);

    res.cookie(env.sessionCookieName, rawToken, getSessionCookieOptions());

    const safeUser = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      profileId: user.soluperProfile?.id ?? null,
      profileImage: user.soluperProfile?.image ?? null,
    };

    return res.status(200).json({
      user: safeUser,
      redirectTo: getPostLoginRedirect(safeUser.role),
      idleTimeoutMs: getRoleIdleTimeoutMs(safeUser.role, adminIdleTimeoutMs),
    });
  });

  router.post('/logout', async (req, res) => {
    const rawToken = req.signedCookies?.[env.sessionCookieName];
    if (typeof rawToken === 'string' && rawToken.length > 0) {
      const tokenHash = hashSessionToken(rawToken);
      const existing = await prisma.session.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, revokedAt: true },
      });

      if (existing && existing.revokedAt === null) {
        await prisma.$transaction([
          prisma.session.update({
            where: { id: existing.id },
            data: { revokedAt: new Date() },
          }),
          prisma.auditLog.create({
            data: {
              actorUserId: existing.userId,
              action: 'LOGOUT',
              targetUserId: existing.userId,
              metadata: { source: 'api' },
            },
          }),
        ]);
      }
    }

    res.clearCookie(env.sessionCookieName, getClearSessionCookieOptions());
    return res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.status(200).json({
      user: req.user,
      redirectTo: getPostLoginRedirect(req.user.role),
      idleTimeoutMs: getRoleIdleTimeoutMs(req.user.role, adminIdleTimeoutMs),
    });
  });

  return router;
}

export const authRouter = createAuthRouter();
