const env = import.meta.env;
const address = 'Shop No 2, Neral Rd, opp. Nr Gayatri Clinic, Kashele, Maharashtra 410201';

export const STORE = {
  name: 'HariOm Kirana Store',
  address,
  phone: env.VITE_STORE_PHONE || '',
  whatsapp: env.VITE_STORE_WHATSAPP || '',
  hours: env.VITE_STORE_HOURS || '',
  instagram: env.VITE_STORE_INSTAGRAM || '',
  linkedIn: env.VITE_STORE_LINKEDIN || '',
  directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`,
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
