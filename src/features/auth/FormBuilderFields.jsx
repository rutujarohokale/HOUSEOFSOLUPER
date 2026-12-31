import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { buildBlankField, FIELD_TYPES } from './formBuilderHelpers';

export default function FormBuilderFields({
  state,
  onChange,
  cardClass,
  subCardClass,
  inputClass,
  required = true,
}) {
  const { title, description, googleFormUrl, googleWebhookUrl, fields } = state;

  const updateField = (idx, patch) => {
    onChange({
      ...state,
      fields: fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    });
  };

  return (
    <div className={`p-4 border space-y-4 ${subCardClass}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          required={required}
          placeholder="Form Title"
          value={title}
          onChange={(e) => onChange({ ...state, title: e.target.value })}
          className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        />
        <input
          type="text"
          placeholder="Form Description (optional)"
          value={description}
          onChange={(e) => onChange({ ...state, description: e.target.value })}
          className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        />
        <input
          type="url"
          placeholder="Optional Google Form URL (https://docs.google.com/forms/d/e/.../viewform)"
          value={googleFormUrl}
          onChange={(e) => onChange({ ...state, googleFormUrl: e.target.value })}
          className={`px-3 py-2 text-xs border focus:outline-none ${inputClass}`}
        />
        <input
          type="url"
          placeholder="Optional Google Apps Script Webhook URL (https://script.google.com/...)"
          value={googleWebhookUrl}
          onChange={(e) => onChange({ ...state, googleWebhookUrl: e.target.value })}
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
            onClick={() =>
              onChange({
                ...state,
                fields: [...fields, buildBlankField(fields.length + 1)],
              })
            }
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
                required={required}
                placeholder={`Question ${idx + 1}`}
                value={field.label}
                onChange={(e) => updateField(idx, { label: e.target.value })}
                className={`sm:col-span-2 px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
              />
              <select
                aria-label={`Question ${idx + 1} type`}
                value={field.type}
                onChange={(e) => updateField(idx, { type: e.target.value })}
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
                    onChange={(e) => updateField(idx, { required: e.target.checked })}
                  />
                  Required
                </label>
                {fields.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove question ${idx + 1}`}
                    onClick={() =>
                      onChange({
                        ...state,
                        fields: fields.filter((_, i) => i !== idx),
                      })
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
                  onChange={(e) => updateField(idx, { optionsText: e.target.value })}
                  className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
                />
              )}
              <input
                type="text"
                placeholder="Optional Google entry ID (e.g. entry.123456789)"
                value={field.googleEntryId}
                onChange={(e) => updateField(idx, { googleEntryId: e.target.value })}
                className={`px-2.5 py-1.5 text-xs border focus:outline-none ${inputClass}`}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
