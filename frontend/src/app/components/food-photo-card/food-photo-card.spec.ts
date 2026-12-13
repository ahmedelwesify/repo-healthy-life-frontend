import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { FoodPhotoCard, FoodPhotoLogPayload } from './food-photo-card';
import { FoodPrediction } from '../../services/ai.service';
import { TranslationService } from '../../services/translation.service';
import { AI_BASE } from '../../config/app-config';

describe('FoodPhotoCard', () => {
  let fixture: ComponentFixture<FoodPhotoCard>;
  let card: FoodPhotoCard;
  let httpMock: HttpTestingController;
  let translation: TranslationService;

  const aiBase = AI_BASE;

  const prediction: FoodPrediction = {
    model: 'food-v1',
    predicted_dish: 'Koshari',
    selected_dish: 'Koshari',
    dish_id: 'koshari',
    confidence: 0.87,
    portion_multiplier: 1,
    top_suggestions: [
      { dish: 'Koshari', confidence: 0.87 },
      { dish: 'Hawawshi', confidence: 0.06 },
      { dish: 'Pizza', confidence: 0.01 },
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

  function photo(name = 'meal.jpg', type = 'image/jpeg', bytes = 2048): File {
    return new File([new Uint8Array(bytes)], name, { type });
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    URL.createObjectURL = vi.fn(() => 'blob:meal');
    URL.revokeObjectURL = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FoodPhotoCard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    httpMock = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(FoodPhotoCard);
    card = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('rejects a file that is not JPG, PNG or WebP without calling the service', () => {
    card.acceptFile(photo('meal.gif', 'image/gif'));

    expect(card.errorKey).toBe('foodPhotoTypeError');
    expect(card.selectedFile).toBeNull();
    httpMock.expectNone(`${aiBase}/food/predict`);
  });

  it('rejects a photo larger than 12 MB without calling the service', () => {
    card.acceptFile(photo('meal.jpg', 'image/jpeg', 12 * 1024 * 1024 + 1));

    expect(card.errorKey).toBe('foodPhotoSizeError');
    expect(card.selectedFile).toBeNull();
    httpMock.expectNone(`${aiBase}/food/predict`);
  });

  it('shows a preview and the file details for a valid photo', () => {
    card.acceptFile(photo('meal.jpg', 'image/jpeg', 2.4 * 1024 * 1024));

    expect(card.errorKey).toBe('');
    expect(card.selectedFile?.name).toBe('meal.jpg');
    expect(card.previewUrl).toBe('blob:meal');
    expect(card.formatSize(2.4 * 1024 * 1024)).toBe('2.4');
  });

  it('sends the photo as multipart with portion 1 and no dish override', () => {
    card.acceptFile(photo());
    card.analyze();

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    expect(req.request.method).toBe('POST');

    const body = req.request.body as FormData;
    expect((body.get('image') as File).name).toBe('meal.jpg');
    expect(body.get('portion_multiplier')).toBe('1');
    expect(body.has('dish_id_override')).toBe(false);

    req.flush(prediction);

    expect(card.result?.selected_dish).toBe('Koshari');
    expect(card.isAnalyzing).toBe(false);
    expect(card.errorKey).toBe('');
  });

  it('shows a loading state while the request is in flight', () => {
    card.acceptFile(photo());
    card.analyze();

    expect(card.isAnalyzing).toBe(true);

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    req.flush(prediction);

    expect(card.isAnalyzing).toBe(false);
  });

  it('resends the photo with dish_id_override when a suggestion chip is picked', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    card.selectDish('Hawawshi');

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    const body = req.request.body as FormData;
    expect(body.get('dish_id_override')).toBe('hawawshi');
    expect(card.selectedDishId).toBe('hawawshi');

    req.flush({ ...prediction, selected_dish: 'Hawawshi', dish_id: 'hawawshi' });
    expect(card.result?.selected_dish).toBe('Hawawshi');
  });

  it('ignores a suggestion that is not one of the accepted dish ids', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    card.selectDish('Pizza');

    httpMock.expectNone(`${aiBase}/food/predict`);
    expect(card.selectedDishId).toBe('koshari');
  });

  it('sends the dish id the service sent, even for a dish the name map does not know', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({
      ...prediction,
      top_suggestions: [
        { dish: 'Molokhia', dish_id: 'molokhia', confidence: 0.6 },
        { dish: 'Koshari', dish_id: 'koshari', confidence: 0.3 },
      ],
    });

    card.selectDish(card.result!.top_suggestions[0]);

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    expect((req.request.body as FormData).get('dish_id_override')).toBe('molokhia');
    expect(card.selectedDishId).toBe('molokhia');
    req.flush(prediction);
  });

  it('asks again with the new portion multiplier', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    card.setMultiplier(2);

    const req = httpMock.expectOne(`${aiBase}/food/predict`);
    expect((req.request.body as FormData).get('portion_multiplier')).toBe('2');
    req.flush({
      ...prediction,
      portion_multiplier: 2,
      estimated_portion_g: 700,
      estimated_calories_kcal: 853,
    });

    expect(card.portionMultiplier).toBe(2);
    expect(card.result?.estimated_calories_kcal).toBe(853);
  });

  it('keeps the multiplier between 0.25 and 4', () => {
    card.acceptFile(photo());

    card.setMultiplier(9);
    expect(card.portionMultiplier).toBe(4);

    card.setMultiplier(0.1);
    expect(card.portionMultiplier).toBe(0.25);
  });

  it('maps 400, 413, 422, 503 and a network failure to error keys', () => {
    const cases: Array<{ status: number; key: string }> = [
      { status: 400, key: 'foodPhotoBadRequest' },
      { status: 413, key: 'foodPhotoTooLarge' },
      { status: 422, key: 'foodPhotoUnsupported' },
      { status: 503, key: 'foodPhotoUnavailable' },
    ];

    for (const item of cases) {
      card.acceptFile(photo());
      card.analyze();
      httpMock
        .expectOne(`${aiBase}/food/predict`)
        .flush({ detail: 'error' }, { status: item.status, statusText: 'Error' });

      expect(card.errorKey).toBe(item.key);
      expect(card.isAnalyzing).toBe(false);
    }

    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).error(new ProgressEvent('error'));

    expect(card.errorKey).toBe('foodPhotoOffline');
  });

  it('shows the timeout message when the service does not answer within 180 s', () => {
    vi.useFakeTimers();
    card.acceptFile(photo());
    card.analyze();

    const open = httpMock.match(`${aiBase}/food/predict`);
    expect(open.length).toBe(1);

    vi.advanceTimersByTime(180000);

    expect(card.errorKey).toBe('foodPhotoTimeout');
    expect(card.isAnalyzing).toBe(false);
    // The timed-out upload is aborted, so the backend should hold nothing to flush.
    expect(httpMock.match(`${aiBase}/food/predict`).length).toBe(0);
    httpMock.match(`${aiBase}/food/predict`).forEach((request) => request.flush(prediction));
  });

  it('survives a slow model answer that arrives well after the old 90 s limit', () => {
    vi.useFakeTimers();
    card.acceptFile(photo());
    card.analyze();
    vi.advanceTimersByTime(150000);
    expect(card.isAnalyzing).toBe(true);
    expect(card.errorKey).toBe('');
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);
    expect(card.result?.dish_id).toBe('koshari');
    expect(card.isAnalyzing).toBe(false);
  });

  it('logs the macros the service returns', () => {
    let payload: FoodPhotoLogPayload | undefined;
    card.estimateAdded.subscribe((value) => (payload = value));
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({
      ...prediction,
      nutrition: { protein_g: 18.26, carbs_g: 96, fat_g: 14, fiber_g: 7.5, sugar_g: 5 },
    });
    card.addToLog();
    expect(payload?.nutrients).toEqual({
      calories: 640, protein: 18.3, carbs: 96, fat: 14, fiber: 7.5, sugar: 5,
    });
  });

  it('logs zero macros when the service sends no nutrition block', () => {
    let payload: FoodPhotoLogPayload | undefined;
    card.estimateAdded.subscribe((value) => (payload = value));
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);
    card.addToLog();
    expect(payload?.nutrients.protein).toBe(0);
    expect(payload?.nutrients.fiber).toBeNull();
  });

  it('emits the estimate for the daily log with grams and calories', () => {
    let payload: FoodPhotoLogPayload | undefined;
    card.estimateAdded.subscribe((value) => (payload = value));

    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    card.meal = 'Lunch';
    card.addToLog();

    expect(payload?.dishId).toBe('koshari');
    expect(payload?.name).toBe('Koshari');
    expect(payload?.quantity).toBe(525);
    expect(payload?.meal).toBe('Lunch');
    expect(payload?.nutrients.calories).toBe(640);
    expect(payload?.nutrients.fiber).toBeNull();
    expect(card.logged).toBe(true);
  });

  it('clears the photo, the result and the errors on remove', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    card.removePhoto();

    expect(card.selectedFile).toBeNull();
    expect(card.previewUrl).toBeNull();
    expect(card.result).toBeNull();
    expect(card.errorKey).toBe('');
    expect(card.portionMultiplier).toBe(1);
  });

  it('keeps the analyze button disabled until a photo is chosen', () => {
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.photo-primary') as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    card.acceptFile(photo());
    fixture.detectChanges();

    expect(button.disabled).toBe(false);
  });

  it('renders the result block with the dish, the estimate label and the source', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush(prediction);

    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Koshari');
    expect(text).toContain(translation.translate('foodPhotoEstimateTag'));
    expect(text).toContain(translation.translate('foodPhotoCalories'));
    expect(text).toContain('USDA FoodData Central');
  });

  it('says it is not sure instead of showing calories when the service is unsure', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({ ...prediction, status: 'unsure', needs_confirmation: true });

    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(card.needsPick).toBe(true);
    expect(text).toContain(translation.translate('foodPhotoUnsureTitle'));
    expect(text).toContain(translation.translate('foodPhotoPickLabel'));
    // The three picks are offered, and no calorie number is shown for them.
    expect(text).toContain('Hawawshi');
    expect(text).not.toContain(translation.translate('foodPhotoCalories'));
    expect(text).not.toContain('640');
    expect(text).not.toContain(translation.translate('foodPhotoAddToLog'));
  });

  it('treats ambiguous and not_food the same way, with their own wording', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({ ...prediction, status: 'ambiguous' });

    fixture.detectChanges();
    expect(card.needsPick).toBe(true);
    expect(card.notFood).toBe(false);

    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({ ...prediction, status: 'not_food' });

    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(card.notFood).toBe(true);
    expect(text).toContain(translation.translate('foodPhotoNotFoodTitle'));
    // No plate to pick from, so the card offers no dish chips at all.
    expect(text).not.toContain(translation.translate('foodPhotoPickLabel'));
    expect(text).not.toContain('640');
  });

  it('keeps the confident result exactly as it was when the service is sure', () => {
    card.acceptFile(photo());
    card.analyze();
    httpMock.expectOne(`${aiBase}/food/predict`).flush({ ...prediction, status: 'ok' });

    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(card.needsPick).toBe(false);
    expect(text).toContain('Koshari');
    expect(text).toContain(translation.translate('foodPhotoCalories'));
    expect(text).toContain(translation.translate('foodPhotoAddToLog'));
    expect(text).not.toContain(translation.translate('foodPhotoUnsureTitle'));
  });

  it('adds water the typed sentence named to today\'s log', () => {
    card.voiceText = 'شربت نص لتر مية';
    card.parseTypedSentence();

    httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({
      action: 'water',
      dish_id: null,
      dish_name: null,
      grams: null,
      ml: 500,
      confidence: 0.9,
      needs_clarification: false,
      message_ar: 'سجلت 500 مل مية.',
    });

    const post = httpMock.expectOne((request) => request.url.endsWith('/api/Water'));
    expect(post.request.body).toEqual({ amountMl: 500 });
    post.flush({ succeeded: true, message: '', error: null, data: null });

    fixture.detectChanges();

    expect(card.voiceResult).toBe('سجلت 500 مل مية.');
  });

  it('logs a typed meal through the same payload the photo uses', () => {
    const logged: FoodPhotoLogPayload[] = [];
    card.estimateAdded.subscribe((payload) => logged.push(payload));

    card.voiceText = 'اكلت طبق كشري';
    card.parseTypedSentence();

    httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({
      action: 'meal',
      dish_id: 'koshari',
      dish_name: 'Koshari',
      grams: 350,
      ml: null,
      confidence: 0.7,
      needs_clarification: false,
      message_ar: 'سجلت كشري حوالي 350 جرام.',
      nutrition: {
        grams: 350,
        kcal: 388.5,
        protein_g: 15.8,
        carbs_g: 66.5,
        fat_g: 7.7,
        fiber_g: 8.8,
        sugar_g: 7,
        sodium_mg: 910,
      },
    });

    httpMock.expectNone((request) => request.url.endsWith('/api/Water'));

    expect(logged.length).toBe(1);
    expect(logged[0].dishId).toBe('koshari');
    expect(logged[0].quantity).toBe(350);
    expect(logged[0].nutrients.calories).toBe(389);
    expect(logged[0].nutrients.protein).toBe(15.8);
    expect(card.voiceResult).toBe('سجلت كشري حوالي 350 جرام.');
  });

  it('does not log a typed meal the service sent no numbers for', () => {
    const logged: FoodPhotoLogPayload[] = [];
    card.estimateAdded.subscribe((payload) => logged.push(payload));

    card.voiceText = 'اكلت طبق كشري';
    card.parseTypedSentence();

    httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({
      action: 'meal',
      dish_id: 'koshari',
      dish_name: 'Koshari',
      grams: 350,
      ml: null,
      confidence: 0.7,
      needs_clarification: false,
      message_ar: 'سجلت طبق كشري.',
      nutrition: null,
    });

    expect(logged.length).toBe(0);
    expect(card.voiceResult).toContain('Koshari');
    expect(card.voiceResult).toContain(translation.translate('voiceTextMealNotLogged'));
  });
  it('blocks invalid water amounts before anything is saved', () => {
    for (const ml of [20, 2500]) {
      card.voiceText = 'I drank water';
      card.parseTypedSentence();
      httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({ action: 'water', ml });
      httpMock.expectNone((req) => req.url.endsWith('/api/Water'));
      expect(card.voiceResult).toBe(translation.translate('voiceTextWaterRange'));
    }
  });

  it('writes the exact confirmed audio preview to the account once, without sending another clip', () => {
    (card as any).readHeard({ transcription: { text: 'I drank 250 ml of water' }, parsed: { action: 'water', ml: 250 } });
    expect(card.voiceHeardOpen).toBe(true);
    card.confirmVoice();
    card.confirmVoice();
    httpMock.expectNone(req => req.url.endsWith('/v1/log/voice'));
    const water = httpMock.expectOne(req => req.url.endsWith('/api/Water'));
    expect(water.request.body).toEqual({ amountMl: 250 });
    water.flush({ succeeded: true, data: null });
    expect(card.voiceHeardOpen).toBe(false);
  });

  it('asks for the amount instead of saving the service default guess', () => {
    card.voiceText = 'I drank 3 litres of water';
    card.parseTypedSentence();
    httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({
      action: 'water', ml: 250, quantity_source: 'default',
      message_en: 'Logged one glass of water (250 ml). Tell me the amount if it was different.',
    });
    httpMock.expectNone((req) => req.url.endsWith('/api/Water'));
    expect(card.voiceResult).toBe(translation.translate('voiceTextWaterAskAmount'));
  });

  it('saves a spoken amount the service read', () => {
    card.voiceText = 'I drank 500 ml of water';
    card.parseTypedSentence();
    httpMock.expectOne(`${aiBase}/v1/voice/parse`).flush({
      action: 'water', ml: 500, quantity_source: 'spoken', message_en: 'Logged 500 ml of water.',
    });
    const water = httpMock.expectOne((req) => req.url.endsWith('/api/Water'));
    expect(water.request.body).toEqual({ amountMl: 500 });
    water.flush({ succeeded: true, data: null });
  });

  it('refuses to open the microphone when voice logging is off in Settings', () => {
    localStorage.setItem('healthyLifeSettings', JSON.stringify({ voiceLogging: false }));
    const status = vi.spyOn(card['ai'], 'voiceStatus');

    card.startRecording();

    expect(status).not.toHaveBeenCalled();
    expect(card.voiceError).toBe(translation.translate('voiceOffInSettings'));
  });

  it('asks the service for the microphone again once voice logging is back on', () => {
    localStorage.setItem('healthyLifeSettings', JSON.stringify({ voiceLogging: false }));
    card.startRecording();
    expect(card.voiceError).toBe(translation.translate('voiceOffInSettings'));

    localStorage.setItem('healthyLifeSettings', JSON.stringify({ voiceLogging: true }));
    const status = vi.spyOn(card['ai'], 'voiceStatus').mockReturnValue(new Observable<{ available: boolean }>((sub: { next: (v: { available: boolean }) => void; complete: () => void }) => { sub.next({ available: false }); sub.complete(); }));

    card.startRecording();

    expect(status).toHaveBeenCalled();
  });

});
