import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Nutrition } from './nutrition';

describe('Nutrition', () => {
  let component: Nutrition;
  let fixture: ComponentFixture<Nutrition>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Nutrition],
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

  it('offers the barcode scanner only where the browser can decode one', () => {
    // jsdom has no BarcodeDetector, which is the same situation as Safari and
    // desktop Firefox: the card must fall back to typed digits, not a dead button.
    expect(component.barcodeScannerSupported).toBe(false);
  });
});
