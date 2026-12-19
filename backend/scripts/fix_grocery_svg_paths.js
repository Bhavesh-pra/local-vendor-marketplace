if (!process.argv.includes('--confirm-demo-catalog-update')) {
  throw new Error('Requires --confirm-demo-catalog-update for a dedicated non-production database.');
}

throw new Error('Demo SVG path updates are disabled because this legacy utility writes local /uploads references. Use the reviewed Supabase Storage staging workflow instead.');
