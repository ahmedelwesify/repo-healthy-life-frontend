import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { AiService, FoodPrediction, WaterPrediction } from './ai.service';
import { environment } from '../../environments/environment';

describe('AiService', () => {
  let service: AiService;
  let httpMock: HttpTestingController;

  const aiBase = environment.aiBase.replace(/\/+$/, '');

  const waterResult: WaterPrediction = {
    model: 'water-v1',
    predicted_plain_water_intake_liters_day: 2.6,
    target_meaning: 'Enough for an average adult on a normal day.',
    not_a_medical_requirement: true,
  };

  const foodResult: FoodPrediction = {
    model: 'food-v1',
    predicted_dish: 'Koshari',
    selected_dish: 'Koshari',
    dish_id: 'koshari',
    confidence: 0.87,
    portion_multiplier: 1.5,
    top_suggestions: [
      { dish: 'Koshari', confidence: 0.87 },
      { dish: 'Hawawshi', confidence: 0.06 },
    ],
    reference_portion_g: 350,
    estimated_portion_g: 525,
    estimated_calories_kcal: 640,
    calories_per_100g_reference: 122,
    calorie_source: 'USDA FoodData Central',
    calorie_source_url: 'https://fdc.nal.usda.gov/',
    recipe_note: 'Cooked with oil and onions.',
    estimate_limit: 'An estimate from a photo, not a measurement.',
  };

  function createService(): AiService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    return TestBed.inject(AiService);
  }

  beforeEach(() => {
    service = createService();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('posts age_years and weight_kg to the water endpoint and returns the prediction', () => {
    let received: WaterPrediction | undefined;

    service.predictWater(22, 74).subscribe((value) => (received = value));

    const req = httpMock.expectOne(`${aiBase}/water/predict`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ age_years: 22, weight_kg: 74 });

    req.flush(waterResult);

    expect(received).toEqual(waterResult);
    expect(typeof received?.not_a_medical_requirement).toBe('boolean');
  });

  it('passes a water endpoint failure to the caller', () => {
    let status: number | undefined;

    service.predictWater(22, 74).subscribe({
      error: (error: { status: number }) => (status = error.status),
    });

    const req = httpMock.expectOne(`${aiBase}/water/predict`);
    req.flush({ detail: 'Model unavailable' }, { status: 503, statusText: 'Service Unavailable' });

    expect(status).toBe(503);
  });

  it('posts the photo as multipart form data with the real part names and no manual Content-Type', () => {
    const file = new File(['image-bytes'], 'meal.jpg', { type: 'image/jpeg' });
    let received: FoodPrediction | undefined;

    service
      .predictFood(file, 1.5, 'koshari')
      .subscribe((value) => (received = value));

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body instanceof FormData).toBe(true);

    const body = req.request.body as FormData;
    expect((body.get('image') as File).name).toBe('meal.jpg');
    expect(body.get('portion_multiplier')).toBe('1.5');
    expect(body.get('dish_id_override')).toBe('koshari');
    expect(body.has('file')).toBe(false);
    expect(body.has('dish_id')).toBe(false);
    expect(req.request.headers.has('Content-Type')).toBe(false);

    req.flush(foodResult);

    expect(received).toEqual(foodResult);
  });

  it('sends only the image when the optional food inputs are missing', () => {
    const file = new File(['image-bytes'], 'meal.png', { type: 'image/png' });

    service.predictFood(file).subscribe();

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    const body = req.request.body as FormData;
    expect((body.get('image') as File).name).toBe('meal.png');
    expect(body.has('portion_multiplier')).toBe(false);
    expect(body.has('dish_id_override')).toBe(false);

    req.flush(foodResult);
  });

  it('passes a food endpoint failure to the caller', () => {
    const file = new File(['image-bytes'], 'meal.jpg', { type: 'image/jpeg' });
    let status: number | undefined;

    service.predictFood(file).subscribe({
      error: (error: { status: number }) => (status = error.status),
    });

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    req.flush(
      { detail: 'Unsupported image' },
      { status: 422, statusText: 'Unprocessable Content' }
    );

    expect(status).toBe(422);
  });
});
