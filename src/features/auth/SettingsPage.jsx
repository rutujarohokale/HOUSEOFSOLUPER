import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Save } from 'lucide-react';
import { fetchNotificationSettings, updateNotificationSettings } from '../../api/discussion';
import { useAuth } from '../../context/authState';
import { getPortalThemeClasses } from './portalStyles';

export default function SettingsPage({ theme = 'dark' }) {
  const { user, refreshSession } = useAuth();
  const { cardClass, inputClass, mutedText, primaryBtnClass } = getPortalThemeClasses(theme);

  const pageBg =
    theme === 'bot'
      ? 'bg-black text-green-400'
      : theme === 'light'
        ? 'bg-white text-slate-900'
        : 'bg-slate-950 text-white';

  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [reminderLeadHours, setReminderLeadHours] = useState(24);
  const [digestMode, setDigestMode] = useState('realtime');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchNotificationSettings()
      .then((res) => {
        if (!active || !res?.settings) return;
        setRemindersEnabled(Boolean(res.settings.remindersEnabled));
        setUrgentOnly(Boolean(res.settings.urgentOnly));
        setReminderLeadHours(Number(res.settings.reminderLeadHours || 24));
        setDigestMode(res.settings.digestMode || 'realtime');
      })
      .catch(async (err) => {
        if (!active) return;
        if (err?.status === 401) {
          await refreshSession();
          return;
        }
        setError(err?.message || 'Unable to load settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSession]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      await updateNotificationSettings({
        remindersEnabled,
        urgentOnly,
        reminderLeadHours: Number(reminderLeadHours),
        digestMode,
      });
      setSavedMsg('Notification & reminder bar preferences saved.');
    } catch (err) {
      if (err?.status === 401) {
        await refreshSession();
        return;
      }
      setError(err?.message || 'Failed to save reminder settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`min-h-screen pt-28 pb-24 px-4 sm:px-6 ${pageBg}`}>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className={`p-6 border ${cardClass}`}>
          <div className="flex items-center gap-2 mb-1">
            <BellRing className="w-5 h-5 text-amber-500" />
            <h1 className="text-xl font-bold">Notification &amp; Reminder Settings</h1>
          </div>
          <p className={`text-xs ${mutedText}`}>
            Customize how the Notification &amp; Reminders Bar behaves for @{user?.username} ({user?.role}).
          </p>
        </div>

        {error && (
          <div role="alert" className="p-4 border border-red-500/30 bg-red-500/10 text-red-400 rounded-xl text-xs">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-4 border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 rounded-xl text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {savedMsg}
          </div>
        )}

        {loading ? (
          <div className={`p-8 border text-center text-sm ${cardClass}`}>Loading preferences...</div>
        ) : (
          <form onSubmit={handleSave} className={`p-6 border space-y-5 ${cardClass}`}>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-semibold">Enable Notification Reminders Bar</div>
                <div className={`text-xs ${mutedText}`}>
                  Show active Superadmin announcements, deadlines, and form reminders at the top of Discussion.
                </div>
              </div>
              <input
                type="checkbox"
                aria-label="Enable Notification Reminders Bar"
                checked={remindersEnabled}
                onChange={(e) => setRemindersEnabled(e.target.checked)}
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-semibold">Urgent Alerts Only</div>
                <div className={`text-xs ${mutedText}`}>
                  Only surface high-priority URGENT notifications inside the reminders bar.
                </div>
              </div>
              <input
                type="checkbox"
                aria-label="Urgent Alerts Only"
                checked={urgentOnly}
                onChange={(e) => setUrgentOnly(e.target.checked)}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
                  Reminder Lead Window
                </label>
                <select
                  aria-label="Reminder Lead Window"
                  value={reminderLeadHours}
                  onChange={(e) => setReminderLeadHours(Number(e.target.value))}
                  className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                >
                  <option value={1}>1 Hour Before</option>
                  <option value={6}>6 Hours Before</option>
                  <option value={24}>24 Hours Before</option>
                  <option value={48}>48 Hours Before</option>
                  <option value={168}>7 Days Before</option>
                </select>
              </div>

              <div>
                <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
                  Delivery Mode
                </label>
                <select
                  aria-label="Delivery Mode"
                  value={digestMode}
                  onChange={(e) => setDigestMode(e.target.value)}
                  className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                >
                  <option value="realtime">Realtime Bar</option>
                  <option value="daily">Daily Digest</option>
                  <option value="muted">Muted</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className={`px-5 py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${primaryBtnClass}`}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Reminder Settings'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
