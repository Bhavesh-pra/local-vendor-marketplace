export function resolveMediaUrl(value, apiBaseUrl = '') {
  if (typeof value !== 'string' || value.trim() === '') return '';
  const source = value.trim();
  if (/^data:image\//i.test(source)) return source;
  try {
    const origin = globalThis.location?.origin || 'http://localhost';
    const resolved = new URL(source, new URL(apiBaseUrl || '/', origin));
    return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : '';
  } catch {
    return '';
  }
}
