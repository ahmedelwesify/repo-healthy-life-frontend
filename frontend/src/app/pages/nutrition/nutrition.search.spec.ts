import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationService } from '../../services/translation.service';
import { Nutrition } from './nutrition';

describe('Nutrition FoodSearch API', () => {
  let component: Nutrition;
  let fixture: ReturnType<typeof TestBed.createComponent<Nutrition>>;
  let http: HttpTestingController;
  let translation: TranslationService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [Nutrition],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(Nutrition);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    // ngOnInit also reads today's totals from the account; these specs are
    // about the search and the plan, so that read is answered and dropped.
    http.match((req) => req.url.endsWith('/api/nutrition/today-summary'))
      .forEach((request) => request.flush({ succeeded: true, data: { consumedCalories: 0 } }));
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    translation.setLanguage('en');
  });

  it('requires at least two characters before searching', async () => {
    component.searchQuery = 'a';
    await component.searchFoods();
    expect(component.errorMessage).toBe(translation.translate('nutSearchMin'));
    http.expectNone(() => true);
  });

  it('searches backend foods for the selected meal and maps integer IDs and macros', async () => {
    component.searchQuery = 'eggs';
    component.selectedMeal = 'Breakfast';
    const pending = component.searchFoods();
    const request = http.expectOne((req) => req.url.endsWith('/api/FoodSearch/foods'));
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('query')).toBe('eggs');
    request.flush([
      {
        id: 3,
        name: 'Eggs',
        category: 'Breakfast',
        caloriesPer100g: 155,
        proteinPer100g: 13,
        carbsPer100g: 1.1,
        fatPer100g: 11,
      },
    ]);
    await pending;
    expect(component.foods).toEqual([
      {
        id: 3,
        name: 'Eggs',
        brand: '',
        image: null,
        nutrients: { calories: 155, protein: 13, carbs: 1.1, fat: 11, fiber: null, sugar: null },
      },
    ]);
    expect(component.errorMessage).toBe('');
  });

  it('shows the localized validation error for 400 and 415', async () => {
    component.searchQuery = 'eggs';
    const pending = component.searchFoods();
    http
      .expectOne((req) => req.url.endsWith('/api/FoodSearch/foods'))
      .flush({}, { status: 415, statusText: 'Unsupported Media Type' });
    await pending;
    expect(component.errorMessage).toBe(translation.translate('nutritionApiValidationError'));
  });

  it('tries exact then Apple for Apples and stops after the matching item', async () => {
    fixture.detectChanges();
    http
      .expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'))
      .flush({}, { status: 404, statusText: 'Not Found' });
    const pending = (component as any).resolveFoodName('Apples') as Promise<{
      name: string;
      id: number | null;
    }>;
    http
      .expectOne(
        (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Apples',
      )
      .flush([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne(
        (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Apple',
      )
      .flush([
        {
          id: 13,
          name: 'Apple',
          category: 'Snack',
          caloriesPer100g: 52,
          proteinPer100g: 0.3,
          carbsPer100g: 14,
          fatPer100g: 0.2,
        },
      ]);
    await expect(pending).resolves.toEqual({ name: 'Apples', id: 13 });
    http.expectNone((req) => req.url.endsWith('/api/FoodSearch/foods'));
  });

  it('finds Potatoes through exact, s-stripped, then es-stripped candidates only', async () => {
    fixture.detectChanges();
    http
      .expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'))
      .flush({}, { status: 404, statusText: 'Not Found' });
    const pending = (component as any).resolveFoodName('Potatoes') as Promise<{
      name: string;
      id: number | null;
    }>;
    http
      .expectOne(
        (req) =>
          req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Potatoes',
      )
      .flush([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne(
        (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Potatoe',
      )
      .flush([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne(
        (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Potato',
      )
      .flush([
        {
          id: 10,
          name: 'Potato',
          category: 'Lunch',
          caloriesPer100g: 87,
          proteinPer100g: 1.9,
          carbsPer100g: 20,
          fatPer100g: 0.1,
        },
      ]);
    await expect(pending).resolves.toEqual({ name: 'Potatoes', id: 10 });
    http.expectNone((req) => req.url.endsWith('/api/FoodSearch/foods'));
  });

  it('keeps Eggs, Beans, and Bananas resolvable through the ordered candidates', async () => {
    fixture.detectChanges();
    http
      .expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'))
      .flush({}, { status: 404, statusText: 'Not Found' });
    for (const [selected, query, id, backendName] of [
      ['Eggs', 'Egg', 3, 'Eggs'],
      ['Beans', 'Bean', 5, 'Beans'],
      ['Bananas', 'Banana', 12, 'Bananas'],
    ] as const) {
      const pending = (component as any).resolveFoodName(selected) as Promise<{
        name: string;
        id: number | null;
      }>;
      http
        .expectOne(
          (req) =>
            req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === selected,
        )
        .flush([]);
      await new Promise((resolve) => setTimeout(resolve, 0));
      http
        .expectOne(
          (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === query,
        )
        .flush([
          {
            id,
            name: backendName,
            category: 'Breakfast',
            caloriesPer100g: 100,
            proteinPer100g: 10,
            carbsPer100g: 10,
            fatPer100g: 10,
          },
        ]);
      await expect(pending).resolves.toEqual({ name: selected, id });
    }
    http.expectNone((req) => req.url.endsWith('/api/FoodSearch/foods'));
  });

  it('shows a localized API error for network failures', async () => {
    component.searchQuery = 'eggs';
    const pending = component.searchFoods();
    http
      .expectOne((req) => req.url.endsWith('/api/FoodSearch/foods'))
      .flush({}, { status: 0, statusText: 'Network error' });
    await pending;
    expect(component.errorMessage).toBe(translation.translate('nutritionApiError'));
  });
});
