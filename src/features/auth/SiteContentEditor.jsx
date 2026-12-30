import React, { useEffect, useState } from 'react';
import { Globe, ImagePlus, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  deleteAdminSiteSection,
  saveAdminSiteSection,
  uploadSiteMedia,
} from '../../api/cms';
import { useSiteContent } from '../../context/siteContentState';
import { getPortalThemeClasses } from './portalStyles';

const SECTION_TABS = [
  { key: 'hero', label: 'Hero Banner' },
  { key: 'notices', label: 'Broadcast Feeds' },
  { key: 'notes', label: "Notes & Ring Sticker" },
  { key: 'initiatives', label: 'Initiatives & Photos' },
  { key: 'mission', label: 'Mission Cards' },
];

export default function SiteContentEditor({
  theme = 'dark',
  onSessionExpired,
  onSuccess,
  onError,
  onSaved,
}) {
  const cms = useSiteContent();
  const { cardClass, subCardClass, inputClass, mutedText, primaryBtnClass } =
    getPortalThemeClasses(theme);

  const [activeTab, setActiveTab] = useState('hero');
  const [draft, setDraft] = useState(() => structuredClone(cms?.siteContent || {}));
  const [summaryNote, setSummaryNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState('');

  useEffect(() => {
    if (cms?.siteContent) {
      setDraft(structuredClone(cms.siteContent));
    }
  }, [cms?.siteContent]);

  const handleAuthOrError = async (err, fallback) => {
    if (err?.status === 401 && onSessionExpired) {
      await onSessionExpired(err.code === 'ADMIN_IDLE_TIMEOUT' ? err.message : undefined);
      return;
    }
    if (onError) onError(err?.message || fallback);
  };

  const handleImageUpload = async (file, onUrlReady, targetKey) => {
    if (!file) return;
    setUploadingTarget(targetKey);
    if (onError) onError('');
    try {
      const res = await uploadSiteMedia(file);
      if (res?.media?.url) {
        onUrlReady(res.media.url);
        if (onSuccess) onSuccess(`Uploaded image "${res.media.filename}". Click Save Section to publish.`);
      }
    } catch (err) {
      await handleAuthOrError(err, 'Unable to upload image.');
    } finally {
      setUploadingTarget('');
    }
  };

  const handleSaveSection = async (e) => {
    e.preventDefault();
    if (!draft[activeTab]) return;
    setSaving(true);
    if (onError) onError('');
    if (onSuccess) onSuccess('');

    try {
      await saveAdminSiteSection(activeTab, {
        data: draft[activeTab],
        baselineData: cms?.defaults?.[activeTab] || undefined,
        summary: summaryNote.trim() || undefined,
      });
      setSummaryNote('');
      if (cms?.refreshSiteContent) {
        await cms.refreshSiteContent();
      }
      if (onSaved) await onSaved();
      if (onSuccess) {
        onSuccess(`Saved Solupers Portfolio section "${activeTab}".`);
      }
    } catch (err) {
      await handleAuthOrError(err, 'Failed to save portfolio section.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    setSaving(true);
    if (onError) onError('');
    if (onSuccess) onSuccess('');
    try {
      await deleteAdminSiteSection(activeTab);
      if (cms?.refreshSiteContent) {
        await cms.refreshSiteContent();
      }
      if (onSaved) await onSaved();
      if (onSuccess) {
        onSuccess(`Archived custom override for "${activeTab}" (restored default fallback).`);
      }
    } catch (err) {
      if (err?.status === 404 && cms?.defaults?.[activeTab]) {
        setDraft((prev) => ({
          ...prev,
          [activeTab]: structuredClone(cms.defaults[activeTab]),
        }));
      } else {
        await handleAuthOrError(err, 'Unable to reset section.');
      }
    } finally {
      setSaving(false);
    }
  };

  const updateArrayItem = (sectionKey, arrayField, idx, patch) => {
    setDraft((prev) => {
      const list = [...(prev[sectionKey]?.[arrayField] || [])];
      list[idx] = { ...list[idx], ...patch };
      return {
        ...prev,
        [sectionKey]: {
          ...prev[sectionKey],
          [arrayField]: list,
        },
      };
    });
  };

  const addArrayItem = (sectionKey, arrayField, template) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        [arrayField]: [...(prev[sectionKey]?.[arrayField] || []), template],
      },
    }));
  };

  const removeArrayItem = (sectionKey, arrayField, idx) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        [arrayField]: (prev[sectionKey]?.[arrayField] || []).filter((_, i) => i !== idx),
      },
    }));
  };

  const currentHero = draft.hero || {};
  const currentNotices = draft.notices || { items: [], secondaryItems: [] };
  const currentNotes = draft.notes || { cards: [] };
  const currentInitiatives = draft.initiatives || { items: [] };
  const currentMission = draft.mission || { cards: [] };

  return (
    <form onSubmit={handleSaveSection} className={`p-6 border space-y-5 ${cardClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-bold uppercase tracking-wider">
              Solupers Portfolio Content &amp; Photos
            </h2>
          </div>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Edit Home/Portfolio headlines, feeds, initiatives, mission cards, and upload photos live.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetToDefault}
          disabled={saving}
          className="px-3 py-1.5 text-[11px] font-bold uppercase border border-slate-500/40 rounded-lg hover:bg-slate-500/10 inline-flex items-center gap-1 self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Archive Override
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider border rounded-xl transition-all ${
              activeTab === tab.key
                ? 'bg-amber-600 border-amber-600 text-white'
                : 'border-slate-500/30 hover:border-amber-500/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'hero' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Headline Line 1
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentHero.line1 || ''}
              onChange={(e) =>
                setDraft((p) => ({ ...p, hero: { ...p.hero, line1: e.target.value } }))
              }
            />
          </div>
          <div>
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Headline Line 2
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentHero.line2 || ''}
              onChange={(e) =>
                setDraft((p) => ({ ...p, hero: { ...p.hero, line2: e.target.value } }))
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Tagline / Subtitle
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentHero.subtitle || ''}
              onChange={(e) =>
                setDraft((p) => ({ ...p, hero: { ...p.hero, subtitle: e.target.value } }))
              }
            />
          </div>
          <div>
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Primary Button Label
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentHero.primaryCtaLabel || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  hero: { ...p.hero, primaryCtaLabel: e.target.value },
                }))
              }
            />
          </div>
          <div>
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Secondary Button Label
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentHero.secondaryCtaLabel || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  hero: { ...p.hero, secondaryCtaLabel: e.target.value },
                }))
              }
            />
          </div>
        </div>
      )}

      {activeTab === 'notices' && (
        <div className="space-y-4">
          <div>
            <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
              Broadcast Header Title
            </label>
            <input
              type="text"
              className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              value={currentNotices.primaryTitle || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  notices: { ...p.notices, primaryTitle: e.target.value },
                }))
              }
            />
          </div>

          {[
            ['items', 'Primary Broadcast Items'],
            ['secondaryItems', 'Secondary Broadcast Items'],
          ].map(([field, label]) => (
            <div key={field} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">{label}</span>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('notices', field, {
                      id: Date.now(),
                      title: 'New Announcement',
                      desc: 'Update details here.',
                      date: 'Just now',
                      type: 'EVENT',
                    })
                  }
                  className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Item
                </button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {(currentNotices[field] || []).map((item, idx) => (
                  <div key={`${field}-${item.id || idx}`} className={`p-3 border space-y-2 ${subCardClass}`}>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Title"
                        value={item.title || ''}
                        onChange={(e) =>
                          updateArrayItem('notices', field, idx, { title: e.target.value })
                        }
                        className={`sm:col-span-2 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Date"
                          value={item.date || ''}
                          onChange={(e) =>
                            updateArrayItem('notices', field, idx, { date: e.target.value })
                          }
                          className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                        />
                        <input
                          type="text"
                          placeholder="Type"
                          value={item.type || ''}
                          onChange={(e) =>
                            updateArrayItem('notices', field, idx, { type: e.target.value })
                          }
                          className={`w-20 px-2 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                        />
                        <button
                          type="button"
                          onClick={() => removeArrayItem('notices', field, idx)}
                          aria-label="Remove notice item"
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Description"
                      value={item.desc || ''}
                      onChange={(e) =>
                        updateArrayItem('notices', field, idx, { desc: e.target.value })
                      }
                      className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedText}`}>
                Center Ring Sticker Photo URL
              </label>
              <input
                type="text"
                className={`w-full px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
                value={currentNotes.centerStickerUrl || ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    notes: { ...p.notes, centerStickerUrl: e.target.value },
                  }))
                }
              />
            </div>
            <label className="px-3 py-2 text-xs font-bold uppercase border border-amber-500/40 text-amber-500 rounded-xl cursor-pointer inline-flex items-center gap-1.5">
              <ImagePlus className="w-3.5 h-3.5" />
              {uploadingTarget === 'sticker' ? 'Uploading...' : 'Upload Sticker'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) =>
                  handleImageUpload(
                    e.target.files?.[0],
                    (url) =>
                      setDraft((p) => ({
                        ...p,
                        notes: { ...p.notes, centerStickerUrl: url },
                      })),
                    'sticker',
                  )
                }
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider">Ring Note Cards</span>
            <button
              type="button"
              onClick={() =>
                addArrayItem('notes', 'cards', {
                  id: Date.now(),
                  name: 'New Contributor',
                  role: 'Soluper Lead',
                  image: '/images/solupers-ring-sticker.png',
                  quote: 'Building solutions that matter.',
                })
              }
              className="px-2.5 py-1 text-[11px] font-bold uppercase border border-amber-500/40 text-amber-500 rounded-lg inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Card
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {(currentNotes.cards || []).map((card, idx) => (
              <div key={`note-${idx}`} className={`p-3 border space-y-2 ${subCardClass}`}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Name"
                    value={card.name || ''}
                    onChange={(e) => updateArrayItem('notes', 'cards', idx, { name: e.target.value })}
                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <input
                    type="text"
                    placeholder="Role"
                    value={card.role || ''}
                    onChange={(e) => updateArrayItem('notes', 'cards', idx, { role: e.target.value })}
                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Image URL"
                      value={card.image || ''}
                      onChange={(e) =>
                        updateArrayItem('notes', 'cards', idx, { image: e.target.value })
                      }
                      className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                    />
                    <label className="p-1.5 border border-amber-500/40 text-amber-500 rounded-lg cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleImageUpload(
                            e.target.files?.[0],
                            (url) => updateArrayItem('notes', 'cards', idx, { image: url }),
                            `note-${idx}`,
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => removeArrayItem('notes', 'cards', idx)}
                      aria-label="Remove note card"
                      className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  placeholder="Quote"
                  value={card.quote || ''}
                  onChange={(e) => updateArrayItem('notes', 'cards', idx, { quote: e.target.value })}
                  className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'initiatives' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Eyebrow"
              value={currentInitiatives.eyebrow || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  initiatives: { ...p.initiatives, eyebrow: e.target.value },
                }))
              }
              className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Section Title"
                value={currentInitiatives.title || ''}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    initiatives: { ...p.initiatives, title: e.target.value },
                  }))
                }
                className={`flex-1 px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
              />
              <button
                type="button"
                onClick={() =>
                  addArrayItem('initiatives', 'items', {
                    id: Date.now(),
                    title: 'New Initiative',
                    category: 'Engineering',
                    desc: 'Describe initiative impact.',
                    image: '/images/solupers-ring-sticker.png',
                    achievement: 'Active Track',
                  })
                }
                className="px-3 py-2 text-xs font-bold uppercase border border-amber-500/40 text-amber-500 rounded-xl inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {(currentInitiatives.items || []).map((item, idx) => (
              <div key={`init-${item.id || idx}`} className={`p-3 border space-y-2 ${subCardClass}`}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Title"
                    value={item.title || ''}
                    onChange={(e) =>
                      updateArrayItem('initiatives', 'items', idx, { title: e.target.value })
                    }
                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <input
                    type="text"
                    placeholder="Category"
                    value={item.category || ''}
                    onChange={(e) =>
                      updateArrayItem('initiatives', 'items', idx, { category: e.target.value })
                    }
                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <input
                    type="text"
                    placeholder="Achievement Badge"
                    value={item.achievement || ''}
                    onChange={(e) =>
                      updateArrayItem('initiatives', 'items', idx, { achievement: e.target.value })
                    }
                    className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Photo URL"
                    value={item.image || ''}
                    onChange={(e) =>
                      updateArrayItem('initiatives', 'items', idx, { image: e.target.value })
                    }
                    className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <label className="px-2.5 py-1.5 text-xs font-bold border border-amber-500/40 text-amber-500 rounded-lg cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{uploadingTarget === `init-${idx}` ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleImageUpload(
                          e.target.files?.[0],
                          (url) => updateArrayItem('initiatives', 'items', idx, { image: url }),
                          `init-${idx}`,
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeArrayItem('initiatives', 'items', idx)}
                    aria-label="Remove initiative"
                    className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  placeholder="Description"
                  value={item.desc || ''}
                  onChange={(e) =>
                    updateArrayItem('initiatives', 'items', idx, { desc: e.target.value })
                  }
                  className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'mission' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Eyebrow"
              value={currentMission.eyebrow || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mission: { ...p.mission, eyebrow: e.target.value },
                }))
              }
              className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
            />
            <input
              type="text"
              placeholder="Section Title"
              value={currentMission.title || ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  mission: { ...p.mission, title: e.target.value },
                }))
              }
              className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
            />
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {(currentMission.cards || []).map((card, idx) => (
              <div key={`mission-${idx}`} className={`p-3 border space-y-2 ${subCardClass}`}>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Goal Title"
                    value={card.title || ''}
                    onChange={(e) =>
                      updateArrayItem('mission', 'cards', idx, { title: e.target.value })
                    }
                    className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <input
                    type="text"
                    placeholder="Photo URL"
                    value={card.image || ''}
                    onChange={(e) =>
                      updateArrayItem('mission', 'cards', idx, { image: e.target.value })
                    }
                    className={`flex-1 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                  />
                  <label className="px-2.5 py-1.5 text-xs font-bold border border-amber-500/40 text-amber-500 rounded-lg cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{uploadingTarget === `mission-${idx}` ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleImageUpload(
                          e.target.files?.[0],
                          (url) => updateArrayItem('mission', 'cards', idx, { image: url }),
                          `mission-${idx}`,
                        )
                      }
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  placeholder="Goal Description"
                  value={card.desc || ''}
                  onChange={(e) =>
                    updateArrayItem('mission', 'cards', idx, { desc: e.target.value })
                  }
                  className={`w-full px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-slate-500/20">
        <input
          type="text"
          placeholder="Optional change note (recorded in Superadmin audit log)..."
          value={summaryNote}
          onChange={(e) => setSummaryNote(e.target.value)}
          className={`flex-1 px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        />
        <button
          type="submit"
          disabled={saving}
          className={`px-5 py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 ${primaryBtnClass}`}
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Section'}
        </button>
      </div>
    </form>
  );
}
