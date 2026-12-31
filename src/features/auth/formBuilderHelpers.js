export const FIELD_TYPES = [
  { value: 'short_text', label: 'Short Answer' },
  { value: 'long_text', label: 'Paragraph' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'dropdown', label: 'Dropdown' },
];

export function buildBlankField(index = 1) {
  return {
    id: `q_${Date.now()}_${index}`,
    label: '',
    type: 'short_text',
    required: false,
    optionsText: '',
    googleEntryId: '',
  };
}

export function mapFormToBuilderState(form) {
  return {
    title: form?.title || '',
    description: form?.description || '',
    googleFormUrl: form?.googleFormActionUrl || '',
    googleWebhookUrl: form?.googleWebhookUrl || '',
    fields:
      Array.isArray(form?.fields) && form.fields.length > 0
        ? form.fields.map((f, idx) => ({
            id: f.id || `q_${idx + 1}`,
            label: f.label || '',
            type: f.type || 'short_text',
            required: Boolean(f.required),
            optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
            googleEntryId: f.googleEntryId || '',
          }))
        : [buildBlankField(1)],
  };
}

export function serializeBuilderFields(fields) {
  return (fields || []).map((f) => ({
    id: f.id,
    label: f.label,
    type: f.type,
    required: Boolean(f.required),
    options: ['multiple_choice', 'checkboxes', 'dropdown'].includes(f.type)
      ? (f.optionsText || '')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean)
      : [],
    googleEntryId: (f.googleEntryId || '').trim(),
  }));
}
