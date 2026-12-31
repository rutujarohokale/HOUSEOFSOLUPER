import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe" data-pathname={location.pathname} />;
}

function jsonResponse(status, body) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createRouter(handlers) {
  return vi.fn(async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || 'GET').toUpperCase();
    const key = `${method} ${url}`;
    if (handlers[key]) return handlers[key](url, init);

    if (key === 'GET /api/site/content') return jsonResponse(200, { sections: {} });
    if (key === 'GET /api/posts') return jsonResponse(200, { posts: [] });
    if (key === 'GET /api/team') return jsonResponse(200, { profiles: [] });
    if (key === 'GET /api/mentorship/domains') {
      return jsonResponse(200, { domains: [], projects: [], llmEnabled: false });
    }
    if (key === 'GET /api/mentorship/session') {
      return jsonResponse(200, { sessionId: null, domain: 'All', messages: [] });
    }
    if (key === 'GET /api/discussions') return jsonResponse(200, { messages: [] });
    if (key === 'GET /api/notifications/settings') {
      return jsonResponse(200, {
        settings: { remindersEnabled: true, urgentOnly: false, reminderLeadHours: 24, digestMode: 'realtime' },
      });
    }
    throw new Error(`Unhandled fetch: ${key}`);
  });
}

function renderAt(path, fetchImpl) {
  globalThis.fetch = fetchImpl;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <App skipLoadingScreen />
    </MemoryRouter>,
  );
}

describe('Avatar Dropdown (Profile/Discussion/Setting), Notifications, Web Forms & Reminders', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  it('opens Profile, Discussion, Setting menu from corner avatar and saves reminder settings', async () => {
    const user = userEvent.setup();
    const memberUser = {
      id: 'user-m1',
      username: 'jane_member',
      displayName: 'Jane Member',
      role: 'MEMBER',
    };
    const saveSettingsMock = vi.fn((_u, init) => {
      const payload = JSON.parse(init.body);
      expect(payload.urgentOnly).toBe(true);
      return jsonResponse(200, { settings: payload });
    });

    const fetchMock = createRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: memberUser, redirectTo: '/member' }),
      'GET /api/member/dashboard': () =>
        jsonResponse(200, { profile: memberUser, clubProjects: [], domains: [], myEscalations: [] }),
      'GET /api/member/profile': () => jsonResponse(404, { error: 'Not linked' }),
      'GET /api/member/posts': () => jsonResponse(200, { posts: [] }),
      'GET /api/notifications': () =>
        jsonResponse(200, {
          notifications: [],
          settings: { remindersEnabled: true, urgentOnly: false, reminderLeadHours: 24, digestMode: 'realtime' },
        }),
      'PATCH /api/notifications/settings': saveSettingsMock,
    });

    renderAt('/about', fetchMock);

    const avatarBtn = await screen.findByRole('button', { name: /member portal/i });
    await user.click(avatarBtn);

    expect(screen.getByRole('menuitem', { name: /^profile$/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^discussion$/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^setting$/i })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /^setting$/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/settings');
    });

    await user.click(await screen.findByLabelText(/urgent alerts only/i));
    await user.click(screen.getByRole('button', { name: /save reminder settings/i }));

    expect(saveSettingsMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Notification & reminder bar preferences saved/i)).toBeInTheDocument();
  });

  it('allows SUPERADMIN to inspect visitors & replies, while MEMBER/ADMIN can only respond via web form', async () => {
    const user = userEvent.setup();
    const superUser = {
      id: 'u-sa',
      username: 'hariom',
      displayName: 'Hariom Sandve',
      role: 'SUPERADMIN',
    };
    const memberUser = {
      id: 'u-mb',
      username: 'jane_member',
      displayName: 'Jane Member',
      role: 'MEMBER',
    };

    const formNotif = {
      id: 'n-1',
      title: 'Hackathon Attendance',
      message: 'Please confirm your slot.',
      priority: 'REMINDER',
      reminderAt: null,
      isRead: false,
      createdAt: '2026-12-31T10:00:00.000Z',
      form: {
        id: 'form-1',
        title: 'Attendance Check',
        description: 'Filled directly on Solupers web UI.',
        isClosed: false,
        fields: [
          {
            id: 'q1',
            label: 'Track preference',
            type: 'short_text',
            required: true,
            options: [],
          },
        ],
        myResponse: null,
      },
    };

    const visitMock = vi.fn(() => jsonResponse(200, { visit: { id: 'v1' } }));
    const submitMock = vi.fn((_u, init) => {
      expect(JSON.parse(init.body).answers).toEqual({ q1: 'AI Systems' });
      return jsonResponse(200, { response: { id: 'resp-1', syncedToGoogle: true } });
    });

    let currentUser = memberUser;
    const fetchMock = createRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: currentUser }),
      'GET /api/notifications': () =>
        jsonResponse(200, {
          notifications: [formNotif],
          settings: { remindersEnabled: true, urgentOnly: false, reminderLeadHours: 24, digestMode: 'realtime' },
        }),
      'POST /api/notifications/n-1/read': () => jsonResponse(200, { read: true }),
      'POST /api/forms/form-1/visit': visitMock,
      'POST /api/forms/form-1/responses': submitMock,
      'GET /api/forms/form-1/analytics': () =>
        jsonResponse(200, {
          form: formNotif.form,
          visits: [
            {
              id: 'v1',
              user: memberUser,
              lastVisitedAt: '2026-12-31T10:05:00.000Z',
              visitCount: 1,
              hasReplied: true,
            },
          ],
          responses: [
            {
              id: 'resp-1',
              user: memberUser,
              answers: { q1: 'AI Systems' },
              syncedToGoogle: true,
              submittedAt: '2026-12-31T10:06:00.000Z',
            },
          ],
        }),
    });

    // MEMBER opens /discussion: sees form response button ONLY (no creator, no analytics)
    renderAt('/discussion', fetchMock);
    expect(await screen.findByText('Hackathon Attendance')).toBeInTheDocument();
    expect(screen.queryByText(/Superadmin Notification & Form Studio/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /visitors & replies/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /fill web form/i }));
    expect(visitMock).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText(/track preference/i), 'AI Systems');
    await user.click(screen.getByRole('button', { name: /submit response/i }));
    expect(submitMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/synced with connected Google Form/i)).toBeInTheDocument();

    // SUPERADMIN opens /discussion: sees studio + Visitors & Replies analytics
    currentUser = superUser;
    renderAt('/discussion', fetchMock);
    expect(await screen.findByText(/Superadmin Notification & Form Studio/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /visitors & replies/i }));
    expect(await screen.findByText(/Visitors \(1\) · Responses \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Systems/i)).toBeInTheDocument();
  });

  it('allows Form Owner to share Editor/Viewer access, switch to Live Split Sheet, and download Excel (.xlsx)', async () => {
    const user = userEvent.setup();
    const ownerUser = {
      id: 'u-sa',
      username: 'hariom',
      displayName: 'Hariom Sandve',
      role: 'SUPERADMIN',
    };
    const otherAdmin = {
      id: 'u-ad',
      username: 'ops_admin',
      displayName: 'Ops Admin',
      role: 'ADMIN',
    };

    const formNotif = {
      id: 'n-2',
      title: 'Demo Form Share Test',
      message: 'Check Excel sync and sharing.',
      priority: 'INFO',
      reminderAt: null,
      isRead: false,
      createdByUserId: 'u-sa',
      createdAt: '2026-12-31T10:00:00.000Z',
      form: {
        id: 'form-2',
        title: 'Demo Form',
        description: 'With linked sheet',
        createdByUserId: 'u-sa',
        createdBy: ownerUser,
        myAccessRole: 'OWNER',
        canViewAnalytics: true,
        canEditForm: true,
        canManageAccess: true,
        isClosed: false,
        fields: [
          { id: 'q1', label: 'Project Role', type: 'short_text', required: true, options: [] },
        ],
        sheet: { filename: 'demo-form.xlsx', rowCount: 1, visitCount: 1 },
        myResponse: null,
      },
    };

    const grantMock = vi.fn((_u, init) => {
      expect(JSON.parse(init.body)).toEqual({ userId: 'u-ad', accessRole: 'EDITOR' });
      return jsonResponse(200, {
        collaborator: { id: 'c1', userId: 'u-ad', accessRole: 'EDITOR', user: otherAdmin },
      });
    });

    let sheetFetchCalled = false;
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-xlsx');
    URL.revokeObjectURL = vi.fn();

    try {
      const fetchMock = createRouter({
        'GET /api/auth/me': () => jsonResponse(200, { user: ownerUser }),
        'GET /api/notifications': () =>
          jsonResponse(200, {
            notifications: [formNotif],
            settings: { remindersEnabled: true, urgentOnly: false, reminderLeadHours: 24, digestMode: 'realtime' },
          }),
        'GET /api/forms/form-2/access': () =>
          jsonResponse(200, {
            owner: ownerUser,
            collaborators: [],
            availableUsers: [otherAdmin],
          }),
        'PUT /api/forms/form-2/access': grantMock,
        'GET /api/forms/form-2/analytics': () =>
          jsonResponse(200, {
            form: formNotif.form,
            visits: [
              { id: 'v1', user: otherAdmin, visitCount: 1, hasReplied: true, lastVisitedAt: '2026-12-31T10:05:00.000Z' },
            ],
            responses: [
              { id: 'r1', user: otherAdmin, answers: { q1: 'Backend Lead' }, submittedAt: '2026-12-31T10:06:00.000Z' },
            ],
          }),
        'GET /api/forms/form-2/sheet': () => {
          sheetFetchCalled = true;
          return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
            status: 200,
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': 'attachment; filename="demo-form.xlsx"',
            },
          });
        },
      });

      renderAt('/discussion', fetchMock);

      await user.click(await screen.findByRole('button', { name: /share access/i }));
      await user.selectOptions(screen.getByLabelText(/select user to share form access/i), 'u-ad');
      await user.selectOptions(screen.getByLabelText(/select collaborator permission/i), 'EDITOR');
      await user.click(screen.getByRole('button', { name: /^grant access$/i }));
      expect(grantMock).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('button', { name: /visitors & replies/i }));
      await user.click(await screen.findByRole('button', { name: /live split sheet/i }));
      expect(await screen.findByText('Backend Lead')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /download excel \(\.xlsx\)/i }));
      await waitFor(() => {
        expect(sheetFetchCalled).toBe(true);
      });
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });
});
