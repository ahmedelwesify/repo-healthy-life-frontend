import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WaterTracker } from './water-tracker';

describe('WaterTracker', () => {
  let component: WaterTracker;
  let fixture: ComponentFixture<WaterTracker>;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WaterTracker],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(WaterTracker);
    component = fixture.componentInstance;
    httpTesting = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    httpTesting.expectOne((request) => request.url.endsWith('/api/Water/today')).flush([]);
    httpTesting.expectOne((request) => request.url.endsWith('/api/Water/weekly')).flush([]);
    await fixture.whenStable();
  });

  afterEach(() => httpTesting.verify());

  it('links the first-run profile prompt to My Profile', () => {
    component.profileIncomplete = true;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('.profile-needed a');
    expect(link?.getAttribute('href')).toBe('/profile');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
