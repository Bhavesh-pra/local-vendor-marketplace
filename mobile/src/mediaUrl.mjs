export function resolveMediaUrl(value, apiBaseUrl = '') {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const source = value.trim();
  if (/^data:image\//i.test(source)) return source;
  try {
    const resolved = new URL(source, apiBaseUrl || 'http://localhost');
    return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : undefined;
  } catch {
    return undefined;
  }
}
