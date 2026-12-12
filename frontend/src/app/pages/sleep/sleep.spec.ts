import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Sleep } from './sleep';
import { ConfirmService } from '../../services/confirm.service';

let confirmAnswer = true;
const asked: string[] = [];

describe('Sleep', () => {
  let component: Sleep;
  let fixture: ComponentFixture<Sleep>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Sleep],
      providers: [
        { provide: ConfirmService, useValue: { ask: (message: string) => { asked.push(message); return Promise.resolve(confirmAnswer); } } },
provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Sleep);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('asks before replacing a night that already has a record', async () => {
    confirmAnswer = false;
    asked.length = 0;
    component.records = [
      { id: 7, date: component.sleepDate, sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' },
    ];
    component.editingId = null;

    await component.saveSleep();

    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('already has a sleep record');
    http.expectNone(request => request.method === 'POST' || request.method === 'PUT');
  });

  it('saves once the replacement is confirmed', async () => {
    confirmAnswer = true;
    asked.length = 0;
    component.records = [
      { id: 7, date: component.sleepDate, sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' },
    ];
    component.editingId = null;

    void component.saveSleep();
    await Promise.resolve();
    await Promise.resolve();

    const put = http.expectOne(request => request.method === 'PUT');
    put.flush({ succeeded: true, data: { id: 7 } });
  });
});
