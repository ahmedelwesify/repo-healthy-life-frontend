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

  it('offers the barcode scanner only where the browser can decode one', () => {
    // jsdom has no BarcodeDetector, which is the same situation as Safari and
    // desktop Firefox: the card must fall back to typed digits, not a dead button.
    expect(component.barcodeScannerSupported).toBe(false);
  });
});
