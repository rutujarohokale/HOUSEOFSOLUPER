import { parseErrorPayload, requestJson } from './client';

export async function fetchNotificationsAndSettings() {
  return requestJson('/api/notifications', { method: 'GET' }, 'Failed to load notifications.');
}

export async function createNotificationOrForm(payload) {
  return requestJson(
    '/api/notifications',
    { method: 'POST', body: JSON.stringify(payload) },
    'Failed to create notification.',
  );
}

export async function markNotificationRead(notificationId) {
  return requestJson(
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'POST' },
    'Failed to mark notification read.',
  );
}

export async function deleteNotification(notificationId) {
  return requestJson(
    `/api/notifications/${encodeURIComponent(notificationId)}`,
    { method: 'DELETE' },
    'Failed to remove notification.',
  );
}

export async function fetchNotificationSettings() {
  return requestJson(
    '/api/notifications/settings',
    { method: 'GET' },
    'Failed to load reminder settings.',
  );
}

export async function updateNotificationSettings(payload) {
  return requestJson(
    '/api/notifications/settings',
    { method: 'PATCH', body: JSON.stringify(payload) },
    'Failed to save reminder settings.',
  );
}

export async function recordFormVisit(formId) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/visit`,
    { method: 'POST' },
    'Failed to record visit.',
  );
}

export async function submitFormResponse(formId, answers) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/responses`,
    { method: 'POST', body: JSON.stringify({ answers }) },
    'Failed to submit form response.',
  );
}

export async function updateClubForm(formId, payload) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    'Failed to update form.',
  );
}

export async function setFormClosedStatus(formId, isClosed) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/status`,
    { method: 'PATCH', body: JSON.stringify({ isClosed }) },
    'Failed to update form status.',
  );
}

export async function fetchFormAccess(formId) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/access`,
    { method: 'GET' },
    'Failed to load collaborator access list.',
  );
}

export async function upsertFormCollaborator(formId, userId, accessRole) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/access`,
    { method: 'PUT', body: JSON.stringify({ userId, accessRole }) },
    'Failed to share form access.',
  );
}

export async function revokeFormCollaborator(formId, targetUserId) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/access/${encodeURIComponent(targetUserId)}`,
    { method: 'DELETE' },
    'Failed to remove collaborator access.',
  );
}

export async function fetchFormAnalytics(formId) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/analytics`,
    { method: 'GET' },
    'Failed to load form analytics.',
  );
}

export async function downloadFormExcelSheet(formId, fallbackFilename = 'soluper-form-sheet.xlsx') {
  const response = await fetch(`/api/forms/${encodeURIComponent(formId)}/sheet`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    const { message, code } = await parseErrorPayload(
      response,
      'Failed to download linked Excel spreadsheet.',
    );
    const error = new Error(message);
    error.status = response.status;
    if (code) error.code = code;
    throw error;
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  return filename;
}

export async function fetchDiscussions() {
  return requestJson('/api/discussions', { method: 'GET' }, 'Failed to load discussions.');
}

export async function createDiscussion(payload) {
  return requestJson(
    '/api/discussions',
    { method: 'POST', body: JSON.stringify(payload) },
    'Failed to post discussion.',
  );
}

export async function deleteDiscussion(id) {
  return requestJson(
    `/api/discussions/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Failed to delete discussion.',
  );
}
