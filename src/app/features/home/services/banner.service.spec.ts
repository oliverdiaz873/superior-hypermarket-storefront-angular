import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BannerService, BannerSlide } from './banner.service';
import { ApiLangService } from '@core/api/api-lang.service';
import { getApiBaseUrl } from '@core/api/api.config';

const apiBanner = (overrides: Record<string, unknown> = {}) => ({
  id: 'b1',
  altText: 'Banner uno',
  imageDesktopUrl: 'https://cdn.example.com/banners/b1/desktop.webp',
  imageMobileUrl: 'https://cdn.example.com/banners/b1/mobile.webp',
  ...overrides,
});

describe('BannerService', () => {
  let service: BannerService;
  let httpMock: HttpTestingController;
  let apiLang: ApiLangService;

  const flush = (data: unknown[]) => {
    const req = httpMock.expectOne(`${getApiBaseUrl()}/banners`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data });
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(BannerService);
    httpMock = TestBed.inject(HttpTestingController);
    apiLang = TestBed.inject(ApiLangService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carga los banners publicados y los normaliza', () => {
    flush([apiBanner(), apiBanner({ id: 'b2', altText: 'Banner dos', linkUrl: '/ofertas' })]);

    const banners = service.banners();
    expect(banners).toHaveLength(2);
    expect(banners[0]).toEqual<BannerSlide>({
      id: 'b1',
      altText: 'Banner uno',
      linkUrl: undefined,
      imageDesktop: 'https://cdn.example.com/banners/b1/desktop.webp',
      imageMobile: 'https://cdn.example.com/banners/b1/mobile.webp',
    });
    expect(banners[1].linkUrl).toBe('/ofertas');
  });

  it('cae a la imagen desktop cuando no hay móvil', () => {
    flush([apiBanner({ imageMobileUrl: null })]);
    expect(service.banners()[0].imageMobile).toBe(service.banners()[0].imageDesktop);
  });

  it('descarta banners sin imagen desktop', () => {
    flush([apiBanner({ id: 'bad', imageDesktopUrl: null }), apiBanner()]);
    expect(service.banners().map((b) => b.id)).toEqual(['b1']);
  });

  it('respeta el orden devuelto por la API', () => {
    flush([apiBanner({ id: 'c' }), apiBanner({ id: 'a' }), apiBanner({ id: 'b' })]);
    expect(service.banners().map((b) => b.id)).toEqual(['c', 'a', 'b']);
  });

  it('con data: [] deja la lista vacía (sin fallback)', () => {
    flush([]);
    expect(service.banners()).toEqual([]);
  });

  it('ante un error de API deja la lista vacía y registra el error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const req = httpMock.expectOne(`${getApiBaseUrl()}/banners`);
    req.flush('boom', { status: 500, statusText: 'Server Error' });

    expect(service.banners()).toEqual([]);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('recarga al cambiar el idioma (el interceptor estampa ?lang=)', () => {
    flush([apiBanner()]);
    apiLang.setLang('en');
    flush([apiBanner({ altText: 'Banner EN' })]);

    expect(service.banners()[0].altText).toBe('Banner EN');
  });
});
