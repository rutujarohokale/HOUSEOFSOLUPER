import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import workerDefault, {
  buildProxyResponseHeaders,
  buildUpstreamHeaders,
  createWorkerHandler,
  getSetCookieValues,
  isApiPath,
  sanitizeSetCookieHeader,
  validateRenderOrigin,
} from '../index.js';
import { createApp } from '../../server/app.js';
import { hashPassword } from '../../server/lib/password.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');

function createInlineMockPrisma() {
  const users = [];
  const sessions = [];
  const auditLogs = [];
  const escalations = [];
  let seq = 1;

  const pickFields = (row, select) => {
    if (!row) return null;
    if (!select) return { ...row };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  };

  const client = {
    $queryRaw: async () => [{ '?column?': 1 }],
    $transaction: async (ops) => {
      if (typeof ops === 'function') {
        return ops(client);
      }
      const results = [];
      for (const op of ops) {
        results.push(await op);
      }
      return results;
    },
    user: {
      count: async ({ where } = {}) =>
        users.filter((u) => {
          if (where?.role && u.role !== where.role) return false;
          if (where?.isActive !== undefined && u.isActive !== where.isActive) return false;
          return true;
        }).length,
      findUnique: async ({ where, select }) => {
        const found = users.find((u) =>
          where.id ? u.id === where.id : u.username === where.username,
        );
        return pickFields(found, select);
      },
      findMany: async ({ select } = {}) => users.map((u) => pickFields(u, select)),
      create: async ({ data, select }) => {
        const now = new Date();
        const user = {
          id: `usr-${seq++}`,
          username: data.username,
          displayName: data.displayName,
          passwordHash: data.passwordHash,
          role: data.role || 'MEMBER',
          isActive: data.isActive ?? true,
          createdAt: now,
          updatedAt: now,
          lastLoginAt: null,
        };
        users.push(user);
        return pickFields(user, select);
      },
      update: async ({ where, data, select }) => {
        const target = users.find((u) => u.id === where.id);
        Object.assign(target, data, { updatedAt: new Date() });
        return pickFields(target, select);
      },
    },
    session: {
      count: async () => sessions.filter((s) => s.revokedAt === null && s.expiresAt > new Date()).length,
      create: async ({ data }) => {
        const s = { id: `ses-${seq++}`, revokedAt: null, createdAt: new Date(), ...data };
        sessions.push(s);
        return s;
      },
      findUnique: async ({ where, include }) => {
        const s = sessions.find((item) => item.tokenHash === where.tokenHash);
        if (!s) return null;
        if (!include?.user) return { ...s };
        const user = users.find((u) => u.id === s.userId) || null;
        return { ...s, user: pickFields(user, include.user.select) };
      },
      update: async ({ where, data }) => {
        const s = sessions.find((item) => item.id === where.id);
        Object.assign(s, data);
        return s;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        const entry = { id: `aud-${seq++}`, createdAt: new Date(), ...data };
        auditLogs.push(entry);
        return entry;
      },
    },
    escalationTicket: {
      count: async () => escalations.length,
      findMany: async () => [],
    },
    mentorshipSession: {
      findFirst: async () => null,
      findUnique: async () => null,
    },
  };

  return client;
}

function createStaticAssetsMock() {
  return {
    calls: [],
    async fetch(request) {
      const reqUrl = new URL(request.url);
      this.calls.push(`${request.method} ${reqUrl.pathname}`);

      if (reqUrl.pathname === '/assets/index.js') {
        return new Response('console.log("soluper-bundle");', {
          status: 200,
          headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
        });
      }

      return new Response('<!doctype html><html><head><title>Solupers</title></head><body><div id="root"></div></body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  };
}

let server;
let upstreamOrigin;
let prisma;

before(async () => {
  prisma = createInlineMockPrisma();
  const [adminHash, memberHash] = await Promise.all([
    hashPassword('AdminPass!2026_Secure'),
    hashPassword('MemberPass!2026_Secure'),
  ]);
  await prisma.user.create({
    data: {
      username: 'soluper_admin',
      displayName: 'Club Admin',
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  await prisma.user.create({
    data: {
      username: 'soluper_member',
      displayName: 'Club Member',
      passwordHash: memberHash,
      role: 'MEMBER',
      isActive: true,
    },
  });

  const app = createApp({
    prisma,
    serveClient: false,
    corsAllowedOrigins: [],
  });

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      upstreamOrigin = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('wrangler.jsonc configures Worker main, static SPA fallback, and /api/* run_worker_first without secrets', () => {
  const raw = fs.readFileSync(path.join(PROJECT_ROOT, 'wrangler.jsonc'), 'utf8');
  const stripped = raw
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  const config = JSON.parse(stripped);

  assert.equal(config.main, 'worker/index.js');
  assert.equal(config.assets?.directory, './dist');
  assert.equal(config.assets?.binding, 'ASSETS');
  assert.equal(config.assets?.not_found_handling, 'single-page-application');
  assert.ok(Array.isArray(config.assets?.run_worker_first));
  assert.ok(config.assets.run_worker_first.includes('/api'));
  assert.ok(config.assets.run_worker_first.includes('/api/*'));
  if (config.vars?.RENDER_ORIGIN !== undefined) {
    assert.equal(validateRenderOrigin(config.vars.RENDER_ORIGIN).valid, true);
  }
  assert.equal(config.vars?.DATABASE_URL, undefined);
  assert.equal(config.vars?.DIRECT_URL, undefined);
  assert.equal(config.vars?.SESSION_SECRET, undefined);
});

test('isApiPath and validateRenderOrigin prevent open proxy and accept strict https Render origins', () => {
  assert.equal(isApiPath('/api'), true);
  assert.equal(isApiPath('/api/health'), true);
  assert.equal(isApiPath('/api/auth/login'), true);
  assert.equal(isApiPath('/apiary'), false);
  assert.equal(isApiPath('/login'), false);

  assert.deepEqual(
    validateRenderOrigin('https://houseofsoluper-api.onrender.com/'),
    {
      valid: true,
      origin: 'https://houseofsoluper-api.onrender.com',
      host: 'houseofsoluper-api.onrender.com',
      hostname: 'houseofsoluper-api.onrender.com',
    },
  );

  for (const invalid of [
    '',
    'https://YOUR-RENDER-SERVICE.onrender.com',
    'http://houseofsoluper-api.onrender.com',
    'https://onrender.com',
    'https://evil.com',
    'https://houseofsoluper-api.onrender.com/extra',
    'https://houseofsoluper-api.onrender.com?foo=bar',
    'https://user:pass@houseofsoluper-api.onrender.com',
  ]) {
    assert.equal(validateRenderOrigin(invalid).valid, false, `Expected invalid for ${invalid}`);
  }
});

test('production Worker rejects missing or untrusted RENDER_ORIGIN cleanly and skips host/cf headers', async () => {
  const assets = createStaticAssetsMock();

  const missingRes = await workerDefault.fetch(
    new Request('https://www.houseofsolupers.com/api/health'),
    { ASSETS: assets },
  );
  assert.equal(missingRes.status, 503);
  assert.match(missingRes.headers.get('cache-control') || '', /no-store/);

  const badOriginRes = await workerDefault.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/me'),
    { RENDER_ORIGIN: 'https://attacker.example.com', ASSETS: assets },
  );
  assert.equal(badOriginRes.status, 503);

  const builtHeaders = buildUpstreamHeaders(
    new Headers({
      Host: 'www.houseofsolupers.com',
      Cookie: 'soluper_sid=abc',
      'CF-Connecting-IP': '203.0.113.10',
      'CF-Ray': '12345-MRS',
      'CDN-Loop': 'cloudflare',
      Connection: 'keep-alive',
      'Content-Type': 'application/json',
    }),
    new URL('https://www.houseofsolupers.com/api/auth/login'),
  );
  assert.equal(builtHeaders.get('host'), null);
  assert.equal(builtHeaders.get('cf-ray'), null);
  assert.equal(builtHeaders.get('cdn-loop'), null);
  assert.equal(builtHeaders.get('connection'), null);
  assert.equal(builtHeaders.get('cookie'), 'soluper_sid=abc');
  assert.equal(builtHeaders.get('x-forwarded-host'), 'www.houseofsolupers.com');
  assert.equal(builtHeaders.get('x-forwarded-proto'), 'https');
  assert.equal(builtHeaders.get('x-forwarded-for'), '203.0.113.10');
});

test('Set-Cookie preservation handles multiple cookies, host-only cookies, and strips .onrender.com domain if present', () => {
  assert.equal(
    sanitizeSetCookieHeader(
      'soluper_sid=s%3Atoken.sig; Path=/; HttpOnly; Secure; SameSite=Lax',
      'soluper.onrender.com',
    ),
    'soluper_sid=s%3Atoken.sig; Path=/; HttpOnly; Secure; SameSite=Lax',
  );

  assert.equal(
    sanitizeSetCookieHeader(
      'soluper_sid=abc; Domain=soluper.onrender.com; Path=/; HttpOnly; Secure; SameSite=Lax',
      'soluper.onrender.com',
    ),
    'soluper_sid=abc; Path=/; HttpOnly; Secure; SameSite=Lax',
  );

  const upstreamHeaders = new Headers();
  upstreamHeaders.append('Set-Cookie', 'soluper_sid=one; Path=/; HttpOnly; Secure; SameSite=Lax');
  upstreamHeaders.append('Set-Cookie', 'pref=dark; Domain=.onrender.com; Path=/; HttpOnly');
  upstreamHeaders.append('Content-Type', 'application/json');
  upstreamHeaders.append('Vary', 'Origin');

  const outHeaders = buildProxyResponseHeaders(upstreamHeaders, 'soluper.onrender.com');
  const cookies = getSetCookieValues(outHeaders);

  assert.equal(cookies.length, 2);
  assert.equal(cookies[0], 'soluper_sid=one; Path=/; HttpOnly; Secure; SameSite=Lax');
  assert.equal(cookies[1], 'pref=dark; Path=/; HttpOnly');
  assert.equal(outHeaders.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
  assert.equal(outHeaders.get('pragma'), 'no-cache');
  assert.equal(outHeaders.get('vary'), 'Origin, Cookie');
});

test('Worker proxies HTTP methods, preserves query/headers, and returns 502 on upstream network error', async () => {
  let capturedRequest = null;
  const mockWorker = createWorkerHandler({
    fetchImpl: async (url, init) => {
      capturedRequest = { url, init };
      const headers = new Headers({
        'Content-Type': 'application/json',
        'Set-Cookie': 'a=1; Path=/; HttpOnly; Secure; SameSite=Lax',
      });
      headers.append('Set-Cookie', 'b=2; Path=/; HttpOnly');
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    },
  });

  const assets = createStaticAssetsMock();
  const res = await mockWorker.fetch(
    new Request('https://www.houseofsolupers.com/api/admin/users?limit=10', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'soluper_sid=test',
      },
      body: JSON.stringify({ isActive: false }),
    }),
    { RENDER_ORIGIN: 'https://houseofsoluper.onrender.com', ASSETS: assets },
  );

  assert.equal(res.status, 200);
  assert.equal(capturedRequest.url, 'https://houseofsoluper.onrender.com/api/admin/users?limit=10');
  assert.equal(capturedRequest.init.method, 'PATCH');
  assert.equal(capturedRequest.init.redirect, 'manual');
  assert.deepEqual(capturedRequest.init.cf, { cacheTtl: 0, cacheEverything: false });
  assert.equal(capturedRequest.init.headers.get('cookie'), 'soluper_sid=test');
  assert.equal(getSetCookieValues(res.headers).length, 2);

  const failingWorker = createWorkerHandler({
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  const failRes = await failingWorker.fetch(
    new Request('https://www.houseofsolupers.com/api/health'),
    { RENDER_ORIGIN: 'https://houseofsoluper.onrender.com', ASSETS: assets },
  );
  assert.equal(failRes.status, 502);
  assert.match(failRes.headers.get('cache-control') || '', /no-store/);
});

test('End-to-end Cloudflare Worker -> Express RBAC flows cover SPA assets, health, login cookies, RBAC, and logout', async () => {
  const worker = createWorkerHandler({ allowLocalhostHttp: true });
  const assets = createStaticAssetsMock();
  const env = { RENDER_ORIGIN: upstreamOrigin, ASSETS: assets };

  // 1 & 2 & 11 & 12: Homepage, /login, /member, /admin, /team, and frontend assets go to ASSETS (never upstream)
  for (const pagePath of ['/', '/login', '/member', '/admin', '/team']) {
    const pageRes = await worker.fetch(new Request(`https://www.houseofsolupers.com${pagePath}`), env);
    assert.equal(pageRes.status, 200);
    assert.match(pageRes.headers.get('content-type') || '', /text\/html/);
    assert.match(await pageRes.text(), /<title>Solupers<\/title>/);
  }
  const assetRes = await worker.fetch(new Request('https://www.houseofsolupers.com/assets/index.js'), env);
  assert.equal(assetRes.status, 200);
  assert.match(await assetRes.text(), /soluper-bundle/);
  assert.equal(assets.calls.length, 6);

  // 3: /api/health returns JSON from backend with no-store
  const healthRes = await worker.fetch(new Request('https://www.houseofsolupers.com/api/health'), env);
  assert.equal(healthRes.status, 200);
  assert.deepEqual(await healthRes.json(), { ok: true, db: 'connected' });
  assert.match(healthRes.headers.get('cache-control') || '', /no-store/);

  // 4: Unauthenticated /api/auth/me returns 401 JSON
  const anonMe = await worker.fetch(new Request('https://www.houseofsolupers.com/api/auth/me'), env);
  assert.equal(anonMe.status, 401);
  assert.deepEqual(await anonMe.json(), { error: 'Authentication required.' });

  // 5 & 6: POST /api/auth/login as MEMBER sets host-only HttpOnly SameSite=Lax cookie
  const memberLoginRes = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'soluper_member', password: 'MemberPass!2026_Secure' }),
    }),
    env,
  );
  assert.equal(memberLoginRes.status, 200);
  const memberLoginJson = await memberLoginRes.json();
  assert.equal(memberLoginJson.redirectTo, '/member');
  assert.equal(memberLoginJson.user.role, 'MEMBER');
  const memberCookies = getSetCookieValues(memberLoginRes.headers);
  assert.equal(memberCookies.length, 1);
  assert.match(memberCookies[0], /^soluper_sid=/);
  assert.match(memberCookies[0], /HttpOnly/i);
  assert.match(memberCookies[0], /SameSite=Lax/i);
  assert.match(memberCookies[0], /Path=\//i);
  assert.doesNotMatch(memberCookies[0], /Domain=/i);
  const memberCookiePair = memberCookies[0].split(';')[0];

  // 7 & 9: Authenticated MEMBER accesses /api/auth/me and /api/member/dashboard, blocked from /api/admin/*
  const memberMe = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/me', {
      headers: { Cookie: memberCookiePair },
    }),
    env,
  );
  assert.equal(memberMe.status, 200);
  assert.equal((await memberMe.json()).user.username, 'soluper_member');

  const memberDash = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/member/dashboard', {
      headers: { Cookie: memberCookiePair },
    }),
    env,
  );
  assert.equal(memberDash.status, 200);

  const memberBlockedAdmin = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/admin/dashboard', {
      headers: { Cookie: memberCookiePair },
    }),
    env,
  );
  assert.equal(memberBlockedAdmin.status, 403);

  // 8: Logout revokes session cleanly (204 null body + invalidates replayed cookie)
  const memberLogout = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: memberCookiePair },
    }),
    env,
  );
  assert.equal(memberLogout.status, 204);

  const replayMemberMe = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/me', {
      headers: { Cookie: memberCookiePair },
    }),
    env,
  );
  assert.equal(replayMemberMe.status, 401);

  // 10: ADMIN login & access to Admin APIs + logout
  const adminLoginRes = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'soluper_admin', password: 'AdminPass!2026_Secure' }),
    }),
    env,
  );
  assert.equal(adminLoginRes.status, 200);
  assert.equal((await adminLoginRes.json()).redirectTo, '/admin');
  const adminCookiePair = getSetCookieValues(adminLoginRes.headers)[0].split(';')[0];

  const adminDash = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/admin/dashboard', {
      headers: { Cookie: adminCookiePair },
    }),
    env,
  );
  assert.equal(adminDash.status, 200);

  const adminUsers = await worker.fetch(
    new Request('https://www.houseofsolupers.com/api/admin/users', {
      headers: { Cookie: adminCookiePair },
    }),
    env,
  );
  assert.equal(adminUsers.status, 200);
  assert.equal((await adminUsers.json()).users.length, 2);

  // Assets mock was never called for any /api/* route
  assert.equal(assets.calls.length, 6);
});
