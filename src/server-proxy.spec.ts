import { describe, expect, it, vi } from 'vitest';
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import { request as httpsRequest } from 'node:https';
import { forwardApi, isBackendRequest } from '../server-proxy';

vi.mock('node:https', () => {
  const request = vi.fn();
  const mocked = {
    request,
    get: vi.fn(),
    Agent: class {},
    globalAgent: {},
    Server: class {},
    createServer: vi.fn(),
    default: {} as Record<string, unknown>,
  };
  mocked.default = mocked;
  return mocked;
});

const httpsRequestMock = vi.mocked(httpsRequest);

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

interface ProxyResponse {
  status: number;
  headers: IncomingMessage['headers'];
  body: string;
}

function request(
  port: number,
  options: { method?: string; path?: string; headers?: Record<string, string>; body?: string },
): Promise<ProxyResponse> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path: options.path ?? '/',
        method: options.method ?? 'GET',
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

function startProxy(apiTarget: string): Promise<{ server: Server; port: number }> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    forwardApi(req, res, apiTarget);
  });
  return listen(server).then((port) => ({ server, port }));
}

describe('isBackendRequest', () => {
  it('matches /api and /api/*', () => {
    expect(isBackendRequest('/api')).toBe(true);
    expect(isBackendRequest('/api/auth/login')).toBe(true);
    expect(isBackendRequest('/api?x=1')).toBe(false);
  });

  it('matches /uploads and /uploads/*', () => {
    expect(isBackendRequest('/uploads')).toBe(true);
    expect(isBackendRequest('/uploads/products/a.jpg')).toBe(true);
  });

  it('rejects lookalike paths and non-backend routes', () => {
    expect(isBackendRequest('/apix')).toBe(false);
    expect(isBackendRequest('/apiary')).toBe(false);
    expect(isBackendRequest('/uploadsx')).toBe(false);
    expect(isBackendRequest('/')).toBe(false);
    expect(isBackendRequest('/products')).toBe(false);
    expect(isBackendRequest(undefined)).toBe(false);
  });
});

describe('forwardApi', () => {
  it('forwards method, path, query, headers, cookies and body over HTTP', async () => {
    const seen: {
      method?: string;
      url?: string;
      headers?: IncomingMessage['headers'];
      body: string;
    } = { body: '' };

    const upstream = createServer((req, res) => {
      req.on('data', (chunk: Buffer) => (seen.body += chunk.toString('utf8')));
      req.on('end', () => {
        seen.method = req.method;
        seen.url = req.url;
        seen.headers = req.headers;
        res.writeHead(201, { 'content-type': 'application/json', 'x-upstream': 'yes' });
        res.end(JSON.stringify({ ok: true }));
      });
    });
    const upstreamPort = await listen(upstream);
    const proxy = await startProxy(`http://127.0.0.1:${upstreamPort}`);

    try {
      const response = await request(proxy.port, {
        method: 'POST',
        path: '/api/orders?draft=1',
        headers: {
          'content-type': 'application/json',
          cookie: 'hypermarket_auth=abc',
          'x-custom': 'value',
          // Host entrante hostil: no debe alterar el upstream configurado.
          host: 'evil.example.com',
        },
        body: '{"item":1}',
      });

      expect(response.status).toBe(201);
      expect(response.headers['x-upstream']).toBe('yes');
      expect(response.body).toBe('{"ok":true}');

      expect(seen.method).toBe('POST');
      expect(seen.url).toBe('/api/orders?draft=1');
      expect(seen.body).toBe('{"item":1}');
      expect(seen.headers?.['cookie']).toBe('hypermarket_auth=abc');
      expect(seen.headers?.['x-custom']).toBe('value');
      expect(seen.headers?.['content-type']).toContain('application/json');
      // El Host del upstream es el del API_TARGET, no el del cliente.
      expect(seen.headers?.['host']).toBe(`127.0.0.1:${upstreamPort}`);
    } finally {
      await close(proxy.server);
      await close(upstream);
    }
  });

  it('uses the HTTPS transport when API_TARGET is https:', async () => {
    httpsRequestMock.mockReset();
    let capturedOptions: Record<string, unknown> | undefined;

    httpsRequestMock.mockImplementation(((
      options: Record<string, unknown>,
      cb: (res: unknown) => void,
    ) => {
      capturedOptions = options;
      const upstreamRes = {
        statusCode: 200,
        headers: { 'content-type': 'text/plain', 'x-secure': 'tls' },
        pipe: (dest: ServerResponse) => {
          dest.end('secure-body');
          return dest;
        },
      };
      cb(upstreamRes);
      return new PassThrough();
    }) as unknown as typeof httpsRequest);

    const proxy = await startProxy('https://api.example.com:8443');
    try {
      const response = await request(proxy.port, {
        method: 'GET',
        path: '/api/ping',
        headers: { cookie: 'session=xyz' },
      });

      expect(httpsRequestMock).toHaveBeenCalledTimes(1);
      expect(capturedOptions).toMatchObject({
        hostname: 'api.example.com',
        port: '8443',
        path: '/api/ping',
        method: 'GET',
      });
      expect((capturedOptions?.['headers'] as Record<string, string>)['host']).toBe(
        'api.example.com:8443',
      );
      expect(response.status).toBe(200);
      expect(response.headers['x-secure']).toBe('tls');
      expect(response.body).toBe('secure-body');
    } finally {
      await close(proxy.server);
    }
  });

  it('returns the structured 502 response when the upstream is unreachable', async () => {
    // Reserva un puerto y lo libera para garantizar que esté cerrado.
    const probe = createServer();
    const closedPort = await listen(probe);
    await close(probe);

    const proxy = await startProxy(`http://127.0.0.1:${closedPort}`);
    try {
      const response = await request(proxy.port, { path: '/api/health' });
      expect(response.status).toBe(502);
      expect(JSON.parse(response.body)).toMatchObject({
        success: false,
        statusCode: 502,
        code: 'INTERNAL_ERROR',
        message: 'API unreachable',
      });
    } finally {
      await close(proxy.server);
    }
  });

  it('fails safely with 502 on unsupported API_TARGET protocols', async () => {
    const proxy = await startProxy('ftp://files.example.com');
    try {
      const response = await request(proxy.port, { path: '/api/health' });
      expect(response.status).toBe(502);
      expect(JSON.parse(response.body)).toMatchObject({
        success: false,
        statusCode: 502,
        code: 'INTERNAL_ERROR',
        message: 'Invalid API target configuration',
      });
    } finally {
      await close(proxy.server);
    }
  });
});
