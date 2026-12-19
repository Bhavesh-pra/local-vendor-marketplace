import { copyFile, rename } from 'node:fs/promises';

// Vercel serves existing files before rewrites. Leave / for the storefront function.
await rename('dist/index.html', 'dist/app.html');
// Vercel treats dist as static output and excludes it from function bundles.
await copyFile('dist/app.html', 'server/app.generated.html');
