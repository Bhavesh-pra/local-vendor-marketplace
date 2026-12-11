const env = import.meta.env;

export const STORE = {
  name: 'HariOm Kirana Store',
  address: 'Kashele, Karjat 410201',
  phone: env.VITE_STORE_PHONE || '',
  whatsapp: env.VITE_STORE_WHATSAPP || '',
  hours: env.VITE_STORE_HOURS || '',
  instagram: env.VITE_STORE_INSTAGRAM || '',
  linkedIn: env.VITE_STORE_LINKEDIN || '',
  directionsUrl: 'https://www.google.com/maps/search/?api=1&query=HariOm+Kirana+Store%2C+Kashele%2C+Karjat+410201',
};

export function normalizeExternalUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}
