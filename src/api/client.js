export async function parseErrorPayload(response, fallback) {
  try {
    const data = await response.json();
    if (data && typeof data.error === 'string' && data.error.trim()) {
      return {
        message: data.error,
        code: typeof data.code === 'string' ? data.code : null,
      };
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return { message: fallback, code: null };
}

export async function requestJson(url, options = {}, fallbackError = 'Request failed.') {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    const { message, code } = await parseErrorPayload(response, fallbackError);
    const error = new Error(message);
    error.status = response.status;
    if (code) error.code = code;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}
