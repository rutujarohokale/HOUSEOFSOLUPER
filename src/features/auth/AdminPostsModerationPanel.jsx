import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Trash2, XCircle } from 'lucide-react';
import {
  deleteAdminPost,
  fetchAdminPosts,
  moderateAdminPost,
} from '../../api/cms';
import { useSiteContent } from '../../context/siteContentState';
import { getPortalThemeClasses } from './portalStyles';

export default function AdminPostsModerationPanel({
  theme = 'dark',
  onSessionExpired,
  onSuccess,
  onError,
  onChanged,
}) {
  const cms = useSiteContent();
  const { cardClass, subCardClass, inputClass, mutedText } = getPortalThemeClasses(theme);
  const [posts, setPosts] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);

  const loadPosts = useCallback(async () => {
    try {
      const res = await fetchAdminPosts();
      const list = res?.posts || [];
      setPosts(list);
      setNotes(Object.fromEntries(list.map((p) => [p.id, p.reviewNote || ''])));
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      // Keep quiet when optional endpoint is absent in lightweight mocks
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const handleModerate = async (post, status) => {
    if (onError) onError('');
    if (onSuccess) onSuccess('');
    try {
      await moderateAdminPost(post.id, {
        status,
        reviewNote: notes[post.id] ?? '',
      });
      await loadPosts();
      if (cms?.refreshPublicPosts) await cms.refreshPublicPosts();
      if (onChanged) await onChanged();
      if (onSuccess) onSuccess(`Updated "${post.title}" to ${status}.`);
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      if (onError) onError(err?.message || 'Unable to update post status.');
    }
  };

  const handleSoftDelete = async (post) => {
    if (onError) onError('');
    if (onSuccess) onSuccess('');
    try {
      await deleteAdminPost(post.id);
      await loadPosts();
      if (cms?.refreshPublicPosts) await cms.refreshPublicPosts();
      if (onChanged) await onChanged();
      if (onSuccess) onSuccess(`Moved "${post.title}" to deleted records.`);
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      if (onError) onError(err?.message || 'Unable to delete post.');
    }
  };

  return (
    <div className={`p-6 border space-y-4 ${cardClass}`}>
      <div className="flex items-center gap-2">
        <FileText className="w-4 h-4 text-amber-500" />
        <h2 className="text-sm font-bold uppercase tracking-wider">
          Member Blogs &amp; Starting-Page Submissions ({posts.length})
        </h2>
      </div>

      {loading ? (
        <p className={`text-xs ${mutedText}`}>Loading submissions...</p>
      ) : posts.length === 0 ? (
        <p className={`text-xs ${mutedText}`}>No active member blogs or drafts queued.</p>
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {posts.map((post) => (
            <div key={post.id} className={`p-3.5 border space-y-2.5 ${subCardClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{post.title}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-amber-500/40 text-amber-500 rounded-full">
                      {post.status}
                    </span>
                    <span className={`text-[10px] uppercase ${mutedText}`}>
                      /{post.targetSection} · by @{post.author?.username || 'member'}
                    </span>
                  </div>
                  <p className={`text-xs mt-1 ${mutedText}`}>{post.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleModerate(post, 'PUBLISHED')}
                    className="px-2.5 py-1 text-[11px] font-bold uppercase border border-emerald-500/40 text-emerald-400 rounded-lg hover:bg-emerald-500/10 inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModerate(post, 'REJECTED')}
                    className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg hover:bg-amber-500/10 inline-flex items-center gap-1"
                  >
                    <XCircle className="w-3 h-3" /> Return
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSoftDelete(post)}
                    className="px-2.5 py-1 text-[11px] font-bold uppercase border border-red-500/40 text-red-400 rounded-lg hover:bg-red-500/10 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>

              <input
                type="text"
                placeholder="Optional review note for author..."
                value={notes[post.id] ?? ''}
                onChange={(e) => setNotes((p) => ({ ...p, [post.id]: e.target.value }))}
                className={`w-full px-3 py-1.5 text-xs border focus:outline-none ${inputClass}`}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
