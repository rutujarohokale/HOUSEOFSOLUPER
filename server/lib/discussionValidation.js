import { z } from 'zod';

const CONTROL_CHAR_REGEX = /\p{Cc}/u;
const GOOGLE_ENTRY_REGEX = /^entry\.[0-9]{1,20}$/;

export const FORM_FIELD_TYPES = [
  'short_text',
  'long_text',
  'multiple_choice',
  'checkboxes',
  'dropdown',
];

function safeText(label, minLen, maxLen, { allowNewlines = false } = {}) {
  return z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= minLen && v.length <= maxLen, {
      message: `${label} must be between ${minLen} and ${maxLen} characters.`,
    })
    .refine(
      (v) => {
        const cleaned = allowNewlines ? v.replace(/[\r\n\t]/g, '') : v;
        return !CONTROL_CHAR_REGEX.test(cleaned);
      },
      { message: `${label} contains invalid control characters.` },
    );
}

export function normalizeGoogleFormActionUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { error: 'Invalid Google Form URL.' };
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    return { error: 'Google Form URL must use https://docs.google.com/...' };
  }
  // Auto-convert /viewform -> /formResponse so server-side submission targets Google endpoint cleanly
  const normalizedPath = parsed.pathname.replace(/\/viewform\/?$/, '/formResponse');
  parsed.pathname = normalizedPath;
  parsed.search = '';
  return { url: parsed.toString() };
}

export function validateGoogleWebhookUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) return { url: null };
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { error: 'Invalid Google Apps Script webhook URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { error: 'Google webhook URL must use https://.' };
  }
  return { url: parsed.toString() };
}

const formFieldSchema = z
  .object({
    id: safeText('Field ID', 1, 48),
    label: safeText('Question', 1, 200),
    type: z.enum(FORM_FIELD_TYPES),
    required: z.boolean().default(false),
    options: z.array(safeText('Option', 1, 120)).max(30).optional().default([]),
    googleEntryId: z
      .union([
        z.literal(''),
        z
          .string()
          .trim()
          .refine((val) => GOOGLE_ENTRY_REGEX.test(val), {
            message: 'Google entry ID must match format "entry.123456789".',
          }),
      ])
      .optional()
      .transform((val) => (val ? val : null)),
  })
  .strict();

export const createNotificationSchema = z
  .object({
    title: safeText('Title', 2, 160),
    message: safeText('Message', 2, 4000, { allowNewlines: true }),
    priority: z.enum(['INFO', 'REMINDER', 'URGENT']).default('INFO'),
    reminderAt: z
      .union([z.literal(''), z.null(), z.string().datetime({ offset: true }), z.string().min(10).max(40)])
      .optional()
      .transform((val) => {
        if (!val) return null;
        const parsed = new Date(val);
        return Number.isNaN(parsed.getTime()) ? '__INVALID_DATE__' : parsed;
      }),
    form: z
      .object({
        title: safeText('Form title', 2, 160),
        description: z
          .string()
          .max(1000)
          .optional()
          .default('')
          .transform((v) => v.trim()),
        fields: z.array(formFieldSchema).min(1).max(25),
        googleFormActionUrl: z.string().max(500).optional().default(''),
        googleWebhookUrl: z.string().max(500).optional().default(''),
      })
      .strict()
      .optional()
      .nullable(),
  })
  .strict();

export const updateSettingSchema = z
  .object({
    remindersEnabled: z.boolean().optional(),
    urgentOnly: z.boolean().optional(),
    reminderLeadHours: z.number().int().min(1).max(168).optional(),
    digestMode: z.enum(['realtime', 'daily', 'muted']).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one reminder setting field must be provided.',
  });

export const createDiscussionSchema = z
  .object({
    title: safeText('Topic', 2, 160),
    body: safeText('Message', 2, 4000, { allowNewlines: true }),
    category: safeText('Category', 2, 40).default('General'),
  })
  .strict();

export const updateFormSchema = z
  .object({
    title: safeText('Form title', 2, 160).optional(),
    description: z
      .string()
      .max(1000)
      .transform((v) => v.trim())
      .optional(),
    fields: z.array(formFieldSchema).min(1).max(25).optional(),
    googleFormActionUrl: z.string().max(500).optional(),
    googleWebhookUrl: z.string().max(500).optional(),
    isClosed: z.boolean().optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one form field must be provided.',
  });

export const upsertCollaboratorSchema = z
  .object({
    userId: safeText('User ID', 1, 128),
    accessRole: z.enum(['EDITOR', 'VIEWER']),
  })
  .strict();

export function validateAndSanitizeAnswers(fields, rawAnswers) {
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    return { valid: false, error: 'Answers object is required.' };
  }

  const sanitized = {};
  for (const field of fields || []) {
    const raw = rawAnswers[field.id];
    if (field.type === 'checkboxes') {
      const selected = Array.isArray(raw)
        ? raw.map((v) => String(v).trim()).filter(Boolean)
        : [];
      const allowed = new Set(field.options || []);
      const filtered = allowed.size > 0 ? selected.filter((v) => allowed.has(v)) : selected;
      if (field.required && filtered.length === 0) {
        return { valid: false, error: `Please answer required question: "${field.label}".` };
      }
      sanitized[field.id] = filtered;
    } else {
      const value = typeof raw === 'string' ? raw.trim() : raw !== undefined && raw !== null ? String(raw).trim() : '';
      if (field.required && !value) {
        return { valid: false, error: `Please answer required question: "${field.label}".` };
      }
      if (
        value &&
        (field.type === 'multiple_choice' || field.type === 'dropdown') &&
        Array.isArray(field.options) &&
        field.options.length > 0 &&
        !field.options.includes(value)
      ) {
        return { valid: false, error: `Invalid option selected for "${field.label}".` };
      }
      sanitized[field.id] = value.slice(0, 2000);
    }
  }

  return { valid: true, answers: sanitized };
}

/**
 * Forward form response server-side to connected Google Form / Apps Script webhook
 * without ever exposing Google Forms UI on the client website.
 */
export async function forwardToGoogleIntegration({
  form,
  respondent,
  answers,
  fetchImpl = globalThis.fetch,
}) {
  if (!form || (!form.googleWebhookUrl && !form.googleFormActionUrl)) {
    return { syncedToGoogle: false, googleSyncNote: null };
  }

  const notes = [];
  let anySuccess = false;

  if (form.googleWebhookUrl && typeof fetchImpl === 'function') {
    try {
      const res = await fetchImpl(form.googleWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formId: form.id,
          formTitle: form.title,
          respondent,
          answers,
          submittedAt: new Date().toISOString(),
        }),
      });
      if (res.ok) {
        anySuccess = true;
        notes.push('Webhook synced');
      } else {
        notes.push(`Webhook HTTP ${res.status}`);
      }
    } catch {
      notes.push('Webhook unreachable');
    }
  }

  if (form.googleFormActionUrl && typeof fetchImpl === 'function') {
    const params = new URLSearchParams();
    for (const field of form.fields || []) {
      if (!field.googleEntryId) continue;
      const ans = answers[field.id];
      if (Array.isArray(ans)) {
        for (const item of ans) {
          params.append(field.googleEntryId, item);
        }
      } else if (ans) {
        params.append(field.googleEntryId, String(ans));
      }
    }

    if ([...params.keys()].length > 0) {
      try {
        const res = await fetchImpl(form.googleFormActionUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
        });
        if (res.ok || res.status === 0 || (res.status >= 300 && res.status < 400)) {
          anySuccess = true;
          notes.push('Google Form endpoint synced');
        } else {
          notes.push(`Google Form HTTP ${res.status}`);
        }
      } catch {
        notes.push('Google Form endpoint unreachable');
      }
    }
  }

  return {
    syncedToGoogle: anySuccess,
    googleSyncNote: notes.join('; ').slice(0, 240) || null,
  };
}
