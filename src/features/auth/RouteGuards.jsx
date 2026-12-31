import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getPortalPathForRole, sanitizeReturnPath, useAuth } from '../../context/authState';

/**
 * Client-side route guard for portal UX. Backend APIs remain the authoritative guard.
 */
export function PortalGuard({ requiredRole, allowedRoles, theme = 'dark', children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <section className="min-h-screen pt-32 pb-24 flex items-center justify-center px-6">
        <p
          className={`text-sm ${
            theme === 'bot'
              ? 'text-green-400 font-mono'
              : theme === 'light'
                ? 'text-slate-600'
                : 'text-slate-300'
          }`}
        >
          Verifying session...
        </p>
      </section>
    );
  }

  if (!user) {
    const safeReturn = sanitizeReturnPath(location.pathname);
    return (
      <Navigate
        to="/login"
        replace
        state={safeReturn ? { from: safeReturn } : undefined}
      />
    );
  }

  const permittedRoles = Array.isArray(allowedRoles) && allowedRoles.length > 0
    ? allowedRoles
    : requiredRole
      ? [requiredRole]
      : null;

  if (permittedRoles && !permittedRoles.includes(user.role)) {
    return <Navigate to={getPortalPathForRole(user.role)} replace />;
  }

  return children;
}
