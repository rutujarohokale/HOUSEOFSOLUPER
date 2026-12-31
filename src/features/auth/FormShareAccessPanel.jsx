import React, { useState } from 'react';
import { Crown, Share2, Trash2, UserPlus } from 'lucide-react';
import {
  revokeFormCollaborator,
  upsertFormCollaborator,
} from '../../api/discussion';

export default function FormShareAccessPanel({
  formId,
  accessState,
  cardClass,
  subCardClass,
  inputClass,
  mutedText,
  primaryBtnClass,
  onUpdated,
  onError,
  onSuccess,
}) {
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState('VIEWER');
  const [saving, setSaving] = useState(false);

  const collaborators = accessState?.collaborators || [];
  const availableUsers = accessState?.availableUsers || [];
  const owner = accessState?.owner;

  const handleGrant = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setSaving(true);
    if (onError) onError('');
    if (onSuccess) onSuccess('');
    try {
      const res = await upsertFormCollaborator(formId, selectedUserId, selectedRole);
      setSelectedUserId('');
      if (onUpdated) await onUpdated();
      if (onSuccess) {
        onSuccess(
          `Shared ${res.collaborator.accessRole} access with @${res.collaborator.user?.username || 'user'}.`,
        );
      }
    } catch (err) {
      if (onError) onError(err?.message || 'Unable to share form access.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleSwitch = async (collab, nextRole) => {
    setSaving(true);
    if (onError) onError('');
    try {
      await upsertFormCollaborator(formId, collab.userId, nextRole);
      if (onUpdated) await onUpdated();
      if (onSuccess) {
        onSuccess(`Updated @${collab.user?.username || 'user'} access to ${nextRole}.`);
      }
    } catch (err) {
      if (onError) onError(err?.message || 'Unable to update collaborator role.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (collab) => {
    setSaving(true);
    if (onError) onError('');
    try {
      await revokeFormCollaborator(formId, collab.userId);
      if (onUpdated) await onUpdated();
      if (onSuccess) {
        onSuccess(`Removed access for @${collab.user?.username || 'user'}.`);
      }
    } catch (err) {
      if (onError) onError(err?.message || 'Unable to remove collaborator.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`p-4 border space-y-4 ${subCardClass}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-amber-500" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Form Ownership &amp; Access Sharing
          </h4>
        </div>
        {owner && (
          <span className="text-[11px] font-semibold inline-flex items-center gap-1 text-amber-500">
            <Crown className="w-3.5 h-3.5" /> Owner: {owner.displayName} (@{owner.username})
          </span>
        )}
      </div>

      <form onSubmit={handleGrant} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <select
          aria-label="Select user to share form access"
          value={selectedUserId}
          onChange={(e) => setSelectedUserId(e.target.value)}
          className={`sm:col-span-2 px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        >
          <option value="">Choose a user from directory...</option>
          {availableUsers.map((u) => (
            <option key={u.id} value={u.id}>
              {u.displayName} (@{u.username} · {u.role})
            </option>
          ))}
        </select>

        <select
          aria-label="Select collaborator permission"
          value={selectedRole}
          onChange={(e) => setSelectedRole(e.target.value)}
          className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        >
          <option value="VIEWER">Viewer (View Visitors, Replies &amp; Sheet)</option>
          <option value="EDITOR">Editor (Edit Form, View Replies &amp; Sheet)</option>
        </select>

        <button
          type="submit"
          disabled={saving || !selectedUserId}
          className={`px-3 py-2 text-xs font-bold uppercase inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${primaryBtnClass}`}
        >
          <UserPlus className="w-3.5 h-3.5" /> Grant Access
        </button>
      </form>

      <div className="space-y-2">
        <div className={`text-[11px] font-bold uppercase ${mutedText}`}>
          Shared With ({collaborators.length})
        </div>
        {collaborators.length === 0 ? (
          <p className={`text-xs ${mutedText}`}>
            Only you (Owner) can inspect responses or edit this form right now.
          </p>
        ) : (
          <div className="space-y-1.5">
            {collaborators.map((collab) => (
              <div
                key={collab.id || collab.userId}
                className={`p-2.5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${cardClass}`}
              >
                <div className="text-xs">
                  <span className="font-semibold">{collab.user?.displayName}</span>{' '}
                  <span className={mutedText}>
                    (@{collab.user?.username} · {collab.user?.role})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Access role for ${collab.user?.username}`}
                    disabled={saving}
                    value={collab.accessRole}
                    onChange={(e) => handleRoleSwitch(collab, e.target.value)}
                    className={`px-2 py-1 text-[11px] border focus:outline-none ${inputClass}`}
                  >
                    <option value="VIEWER">VIEWER</option>
                    <option value="EDITOR">EDITOR</option>
                  </select>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleRevoke(collab)}
                    aria-label={`Revoke access for ${collab.user?.username}`}
                    className="p-1.5 text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
