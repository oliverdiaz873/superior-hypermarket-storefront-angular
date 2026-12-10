import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { ApiLang } from './api-types';

/**
 * Fuente única del idioma para llamadas al backend (F5.1). F5.2 lo sincroniza
 * con ngx-translate (`onLangChange`). El interceptor de lang lo lee y estampa
 * `?lang=` en cada GET de `/api/`.
 *
 * `langChanges` emite sincrónicamente cada cambio real de idioma para que los
 * servicios que necesiten recargar datos (p. ej. banners) no dependan de
 * effects asíncronos.
 */
@Injectable({ providedIn: 'root' })
export class ApiLangService {
  private readonly _lang = signal<ApiLang>('es');

  readonly lang = this._lang.asReadonly();
  readonly langChanges = new Subject<ApiLang>();

  setLang(lang: ApiLang): void {
    if (this._lang() === lang) return;
    this._lang.set(lang);
    this.langChanges.next(lang);
  }
}
