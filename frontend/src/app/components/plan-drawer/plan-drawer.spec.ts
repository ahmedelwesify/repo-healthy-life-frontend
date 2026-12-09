import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PlanDrawer } from './plan-drawer';
import { TranslationService } from '../../services/translation.service';

describe('PlanDrawer', () => {
  let component: PlanDrawer;
  let fixture: ComponentFixture<PlanDrawer>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanDrawer],
    }).compileComponents();

    fixture = TestBed.createComponent(PlanDrawer);
    component = fixture.componentInstance;

    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('reads a passed target as an overage, not a negative left', () => {
    const translation = TestBed.inject(TranslationService);

    expect(component.leftOrOver(-320)).toBe(320);
    expect(component.leftOrOver(120)).toBe(120);
    expect(component.leftOrOver(null)).toBe(0);

    expect(component.remainingLabel(-320, 'planKcalLeft', 'planKcalOver'))
      .toBe(translation.translate('planKcalOver'));
    expect(component.remainingLabel(120, 'planKcalLeft', 'planKcalOver'))
      .toBe(translation.translate('planKcalLeft'));
  });

  it('opens and closes the panel', () => {
    component.isOpen = true;
    component.close();

    expect(component.isOpen).toBeFalsy();
  });
});
