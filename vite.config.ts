import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// Build only: the dev server needs inline styles and a WebSocket.
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
};

// Localhost only: never expose the dev or preview server on the network.
export default defineConfig({
  plugins: [contentSecurityPolicy],
  build: { assetsInlineLimit: 0 }, // The policy blocks data: URLs.
  server: { host: 'localhost' },
  preview: { host: 'localhost', port: 4173, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
