import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { HeroCarouselComponent } from './hero-carousel.component';
import { BannerService, BannerSlide } from '../../services/banner.service';
import { TranslateService } from '@ngx-translate/core';

const TEST_BANNERS: BannerSlide[] = [
  {
    id: 'b1',
    altText: 'Uno',
    imageDesktop: '/uploads/banners/b1/d.webp',
    imageMobile: '/uploads/banners/b1/m.webp',
  },
  {
    id: 'b2',
    altText: 'Dos',
    linkUrl: '/ofertas',
    imageDesktop: '/uploads/banners/b2/d.webp',
    imageMobile: '/uploads/banners/b2/m.webp',
  },
  {
    id: 'b3',
    altText: 'Tres',
    imageDesktop: '/uploads/banners/b3/d.webp',
    imageMobile: '/uploads/banners/b3/m.webp',
  },
];

function touchEvent(
  x: number,
  y: number,
  target: EventTarget = document.createElement('div'),
): TouchEvent {
  return {
    target,
    touches: [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
  } as unknown as TouchEvent;
}

function touchEndEvent(x: number, y: number): TouchEvent {
  return {
    changedTouches: [{ clientX: x, clientY: y }],
  } as unknown as TouchEvent;
}

describe('HeroCarouselComponent - gestos táctiles', () => {
  function create() {
    TestBed.configureTestingModule({
      imports: [HeroCarouselComponent],
      providers: [
        {
          provide: TranslateService,
          useValue: { instant: (k: string) => k, translate: (k: string) => () => k },
        },
        {
          provide: BannerService,
          useValue: { banners: signal<BannerSlide[]>(TEST_BANNERS) },
        },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(HeroCarouselComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      currentIndex: () => number;
      handleTouchStart: (e: TouchEvent) => void;
      handleTouchEnd: (e: TouchEvent) => void;
      goToSlide: (i: number) => void;
    };
    return { fixture, component };
  }

  it('no cambia de slide con un tap simple', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(300, 200));
    component.handleTouchEnd(touchEndEvent(300, 200));
    expect(component.currentIndex()).toBe(0);
  });

  it('no cambia de slide con un tap aunque la coordenada inicial X sea 0', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(0, 200));
    component.handleTouchEnd(touchEndEvent(0, 200));
    expect(component.currentIndex()).toBe(0);
  });

  it('avanza una slide con swipe hacia la izquierda', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(300, 200));
    component.handleTouchEnd(touchEndEvent(200, 200));
    expect(component.currentIndex()).toBe(1);
  });

  it('retrocede una slide con swipe hacia la derecha', () => {
    const { component } = create();
    component.goToSlide(1);
    component.handleTouchStart(touchEvent(100, 200));
    component.handleTouchEnd(touchEndEvent(200, 200));
    expect(component.currentIndex()).toBe(0);
  });

  it('ignora movimientos predominantemente verticales', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(300, 200));
    component.handleTouchEnd(touchEndEvent(295, 100));
    expect(component.currentIndex()).toBe(0);
  });

  it('ignora swipes horizontales por debajo del umbral', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(300, 200));
    component.handleTouchEnd(touchEndEvent(270, 200));
    expect(component.currentIndex()).toBe(0);
  });

  it('ignora gestos que comienzan sobre un botón', () => {
    const { component } = create();
    const button = document.createElement('button');
    component.handleTouchStart(touchEvent(300, 200, button));
    component.handleTouchEnd(touchEndEvent(100, 200));
    expect(component.currentIndex()).toBe(0);
  });

  it('no conserva estado entre gestos consecutivos', () => {
    const { component } = create();
    component.handleTouchStart(touchEvent(300, 200));
    component.handleTouchEnd(touchEndEvent(200, 200));
    expect(component.currentIndex()).toBe(1);
    component.handleTouchEnd(touchEndEvent(50, 200));
    expect(component.currentIndex()).toBe(1);
  });
});
