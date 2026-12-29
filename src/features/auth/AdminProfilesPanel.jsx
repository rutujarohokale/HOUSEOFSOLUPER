import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Save, Users } from 'lucide-react';
import { fetchAdminProfiles, updateAdminProfile } from '../../api/team';
import { useTeam } from '../../context/teamState';

const ROLE_GROUP_OPTIONS = ['', 'Chief Lead', 'Lead', 'Jr.'];
const STATUS_OPTIONS = ['Active', 'Past'];

export default function AdminProfilesPanel({
  users = [],
  theme = 'dark',
  onSessionExpired,
  onSuccess,
  onError,
}) {
  const { refreshTeam } = useTeam();
  const [profiles, setProfiles] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const loadProfiles = useCallback(async () => {
    try {
      const data = await fetchAdminProfiles();
      const list = data?.profiles || [];
      setProfiles(list);
      setDrafts(
        Object.fromEntries(
          list.map((p) => [
            p.id,
            {
              userId: p.userId || '',
              role: p.role || '',
              roleGroup: p.roleGroup || '',
              category: p.category || '',
              status: p.status || 'Active',
              featured: Boolean(p.featured),
            },
          ]),
        ),
      );
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      if (onError) onError(err?.message || 'Failed to load team profiles.');
    } finally {
      setLoading(false);
    }
  }, [onError, onSessionExpired]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const updateDraft = (profileId, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [profileId]: {
        ...prev[profileId],
        [field]: value,
      },
    }));
  };

  const handleSave = async (profile) => {
    const draft = drafts[profile.id];
    if (!draft) return;
    setSavingId(profile.id);
    if (onError) onError('');
    if (onSuccess) onSuccess('');

    try {
      await updateAdminProfile(profile.id, {
        userId: draft.userId ? draft.userId : null,
        role: draft.role.trim(),
        roleGroup: draft.roleGroup ? draft.roleGroup : null,
        category: draft.category.trim(),
        status: draft.status,
        featured: Boolean(draft.featured),
      });
      await loadProfiles();
      await refreshTeam();
      if (onSuccess) {
        onSuccess(`Updated profile #${profile.id} (${profile.name}).`);
      }
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      if (onError) onError(err?.message || 'Unable to update team profile.');
    } finally {
      setSavingId(null);
    }
  };

  const cardClass =
    theme === 'bot'
      ? 'bg-black/90 border-green-900 rounded-none text-green-400 font-mono'
      : theme === 'light'
        ? 'bg-white/95 border-slate-200 rounded-2xl text-slate-900 shadow-lg'
        : 'bg-slate-900/90 border-slate-800 rounded-2xl text-white shadow-xl';

  const inputClass =
    theme === 'bot'
      ? 'border-green-800 bg-black text-green-400 rounded-none focus:border-green-500 font-mono'
      : theme === 'light'
        ? 'border-slate-200 bg-white text-slate-900 rounded-xl focus:border-amber-500'
        : 'border-slate-700 bg-slate-950 text-white rounded-xl focus:border-amber-500';

  const rowClass =
    theme === 'bot'
      ? 'border-green-900 bg-green-950/15'
      : theme === 'light'
        ? 'border-slate-200 bg-slate-50 rounded-xl'
        : 'border-slate-800 bg-slate-950/50 rounded-xl';

  const mutedText = theme === 'bot' ? 'text-green-700' : 'text-slate-400';

  const filtered = profiles.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.role.toLowerCase().includes(q) ||
      String(p.id) === q ||
      (p.linkedUser?.username || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className={`p-6 border space-y-4 ${cardClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-amber-500" />
          <h2 className="text-sm font-bold uppercase tracking-wider">
            Team Profiles &amp; Account Linking
          </h2>
        </div>

        <input
          type="text"
          aria-label="Filter team profiles"
          placeholder="Search profile name, id, role..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`px-3 py-1.5 text-xs border focus:outline-none sm:w-64 ${inputClass}`}
        />
      </div>

      {loading ? (
        <p className={`text-xs ${mutedText}`}>Loading team profiles...</p>
      ) : filtered.length === 0 ? (
        <p className={`text-xs ${mutedText}`}>No team profiles match your filter.</p>
      ) : (
        <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
          {filtered.map((profile) => {
            const draft = drafts[profile.id] || {};
            return (
              <div key={profile.id} className={`p-4 border space-y-3 ${rowClass}`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      #{profile.id} · {profile.name}
                    </div>
                    <div className={`text-[11px] ${mutedText}`}>
                      {profile.linkedUser
                        ? `Linked to @${profile.linkedUser.username} (${profile.linkedUser.displayName})`
                        : 'Not linked to any account'}
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label={`Featured for ${profile.name}`}
                      checked={Boolean(draft.featured)}
                      onChange={(e) => updateDraft(profile.id, 'featured', e.target.checked)}
                    />
                    <span>Featured</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  <div>
                    <label className={`block text-[10px] uppercase tracking-wider mb-1 ${mutedText}`}>
                      <Users className="w-3 h-3 inline mr-1" />
                      Linked Account
                    </label>
                    <select
                      aria-label={`Linked account for ${profile.name}`}
                      value={draft.userId || ''}
                      onChange={(e) => updateDraft(profile.id, 'userId', e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    >
                      <option value="">Unlinked</option>
                      {users.map((account) => (
                        <option key={account.id} value={account.id}>
                          @{account.username} ({account.displayName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] uppercase tracking-wider mb-1 ${mutedText}`}>
                      Role
                    </label>
                    <input
                      type="text"
                      aria-label={`Role for ${profile.name}`}
                      value={draft.role || ''}
                      onChange={(e) => updateDraft(profile.id, 'role', e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[10px] uppercase tracking-wider mb-1 ${mutedText}`}>
                      Role Group
                    </label>
                    <select
                      aria-label={`Role group for ${profile.name}`}
                      value={draft.roleGroup || ''}
                      onChange={(e) => updateDraft(profile.id, 'roleGroup', e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    >
                      {ROLE_GROUP_OPTIONS.map((grp) => (
                        <option key={grp || 'none'} value={grp}>
                          {grp || 'None'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] uppercase tracking-wider mb-1 ${mutedText}`}>
                      Category
                    </label>
                    <input
                      type="text"
                      aria-label={`Category for ${profile.name}`}
                      value={draft.category || ''}
                      onChange={(e) => updateDraft(profile.id, 'category', e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[10px] uppercase tracking-wider mb-1 ${mutedText}`}>
                      Status
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label={`Status for ${profile.name}`}
                        value={draft.status || 'Active'}
                        onChange={(e) => updateDraft(profile.id, 'status', e.target.value)}
                        className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={savingId === profile.id}
                        onClick={() => handleSave(profile)}
                        className="px-3 py-1.5 text-xs font-bold uppercase bg-amber-600 hover:bg-amber-500 text-white rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
