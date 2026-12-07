import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Reenvío same-origin de `/api/*` y `/uploads/*` al backend. Extraído de
 * `server.ts` para poder probarlo con Vitest (`server.ts` importa el manifest
 * generado por el build, que no existe en el árbol de fuentes).
 *
 * `API_TARGET` permite apuntar a otro backend (p. ej. en CI o despliegues
 * separados). El destino es siempre ese valor fijo: nunca se deriva del
 * header Host de la petición entrante.
 */
const API_TARGET = process.env['API_TARGET'] || 'http://localhost:3000';

/**
 * Opciones del motor SSR. `trustProxyHeaders: true` limita la confianza al set
 * fijo de headers `x-forwarded-*` que Angular reconoce (for, host, port, proto,
 * prefix): cualquier otro `x-forwarded-*` sigue provocando deopt a CSR. Es
 * necesario porque Vercel envía `x-forwarded-for` en cada petición; sin ello el
 * motor sirve siempre `index.csr.html`. La validación de `allowedHosts`
 * (NG_ALLOWED_HOSTS) se mantiene intacta.
 */
export const ANGULAR_APP_ENGINE_OPTIONS = { trustProxyHeaders: true } as const;

export function isBackendRequest(url: string | undefined): url is string {
  if (url === undefined) return false;
  return (
    url === '/api' || url.startsWith('/api/') || url === '/uploads' || url.startsWith('/uploads/')
  );
}

function writeProxyError(res: ServerResponse, statusCode: number, message: string): void {
  res.writeHead(statusCode, { 'content-type': 'application/json' });
  res.end(
    JSON.stringify({
      success: false,
      statusCode,
      code: 'INTERNAL_ERROR',
      message,
    }),
  );
}

export function forwardApi(
  req: IncomingMessage,
  res: ServerResponse,
  apiTarget: string = API_TARGET,
): void {
  const target = new URL(apiTarget);
  const transport =
    target.protocol === 'https:' ? httpsRequest : target.protocol === 'http:' ? httpRequest : null;

  if (transport === null) {
    console.error(
      `Unsupported API target protocol "${target.protocol}" in API_TARGET. ` +
        'Only http: and https: are supported.',
    );
    writeProxyError(res, 502, 'Invalid API target configuration');
    return;
  }

  const headers: Record<string, string | string[] | number | undefined> = { ...req.headers };
  headers['host'] = target.host;

  const upstream = transport(
    {
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: req.url ?? '/',
      method: req.method,
      headers,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );

  upstream.on('error', () => {
    writeProxyError(res, 502, 'API unreachable');
  });

  req.pipe(upstream);
}
