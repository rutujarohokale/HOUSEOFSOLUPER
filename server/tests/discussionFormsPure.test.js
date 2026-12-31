import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';

globalThis.__soluperPrisma = {};

const { env } = await import('../config/env.js');
const { hashSessionToken } = await import('../lib/session.js');
const { createAuthMiddleware } = await import('../middleware/auth.js');
const { createDiscussionRouter } = await import('../routes/discussion.js');

function createDiscussionMockPrisma() {
  const users = [];
  const sessions = [];
  const auditLogs = [];
  const notifications = [];
  const reads = [];
  const settings = [];
  const forms = [];
  const collaborators = [];
  const sheets = [];
  const visits = [];
  const responses = [];
  const discussions = [];

  const userSummary = (userId) => {
    const u = users.find((x) => x.id === userId) || null;
    return u ? { id: u.id, username: u.username, displayName: u.displayName, role: u.role } : null;
  };

  const client = {
    _state: {
      users,
      sessions,
      auditLogs,
      notifications,
      forms,
      collaborators,
      sheets,
      visits,
      responses,
      discussions,
    },
    async $transaction(fn) {
      return Array.isArray(fn) ? Promise.all(fn) : fn(client);
    },
    user: {
      async findUnique({ where }) {
        return users.find((u) => (where.id ? u.id === where.id : u.username === where.username)) || null;
      },
      async findMany({ where = {} } = {}) {
        return users.filter((u) => (where.isActive === undefined ? true : u.isActive === where.isActive));
      },
    },
    session: {
      async findUnique({ where }) {
        const s = sessions.find((x) => x.tokenHash === where.tokenHash);
        if (!s) return null;
        return { ...s, user: users.find((x) => x.id === s.userId) };
      },
      async update({ where, data }) {
        const s = sessions.find((x) => x.id === where.id);
        if (s) Object.assign(s, data);
        return s;
      },
    },
    auditLog: {
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      },
    },
    clubNotification: {
      async findMany({ where = {} } = {}) {
        return notifications
          .filter((n) => (where.isActive === undefined ? true : n.isActive === where.isActive))
          .slice()
          .reverse()
          .map((n) => {
            const form = forms.find((f) => f.notificationId === n.id) || null;
            return {
              ...n,
              createdBy: userSummary(n.createdByUserId),
              reads: reads.filter((r) => r.notificationId === n.id),
              form: form
                ? {
                    ...form,
                    createdBy: userSummary(form.createdByUserId),
                    collaborators: collaborators.filter((c) => c.formId === form.id),
                    sheet: sheets.find((s) => s.formId === form.id) || null,
                    responses: responses.filter((r) => r.formId === form.id),
                  }
                : null,
            };
          });
      },
      async findUnique({ where }) {
        return notifications.find((n) => n.id === where.id) || null;
      },
      async create({ data }) {
        const now = new Date();
        const notif = {
          id: crypto.randomUUID(),
          title: data.title,
          message: data.message,
          priority: data.priority || 'INFO',
          reminderAt: data.reminderAt ?? null,
          isActive: true,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now,
        };
        notifications.push(notif);

        let createdForm = null;
        if (data.form?.create) {
          createdForm = {
            id: crypto.randomUUID(),
            notificationId: notif.id,
            title: data.form.create.title,
            description: data.form.create.description || '',
            fields: data.form.create.fields || [],
            googleFormActionUrl: data.form.create.googleFormActionUrl ?? null,
            googleWebhookUrl: data.form.create.googleWebhookUrl ?? null,
            isClosed: false,
            createdByUserId: data.form.create.createdByUserId,
            createdAt: now,
            updatedAt: now,
          };
          forms.push(createdForm);
        }

        return {
          ...notif,
          createdBy: userSummary(notif.createdByUserId),
          reads: [],
          form: createdForm
            ? {
                ...createdForm,
                createdBy: userSummary(createdForm.createdByUserId),
                collaborators: [],
              }
            : null,
        };
      },
      async update({ where, data }) {
        const n = notifications.find((x) => x.id === where.id);
        Object.assign(n, data, { updatedAt: new Date() });
        return n;
      },
    },
    userNotificationRead: {
      async upsert({ where, create, update }) {
        const key = where.notificationId_userId;
        let row = reads.find(
          (r) => r.notificationId === key.notificationId && r.userId === key.userId,
        );
        if (row) {
          Object.assign(row, update);
          return row;
        }
        row = { id: crypto.randomUUID(), readAt: new Date(), ...create };
        reads.push(row);
        return row;
      },
    },
    userNotificationSetting: {
      async findUnique({ where }) {
        return settings.find((s) => s.userId === where.userId) || null;
      },
      async upsert({ where, create, update }) {
        let s = settings.find((x) => x.userId === where.userId);
        if (s) {
          Object.assign(s, update, { updatedAt: new Date() });
          return s;
        }
        s = { updatedAt: new Date(), ...create };
        settings.push(s);
        return s;
      },
    },
    clubForm: {
      async findUnique({ where, include }) {
        const f = forms.find((x) => x.id === where.id) || null;
        if (!f) return null;
        if (!include) return { ...f };
        return {
          ...f,
          createdBy: userSummary(f.createdByUserId),
          collaborators: collaborators
            .filter((c) => c.formId === f.id)
            .map((c) => ({ ...c, user: userSummary(c.userId) })),
          sheet: sheets.find((s) => s.formId === f.id) || null,
          visits: visits
            .filter((v) => v.formId === f.id)
            .map((v) => ({ ...v, user: userSummary(v.userId) })),
          responses: responses
            .filter((r) => r.formId === f.id)
            .map((r) => ({ ...r, user: userSummary(r.userId) })),
        };
      },
      async update({ where, data }) {
        const f = forms.find((x) => x.id === where.id);
        Object.assign(f, data, { updatedAt: new Date() });
        return f;
      },
    },
    clubFormCollaborator: {
      async findUnique({ where }) {
        const key = where.formId_userId;
        const row = collaborators.find((c) => c.formId === key.formId && c.userId === key.userId);
        return row ? { ...row, user: userSummary(row.userId) } : null;
      },
      async upsert({ where, create, update }) {
        const key = where.formId_userId;
        let row = collaborators.find((c) => c.formId === key.formId && c.userId === key.userId);
        if (row) {
          Object.assign(row, update, { updatedAt: new Date() });
          return { ...row, user: userSummary(row.userId) };
        }
        row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...create };
        collaborators.push(row);
        return { ...row, user: userSummary(row.userId) };
      },
      async delete({ where }) {
        const key = where.formId_userId;
        const idx = collaborators.findIndex((c) => c.formId === key.formId && c.userId === key.userId);
        return collaborators.splice(idx, 1)[0];
      },
    },
    clubFormSheet: {
      async upsert({ where, create, update }) {
        let row = sheets.find((s) => s.formId === where.formId);
        if (row) {
          Object.assign(row, update, { updatedAt: new Date() });
          return row;
        }
        row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...create };
        sheets.push(row);
        return row;
      },
    },
    clubFormVisit: {
      async upsert({ where, create, update }) {
        const key = where.formId_userId;
        let row = visits.find((v) => v.formId === key.formId && v.userId === key.userId);
        if (row) {
          row.lastVisitedAt = update.lastVisitedAt || new Date();
          if (update.visitCount?.increment) {
            row.visitCount += update.visitCount.increment;
          }
          return row;
        }
        row = { id: crypto.randomUUID(), ...create };
        visits.push(row);
        return row;
      },
    },
    clubFormResponse: {
      async upsert({ where, create, update }) {
        const key = where.formId_userId;
        let row = responses.find((r) => r.formId === key.formId && r.userId === key.userId);
        if (row) {
          Object.assign(row, update, { updatedAt: new Date() });
          return row;
        }
        row = { id: crypto.randomUUID(), submittedAt: new Date(), updatedAt: new Date(), ...create };
        responses.push(row);
        return row;
      },
    },
    discussionMessage: {
      async findMany() {
        return discussions
          .filter((d) => !d.isDeleted)
          .slice()
          .reverse()
          .map((d) => ({ ...d, author: userSummary(d.authorUserId) }));
      },
      async findUnique({ where }) {
        return discussions.find((d) => d.id === where.id) || null;
      },
      async create({ data }) {
        const row = { id: crypto.randomUUID(), isDeleted: false, createdAt: new Date(), updatedAt: new Date(), ...data };
        discussions.push(row);
        return { ...row, author: userSummary(row.authorUserId) };
      },
      async update({ where, data }) {
        const row = discussions.find((d) => d.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
    },
  };

  return client;
}

function issueCookie(prisma, user) {
  const rawToken = crypto.randomBytes(24).toString('hex');
  prisma._state.sessions.push({
    id: crypto.randomUUID(),
    tokenHash: hashSessionToken(rawToken),
    userId: user.id,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    createdAt: new Date(),
    lastSeenAt: new Date(),
    revokedAt: null,
  });
  const sig = crypto
    .createHmac('sha256', env.sessionSecret)
    .update(rawToken)
    .digest('base64')
    .replace(/=+$/, '');
  return `${env.sessionCookieName}=${encodeURIComponent(`s:${rawToken}.${sig}`)}`;
}

let prisma;
let server;
let baseUrl;
let superCookie;
let super2Cookie;
let adminCookie;
let memberCookie;
const forwardedGoogleCalls = [];

before(async () => {
  prisma = createDiscussionMockPrisma();
  const superUser = { id: 'u-sa', username: 'hariom', displayName: 'Hariom Sandve', role: 'SUPERADMIN', isActive: true };
  const superUser2 = { id: 'u-sa2', username: 'parth', displayName: 'Parth Chaudhari', role: 'SUPERADMIN', isActive: true };
  const adminUser = { id: 'u-ad', username: 'ops_admin', displayName: 'Ops Admin', role: 'ADMIN', isActive: true };
  const memberUser = { id: 'u-mb', username: 'jane_member', displayName: 'Jane Member', role: 'MEMBER', isActive: true };
  prisma._state.users.push(superUser, superUser2, adminUser, memberUser);

  superCookie = issueCookie(prisma, superUser);
  super2Cookie = issueCookie(prisma, superUser2);
  adminCookie = issueCookie(prisma, adminUser);
  memberCookie = issueCookie(prisma, memberUser);

  const mockFetch = async (url, init) => {
    forwardedGoogleCalls.push({ url, body: init?.body, method: init?.method });
    return new Response('OK', { status: 200 });
  };

  const app = express();
  const { requireAuth, requireRole } = createAuthMiddleware(prisma);
  app.use(cookieParser(env.sessionSecret));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createDiscussionRouter({ prisma, requireAuth, requireRole, fetchImpl: mockFetch }));

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('Form Owner controls access sharing, auto-creates/updates backend XLSX workbook, and enforces Editor vs Viewer rights', async () => {
  const anon = await fetch(`${baseUrl}/api/notifications`);
  assert.equal(anon.status, 401);

  for (const cookie of [adminCookie, memberCookie]) {
    const createAttempt = await fetch(`${baseUrl}/api/notifications`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test', message: 'Blocked' }),
    });
    assert.equal(createAttempt.status, 403);
  }

  // Owner (hariom) creates notification + web form -> auto-initializes ClubFormSheet (.xlsx)
  const createRes = await fetch(`${baseUrl}/api/notifications`, {
    method: 'POST',
    headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Hackathon Team Check-In',
      message: 'Fill out availability before Friday.',
      priority: 'REMINDER',
      reminderAt: '2027-01-05T10:00:00.000Z',
      form: {
        title: 'Team Availability Form',
        description: 'Native web response synced cleanly.',
        googleFormActionUrl: 'https://docs.google.com/forms/d/e/1FAIpQLScDemoForm/viewform',
        fields: [
          {
            id: 'q1',
            label: 'Are you attending?',
            type: 'multiple_choice',
            required: true,
            options: ['Attending', 'Remote'],
            googleEntryId: 'entry.123456',
          },
        ],
      },
    }),
  });
  assert.equal(createRes.status, 201);
  const createdNotif = (await createRes.json()).notification;
  const formId = createdNotif.form.id;
  assert.equal(createdNotif.form.myAccessRole, 'OWNER');
  assert.equal(prisma._state.sheets.length, 1);
  assert.equal(prisma._state.sheets[0].rowCount, 0);

  // Even a second SUPERADMIN (parth) who is NOT Owner or shared collaborator cannot inspect analytics, edit, or share!
  for (const [method, endpoint, body] of [
    ['GET', `/api/forms/${formId}/analytics`, null],
    ['GET', `/api/forms/${formId}/sheet`, null],
    ['GET', `/api/forms/${formId}/access`, null],
    ['PATCH', `/api/forms/${formId}`, { title: 'Hijack' }],
    ['PUT', `/api/forms/${formId}/access`, { userId: 'u-mb', accessRole: 'EDITOR' }],
  ]) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers: {
        Cookie: super2Cookie,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(res.status, 403, `Expected 403 for non-owner SUPERADMIN on ${method} ${endpoint}`);
  }

  // ADMIN visits without replying; MEMBER responds
  await fetch(`${baseUrl}/api/forms/${formId}/visit`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
  });

  const submitRes = await fetch(`${baseUrl}/api/forms/${formId}/responses`, {
    method: 'POST',
    headers: { Cookie: memberCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers: { q1: 'Attending' } }),
  });
  assert.equal(submitRes.status, 200);
  const submitBody = await submitRes.json();
  assert.equal(submitBody.response.syncedToGoogle, true);
  assert.equal(forwardedGoogleCalls.length, 1);
  assert.equal(prisma._state.sheets[0].rowCount, 1);
  assert.equal(prisma._state.sheets[0].visitCount, 2);

  // Owner grants EDITOR to ops_admin (u-ad) and VIEWER to jane_member (u-mb)
  const shareEditor = await fetch(`${baseUrl}/api/forms/${formId}/access`, {
    method: 'PUT',
    headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'u-ad', accessRole: 'EDITOR' }),
  });
  assert.equal(shareEditor.status, 200);

  const shareViewer = await fetch(`${baseUrl}/api/forms/${formId}/access`, {
    method: 'PUT',
    headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'u-mb', accessRole: 'VIEWER' }),
  });
  assert.equal(shareViewer.status, 200);

  // EDITOR can edit form, inspect analytics, download Excel sheet (.xlsx), CANNOT manage collaborators
  const editorEdit = await fetch(`${baseUrl}/api/forms/${formId}`, {
    method: 'PATCH',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Team Availability Form (Edited)' }),
  });
  assert.equal(editorEdit.status, 200);

  const editorShareBlocked = await fetch(`${baseUrl}/api/forms/${formId}/access`, {
    method: 'PUT',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'u-sa2', accessRole: 'VIEWER' }),
  });
  assert.equal(editorShareBlocked.status, 403);

  const editorSheetRes = await fetch(`${baseUrl}/api/forms/${formId}/sheet`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(editorSheetRes.status, 200);
  assert.equal(
    editorSheetRes.headers.get('content-type'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const xlsxBuf = Buffer.from(await editorSheetRes.arrayBuffer());
  assert.equal(xlsxBuf[0], 0x50); // 'P'
  assert.equal(xlsxBuf[1], 0x4b); // 'K'
  assert.ok(xlsxBuf.includes(Buffer.from('xl/worksheets/sheet1.xml')));
  assert.ok(xlsxBuf.includes(Buffer.from('xl/worksheets/sheet2.xml')));
  assert.ok(xlsxBuf.includes(Buffer.from('xl/worksheets/sheet3.xml')));

  // VIEWER can see analytics & download sheet, CANNOT edit form or share access
  const viewerAnalytics = await fetch(`${baseUrl}/api/forms/${formId}/analytics`, {
    headers: { Cookie: memberCookie },
  });
  assert.equal(viewerAnalytics.status, 200);
  const viewerEditBlocked = await fetch(`${baseUrl}/api/forms/${formId}`, {
    method: 'PATCH',
    headers: { Cookie: memberCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Viewer Should Fail' }),
  });
  assert.equal(viewerEditBlocked.status, 403);

  // Owner revokes EDITOR -> immediately blocked (403)
  const revokeRes = await fetch(`${baseUrl}/api/forms/${formId}/access/u-ad`, {
    method: 'DELETE',
    headers: { Cookie: superCookie },
  });
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await fetch(`${baseUrl}/api/forms/${formId}/analytics`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(afterRevoke.status, 403);

  // Reminder settings & discussion posts still work
  const setRes = await fetch(`${baseUrl}/api/notifications/settings`, {
    method: 'PATCH',
    headers: { Cookie: memberCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ urgentOnly: true, reminderLeadHours: 12 }),
  });
  assert.equal(setRes.status, 200);

  const discRes = await fetch(`${baseUrl}/api/discussions`, {
    method: 'POST',
    headers: { Cookie: memberCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'API Design Thread', category: 'Engineering', body: 'Let us discuss caching.' }),
  });
  assert.equal(discRes.status, 201);
});
