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

function createCmsRouter(handlers) {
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
    if (key === 'GET /api/member/profile') return jsonResponse(404, { error: 'Not linked' });
    if (key === 'GET /api/admin/profiles') return jsonResponse(200, { profiles: [] });
    if (key === 'GET /api/admin/posts') return jsonResponse(200, { posts: [] });
    if (key === 'GET /api/admin/site-content') {
      return jsonResponse(200, { sectionKeys: [], sections: [], revisions: [], media: [] });
    }
    if (key === 'GET /api/member/posts') return jsonResponse(200, { posts: [] });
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

describe('3-Tier RBAC, Superadmin Governance, Site Content Editing & Member Blogs', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  it('routes SUPERADMIN login to /superadmin, blocks lower roles from /superadmin, and performs revert/restore/allotment', async () => {
    const user = userEvent.setup();
    const superUser = {
      id: 'user-sa1',
      username: 'chief_superadmin',
      displayName: 'Chief Superadmin',
      role: 'SUPERADMIN',
      profileImage: '/images/hariom-sandve.jpg',
    };
    const memberUser = {
      id: 'user-m1',
      username: 'jane_member',
      displayName: 'Jane Member',
      role: 'MEMBER',
      isActive: true,
    };

    const revertMock = vi.fn(() => jsonResponse(200, { section: { sectionKey: 'hero' } }));
    const restoreMock = vi.fn(() => jsonResponse(200, { restored: true }));
    const createMock = vi.fn((_u, init) => {
      const payload = JSON.parse(init.body);
      expect(payload.role).toBe('ADMIN');
      return jsonResponse(201, {
        user: {
          id: 'user-a2',
          username: payload.username,
          displayName: payload.displayName,
          role: 'ADMIN',
          isActive: true,
        },
      });
    });

    const fetchMock = createCmsRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: superUser, redirectTo: '/superadmin' }),
      'GET /api/superadmin/overview': () =>
        jsonResponse(200, {
          summary: {
            activeSuperAdmins: 1,
            activeAdmins: 1,
            activeMembers: 1,
            unrevertedAdminRevisions: 1,
            deletedItemsTotal: 1,
            auditCount: 3,
          },
        }),
      'GET /api/admin/users': () => jsonResponse(200, { users: [superUser, memberUser] }),
      'POST /api/admin/users': createMock,
      'GET /api/superadmin/revisions': () =>
        jsonResponse(200, {
          revisions: [
            {
              id: 'rev-1',
              sectionKey: 'hero',
              editorRole: 'ADMIN',
              summary: 'Changed Hero Headline',
              revertedAt: null,
              createdAt: '2026-12-30T10:00:00.000Z',
              editor: { username: 'ops_admin', displayName: 'Ops Admin', role: 'ADMIN' },
            },
          ],
        }),
      'POST /api/superadmin/revisions/rev-1/revert': revertMock,
      'GET /api/superadmin/deleted': () =>
        jsonResponse(200, {
          deletedPosts: [
            {
              id: 'post-del-1',
              title: 'Deleted Member Post',
              deletedAt: '2026-12-30T11:00:00.000Z',
              author: { username: 'jane_member' },
              deletedBy: { username: 'jane_member' },
            },
          ],
          deletedSections: [],
          deletedMedia: [],
          removedUsers: [],
        }),
      'POST /api/superadmin/restore': restoreMock,
      'GET /api/superadmin/audit-logs': () =>
        jsonResponse(200, {
          logs: [
            {
              id: 'aud-1',
              action: 'ADMIN_USER_CREATED',
              actorRole: 'ADMIN',
              entityType: 'USER',
              entityId: 'user-m1',
              createdAt: '2026-12-30T09:00:00.000Z',
              actor: { username: 'ops_admin', role: 'ADMIN' },
              target: { username: 'jane_member', role: 'MEMBER' },
              metadata: { allottedByUsername: 'ops_admin', role: 'MEMBER' },
            },
          ],
        }),
      'GET /api/admin/escalations': () => jsonResponse(200, { escalations: [] }),
    });

    renderAt('/admin', fetchMock);

    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/superadmin');
    });
    expect(await screen.findByText(/full governance & audit console/i)).toBeInTheDocument();
    const cornerAvatarBtn = screen.getByRole('button', { name: /superadmin portal/i });
    expect(cornerAvatarBtn).toBeInTheDocument();
    expect(cornerAvatarBtn.textContent).not.toMatch(/superadmin/i);
    expect(screen.getByAltText('Chief Superadmin')).toHaveAttribute(
      'src',
      '/images/hariom-sandve.jpg',
    );

    // Superadmin allots ADMIN position
    await user.type(screen.getByPlaceholderText('username'), 'new_lead_admin');
    await user.type(screen.getByPlaceholderText('Full Name'), 'Lead Admin');
    await user.type(screen.getByPlaceholderText(/12\+ chars/i), 'LeadAdmin!Pass99');
    await user.selectOptions(screen.getByLabelText(/allot account role/i), 'ADMIN');
    await user.click(screen.getByRole('button', { name: /allot account/i }));

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Allotted ADMIN position to "@new_lead_admin"/i)).toBeInTheDocument();

    // Superadmin reverts an ADMIN edit
    await user.click(screen.getByRole('button', { name: /admin edits & revert/i }));
    await user.click(await screen.findByRole('button', { name: /revert change/i }));
    expect(revertMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Reverted change "Changed Hero Headline"/i)).toBeInTheDocument();

    // Superadmin retrieves deleted member blog post
    await user.click(screen.getByRole('button', { name: /deleted data vault/i }));
    expect(await screen.findByText(/Deleted Member Post/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retrieve/i }));
    expect(restoreMock).toHaveBeenCalledTimes(1);

    // Superadmin inspects audit log showing which ADMIN allotted which MEMBER
    await user.click(screen.getByRole('button', { name: /audit trail/i }));
    expect(await screen.findByText(/ADMIN_USER_CREATED/i)).toBeInTheDocument();
    expect(screen.getByText(/Actor: @ops_admin \(ADMIN\) -> Target: @jane_member \(MEMBER\)/i)).toBeInTheDocument();
  });

  it('redirects ADMIN away from /superadmin, restricts provisioning to MEMBER only, and edits Hero content live', async () => {
    const user = userEvent.setup();
    const adminUser = {
      id: 'user-a1',
      username: 'hariom',
      displayName: 'Hariom',
      role: 'ADMIN',
    };

    let savedHero = null;
    const fetchMock = createCmsRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: adminUser, redirectTo: '/admin' }),
      'GET /api/admin/dashboard': () =>
        jsonResponse(200, {
          viewer: adminUser,
          summary: { totalUsers: 1, activeAdmins: 1, activeMembers: 0, activeSessions: 1, openEscalations: 0 },
        }),
      'GET /api/admin/users': () => jsonResponse(200, { users: [{ ...adminUser, isActive: true }] }),
      'GET /api/admin/escalations': () => jsonResponse(200, { escalations: [] }),
      'GET /api/site/content': () =>
        jsonResponse(200, {
          sections: savedHero ? { hero: { sectionKey: 'hero', data: savedHero } } : {},
        }),
      'PUT /api/admin/site-content/hero': (_u, init) => {
        const body = JSON.parse(init.body);
        savedHero = body.data;
        return jsonResponse(200, { section: { sectionKey: 'hero', data: savedHero }, revision: { id: 'r1' } });
      },
    });

    renderAt('/superadmin', fetchMock);

    await waitFor(
      () => {
        expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/admin');
      },
      { timeout: 3000 },
    );
    expect(screen.getByAltText('Hariom Sandve')).toHaveAttribute(
      'src',
      '/images/hariom-sandve.jpg',
    );

    // Provision role dropdown in /admin only contains MEMBER
    const roleSelect = await screen.findByLabelText(/provision account role/i);
    const options = Array.from(roleSelect.querySelectorAll('option')).map((o) => o.value);
    expect(options).toEqual(['MEMBER']);

    // Edit Hero Line 1 & Save
    const line1Input = screen.getByDisplayValue('SOLVE FUTURE');
    await user.clear(line1Input);
    await user.type(line1Input, 'BUILD FUTURE');
    await user.click(screen.getByRole('button', { name: /save section/i }));

    expect(await screen.findByText(/Saved Solupers Portfolio section "hero"/i)).toBeInTheDocument();

    // Navigate to Solupers Portfolio (/about) and verify live updated headline renders
    await user.click(screen.getByRole('button', { name: /^Home$/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveAttribute('data-pathname', '/about');
    });
    expect(await screen.findByText('BUILD FUTURE')).toBeInTheDocument();
  });

  it('allows MEMBER to draft/share/soft-delete public blogs and renders published blogs on starting page', async () => {
    const user = userEvent.setup();
    const memberUser = {
      id: 'user-m1',
      username: 'jane_member',
      displayName: 'Jane Member',
      role: 'MEMBER',
    };

    const myPosts = [];
    const fetchMock = createCmsRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: memberUser, redirectTo: '/member' }),
      'GET /api/member/dashboard': () =>
        jsonResponse(200, { profile: memberUser, clubProjects: [], domains: [], myEscalations: [] }),
      'GET /api/member/posts': () => jsonResponse(200, { posts: [...myPosts] }),
      'POST /api/member/posts': (_u, init) => {
        const body = JSON.parse(init.body);
        const created = {
          id: 'post-1',
          ...body,
          author: memberUser,
        };
        myPosts.push(created);
        return jsonResponse(201, { post: created });
      },
      'DELETE /api/member/posts/post-1': () => {
        myPosts.splice(0, myPosts.length);
        return jsonResponse(200, { post: { id: 'post-1', isDeleted: true } });
      },
      'GET /api/posts': () =>
        jsonResponse(200, {
          posts: [
            {
              id: 'pub-1',
              title: 'Edge Computing with Solupers',
              slug: 'edge-computing-solupers',
              targetSection: 'blogs',
              summary: 'How we deploy resilient systems cleanly.',
              content: 'Full technical breakdown paragraph.',
              status: 'PUBLISHED',
              isDeleted: false,
              publishedAt: '2026-12-30T10:00:00.000Z',
              author: { displayName: 'Jane Member', username: 'jane_member' },
            },
          ],
        }),
    });

    renderAt('/member', fetchMock);
    expect(await screen.findByText(/Public Blogs & Starting-Page Content Drafts/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/blog post title/i), 'My Soluper Architecture Note');
    await user.type(screen.getByLabelText(/blog post summary/i), 'Quick architecture overview.');
    await user.type(screen.getByLabelText(/blog post content/i), 'Detailed engineering notes inside.');
    await user.click(screen.getByRole('button', { name: /share for starting page/i }));

    expect(await screen.findByText(/Submitted blog\/content for starting public page review/i)).toBeInTheDocument();
    expect(await screen.findByText('My Soluper Architecture Note')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Delete post My Soluper Architecture Note/i }));
    expect(await screen.findByText(/Deleted "My Soluper Architecture Note"/i)).toBeInTheDocument();

    // Verify published post displays on Starting Public Page (/)
    renderAt('/', fetchMock);
    expect(await screen.findByText('Edge Computing with Solupers')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /read full post/i }));
    expect(screen.getByText('Full technical breakdown paragraph.')).toBeInTheDocument();
  });

  it('allows SUPERADMIN to edit and save their linked team profile from Edit Profile tab', async () => {
    const user = userEvent.setup();
    const superUser = {
      id: 'user-sa-parth',
      username: 'tech_lead',
      displayName: 'Parth Chaudhari',
      role: 'SUPERADMIN',
    };
    let linkedProfile = {
      id: 14,
      orderIndex: 13,
      userId: 'user-sa-parth',
      name: 'Parth Chaudhari',
      role: 'Technical Lead',
      category: 'Full Stack',
      status: 'Active',
      roleGroup: 'Lead',
      image: '/images/parth.jpg',
      bio: 'Original bio',
      location: 'Pune',
      joined: '2025',
      commits: 100,
      projects: 5,
      skills: [{ name: 'React', level: 90 }],
      social: { github: 'https://github.com/parth-dev55', linkedin: '', twitter: '' },
      gradient: 'from-amber-500 to-orange-600',
      featured: true,
      personalAchievements: [],
    };

    const patchMock = vi.fn((_u, init) => {
      const body = JSON.parse(init.body);
      linkedProfile = { ...linkedProfile, ...body };
      return jsonResponse(200, { profile: linkedProfile });
    });

    const fetchMock = createCmsRouter({
      'GET /api/auth/me': () => jsonResponse(200, { user: superUser, redirectTo: '/superadmin' }),
      'GET /api/superadmin/overview': () =>
        jsonResponse(200, {
          summary: {
            activeSuperAdmins: 3,
            activeAdmins: 0,
            activeMembers: 5,
            unrevertedAdminRevisions: 0,
            deletedItemsTotal: 0,
            auditCount: 1,
          },
        }),
      'GET /api/admin/users': () => jsonResponse(200, { users: [superUser] }),
      'GET /api/superadmin/revisions': () => jsonResponse(200, { revisions: [] }),
      'GET /api/superadmin/audit-logs': () => jsonResponse(200, { logs: [] }),
      'GET /api/superadmin/deleted': () =>
        jsonResponse(200, {
          deletedPosts: [],
          deletedSections: [],
          deletedMedia: [],
          removedUsers: [],
        }),
      'GET /api/admin/escalations': () => jsonResponse(200, { escalations: [] }),
      'GET /api/member/profile': () => jsonResponse(200, { profile: linkedProfile }),
      'PATCH /api/member/profile': patchMock,
    });

    renderAt('/superadmin', fetchMock);
    expect(await screen.findByText(/full governance & audit console/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /edit profile/i }));

    expect(await screen.findByText(/Profile #14/i)).toBeInTheDocument();
    const bioInput = screen.getByDisplayValue('Original bio');
    await user.clear(bioInput);
    await user.type(bioInput, 'Updated superadmin bio');

    await user.click(screen.getByRole('button', { name: /^save profile$/i }));

    await waitFor(() => {
      expect(patchMock).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(/Profile changes saved and published to the team pages/i),
    ).toBeInTheDocument();
    expect(linkedProfile.bio).toBe('Updated superadmin bio');
  });
});
