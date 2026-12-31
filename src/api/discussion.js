import { requestJson } from './client';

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

export async function fetchFormAnalytics(formId) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/analytics`,
    { method: 'GET' },
    'Failed to load form analytics.',
  );
}

export async function setFormClosedStatus(formId, isClosed) {
  return requestJson(
    `/api/forms/${encodeURIComponent(formId)}/status`,
    { method: 'PATCH', body: JSON.stringify({ isClosed }) },
    'Failed to update form status.',
  );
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
