import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { SearchService } from './search.service';
import type { ProductUI } from '@features/products/models/product-ui.interface';
import { ProductService } from '@features/products/services/product.service';

describe('SearchService search optimization', () => {
  let service: SearchService;
  let productService: { searchProducts: ReturnType<typeof vi.fn> };
  let langChange$: Subject<{ lang: string }>;
  let route$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const product = (id = 'p1'): ProductUI => ({
    id,
    name: id,
    description: '',
    url: `/product/${id}`,
    categoria: 'cat',
    precio: 10,
    precioTexto: '$10',
    imagen: '',
  });

  beforeEach(() => {
    vi.useFakeTimers();
    langChange$ = new Subject();
    route$ = new BehaviorSubject(convertToParamMap({}));
    productService = { searchProducts: vi.fn(() => of([product()])) };

    TestBed.configureTestingModule({
      providers: [
        SearchService,
        { provide: ProductService, useValue: productService },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: route$ } },
        {
          provide: TranslateService,
          useValue: {
            currentLang: signal('es'),
            onLangChange: langChange$,
          },
        },
      ],
    });
    service = TestBed.inject(SearchService);
  });

  afterEach(() => vi.useRealTimers());

  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(300);
    await Promise.resolve();
  }

  it('reutiliza resultados completos, incluidos resultados vacíos, una sola vez', async () => {
    productService.searchProducts.mockReturnValueOnce(of([]));
    service.setSearchTerm('  coca  ');
    await settle();
    expect(productService.searchProducts).toHaveBeenCalledTimes(1);

    service.executeQuerySearch('coca');
    await Promise.resolve();
    expect(productService.searchProducts).toHaveBeenCalledTimes(1);
    expect(service.searchQueryResults()).toEqual([]);

    service.executeQuerySearch('coca');
    await Promise.resolve();
    expect(productService.searchProducts).toHaveBeenCalledTimes(2);
  });

  it('requiere coincidencia exacta de idioma y no reutiliza entradas expiradas', async () => {
    service.setSearchTerm('coca');
    await settle();

    (TestBed.inject(TranslateService).currentLang as ReturnType<typeof signal<string>>).set('en');
    service.executeQuerySearch('coca');
    await Promise.resolve();
    expect(productService.searchProducts).toHaveBeenCalledTimes(2);

    service.setSearchTerm('pan');
    await settle();
    vi.advanceTimersByTime(15_001);
    service.executeQuerySearch('pan');
    await Promise.resolve();
    expect(productService.searchProducts).toHaveBeenCalledTimes(4);
  });

  it('cancela la consulta confirmada anterior y conserva solo la más reciente', async () => {
    const first$ = new Subject<ProductUI[]>();
    const second$ = new Subject<ProductUI[]>();
    productService.searchProducts.mockReturnValueOnce(first$).mockReturnValueOnce(second$);

    service.executeQuerySearch('first');
    service.executeQuerySearch('second');
    second$.next([product('second')]);
    await Promise.resolve();
    first$.next([product('first')]);
    await Promise.resolve();

    expect(service.searchQueryResults().map((item) => item.id)).toEqual(['second']);
  });

  it('permite una nueva consulta después de un error', async () => {
    productService.searchProducts
      .mockReturnValueOnce(throwError(() => new Error('failed')))
      .mockReturnValueOnce(of([product('recovered')]));

    service.executeQuerySearch('failed');
    service.executeQuerySearch('recovered');
    await Promise.resolve();

    expect(service.searchQueryResults().map((item) => item.id)).toEqual(['recovered']);
    expect(service.searchQueryLoading()).toBe(false);
  });
});
