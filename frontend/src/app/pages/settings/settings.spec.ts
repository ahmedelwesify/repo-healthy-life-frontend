import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Settings } from './settings';

describe('Settings', () => {
  let component: Settings;
  let fixture: ComponentFixture<Settings>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;

    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('keeps the Arabic name in the local profile and reads it back', () => {
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ currentWeightKg: 80 }));

    component.setNameAr('  أحمد  ');

    const saved = JSON.parse(localStorage.getItem('healthyLifeProfile') ?? '{}');
    expect(saved.nameAr).toBe('أحمد');
    // The rest of the cached profile is left alone.
    expect(saved.currentWeightKg).toBe(80);

    const again = TestBed.createComponent(Settings).componentInstance;
    expect(again.nameAr).toBe('أحمد');
  });

  it('removes the Arabic name when the field is cleared', () => {
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ nameAr: 'أحمد' }));

    component.setNameAr('   ');

    const saved = JSON.parse(localStorage.getItem('healthyLifeProfile') ?? '{}');
    expect(saved.nameAr).toBeUndefined();
  });
});