import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '@core/api/api.service';
import { ApiLangService } from '@core/api/api-lang.service';
import type { ApiBanner } from '@core/api/api-types';

/**
 * Banner ya normalizado para el carrusel: `altText` viene localizado por la
 * API (`?lang=`), las imágenes son URLs servibles (firmadas o `/uploads/...`)
 * y `linkUrl` solo sobrevive si es una ruta interna o una URL http(s) — la
 * API ya lo valida, aquí se re-verifica por defensa en profundidad.
 */
export interface BannerSlide {
  id: string;
  altText: string;
  linkUrl?: string;
  imageDesktop: string;
  imageMobile: string;
}

const isSafeLinkUrl = (link: string | undefined): link is string => {
  if (!link) return false;
  if (link.startsWith('/')) return !link.startsWith('//');
  return /^https?:\/\//i.test(link);
};

const toSlide = (banner: ApiBanner): BannerSlide | null => {
  if (!banner.imageDesktopUrl) return null;
  return {
    id: banner.id,
    altText: banner.altText,
    linkUrl: isSafeLinkUrl(banner.linkUrl) ? banner.linkUrl : undefined,
    imageDesktop: banner.imageDesktopUrl,
    imageMobile: banner.imageMobileUrl ?? banner.imageDesktopUrl,
  };
};

/**
 * BannerService - única fuente de banners del storefront (API §15bis).
 *
 * Carga GET /api/banners al instanciarse y recarga cuando cambia el idioma
 * (`ApiLangService`, sincronizado con ngx-translate). El interceptor
 * api-lang estampa `?lang=` en cada petición. Funciona igual en SSR y en el
 * navegador: HttpClient se resuelve antes de la serialización del servidor.
 *
 * Nunca hay fallback hardcodeado: `data: []` o un error dejan `banners` en
 * `[]` y el carrusel no se renderiza. El error se registra en consola.
 */
@Injectable({ providedIn: 'root' })
export class BannerService {
  private readonly api = inject(ApiService);
  private readonly apiLang = inject(ApiLangService);

  private readonly _banners = signal<BannerSlide[]>([]);
  readonly banners = this._banners.asReadonly();

  constructor() {
    // Carga inmediata (SSR-safe: HttpClient se resuelve antes de serializar).
    this.load();
    // Recarga síncrona al cambiar el idioma: el interceptor api-lang estampa
    // el nuevo ?lang= en cada GET. Singleton root: no requiere unsubscribe.
    this.apiLang.langChanges.subscribe(() => this.load());
  }

  private load(): void {
    this.api.getBanners().subscribe({
      next: (envelope) => {
        this._banners.set(
          (envelope.data ?? []).map(toSlide).filter((b): b is BannerSlide => b !== null),
        );
      },
      error: (error: unknown) => {
        console.error('No se pudieron cargar los banners.', error);
        this._banners.set([]);
      },
    });
  }
}
