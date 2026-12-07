import { describe, expect, it, vi, beforeAll } from 'vitest';
import { AngularNodeAppEngine } from '@angular/ssr/node';
import { ɵsetAngularAppEngineManifest } from '@angular/ssr';
import { ANGULAR_APP_ENGINE_OPTIONS } from '../server-proxy';

const SSR_HTML = '<html><app-root>SERVER_RENDERED</app-root></html>';
const CSR_HTML = '<html><app-root></app-root><!-- index.csr.html --></html>';

const handleMock = vi.fn(async () => new Response(SSR_HTML));
const serveClientSidePageMock = vi.fn(async () => new Response(CSR_HTML));

const fakeServerApp = {
  handle: handleMock,
  serveClientSidePage: serveClientSidePageMock,
};

const fakeEntryPoint = {
  ɵgetOrCreateAngularServerApp: async () => fakeServerApp,
};

beforeAll(() => {
  ɵsetAngularAppEngineManifest({
    basePath: '/',
    allowedHosts: ['app.example.com'],
    supportedLocales: { 'en-US': '' },
    entryPoints: { '': async () => fakeEntryPoint },
  } as never);
});

function vercelLikeRequest(path = '/products', extraHeaders: Record<string, string> = {}) {
  return new Request(`https://app.example.com${path}`, {
    headers: {
      host: 'app.example.com',
      'x-forwarded-for': '203.0.113.10',
      'x-forwarded-host': 'app.example.com',
      'x-forwarded-proto': 'https',
      'x-forwarded-port': '443',
      ...extraHeaders,
    },
  });
}

describe('AngularNodeAppEngine SSR vs CSR deopt', () => {
  it('deopts to CSR with default options when Vercel sends x-forwarded-for', async () => {
    const engine = new AngularNodeAppEngine({ allowedHosts: ['app.example.com'] });
    handleMock.mockClear();
    serveClientSidePageMock.mockClear();

    const res = await engine.handle(vercelLikeRequest());
    const body = await res?.text();

    expect(serveClientSidePageMock).toHaveBeenCalled();
    expect(handleMock).not.toHaveBeenCalled();
    expect(body).toBe(CSR_HTML);
  });

  it('renders SSR with ANGULAR_APP_ENGINE_OPTIONS and Vercel forwarded headers', async () => {
    expect(ANGULAR_APP_ENGINE_OPTIONS.trustProxyHeaders).toBe(true);
    const engine = new AngularNodeAppEngine({
      allowedHosts: ['app.example.com'],
      ...ANGULAR_APP_ENGINE_OPTIONS,
    });
    handleMock.mockClear();
    serveClientSidePageMock.mockClear();

    const res = await engine.handle(vercelLikeRequest('/'));
    const body = await res?.text();

    expect(handleMock).toHaveBeenCalled();
    expect(serveClientSidePageMock).not.toHaveBeenCalled();
    expect(body).toBe(SSR_HTML);
  });

  it('still deopts on forwarded headers outside the recognized set', async () => {
    const engine = new AngularNodeAppEngine({
      allowedHosts: ['app.example.com'],
      ...ANGULAR_APP_ENGINE_OPTIONS,
    });
    handleMock.mockClear();
    serveClientSidePageMock.mockClear();

    await engine.handle(vercelLikeRequest('/products', { 'x-forwarded-unknown': '1' }));

    expect(serveClientSidePageMock).toHaveBeenCalled();
    expect(handleMock).not.toHaveBeenCalled();
  });

  it('rejects requests whose host is not in allowedHosts', async () => {
    const engine = new AngularNodeAppEngine({
      allowedHosts: ['app.example.com'],
      ...ANGULAR_APP_ENGINE_OPTIONS,
    });
    handleMock.mockClear();

    const res = await engine.handle(
      new Request('https://evil.example.com/products', {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }),
    );

    expect(res?.status).toBe(400);
    expect(handleMock).not.toHaveBeenCalled();
  });
});
