import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PlanDrawer } from './plan-drawer';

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

  it('opens and closes the panel', () => {
    component.isOpen = true;
    component.close();

    expect(component.isOpen).toBeFalsy();
  });
});
