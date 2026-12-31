import { buildXlsxWorkbook } from './excelWorkbook.js';

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const USER_SUMMARY_SELECT = {
  id: true,
  username: true,
  displayName: true,
  role: true,
};

function makeSheetFilename(title, formId) {
  const slug = String(title || 'soluper-form')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const shortId = String(formId || '').slice(-6) || 'sheet';
  return `${slug || 'soluper-form'}-${shortId}.xlsx`;
}

export function buildFormWorkbookBuffer({
  form,
  owner,
  visits = [],
  responses = [],
  collaborators = [],
}) {
  const fields = Array.isArray(form.fields) ? form.fields : [];
  const responderIds = new Set(responses.map((r) => r.userId));

  const responseRows = [
    [
      '#',
      'Respondent Name',
      'Username',
      'Role',
      'Submitted At',
      'Google Form Sync',
      ...fields.map((f) => f.label || f.id),
    ],
    ...responses.map((r, idx) => [
      String(idx + 1),
      r.user?.displayName || '',
      r.user?.username ? `@${r.user.username}` : '',
      r.user?.role || '',
      r.submittedAt ? new Date(r.submittedAt).toISOString() : '',
      r.syncedToGoogle ? 'Synced' : form.googleFormActionUrl || form.googleWebhookUrl ? 'Local Saved' : 'Portal Only',
      ...fields.map((f) => {
        const val = r.answers?.[f.id];
        return Array.isArray(val) ? val.join(', ') : val ?? '';
      }),
    ]),
  ];

  const visitorRows = [
    [
      '#',
      'Visitor Name',
      'Username',
      'Role',
      'Status',
      'Visit Count',
      'First Visited At',
      'Last Visited At',
    ],
    ...visits.map((v, idx) => [
      String(idx + 1),
      v.user?.displayName || '',
      v.user?.username ? `@${v.user.username}` : '',
      v.user?.role || '',
      responderIds.has(v.userId) ? 'Replied' : 'Visited only',
      String(v.visitCount || 1),
      v.firstVisitedAt ? new Date(v.firstVisitedAt).toISOString() : '',
      v.lastVisitedAt ? new Date(v.lastVisitedAt).toISOString() : '',
    ]),
  ];

  const detailsRows = [
    ['Property', 'Value'],
    ['Form Title', form.title || ''],
    ['Description', form.description || ''],
    ['Form ID', form.id || ''],
    ['Owner', owner ? `${owner.displayName} (@${owner.username})` : ''],
    ['Status', form.isClosed ? 'Closed' : 'Open'],
    ['Total Responses', String(responses.length)],
    ['Total Unique Visitors', String(visits.length)],
    [
      'Collaborators (Editors & Viewers)',
      collaborators.length > 0
        ? collaborators
            .map((c) => `${c.user?.displayName || c.userId} (@${c.user?.username || ''}) [${c.accessRole}]`)
            .join('; ')
        : 'Owner only',
    ],
    ['Updated At', new Date().toISOString()],
  ];

  return {
    filename: makeSheetFilename(form.title, form.id),
    buffer: buildXlsxWorkbook([
      { name: 'Responses', rows: responseRows },
      { name: 'Visitors', rows: visitorRows },
      { name: 'Form Details', rows: detailsRows },
    ]),
  };
}

/**
 * Rebuild and store the form's linked Excel (.xlsx) workbook in PostgreSQL.
 */
export async function syncClubFormSheet(prismaClient, formId) {
  if (!prismaClient?.clubFormSheet) return null;

  const form = await prismaClient.clubForm.findUnique({
    where: { id: formId },
    include: {
      createdBy: { select: USER_SUMMARY_SELECT },
      collaborators: {
        include: { user: { select: USER_SUMMARY_SELECT } },
      },
      visits: {
        orderBy: { lastVisitedAt: 'desc' },
        include: { user: { select: USER_SUMMARY_SELECT } },
      },
      responses: {
        orderBy: { submittedAt: 'desc' },
        include: { user: { select: USER_SUMMARY_SELECT } },
      },
    },
  });

  if (!form) return null;

  const { filename, buffer } = buildFormWorkbookBuffer({
    form,
    owner: form.createdBy,
    visits: form.visits || [],
    responses: form.responses || [],
    collaborators: form.collaborators || [],
  });

  return prismaClient.clubFormSheet.upsert({
    where: { formId },
    create: {
      formId,
      filename,
      mimeType: XLSX_MIME_TYPE,
      workbookData: buffer,
      rowCount: (form.responses || []).length,
      visitCount: (form.visits || []).length,
    },
    update: {
      filename,
      mimeType: XLSX_MIME_TYPE,
      workbookData: buffer,
      rowCount: (form.responses || []).length,
      visitCount: (form.visits || []).length,
    },
    select: {
      id: true,
      formId: true,
      filename: true,
      mimeType: true,
      rowCount: true,
      visitCount: true,
      updatedAt: true,
    },
  });
}
