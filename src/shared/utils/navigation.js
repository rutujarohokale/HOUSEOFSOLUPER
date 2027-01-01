/**
 * Returns true when url is a valid http(s) link rather than a '#' placeholder.
 */
export function isValidExternalUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

/**
 * Returns true when an achievement/profile image can be rendered cleanly
 * (http/https URL, seeded `/images/...` path, `/api/team/.../photo`, `/api/site/media/...`, or `blob:` preview).
 */
export function isRenderableImageUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^\/images\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^\/api\/team\/\d+\/photo(?:\?.*)?$/.test(trimmed)) return true;
  if (/^\/api\/site\/media\/[a-zA-Z0-9_-]{4,64}(?:\?.*)?$/.test(trimmed)) return true;
  if (/^blob:/i.test(trimmed)) return true;
  return isValidExternalUrl(trimmed);
}

/**
 * Smoothly scrolls to the footer ContactSection if mounted.
 */
export function scrollToContact() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('contact-section');
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
