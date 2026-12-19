import { rename } from 'node:fs/promises';

// Vercel serves existing files before rewrites. Leave / for the storefront function.
await rename('dist/index.html', 'dist/app.html');
