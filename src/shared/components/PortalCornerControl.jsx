import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, LogOut, MessageSquare, Settings, User, UserCircle } from 'lucide-react';
import { getPortalPathForRole, useAuth } from '../../context/authState';
import { useTeam } from '../../context/teamState';

function getRolePortalAriaLabel(role) {
  if (role === 'SUPERADMIN') return 'Superadmin Portal';
  if (role === 'ADMIN') return 'Admin Portal';
  return 'Member Portal';
}

function getInitials(displayName, username) {
  const source = (displayName || username || 'S').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function cleanSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function extractGithubHandle(url) {
  if (typeof url !== 'string') return '';
  const match = url.trim().toLowerCase().match(/github\.com\/([a-z0-9-]+)\/?$/i);
  return match ? match[1] : '';
}

function findProfileForUser(profiles, user) {
  if (!user || !Array.isArray(profiles) || profiles.length === 0) return null;

  if (user.profileId !== undefined && user.profileId !== null) {
    const byId = profiles.find((p) => Number(p.id) === Number(user.profileId));
    if (byId) return byId;
  }

  const normDisplay = (user.displayName || '').trim().toLowerCase();
  const normUsername = (user.username || '').trim().toLowerCase();
  const displaySlug = cleanSlug(normDisplay);
  const usernameSlug = cleanSlug(normUsername);

  if (normDisplay) {
    const byExactName = profiles.find(
      (p) => (p.name || '').trim().toLowerCase() === normDisplay,
    );
    if (byExactName) return byExactName;
  }

  const bySlugOrGithub = profiles.find((p) => {
    const pSlug = cleanSlug(p.name);
    const ghHandle = extractGithubHandle(p.social?.github);
    return (
      (displaySlug && pSlug === displaySlug) ||
      (usernameSlug && pSlug === usernameSlug) ||
      (ghHandle && (ghHandle === normUsername || cleanSlug(ghHandle) === usernameSlug))
    );
  });
  if (bySlugOrGithub) return bySlugOrGithub;

  const firstTokens = new Set(
    [normDisplay.split(/\s+/)[0], normUsername.split(/[._@-]/)[0]].filter(
      (t) => t && t.length >= 3,
    ),
  );
  if (firstTokens.size > 0) {
    const firstMatches = profiles.filter((p) => {
      const pFirst = (p.name || '').trim().toLowerCase().split(/\s+/)[0];
      return pFirst && firstTokens.has(pFirst);
    });
    if (firstMatches.length === 1) return firstMatches[0];
  }

  return null;
}

export function PortalCornerControl({
  theme = 'dark',
  onNavigate,
  guestPath = '/login',
  variant = 'navbar',
  className = '',
  showLabelNextToAvatar = false,
  onAfterNavigate,
}) {
  const { user, logout } = useAuth();
  const { profiles } = useTeam();
  const [failedImageUrl, setFailedImageUrl] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const matchedProfile = useMemo(
    () => findProfileForUser(profiles, user),
    [profiles, user],
  );

  const avatarUrl = user?.profileImage || matchedProfile?.image || '';
  const showImage = Boolean(avatarUrl) && failedImageUrl !== avatarUrl;

  const navigateAndClose = (targetPath) => {
    setMenuOpen(false);
    onNavigate(targetPath);
    if (onAfterNavigate) onAfterNavigate();
  };

  if (!user) {
    const signInClasses =
      variant === 'workspace'
        ? theme === 'bot'
          ? 'px-4 py-1.5 text-xs sm:text-sm font-bold border border-green-500 text-green-400 bg-black hover:bg-green-950/30 font-mono rounded-none'
          : 'px-4 py-1.5 text-xs sm:text-sm font-bold rounded-xl bg-[#910000] text-white border border-[#886237] hover:bg-[#750000]'
        : theme === 'bot'
          ? 'px-3.5 py-2 rounded-none text-[11px] font-bold border border-green-500 text-green-500 bg-black hover:border-green-400 hover:bg-green-950/30 font-mono shadow-[0_0_10px_rgba(34,197,94,0.2)]'
          : 'px-4 py-2 rounded-xl text-[11px] font-bold border bg-amber-600 border-amber-600 text-white hover:bg-amber-500 shadow-sm';

    return (
      <button
        type="button"
        onClick={() => navigateAndClose(guestPath)}
        className={`inline-flex items-center justify-center gap-1.5 transition-all ${signInClasses} ${className}`}
      >
        <User className="w-3.5 h-3.5" />
        <span>Sign In</span>
      </button>
    );
  }

  const portalAriaLabel = getRolePortalAriaLabel(user.role);
  const portalHomePath = getPortalPathForRole(user.role);
  const profileTargetPath =
    user.role === 'SUPERADMIN' ? '/superadmin?tab=profile' : portalHomePath;
  const displayName = matchedProfile?.name || user.displayName || user.username;
  const initials = getInitials(displayName, user.username);

  const squareClasses =
    theme === 'bot'
      ? 'w-9 h-9 rounded-none border-2 border-green-500 bg-black text-green-400 hover:border-green-300'
      : variant === 'workspace'
        ? 'w-9 h-9 rounded-xl border-2 border-[#886237] bg-[#910000] text-white hover:border-[#910000] shadow-sm'
        : 'w-9 h-9 rounded-xl border-2 border-amber-500/80 bg-slate-800 text-white hover:border-amber-400 shadow-sm';

  const menuClasses =
    theme === 'bot'
      ? 'bg-black border-green-700 text-green-400 font-mono rounded-none'
      : theme === 'light'
        ? 'bg-white border-slate-200 text-slate-900 rounded-2xl shadow-xl'
        : 'bg-slate-900 border-slate-700 text-white rounded-2xl shadow-2xl';

  const itemHoverClass =
    theme === 'bot'
      ? 'hover:bg-green-950/50 hover:text-green-300'
      : theme === 'light'
        ? 'hover:bg-slate-100'
        : 'hover:bg-slate-800';

  const handleSignOut = async () => {
    setMenuOpen(false);
    await logout();
    onNavigate('/login');
    if (onAfterNavigate) onAfterNavigate();
  };

  return (
    <div ref={containerRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={portalAriaLabel}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={`${displayName} (${user.role})`}
        className={`inline-flex items-center gap-2 focus:outline-none transition-transform hover:scale-105 active:scale-95 ${
          showLabelNextToAvatar
            ? 'w-full justify-center py-1.5 px-3 rounded-xl border border-slate-500/25'
            : ''
        }`}
      >
        <span
          className={`overflow-hidden flex items-center justify-center flex-shrink-0 ${squareClasses}`}
        >
          {showImage ? (
            <img
              src={avatarUrl}
              alt={displayName}
              onError={() => setFailedImageUrl(avatarUrl)}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <span className="text-xs font-bold uppercase tracking-wider">{initials}</span>
          )}
        </span>
        {showLabelNextToAvatar && (
          <span className="text-xs font-bold truncate">{displayName}</span>
        )}
      </button>

      {menuOpen && (
        <div
          role="menu"
          className={`absolute right-0 top-full mt-2 w-56 border py-1.5 z-50 backdrop-blur-xl ${menuClasses}`}
        >
          <div className="px-3.5 py-2 border-b border-current/10">
            <div className="text-xs font-bold truncate">{displayName}</div>
            <div className="text-[10px] opacity-70 truncate">
              @{user.username} · {user.role}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => navigateAndClose(profileTargetPath)}
            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors ${itemHoverClass}`}
          >
            <UserCircle className="w-4 h-4 text-amber-500" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => navigateAndClose('/discussion')}
            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors ${itemHoverClass}`}
          >
            <MessageSquare className="w-4 h-4 text-amber-500" />
            <span>Discussion</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => navigateAndClose('/settings')}
            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors ${itemHoverClass}`}
          >
            <Settings className="w-4 h-4 text-amber-500" />
            <span>Setting</span>
          </button>

          {user.role !== 'MEMBER' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => navigateAndClose(portalHomePath)}
              className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 border-t border-current/10 transition-colors ${itemHoverClass}`}
            >
              <LayoutDashboard className="w-4 h-4 text-amber-500" />
              <span>Control Portal</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleSignOut}
            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 border-t border-current/10 text-red-400 transition-colors ${itemHoverClass}`}
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
