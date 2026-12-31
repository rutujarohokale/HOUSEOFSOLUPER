import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  createDiscussion,
  createNotificationOrForm,
  deleteDiscussion,
  deleteNotification,
  fetchDiscussions,
  fetchFormAnalytics,
  fetchNotificationsAndSettings,
  markNotificationRead,
  recordFormVisit,
  setFormClosedStatus,
  submitFormResponse,
} from '../../api/discussion';
import { useAuth } from '../../context/authState';
import { getPortalThemeClasses } from './portalStyles';

const FIELD_TYPES = [
  { value: 'short_text', label: 'Short Answer' },
  { value: 'long_text', label: 'Paragraph' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'dropdown', label: 'Dropdown' },
];

const DISCUSSION_CATEGORIES = ['General', 'Engineering', 'Events', 'Ideas', 'Announcements'];

function buildBlankField(index = 1) {
  return {
    id: `q_${Date.now()}_${index}`,
    label: '',
    type: 'short_text',
    required: false,
    optionsText: '',
    googleEntryId: '',
  };
}

export default function DiscussionPage({ theme = 'dark' }) {
  const { user, refreshSession } = useAuth();
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const { cardClass, subCardClass, inputClass, mutedText, primaryBtnClass } =
    getPortalThemeClasses(theme);

  const pageBg =
    theme === 'bot'
      ? 'bg-black text-green-400'
      : theme === 'light'
        ? 'bg-white text-slate-900'
        : 'bg-slate-950 text-white';

  const [activeTab, setActiveTab] = useState('notifications');
  const [notifications, setNotifications] = useState([]);
  const [settings, setSettings] = useState({
    remindersEnabled: true,
    urgentOnly: false,
    reminderLeadHours: 24,
    digestMode: 'realtime',
  });
  const [discussions, setDiscussions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Active web form responder state
  const [openFormId, setOpenFormId] = useState(null);
  const [answersByForm, setAnswersByForm] = useState({});
  const [submittingForm, setSubmittingForm] = useState(false);

  // Superadmin analytics state
  const [analyticsByForm, setAnalyticsByForm] = useState({});
  const [openAnalyticsFormId, setOpenAnalyticsFormId] = useState(null);

  // Superadmin notification & form creator state
  const [showCreator, setShowCreator] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifPriority, setNotifPriority] = useState('INFO');
  const [notifReminderAt, setNotifReminderAt] = useState('');
  const [attachForm, setAttachForm] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [googleFormUrl, setGoogleFormUrl] = useState('');
  const [googleWebhookUrl, setGoogleWebhookUrl] = useState('');
  const [fields, setFields] = useState(() => [buildBlankField(1)]);
  const [creatingNotif, setCreatingNotif] = useState(false);

  // Discussion composer state
  const [discTitle, setDiscTitle] = useState('');
  const [discCategory, setDiscCategory] = useState('General');
  const [discBody, setDiscBody] = useState('');
  const [postingDisc, setPostingDisc] = useState(false);

  const handleAuthOrError = useCallback(
    async (err, fallback) => {
      if (err?.status === 401) {
        await refreshSession(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
        return;
      }
      setError(err?.message || fallback);
    },
    [refreshSession],
  );

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [notifRes, discRes] = await Promise.all([
        fetchNotificationsAndSettings(),
        fetchDiscussions(),
      ]);
      const list = notifRes?.notifications || [];
      setNotifications(list);
      if (notifRes?.settings) setSettings(notifRes.settings);
      setDiscussions(discRes?.messages || []);

      setAnswersByForm((prev) => {
        const next = { ...prev };
        for (const n of list) {
          if (n.form && !next[n.form.id] && n.form.myResponse?.answers) {
            next[n.form.id] = n.form.myResponse.answers;
          }
        }
        return next;
      });
    } catch (err) {
      await handleAuthOrError(err, 'Failed to load notifications and discussions.');
    } finally {
      setLoading(false);
    }
  }, [handleAuthOrError]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeReminders = useMemo(() => {
    if (!settings.remindersEnabled || settings.digestMode === 'muted') return [];
    const leadMs = (settings.reminderLeadHours || 24) * 3600 * 1000;
    const now = Date.now();
    return notifications.filter((n) => {
      if (settings.urgentOnly && n.priority !== 'URGENT') return false;
      if (n.priority === 'URGENT' || n.priority === 'REMINDER') {
        if (!n.reminderAt) return !n.isRead;
        const diff = new Date(n.reminderAt).getTime() - now;
        return diff <= leadMs && diff >= -24 * 3600 * 1000;
      }
      return false;
    });
  }, [notifications, settings]);

  const handleOpenForm = async (notification) => {
    const form = notification.form;
    if (!form) return;
    setOpenFormId((prev) => (prev === form.id ? null : form.id));
    if (!notification.isRead) {
      markNotificationRead(notification.id).catch(() => {});
    }
    recordFormVisit(form.id).catch(() => {});
  };

  const handleAnswerChange = (formId, fieldId, value) => {
    setAnswersByForm((prev) => ({
      ...prev,
      [formId]: {
        ...(prev[formId] || {}),
        [fieldId]: value,
      },
    }));
  };

  const handleCheckboxToggle = (formId, fieldId, option) => {
    setAnswersByForm((prev) => {
      const current = Array.isArray(prev[formId]?.[fieldId]) ? prev[formId][fieldId] : [];
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];
      return {
        ...prev,
        [formId]: {
          ...(prev[formId] || {}),
          [fieldId]: next,
        },
      };
    });
  };

  const handleSubmitForm = async (e, form) => {
    e.preventDefault();
    setSubmittingForm(true);
    setError('');
    setActionMsg('');
    try {
      const res = await submitFormResponse(form.id, answersByForm[form.id] || {});
      const syncMsg = res?.response?.syncedToGoogle
        ? ' (synced with connected Google Form)'
        : '';
      setActionMsg(`Your response for "${form.title}" has been recorded${syncMsg}.`);
      await loadAll();
      if (isSuperAdmin && openAnalyticsFormId === form.id) {
        const analytics = await fetchFormAnalytics(form.id);
        setAnalyticsByForm((prev) => ({ ...prev, [form.id]: analytics }));
      }
    } catch (err) {
      await handleAuthOrError(err, 'Unable to submit form response.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleToggleAnalytics = async (formId) => {
    if (!isSuperAdmin) return;
    if (openAnalyticsFormId === formId) {
      setOpenAnalyticsFormId(null);
      return;
    }
    setError('');
    try {
      const data = await fetchFormAnalytics(formId);
      setAnalyticsByForm((prev) => ({ ...prev, [formId]: data }));
      setOpenAnalyticsFormId(formId);
    } catch (err) {
      await handleAuthOrError(err, 'Failed to load form analytics.');
    }
  };

  const handleDownloadCsv = (analytics) => {
    if (!analytics?.form || !analytics?.responses) return;
    const fFields = analytics.form.fields || [];
    const header = ['Respondent Name', 'Username', 'Role', 'Submitted At', ...fFields.map((f) => f.label)];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = analytics.responses.map((r) => [
      r.user?.displayName || '',
      r.user?.username || '',
      r.user?.role || '',
      new Date(r.submittedAt).toISOString(),
      ...fFields.map((f) => {
        const val = r.answers?.[f.id];
        return Array.isArray(val) ? val.join('; ') : val || '';
      }),
    ]);
    const csv = [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analytics.form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-responses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateNotification = async (e) => {
    e.preventDefault();
    setCreatingNotif(true);
    setError('');
    setActionMsg('');
    try {
      const payload = {
        title: notifTitle,
        message: notifMessage,
        priority: notifPriority,
        reminderAt: notifReminderAt ? new Date(notifReminderAt).toISOString() : null,
        ...(attachForm
          ? {
              form: {
                title: formTitle,
                description: formDescription,
                googleFormActionUrl: googleFormUrl,
                googleWebhookUrl,
                fields: fields.map((f) => ({
                  id: f.id,
                  label: f.label,
                  type: f.type,
                  required: Boolean(f.required),
                  options: ['multiple_choice', 'checkboxes', 'dropdown'].includes(f.type)
                    ? f.optionsText
                        .split(',')
                        .map((o) => o.trim())
                        .filter(Boolean)
                    : [],
                  googleEntryId: f.googleEntryId.trim(),
                })),
              },
            }
          : {}),
      };

      await createNotificationOrForm(payload);
      setNotifTitle('');
      setNotifMessage('');
      setNotifPriority('INFO');
      setNotifReminderAt('');
      setAttachForm(false);
      setFormTitle('');
      setFormDescription('');
      setGoogleFormUrl('');
      setGoogleWebhookUrl('');
      setFields([buildBlankField(1)]);
      setShowCreator(false);
      setActionMsg('Published notification to Members, Admins, and Superadmins.');
      await loadAll();
    } catch (err) {
      await handleAuthOrError(err, 'Failed to publish notification.');
    } finally {
      setCreatingNotif(false);
    }
  };

  const handleCreateDiscussion = async (e) => {
    e.preventDefault();
    setPostingDisc(true);
    setError('');
    setActionMsg('');
    try {
      await createDiscussion({
        title: discTitle,
        category: discCategory,
        body: discBody,
      });
      setDiscTitle('');
      setDiscBody('');
      setActionMsg('Posted to club discussion.');
      await loadAll();
    } catch (err) {
      await handleAuthOrError(err, 'Failed to post discussion message.');
    } finally {
      setPostingDisc(false);
    }
  };

  return (
    <section className={`min-h-screen pt-28 pb-24 px-4 sm:px-6 ${pageBg}`}>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Notifications & Reminders Bar */}
        <div className={`p-4 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardClass}`}>
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider">
                Notification &amp; Reminders Bar
              </div>
              {!settings.remindersEnabled || settings.digestMode === 'muted' ? (
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Reminders muted in your preferences.
                </p>
              ) : activeReminders.length > 0 ? (
                <p className="text-xs mt-0.5 text-amber-400 font-semibold">
                  {activeReminders.length} active reminder{activeReminders.length === 1 ? '' : 's'}:{' '}
                  {activeReminders[0].title}
                  {activeReminders[0].reminderAt
                    ? ` (Due ${new Date(activeReminders[0].reminderAt).toLocaleString()})`
                    : ''}
                </p>
              ) : (
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  No urgent reminders pending ({notifications.filter((n) => !n.isRead).length} unread notifications).
                </p>
              )}
            </div>
          </div>

          <Link
            to="/settings"
            className="px-3 py-1.5 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-xl hover:bg-amber-500/10 inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Settings className="w-3.5 h-3.5" /> Reminder Settings
          </Link>
        </div>

        {/* Header & Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Soluper Discussion &amp; Notifications</h1>
            <p className={`text-xs mt-1 ${mutedText}`}>
              Internal space for Members, Admins, and Superadmins
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border rounded-xl inline-flex items-center gap-1.5 ${
                activeTab === 'notifications'
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : cardClass
              }`}
            >
              <Bell className="w-3.5 h-3.5" /> Notifications &amp; Forms ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('discussions')}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border rounded-xl inline-flex items-center gap-1.5 ${
                activeTab === 'discussions'
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : cardClass
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" /> Discussions ({discussions.length})
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-4 border border-red-500/30 bg-red-500/10 text-red-400 rounded-xl text-xs">
            {error}
          </div>
        )}
        {actionMsg && (
          <div className="p-4 border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 rounded-xl text-xs">
            {actionMsg}
          </div>
        )}

        {loading ? (
          <div className={`p-8 border text-center text-sm ${cardClass}`}>
            Loading workspace...
          </div>
        ) : activeTab === 'notifications' ? (
          <div className="space-y-5">
            {isSuperAdmin && (
              <div className={`p-5 border space-y-4 ${cardClass}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider">
                      Superadmin Notification &amp; Form Studio
                    </h2>
                    <p className={`text-xs mt-0.5 ${mutedText}`}>
                      Create notifications, reminders, and custom web forms (with optional direct Google Form sync).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreator((v) => !v)}
                    className={`px-4 py-2 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${primaryBtnClass}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showCreator ? 'Close Builder' : 'Create Notification / Form'}
                  </button>
                </div>

                {showCreator && (
                  <form onSubmit={handleCreateNotification} className="space-y-4 pt-3 border-t border-slate-500/20">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className={`block text-[11px] uppercase mb-1 ${mutedText}`}>
                          Notification Title
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Sprint Demo Availability Check"
                          value={notifTitle}
                          onChange={(e) => setNotifTitle(e.target.value)}
                          className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] uppercase mb-1 ${mutedText}`}>
                          Priority
                        </label>
                        <select
                          aria-label="Notification priority"
                          value={notifPriority}
                          onChange={(e) => setNotifPriority(e.target.value)}
                          className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                        >
                          <option value="INFO">INFO</option>
                          <option value="REMINDER">REMINDER</option>
                          <option value="URGENT">URGENT</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className={`block text-[11px] uppercase mb-1 ${mutedText}`}>
                          Message
                        </label>
                        <textarea
                          rows={2}
                          required
                          placeholder="Write notification message for members & admins..."
                          value={notifMessage}
                          onChange={(e) => setNotifMessage(e.target.value)}
                          className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] uppercase mb-1 ${mutedText}`}>
                          Reminder Date/Time (Optional)
                        </label>
                        <input
                          type="datetime-local"
                          value={notifReminderAt}
                          onChange={(e) => setNotifReminderAt(e.target.value)}
                          className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                        />
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attachForm}
                        onChange={(e) => setAttachForm(e.target.checked)}
                      />
                      Attach Response Form (Native Web UI + Optional Google Form Link)
                    </label>

                    {attachForm && (
                      <div className={`p-4 border space-y-4 ${subCardClass}`}>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required={attachForm}
                            placeholder="Form Title"
                            value={formTitle}
                            onChange={(e) => setFormTitle(e.target.value)}
                            className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                          />
                          <input
                            type="text"
                            placeholder="Form Description (optional)"
                            value={formDescription}
                            onChange={(e) => setFormDescription(e.target.value)}
                            className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                          />
                          <input
                            type="url"
                            placeholder="Optional Google Form URL (https://docs.google.com/forms/d/e/.../viewform)"
                            value={googleFormUrl}
                            onChange={(e) => setGoogleFormUrl(e.target.value)}
                            className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                          />
                          <input
                            type="url"
                            placeholder="Optional Google Apps Script Webhook URL (https://script.google.com/...)"
                            value={googleWebhookUrl}
                            onChange={(e) => setGoogleWebhookUrl(e.target.value)}
                            className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                          />
                        </div>

                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider">
                              Questions ({fields.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => setFields((prev) => [...prev, buildBlankField(prev.length + 1)])}
                              className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> Add Question
                            </button>
                          </div>

                          {fields.map((field, idx) => (
                            <div key={field.id} className={`p-3 border space-y-2 ${cardClass}`}>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input
                                  type="text"
                                  required={attachForm}
                                  placeholder={`Question ${idx + 1}`}
                                  value={field.label}
                                  onChange={(e) =>
                                    setFields((prev) =>
                                      prev.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f)),
                                    )
                                  }
                                  className={`sm:col-span-2 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                                />
                                <select
                                  aria-label={`Question ${idx + 1} type`}
                                  value={field.type}
                                  onChange={(e) =>
                                    setFields((prev) =>
                                      prev.map((f, i) => (i === idx ? { ...f, type: e.target.value } : f)),
                                    )
                                  }
                                  className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                                >
                                  {FIELD_TYPES.map((ft) => (
                                    <option key={ft.value} value={ft.value}>
                                      {ft.label}
                                    </option>
                                  ))}
                                </select>
                                <div className="flex items-center justify-between gap-2">
                                  <label className="text-[11px] flex items-center gap-1">
                                    <input
                                      type="checkbox"
                                      checked={field.required}
                                      onChange={(e) =>
                                        setFields((prev) =>
                                          prev.map((f, i) =>
                                            i === idx ? { ...f, required: e.target.checked } : f,
                                          ),
                                        )
                                      }
                                    />
                                    Required
                                  </label>
                                  {fields.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFields((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="p-1 text-red-400 hover:bg-red-500/10 rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {['multiple_choice', 'checkboxes', 'dropdown'].includes(field.type) && (
                                  <input
                                    type="text"
                                    placeholder="Comma-separated options (e.g. Yes, No, Maybe)"
                                    value={field.optionsText}
                                    onChange={(e) =>
                                      setFields((prev) =>
                                        prev.map((f, i) =>
                                          i === idx ? { ...f, optionsText: e.target.value } : f,
                                        ),
                                      )
                                    }
                                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                                  />
                                )}
                                <input
                                  type="text"
                                  placeholder="Optional Google entry ID (e.g. entry.123456789)"
                                  value={field.googleEntryId}
                                  onChange={(e) =>
                                    setFields((prev) =>
                                      prev.map((f, i) =>
                                        i === idx ? { ...f, googleEntryId: e.target.value } : f,
                                      ),
                                    )
                                  }
                                  className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={creatingNotif}
                      className={`px-5 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50 ${primaryBtnClass}`}
                    >
                      {creatingNotif ? 'Publishing...' : 'Publish Notification'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {notifications.length === 0 ? (
              <div className={`p-8 border text-center text-xs ${cardClass} ${mutedText}`}>
                No notifications published yet.
              </div>
            ) : (
              <div className="space-y-4">
                {notifications.map((notif) => {
                  const form = notif.form;
                  const isFormOpen = form && openFormId === form.id;
                  const analytics = form && analyticsByForm[form.id];
                  const isAnalyticsOpen = form && openAnalyticsFormId === form.id;

                  return (
                    <div key={notif.id} className={`p-5 border space-y-3 ${cardClass}`}>
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-amber-500/40 text-amber-500 rounded-full">
                              {notif.priority}
                            </span>
                            {!notif.isRead && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-amber-600 text-white rounded-full">
                                New
                              </span>
                            )}
                            {notif.reminderAt && (
                              <span className={`text-[11px] ${mutedText}`}>
                                Reminder: {new Date(notif.reminderAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-bold mt-1">{notif.title}</h3>
                          <p className={`text-xs mt-1 whitespace-pre-line ${mutedText}`}>
                            {notif.message}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                          {!notif.isRead && (
                            <button
                              type="button"
                              onClick={() => markNotificationRead(notif.id).then(loadAll)}
                              className="px-2.5 py-1 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg hover:bg-slate-500/10"
                            >
                              Mark Read
                            </button>
                          )}
                          {form && (
                            <button
                              type="button"
                              onClick={() => handleOpenForm(notif)}
                              className={`px-3 py-1.5 text-[11px] font-bold uppercase inline-flex items-center gap-1.5 ${primaryBtnClass}`}
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              {form.myResponse ? 'Update Response' : 'Fill Web Form'}
                            </button>
                          )}
                          {isSuperAdmin && form && (
                            <button
                              type="button"
                              onClick={() => handleToggleAnalytics(form.id)}
                              className="px-3 py-1.5 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
                            >
                              <BarChart3 className="w-3.5 h-3.5" /> Visitors &amp; Replies
                            </button>
                          )}
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => deleteNotification(notif.id).then(loadAll)}
                              aria-label={`Archive ${notif.title}`}
                              className="p-1.5 text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {form?.myResponse && (
                        <div className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Response submitted on{' '}
                          {new Date(form.myResponse.submittedAt).toLocaleString()}
                        </div>
                      )}

                      {/* Native Soluper Web Form Interface (NO Google Forms UI exposed) */}
                      {isFormOpen && (
                        <form
                          onSubmit={(e) => handleSubmitForm(e, form)}
                          className={`p-4 border space-y-4 ${subCardClass}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-bold">{form.title}</h4>
                              {form.description && (
                                <p className={`text-xs mt-0.5 ${mutedText}`}>{form.description}</p>
                              )}
                            </div>
                            {form.isClosed && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-red-500/40 text-red-400 rounded-full inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" /> Closed
                              </span>
                            )}
                          </div>

                          {(form.fields || []).map((field) => {
                            const val = answersByForm[form.id]?.[field.id];
                            return (
                              <div key={field.id} className="space-y-1.5">
                                <label className="block text-xs font-semibold">
                                  {field.label}
                                  {field.required && <span className="text-red-400 ml-1">*</span>}
                                </label>

                                {field.type === 'short_text' && (
                                  <input
                                    type="text"
                                    aria-label={field.label}
                                    required={field.required}
                                    disabled={form.isClosed}
                                    value={val || ''}
                                    onChange={(e) =>
                                      handleAnswerChange(form.id, field.id, e.target.value)
                                    }
                                    className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                                  />
                                )}

                                {field.type === 'long_text' && (
                                  <textarea
                                    rows={3}
                                    aria-label={field.label}
                                    required={field.required}
                                    disabled={form.isClosed}
                                    value={val || ''}
                                    onChange={(e) =>
                                      handleAnswerChange(form.id, field.id, e.target.value)
                                    }
                                    className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                                  />
                                )}

                                {field.type === 'dropdown' && (
                                  <select
                                    aria-label={field.label}
                                    required={field.required}
                                    disabled={form.isClosed}
                                    value={val || ''}
                                    onChange={(e) =>
                                      handleAnswerChange(form.id, field.id, e.target.value)
                                    }
                                    className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                                  >
                                    <option value="">Select an option...</option>
                                    {(field.options || []).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {field.type === 'multiple_choice' && (
                                  <div className="space-y-1">
                                    {(field.options || []).map((opt) => (
                                      <label key={opt} className="flex items-center gap-2 text-xs">
                                        <input
                                          type="radio"
                                          name={`${form.id}-${field.id}`}
                                          disabled={form.isClosed}
                                          checked={val === opt}
                                          onChange={() =>
                                            handleAnswerChange(form.id, field.id, opt)
                                          }
                                        />
                                        <span>{opt}</span>
                                      </label>
                                    ))}
                                  </div>
                                )}

                                {field.type === 'checkboxes' && (
                                  <div className="space-y-1">
                                    {(field.options || []).map((opt) => (
                                      <label key={opt} className="flex items-center gap-2 text-xs">
                                        <input
                                          type="checkbox"
                                          disabled={form.isClosed}
                                          checked={Array.isArray(val) && val.includes(opt)}
                                          onChange={() =>
                                            handleCheckboxToggle(form.id, field.id, opt)
                                          }
                                        />
                                        <span>{opt}</span>
                                      </label>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {!form.isClosed && (
                            <button
                              type="submit"
                              disabled={submittingForm}
                              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${primaryBtnClass}`}
                            >
                              <Send className="w-3.5 h-3.5" />
                              {submittingForm ? 'Submitting...' : 'Submit Response'}
                            </button>
                          )}
                        </form>
                      )}

                      {/* SUPERADMIN ONLY: Visitors & Exact Replies Inspector */}
                      {isSuperAdmin && isAnalyticsOpen && analytics && (
                        <div className={`p-4 border space-y-4 ${subCardClass}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold uppercase tracking-wider">
                              Visitors ({analytics.visits.length}) · Responses ({analytics.responses.length})
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setFormClosedStatus(form.id, !analytics.form.isClosed)
                                    .then(() => handleToggleAnalytics(form.id))
                                    .then(loadAll)
                                }
                                className="px-2.5 py-1 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg"
                              >
                                {analytics.form.isClosed ? 'Reopen Form' : 'Close Form'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadCsv(analytics)}
                                className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" /> Export CSV
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className={`text-[11px] font-bold uppercase ${mutedText}`}>
                              Visited By
                            </div>
                            {analytics.visits.map((v) => (
                              <div key={v.id} className="text-xs flex flex-wrap items-center justify-between gap-2 border-b border-current/10 pb-1">
                                <span>
                                  <Eye className="w-3 h-3 inline mr-1 text-amber-500" />
                                  {v.user?.displayName} (@{v.user?.username} · {v.user?.role})
                                </span>
                                <span className={v.hasReplied ? 'text-emerald-400 font-semibold' : mutedText}>
                                  {v.hasReplied ? 'Replied' : 'Visited only'} · {v.visitCount}x ·{' '}
                                  {new Date(v.lastVisitedAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="space-y-2">
                            <div className={`text-[11px] font-bold uppercase ${mutedText}`}>
                              Submitted Replies
                            </div>
                            {analytics.responses.map((r) => (
                              <div key={r.id} className={`p-3 border space-y-1 ${cardClass}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                                  <span>
                                    {r.user?.displayName} (@{r.user?.username} · {r.user?.role})
                                  </span>
                                  <span className={`text-[11px] font-normal ${mutedText}`}>
                                    {new Date(r.submittedAt).toLocaleString()}
                                    {r.syncedToGoogle ? ' · Synced to Google Form' : ''}
                                  </span>
                                </div>
                                {(analytics.form.fields || []).map((f) => {
                                  const ans = r.answers?.[f.id];
                                  return (
                                    <div key={f.id} className="text-xs">
                                      <span className={mutedText}>{f.label}: </span>
                                      <span>{Array.isArray(ans) ? ans.join(', ') : ans || '—'}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <form onSubmit={handleCreateDiscussion} className={`p-5 border space-y-3 ${cardClass}`}>
              <h2 className="text-sm font-bold uppercase tracking-wider">Start a Discussion</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Topic title"
                  value={discTitle}
                  onChange={(e) => setDiscTitle(e.target.value)}
                  className={`sm:col-span-2 px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                />
                <select
                  aria-label="Discussion category"
                  value={discCategory}
                  onChange={(e) => setDiscCategory(e.target.value)}
                  className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                >
                  {DISCUSSION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                required
                placeholder="Share notes, questions, or updates with club members, admins, and superadmins..."
                value={discBody}
                onChange={(e) => setDiscBody(e.target.value)}
                className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              />
              <button
                type="submit"
                disabled={postingDisc}
                className={`px-5 py-2 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${primaryBtnClass}`}
              >
                <Send className="w-3.5 h-3.5" />
                {postingDisc ? 'Posting...' : 'Post Discussion'}
              </button>
            </form>

            {discussions.length === 0 ? (
              <div className={`p-8 border text-center text-xs ${cardClass} ${mutedText}`}>
                No discussion threads yet.
              </div>
            ) : (
              <div className="space-y-3">
                {discussions.map((msg) => (
                  <div key={msg.id} className={`p-4 border space-y-2 ${cardClass}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-amber-500/40 text-amber-500 rounded-full">
                            {msg.category}
                          </span>
                          <span className={`text-[11px] ${mutedText}`}>
                            {msg.author?.displayName} (@{msg.author?.username} · {msg.author?.role}) ·{' '}
                            {new Date(msg.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold mt-1">{msg.title}</h3>
                      </div>
                      {(isSuperAdmin || msg.author?.id === user?.id) && (
                        <button
                          type="button"
                          onClick={() => deleteDiscussion(msg.id).then(loadAll)}
                          aria-label={`Delete discussion ${msg.title}`}
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className={`text-xs whitespace-pre-line ${mutedText}`}>{msg.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
