import {
  Component,
  OnDestroy,
  signal,
  computed,
  inject,
  Signal,
  HostListener,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '@shared/components/icons/icons.component';
import { ViewportService } from '@core/services/viewport.service';
import { BannerService, BannerSlide } from '../../services/banner.service';

const AUTO_SLIDE_INTERVAL_MS = 5000;
const SWIPE_THRESHOLD_PX = 50;

@Component({
  selector: 'app-hero-carousel',
  standalone: true,
  imports: [TranslatePipe, IconComponent, NgTemplateOutlet, RouterLink],
  templateUrl: './hero-carousel.component.html',
  styleUrls: ['./hero-carousel.component.scss'],
})
export class HeroCarouselComponent implements OnDestroy {
  /** Banners publicados devueltos por la API (única fuente de verdad). */
  protected readonly banners: Signal<BannerSlide[]>;
  /** Índice del slide actualmente visible. */
  protected readonly currentIndex = signal(0);
  /** Controla la visibilidad de los botones prev/next (solo en desktop ≥1024px). */
  protected readonly showControls: Signal<boolean>;
  /** IDs de banners cuya imagen falló al cargar (se ocultan). */
  protected readonly failedImages = signal<ReadonlySet<string>>(new Set());
  /** Indica si el autoplay debe estar en pausa por alguna condición. */
  protected readonly autoplayPaused: Signal<boolean>;

  private readonly viewportService = inject(ViewportService);
  private touchStartX: number | null = null;
  private touchStartY: number | null = null;
  /** false cuando el gesto táctil comenzó sobre un control interactivo (botón/enlace). */
  private touchSwipeEnabled = true;
  private autoSlideTimer: ReturnType<typeof setInterval> | null = null;

  private readonly focusWithin = signal(false);
  private readonly documentHidden = signal(false);
  private readonly reducedMotion: Signal<boolean>;

  constructor() {
    const bannerService = inject(BannerService);
    this.banners = bannerService.banners;

    // Los controles prev/next solo se muestran en desktop (≥1024px)
    this.showControls = computed(() => !this.viewportService.isBelow(1024)());
    this.reducedMotion = this.viewportService.matches('(prefers-reduced-motion: reduce)');

    this.autoplayPaused = computed(
      () =>
        this.banners().length <= 1 ||
        this.focusWithin() ||
        this.documentHidden() ||
        this.reducedMotion(),
    );

    this.startAutoSlide();
  }

  /** Enlaces internos (`/...`) navegan por el router; el resto abre pestaña nueva. */
  protected isInternalLink(linkUrl: string): boolean {
    return linkUrl.startsWith('/') && !linkUrl.startsWith('//');
  }

  /**
   * (Re)inicia el intervalo de auto-slide: cada llamada reinicia la ventana
   * de 5 s, de modo que la navegación manual no produce un avance inmediato.
   */
  private startAutoSlide(): void {
    this.stopAutoSlide();
    this.autoSlideTimer = setInterval(() => {
      if (this.autoplayPaused()) return;
      this.moveSlide(1);
    }, AUTO_SLIDE_INTERVAL_MS);
  }

  private stopAutoSlide(): void {
    if (this.autoSlideTimer) {
      clearInterval(this.autoSlideTimer);
      this.autoSlideTimer = null;
    }
  }

  /** Cambio de slide compartido por autoplay y navegación manual. */
  private moveSlide(direction: 1 | -1): void {
    const length = this.banners().length;
    if (length === 0) return;
    this.currentIndex.update((prev) => (prev + direction + length) % length);
  }

  /** Quita el foco del control activado para que el autoplay no quede en pausa. */
  private blurControl(event?: Event): void {
    (event?.currentTarget as HTMLElement | null)?.blur?.();
  }

  /** Avanza al siguiente slide y reinicia el temporizador (navegación manual). */
  protected nextSlide(event?: Event): void {
    this.moveSlide(1);
    this.startAutoSlide();
    this.blurControl(event);
  }

  /** Retrocede al slide anterior y reinicia el temporizador (navegación manual). */
  protected prevSlide(event?: Event): void {
    this.moveSlide(-1);
    this.startAutoSlide();
    this.blurControl(event);
  }

  /** Navega directamente a un slide específico (usado por los indicadores). */
  protected goToSlide(index: number, event?: Event): void {
    this.currentIndex.set(index);
    this.startAutoSlide();
    this.blurControl(event);
  }

  /** Pausa el autoplay cuando el foco del teclado entra en el carrusel. */
  protected handleFocusIn(): void {
    this.focusWithin.set(true);
  }

  protected handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (!next || !(event.currentTarget as HTMLElement).contains(next)) {
      this.focusWithin.set(false);
    }
  }

  /** Navegación con flechas del teclado. */
  protected handleKeydown(event: KeyboardEvent): void {
    if (this.banners().length <= 1) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prevSlide();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextSlide();
    }
  }

  /** Pausa el autoplay cuando la pestaña del navegador está oculta. */
  @HostListener('document:visibilitychange')
  protected handleVisibilityChange(): void {
    this.documentHidden.set(document.hidden);
  }

  /**
   * Registra el punto inicial del gesto táctil.
   * Si el gesto comienza sobre un botón o enlace, se desactiva el swipe para
   * que el tap lo gestione el propio control sin doble navegación.
   */
  protected handleTouchStart(event: TouchEvent): void {
    const target = event.target as HTMLElement | null;
    this.touchSwipeEnabled = !target?.closest('button, a');
    const touch = event.touches[0];
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
  }

  /**
   * Evalúa el gesto al levantar el dedo usando `changedTouches` (posición final).
   * Un tap sin desplazamiento produce dx≈0 y queda por debajo del umbral;
   * los swipes predominantemente verticales se ignoran.
   */
  protected handleTouchEnd(event: TouchEvent): void {
    const startX = this.touchStartX;
    const startY = this.touchStartY;
    const swipeEnabled = this.touchSwipeEnabled;
    this.touchStartX = null;
    this.touchStartY = null;
    this.touchSwipeEnabled = true;

    if (!swipeEnabled || startX === null || startY === null) return;

    const endTouch = event.changedTouches[0];
    if (!endTouch) return;

    const dx = startX - endTouch.clientX;
    const dy = startY - endTouch.clientY;

    if (Math.abs(dx) <= SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;

    if (dx > 0) this.nextSlide();
    else this.prevSlide();
  }

  /** Marca una imagen como fallida para ocultarla y mostrar el fondo del contenedor. */
  protected handleImageError(id: string): void {
    this.failedImages.update((set) => new Set(set).add(id));
  }

  /** Limpia el intervalo de auto-slide al destruir el componente. */
  ngOnDestroy(): void {
    this.stopAutoSlide();
  }
}
