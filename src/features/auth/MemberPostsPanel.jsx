import React, { useCallback, useEffect, useState } from 'react';
import { FileEdit, ImagePlus, PlusCircle, Send, Trash2 } from 'lucide-react';
import {
  createMemberPost,
  deleteMemberPost,
  fetchMyPosts,
  updateMemberPost,
  uploadSiteMedia,
} from '../../api/cms';
import { getPortalThemeClasses } from './portalStyles';

const TARGET_SECTION_OPTIONS = [
  { value: 'blogs', label: "Soluper's Blogs (Starting Page)" },
  { value: 'studio', label: "Soluper's Studio" },
  { value: 'tracks', label: 'Tracks' },
  { value: 'community', label: 'Community' },
];

export default function MemberPostsPanel({ theme = 'dark', onSessionExpired }) {
  const { cardClass, subCardClass, inputClass, mutedText, primaryBtnClass } =
    getPortalThemeClasses(theme);

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    targetSection: 'blogs',
    summary: '',
    content: '',
    coverImageUrl: '',
  });

  const loadPosts = useCallback(async () => {
    try {
      const res = await fetchMyPosts();
      setPosts(res?.posts || []);
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired();
        return;
      }
      // Graceful fallback when posts endpoint is mocked/not wired
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      title: '',
      targetSection: 'blogs',
      summary: '',
      content: '',
      coverImageUrl: '',
    });
  };

  const handleCoverUpload = async (file) => {
    if (!file) return;
    setUploadingCover(true);
    setError('');
    try {
      const res = await uploadSiteMedia(file);
      if (res?.media?.url) {
        setForm((p) => ({ ...p, coverImageUrl: res.media.url }));
      }
    } catch (err) {
      setError(err?.message || 'Unable to upload cover image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmitPost = async (statusChoice) => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...form,
        status: statusChoice,
      };
      if (editingId) {
        await updateMemberPost(editingId, payload);
        setMessage(
          statusChoice === 'SUBMITTED'
            ? 'Shared content submitted for Superadmin/Admin review.'
            : 'Updated draft saved.',
        );
      } else {
        await createMemberPost(payload);
        setMessage(
          statusChoice === 'SUBMITTED'
            ? 'Submitted blog/content for starting public page review.'
            : 'Saved new public blog draft.',
        );
      }
      resetForm();
      await loadPosts();
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to save blog draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (post) => {
    setError('');
    setMessage('');
    try {
      await deleteMemberPost(post.id);
      if (editingId === post.id) resetForm();
      setMessage(`Deleted "${post.title}".`);
      await loadPosts();
    } catch (err) {
      if (err?.status === 401 && onSessionExpired) {
        await onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to delete post.');
    }
  };

  const startEdit = (post) => {
    setEditingId(post.id);
    setForm({
      title: post.title || '',
      targetSection: post.targetSection || 'blogs',
      summary: post.summary || '',
      content: post.content || '',
      coverImageUrl: post.coverImageUrl || '',
    });
    setMessage('');
    setError('');
  };

  return (
    <div className={`p-6 border space-y-5 ${cardClass}`}>
      <div>
        <div className="flex items-center gap-2">
          <FileEdit className="w-4 h-4 text-amber-500" />
          <h2 className="text-base font-bold uppercase tracking-wider">
            Public Blogs &amp; Starting-Page Content Drafts
          </h2>
        </div>
        <p className={`text-xs mt-1 ${mutedText}`}>
          Draft technical blogs or share updates for Soluper&apos;s Blogs, Studio, Tracks, or Community.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 border border-red-500/30 bg-red-500/10 text-red-400 rounded-xl text-xs"
        >
          {error}
        </div>
      )}
      {message && (
        <div className="p-3 border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 rounded-xl text-xs">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
            Post Title
          </label>
          <input
            type="text"
            aria-label="Blog post title"
            placeholder="e.g. Zero-Downtime Postgres Migrations at Solupers"
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
          />
        </div>

        <div>
          <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
            Starting Public Page Section
          </label>
          <select
            aria-label="Target public section"
            value={form.targetSection}
            onChange={(e) => setForm((p) => ({ ...p, targetSection: e.target.value }))}
            className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
          >
            {TARGET_SECTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
            Short Summary
          </label>
          <input
            type="text"
            aria-label="Blog post summary"
            placeholder="Brief teaser shown in the feed..."
            value={form.summary}
            onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
            className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
          />
        </div>

        <div className="md:col-span-2 flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="flex-1">
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Cover Photo URL (optional)
            </label>
            <input
              type="text"
              placeholder="/api/site/media/... or https://..."
              value={form.coverImageUrl}
              onChange={(e) => setForm((p) => ({ ...p, coverImageUrl: e.target.value }))}
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
            />
          </div>
          <label className="px-3 py-2 text-xs font-bold uppercase border border-amber-500/40 text-amber-500 rounded-xl cursor-pointer inline-flex items-center gap-1.5">
            <ImagePlus className="w-3.5 h-3.5" />
            {uploadingCover ? 'Uploading...' : 'Upload Photo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleCoverUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        <div className="md:col-span-2">
          <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
            Full Article / Shared Content
          </label>
          <textarea
            rows={4}
            aria-label="Blog post content"
            placeholder="Write your article or starting-page dispatch..."
            value={form.content}
            onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
            className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmitPost('DRAFT')}
          className="px-4 py-2 text-xs font-bold uppercase border border-amber-500/40 text-amber-500 rounded-xl hover:bg-amber-500/10 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          {editingId ? 'Save Draft Changes' : 'Save Draft'}
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmitPost('SUBMITTED')}
          className={`px-4 py-2 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50 ${primaryBtnClass}`}
        >
          <Send className="w-3.5 h-3.5" />
          Share for Starting Page
        </button>

        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            className="px-3 py-2 text-xs font-bold uppercase border border-slate-500/40 rounded-xl"
          >
            Cancel Edit
          </button>
        )}
      </div>

      <div className="pt-3 border-t border-slate-500/20 space-y-2.5">
        <h3 className={`text-xs font-bold uppercase tracking-wider ${mutedText}`}>
          My Drafts &amp; Shared Content ({posts.length})
        </h3>
        {loading ? (
          <p className={`text-xs ${mutedText}`}>Loading your drafts...</p>
        ) : posts.length === 0 ? (
          <p className={`text-xs ${mutedText}`}>No blog drafts or shared posts yet.</p>
        ) : (
          <div className="space-y-2.5">
            {posts.map((post) => (
              <div
                key={post.id}
                className={`p-3 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${subCardClass}`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold truncate">{post.title}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-amber-500/30 text-amber-500 rounded-full">
                      {post.status}
                    </span>
                    <span className={`text-[10px] uppercase ${mutedText}`}>
                      #{post.targetSection}
                    </span>
                  </div>
                  <p className={`text-xs mt-1 truncate ${mutedText}`}>{post.summary}</p>
                  {post.reviewNote && (
                    <p className="text-[11px] mt-1 text-amber-500">
                      Review note: {post.reviewNote}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(post)}
                    className="px-2.5 py-1 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg hover:bg-slate-500/10"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(post)}
                    aria-label={`Delete post ${post.title}`}
                    className="px-2.5 py-1 text-[11px] font-bold uppercase border border-red-500/40 text-red-400 rounded-lg hover:bg-red-500/10 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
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
