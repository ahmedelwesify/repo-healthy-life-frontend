import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { VitalsService } from './vitals.service';

describe('Weight history mutations', () => {
  let vitals: VitalsService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem('healthyLifeAuth', JSON.stringify({ token: 'test-session', userId: 'test-user' }));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    vitals = TestBed.inject(VitalsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('updates the specified record with only its new weight', async () => {
    const result = vitals.updateWeight(8, 78.5);
    const request = http.expectOne(req => req.url.endsWith('/api/weight/8') && req.method === 'PUT');
    expect(request.request.body).toEqual({ weightKg: 78.5 });
    request.flush({ succeeded: true, data: { id: 8, weightKg: 78.5 } });
    expect(await result).toBe(true);
  });

  it('requires a successful envelope and boolean result when removing a record', async () => {
    const refused = vitals.removeWeight(9);
    http.expectOne(req => req.url.endsWith('/api/weight/9') && req.method === 'DELETE')
      .flush({ succeeded: false, data: true });
    expect(await refused).toBe(false);
    const removed = vitals.removeWeight(9);
    http.expectOne(req => req.url.endsWith('/api/weight/9') && req.method === 'DELETE')
      .flush({ succeeded: true, data: true });
    expect(await removed).toBe(true);
  });
});
