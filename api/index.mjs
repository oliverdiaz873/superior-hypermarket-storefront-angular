// Vercel serverless entry point for Angular SSR (outputMode: "server").
// server.mjs default export is the Node (req, res) handler produced by
// server.ts: it serves /api and /uploads via API_TARGET proxy, static
// browser assets, and SSR for everything else.
export { default } from '../dist/pre-advanced-websites-hypermarket-angular/server/server.mjs';
