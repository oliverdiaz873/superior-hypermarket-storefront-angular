import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Modo de render por defecto del storefront: SSR para todas las rutas.
 *
 * La app no se prerenderiza porque depende de datos de la API (catálogo,
 * sesión, pedidos) y muchas rutas son dinámicas (`orders/:id`,
 * `help/:category/:topic`); el prerender exigiría `getPrerenderParams` y
 * congelaría contenido por usuario.
 */
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
