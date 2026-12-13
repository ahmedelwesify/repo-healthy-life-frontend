import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Nutrition } from './nutrition';
import { BarcodeLookup } from '../../services/ai.service';

describe('Nutrition', () => {
  let component: Nutrition;
  let fixture: ComponentFixture<Nutrition>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Nutrition],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Nutrition);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('logs a looked-up product only when the service sent its numbers', () => {
    localStorage.clear();
    sessionStorage.clear();
    const before = component.loggedFoods.length;

    component.barcodeView = {
      name: 'Chocolate milk', brand: 'Brand', grams: null, kcal: null, protein: null,
      carbs: null, fat: null, fiber: null, sugar: null, percentOfDay: null,
      source: '', note: 'no numbers', canLog: false,
    };
    component.addBarcodeToLog();
    expect(component.loggedFoods.length).toBe(before);

    component.barcodeView = {
      name: 'Chocolate milk', brand: 'Brand', grams: 200, kcal: 120, protein: 3,
      carbs: 20, fat: 4, fiber: 1, sugar: 18, percentOfDay: 6, source: 'Open Food Facts',
      note: '', canLog: true,
    };
    component.addBarcodeToLog();

    expect(component.loggedFoods.length).toBe(before + 1);
    expect(component.loggedFoods[0].name).toBe('Chocolate milk');
    expect(component.loggedFoods[0].brand).toBe('Brand');
    expect(component.loggedFoods[0].quantity).toBe(200);
    expect(component.loggedFoods[0].nutrients.calories).toBe(120);
    expect(component.loggedFoods[0].nutrients.sugar).toBe(18);
  });

  it('refuses to log a product whose label is missing a macro', () => {
    // The service fills an absent macro with 0 and names it in `missing`, so logging
    // it would put an invented zero in the day. The action must not appear at all.
    type ViewBuilder = {
      barcodeViewFrom(result: BarcodeLookup): { canLog: boolean; note: string };
    };
    const build = (component as unknown as ViewBuilder).barcodeViewFrom.bind(component);

    const lookup = (missing: string[]): BarcodeLookup => ({
      status: missing.length ? 'incomplete' : 'ok',
      needs_confirmation: missing.length > 0,
      barcode: '6221030000000',
      product: { name: 'Juhayna milk', brands: 'Juhayna' } as BarcodeLookup['product'],
      nutrition: {
        grams: 200, kcal: 120, protein_g: 3, carbs_g: 20, fat_g: 4,
        fiber_g: 0, sugar_g: 18, sodium_mg: 90, missing,
      },
      percent_of_2000_kcal: 6,
      provenance: { source_name: 'Open Food Facts' },
    });

    expect(build(lookup([])).canLog).toBe(true);
    expect(build(lookup(['protein'])).canLog).toBe(false);
    expect(build(lookup(['fat'])).canLog).toBe(false);
    // Fiber and sugar are optional in the log, so they do not block it.
    expect(build(lookup(['fiber', 'sugar'])).canLog).toBe(true);
  });

  it('offers the barcode scanner only where the browser can decode one', () => {
    // jsdom has no BarcodeDetector, which is the same situation as Safari and
    // desktop Firefox: the card must fall back to typed digits, not a dead button.
    expect(component.barcodeScannerSupported).toBe(false);
  });
});
