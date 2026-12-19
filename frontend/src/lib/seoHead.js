import { origin, storeName } from './seo.js';

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

export function seoHead(page) {
  if (!page) return '<meta data-seo name="robots" content="noindex,follow">';
  const url = escapeHtml(origin + page.path);
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const image = escapeHtml(page.image);
  const json = page.index ? JSON.stringify(page.data).replaceAll('<', '\\u003c') : '';
  return [
    '<meta data-seo name="robots" content="' + (page.index ? 'index,follow,max-image-preview:large' : 'noindex,follow') + '">',
    '<link data-seo rel="canonical" href="' + url + '">',
    '<meta data-seo name="description" content="' + description + '">',
    '<meta data-seo property="og:site_name" content="' + storeName + '">',
    '<meta data-seo property="og:type" content="website">',
    '<meta data-seo property="og:locale" content="en_IN">',
    '<meta data-seo property="og:url" content="' + url + '">',
    '<meta data-seo property="og:title" content="' + title + '">',
    '<meta data-seo property="og:description" content="' + description + '">',
    '<meta data-seo property="og:image" content="' + image + '">',
    '<meta data-seo name="twitter:card" content="summary_large_image">',
    json && '<script data-seo type="application/ld+json">' + json + '</script>',
  ].filter(Boolean).join('\n');
}
