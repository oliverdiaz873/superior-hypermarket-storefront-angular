import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { ɵsetAngularAppEngineManifest } from '@angular/ssr';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANGULAR_APP_ENGINE_OPTIONS, forwardApi, isBackendRequest } from './server-proxy';

// El builder marca este archivo como external (SERVER_GENERATED_EXTERNALS), por
// lo que se resuelve en runtime junto a server.mjs. Sin registrarlo,
// `AngularNodeAppEngine` lanza "Angular app engine manifest is not set".
// @ts-ignore archivo generado por el build, sin tipos en el repositorio.
import appEngineManifest from './angular-app-engine-manifest.mjs';

ɵsetAngularAppEngineManifest(appEngineManifest);

const angularApp = new AngularNodeAppEngine(ANGULAR_APP_ENGINE_OPTIONS);

const BROWSER_DIST = fileURLToPath(new URL('../browser/', import.meta.url));

const MIME_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Sirve los assets estáticos de `browser/` sin pasar por el motor SSR.
 * Necesario porque `AngularNodeAppEngine` solo conoce index/styles: sin esto,
 * un asset como `/assets/i18n/es.json` dispara un render que vuelve a pedir el
 * mismo asset y la petición nunca termina. Los HTML se dejan al SSR.
 */
function serveStaticAsset(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;

  let pathname: string;
  try {
    pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    return false;
  }
  if (pathname.endsWith('/')) return false;

  const extension = extname(pathname).toLowerCase();
  if (extension === '.html' || !MIME_TYPES[extension]) return false;

  const filePath = normalize(join(BROWSER_DIST, pathname));
  if (!filePath.startsWith(BROWSER_DIST)) return false;

  let size: number;
  let modified: Date;
  try {
    const stats = statSync(filePath);
    if (!stats.isFile()) return false;
    size = stats.size;
    modified = stats.mtime;
  } catch {
    return false;
  }

  const hashed = /-[A-Za-z0-9_]{8,}\./.test(filePath);
  res.writeHead(200, {
    'content-type': MIME_TYPES[extension],
    'content-length': String(size),
    'last-modified': modified.toUTCString(),
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  });
  if (req.method === 'HEAD') {
    res.end();
  } else {
    createReadStream(filePath)
      .on('error', () => res.destroy())
      .pipe(res);
  }
  return true;
}

const server = createServer((req, res) => {
  if (isBackendRequest(req.url)) {
    forwardApi(req, res);
    return;
  }

  if (serveStaticAsset(req, res)) return;

  angularApp
    .handle(req)
    .then((response) => {
      if (response) {
        writeResponseToNodeResponse(response, res);
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    })
    .catch((error) => {
      console.error('SSR error:', error);
      res.writeHead(500);
      res.end('Internal server error');
    });
});

if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  server.listen(port, () => {
    console.log(`Angular SSR server listening on http://localhost:${port}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down Angular SSR server...`);

    const forceExitTimer = setTimeout(() => {
      console.error('Forced shutdown after 5s timeout');
      process.exit(1);
    }, 5000);
    forceExitTimer.unref();

    server.close(() => {
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const handler: import('@angular/ssr/node').NodeRequestHandlerFunction = (req, res, next) => {
  if (isBackendRequest(req.url)) {
    forwardApi(req, res);
    return;
  }

  if (serveStaticAsset(req, res)) return;

  angularApp
    .handle(req)
    .then((response) => {
      if (response) {
        writeResponseToNodeResponse(response, res);
      } else {
        next();
      }
    })
    .catch((error) => next(error));
};

export default createNodeRequestHandler(handler);
