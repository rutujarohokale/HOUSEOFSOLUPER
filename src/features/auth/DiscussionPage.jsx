import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Settings,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  createDiscussion,
  createNotificationOrForm,
  deleteDiscussion,
  deleteNotification,
  fetchDiscussions,
  fetchFormAccess,
  fetchFormAnalytics,
  fetchNotificationsAndSettings,
  markNotificationRead,
  recordFormVisit,
  submitFormResponse,
  updateClubForm,
} from '../../api/discussion';
import { useAuth } from '../../context/authState';
import FormAnalyticsSheetPanel from './FormAnalyticsSheetPanel';
import FormBuilderFields from './FormBuilderFields';
import {
  buildBlankField,
  mapFormToBuilderState,
  serializeBuilderFields,
} from './formBuilderHelpers';
import FormShareAccessPanel from './FormShareAccessPanel';
import { getPortalThemeClasses } from './portalStyles';

const DISCUSSION_CATEGORIES = ['General', 'Engineering', 'Events', 'Ideas', 'Announcements'];

function buildInitialCreatorForm() {
  return {
    title: '',
    description: '',
    googleFormUrl: '',
    googleWebhookUrl: '',
    fields: [buildBlankField(1)],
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

  // Active native web form responder state
  const [openFormId, setOpenFormId] = useState(null);
  const [answersByForm, setAnswersByForm] = useState({});
  const [submittingForm, setSubmittingForm] = useState(false);

  // Analytics & Excel Split-Sheet (Owner, Editor, Viewer)
  const [analyticsByForm, setAnalyticsByForm] = useState({});
  const [openAnalyticsFormId, setOpenAnalyticsFormId] = useState(null);

  // Owner Access Sharing (Owner ONLY)
  const [accessByForm, setAccessByForm] = useState({});
  const [openShareFormId, setOpenShareFormId] = useState(null);

  // Form Editor (Owner & Editor)
  const [editingFormId, setEditingFormId] = useState(null);
  const [editFormState, setEditFormState] = useState(() => buildInitialCreatorForm());
  const [savingFormEdit, setSavingFormEdit] = useState(false);

  // Superadmin notification & form creator state
  const [showCreator, setShowCreator] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifPriority, setNotifPriority] = useState('INFO');
  const [notifReminderAt, setNotifReminderAt] = useState('');
  const [attachForm, setAttachForm] = useState(false);
  const [creatorFormState, setCreatorFormState] = useState(() => buildInitialCreatorForm());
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
      setActionMsg(`Your response for "${form.title}" has been saved${syncMsg}.`);
      await loadAll();
      if (openAnalyticsFormId === form.id) {
        const analytics = await fetchFormAnalytics(form.id);
        setAnalyticsByForm((prev) => ({ ...prev, [form.id]: analytics }));
      }
    } catch (err) {
      await handleAuthOrError(err, 'Unable to submit form response.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const reloadAnalyticsForForm = async (formId) => {
    const data = await fetchFormAnalytics(formId);
    setAnalyticsByForm((prev) => ({ ...prev, [formId]: data }));
    await loadAll();
  };

  const handleToggleAnalytics = async (formId) => {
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
      await handleAuthOrError(err, 'Failed to load form visitors and replies.');
    }
  };

  const reloadAccessForForm = async (formId) => {
    const data = await fetchFormAccess(formId);
    setAccessByForm((prev) => ({ ...prev, [formId]: data }));
  };

  const handleToggleShare = async (formId) => {
    if (openShareFormId === formId) {
      setOpenShareFormId(null);
      return;
    }
    setError('');
    try {
      await reloadAccessForForm(formId);
      setOpenShareFormId(formId);
    } catch (err) {
      await handleAuthOrError(err, 'Failed to load collaborator access.');
    }
  };

  const handleStartEditForm = (form) => {
    if (editingFormId === form.id) {
      setEditingFormId(null);
      return;
    }
    setEditFormState(mapFormToBuilderState(form));
    setEditingFormId(form.id);
  };

  const handleSaveFormEdit = async (e, formId) => {
    e.preventDefault();
    setSavingFormEdit(true);
    setError('');
    setActionMsg('');
    try {
      await updateClubForm(formId, {
        title: editFormState.title,
        description: editFormState.description,
        googleFormActionUrl: editFormState.googleFormUrl,
        googleWebhookUrl: editFormState.googleWebhookUrl,
        fields: serializeBuilderFields(editFormState.fields),
      });
      setEditingFormId(null);
      setActionMsg('Form updated and linked Excel spreadsheet synced.');
      await loadAll();
      if (openAnalyticsFormId === formId) {
        await reloadAnalyticsForForm(formId);
      }
    } catch (err) {
      await handleAuthOrError(err, 'Failed to update form.');
    } finally {
      setSavingFormEdit(false);
    }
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
                title: creatorFormState.title,
                description: creatorFormState.description,
                googleFormActionUrl: creatorFormState.googleFormUrl,
                googleWebhookUrl: creatorFormState.googleWebhookUrl,
                fields: serializeBuilderFields(creatorFormState.fields),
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
      setCreatorFormState(buildInitialCreatorForm());
      setShowCreator(false);
      setActionMsg(
        attachForm
          ? 'Published notification & created linked backend Excel sheet for your form.'
          : 'Published notification to Members, Admins, and Superadmins.',
      );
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
                      Form creators become the Owner with Editor/Viewer sharing and an automatic Excel (.xlsx) response sheet.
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
                        <div className="flex items-center justify-between mb-1">
                          <label className={`block text-[11px] uppercase ${mutedText}`}>
                            Reminder Date/Time (Optional)
                          </label>
                          {notifReminderAt && (
                            <button
                              type="button"
                              onClick={() => setNotifReminderAt('')}
                              className="text-[10px] font-bold uppercase text-amber-500 hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <input
                          type="datetime-local"
                          value={notifReminderAt}
                          onChange={(e) => setNotifReminderAt(e.target.value)}
                          className={`w-full px-3 py-2 text-xs border focus:outline-none ${
                            theme === 'light' ? '' : '[color-scheme:dark]'
                          } ${inputClass}`}
                        />
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attachForm}
                        onChange={(e) => setAttachForm(e.target.checked)}
                      />
                      Attach Response Form (Auto-creates Backend Excel Sheet + Optional Google Form Link)
                    </label>

                    {attachForm && (
                      <FormBuilderFields
                        state={creatorFormState}
                        onChange={setCreatorFormState}
                        cardClass={cardClass}
                        subCardClass={subCardClass}
                        inputClass={inputClass}
                        required={attachForm}
                      />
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
                  const myAccess =
                    form?.myAccessRole ??
                    (form && isSuperAdmin && (!form.createdByUserId || form.createdByUserId === user?.id)
                      ? 'OWNER'
                      : null);
                  const canViewAnalytics =
                    Boolean(form?.canViewAnalytics) ||
                    myAccess === 'OWNER' ||
                    myAccess === 'EDITOR' ||
                    myAccess === 'VIEWER';
                  const canEditForm =
                    Boolean(form?.canEditForm) || myAccess === 'OWNER' || myAccess === 'EDITOR';
                  const canManageAccess = Boolean(form?.canManageAccess) || myAccess === 'OWNER';
                  const isNotificationOwner =
                    isSuperAdmin && (!notif.createdByUserId || notif.createdByUserId === user?.id);

                  const isFormOpen = form && openFormId === form.id;
                  const analytics = form && analyticsByForm[form.id];
                  const isAnalyticsOpen = form && openAnalyticsFormId === form.id;
                  const isShareOpen = form && openShareFormId === form.id;
                  const isEditingThisForm = form && editingFormId === form.id;

                  return (
                    <div key={notif.id} className={`p-5 border space-y-3 ${cardClass}`}>
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-amber-500/40 text-amber-500 rounded-full">
                              {notif.priority}
                            </span>
                            {myAccess && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 border border-emerald-500/40 text-emerald-400 rounded-full">
                                {myAccess}
                              </span>
                            )}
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
                          {form?.createdBy && (
                            <p className={`text-[11px] mt-1 ${mutedText}`}>
                              Form Owner: {form.createdBy.displayName} (@{form.createdBy.username})
                            </p>
                          )}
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
                          {form && canEditForm && (
                            <button
                              type="button"
                              onClick={() => handleStartEditForm(form)}
                              className="px-3 py-1.5 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg hover:bg-slate-500/10 inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit Form
                            </button>
                          )}
                          {form && canManageAccess && (
                            <button
                              type="button"
                              onClick={() => handleToggleShare(form.id)}
                              className="px-3 py-1.5 text-[11px] font-bold uppercase border border-emerald-500/40 text-emerald-400 rounded-lg hover:bg-emerald-500/10 inline-flex items-center gap-1"
                            >
                              <Share2 className="w-3.5 h-3.5" /> Share Access
                            </button>
                          )}
                          {form && canViewAnalytics && (
                            <button
                              type="button"
                              onClick={() => handleToggleAnalytics(form.id)}
                              className="px-3 py-1.5 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
                            >
                              <BarChart3 className="w-3.5 h-3.5" /> Visitors &amp; Replies
                            </button>
                          )}
                          {isNotificationOwner && (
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

                      {/* OWNER-ONLY Collaborator Share Panel (Editor / Viewer) */}
                      {form && canManageAccess && isShareOpen && (
                        <FormShareAccessPanel
                          formId={form.id}
                          accessState={accessByForm[form.id]}
                          cardClass={cardClass}
                          subCardClass={subCardClass}
                          inputClass={inputClass}
                          mutedText={mutedText}
                          primaryBtnClass={primaryBtnClass}
                          onUpdated={() => reloadAccessForForm(form.id)}
                          onError={setError}
                          onSuccess={setActionMsg}
                        />
                      )}

                      {/* OWNER & EDITOR Form Editor */}
                      {form && canEditForm && isEditingThisForm && (
                        <form
                          onSubmit={(e) => handleSaveFormEdit(e, form.id)}
                          className="space-y-3"
                        >
                          <FormBuilderFields
                            state={editFormState}
                            onChange={setEditFormState}
                            cardClass={cardClass}
                            subCardClass={subCardClass}
                            inputClass={inputClass}
                            required
                          />
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={savingFormEdit}
                              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-50 ${primaryBtnClass}`}
                            >
                              {savingFormEdit ? 'Saving Form...' : 'Save Form Changes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingFormId(null)}
                              className="px-4 py-2 text-xs font-bold uppercase border border-slate-500/40 rounded-xl"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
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

                      {/* OWNER, EDITOR, VIEWER: Visitors, Exact Replies & Linked Excel Split-Sheet */}
                      {form && canViewAnalytics && isAnalyticsOpen && analytics && (
                        <FormAnalyticsSheetPanel
                          formId={form.id}
                          analytics={analytics}
                          canEditForm={canEditForm}
                          cardClass={cardClass}
                          subCardClass={subCardClass}
                          mutedText={mutedText}
                          onReload={() => reloadAnalyticsForForm(form.id)}
                          onError={setError}
                          onSuccess={setActionMsg}
                        />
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
