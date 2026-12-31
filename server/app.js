import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { prisma as defaultPrisma } from './db/prisma.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createLoginRateLimiters } from './middleware/rateLimit.js';
import { createAdminDashboardRouter } from './routes/adminDashboard.js';
import { createAdminProfilesRouter } from './routes/adminProfiles.js';
import { createAdminUsersRouter } from './routes/adminUsers.js';
import { createAuthRouter } from './routes/auth.js';
import { createDiscussionRouter } from './routes/discussion.js';
import { createMemberRouter } from './routes/member.js';
import {
  createMemberPhotoRouter,
  createMemberProfileRouter,
} from './routes/memberProfile.js';
import { createMentorshipRouter } from './routes/mentorship.js';
import {
  createAdminPostsRouter,
  createMemberPostsRouter,
  createPublicPostsRouter,
} from './routes/posts.js';
import {
  createAdminSiteContentRouter,
  createPublicSiteRouter,
  createSiteMediaUploadRouter,
} from './routes/siteContent.js';
import { createSuperAdminRouter } from './routes/superadmin.js';
import { createTeamRouter } from './routes/team.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, '..', 'dist');

function createScopedCorsMiddleware(allowedOrigins) {
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) {
    return (_req, _res, next) => next();
  }

  const allowedSet = new Set(allowedOrigins);

  return (req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (requestOrigin && allowedSet.has(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Vary', 'Origin');

      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    } else if (req.method === 'OPTIONS' && requestOrigin) {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }

    return next();
  };
}

export function createApp({
  prisma = defaultPrisma,
  loginRateLimiters = createLoginRateLimiters(),
  corsAllowedOrigins = env.corsAllowedOrigins,
  serveClient = env.isProduction,
  distDir = DEFAULT_DIST_DIR,
  adminIdleTimeoutMs = env.adminIdleTimeoutMs,
} = {}) {
  const app = express();
  const { requireAuth, requireRole } = createAuthMiddleware(prisma, { adminIdleTimeoutMs });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  app.use('/api', createScopedCorsMiddleware(corsAllowedOrigins));
  app.use(cookieParser(env.sessionSecret));

  // Raw binary photo upload routes are mounted before the global 64 KB JSON parser
  app.use('/api/member', createMemberPhotoRouter({ prisma, requireAuth }));
  app.use('/api/site', createSiteMediaUploadRouter({ prisma, requireAuth, requireRole }));
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.status(200).json({ ok: true, db: 'connected' });
    } catch {
      return res.status(503).json({ ok: false, db: 'unavailable' });
    }
  });

  app.use('/api/team', createTeamRouter({ prisma }));
  app.use('/api/site', createPublicSiteRouter({ prisma }));
  app.use('/api/posts', createPublicPostsRouter({ prisma }));
  app.use(
    '/api/auth',
    createAuthRouter({ prisma, requireAuth, loginRateLimiters, adminIdleTimeoutMs }),
  );
  app.use(
    '/api/admin/users',
    createAdminUsersRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/admin/profiles',
    createAdminProfilesRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/admin/site-content',
    createAdminSiteContentRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/admin/posts',
    createAdminPostsRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/admin',
    createAdminDashboardRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/superadmin',
    createSuperAdminRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/member/posts',
    createMemberPostsRouter({ prisma, requireAuth, requireRole }),
  );
  app.use(
    '/api/member',
    createMemberProfileRouter({ prisma, requireAuth }),
  );
  app.use(
    '/api/member',
    createMemberRouter({ requireAuth, requireRole, prisma }),
  );
  app.use(
    '/api/mentorship',
    createMentorshipRouter({ prisma, requireAuth }),
  );
  app.use(
    '/api',
    createDiscussionRouter({ prisma, requireAuth, requireRole }),
  );

  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (serveClient) {
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: '1h',
        }),
      );
      app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return next();
        }
        return res.sendFile(indexHtmlPath);
      });
    } else {
      console.warn(
        `Production frontend bundle not found at ${indexHtmlPath}. Run "npm run build" before starting.`,
      );
    }
  }

  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload too large.' });
    }
    console.error('Unhandled server error:', err?.message || 'Unexpected error');
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
