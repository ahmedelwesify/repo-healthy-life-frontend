import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { AI_BASE, AI_BASE_CONFIGURED } from '../config/app-config';

/** One row of the model's alternative dishes in the food response. */
export interface FoodSuggestion {
  dish: string;
  /**
   * Catalog id for this dish. The service sends it, so a correction chip sends
   * back exactly the id the service knows instead of deriving one from the name.
   */
  dish_id?: string;
  confidence: number;
}

/** Estimated macros for the portion, as the AI service returns them. */
export interface FoodNutrition {
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number | null;
  sugar_g?: number | null;
}

/** One lighter alternative the food response suggests. */
export interface FoodSwap {
  from_dish: string;
  /** Null when the suggestion is not a catalog dish. */
  to_dish: string | null;
  to_name: string;
  reason: string;
  /** Per 100 g, not for the portion on the plate. */
  kcal_saved_per_100g: number;
}

/** Body of GET /v1/voice/status. */
export interface VoiceStatus {
  available: boolean;
  backend?: string;
  model?: string;
  hint?: string;
}

/** Body of POST /v1/log/voice. */
export interface VoiceLogResult {
  transcription?: { text: string; backend?: string; language?: string; audio_seconds?: number };
  parsed: VoiceParsed;
  /** Null on a dry run, which is what the app sends: it logs through its own paths. */
  logged: unknown;
}

/** The profile fields POST /v1/chat accepts. Every one is optional. */
export interface ChatProfile {
  weight_kg?: number;
  height_cm?: number;
  age_years?: number;
  sex?: string;
}

/** Today's totals as the app already shows them; the plan never re-estimates them. */
export interface DailyPlanLogged {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_ml: number;
  meals: number;
}

/** Body of POST /v1/daily-plan. */
export interface DailyPlanRequest {
  weight_kg: number;
  height_cm: number;
  age_years: number;
  sex?: 'male' | 'female';
  activity_level?: string;
  goal?: 'lose' | 'maintain' | 'gain';
  /** The goal the person chose in the app; without it the plan leaves water out. */
  water_target_ml?: number;
  logged?: DailyPlanLogged;
  day?: string;
}

/** What is left of a target after today's log. Water is null when no goal was sent. */
export interface DailyPlanRemaining {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_ml: number | null;
}

/** The catalog's numbers for the portion the plan suggests. */
export interface DailyPlanNutrition {
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
}

/** The one dish the plan suggests, already worded in Arabic by the service. */
export interface DailyPlanSuggestion {
  dish_id: string;
  name_en: string;
  name_ar: string;
  grams: number;
  nutrition: DailyPlanNutrition;
  reason_ar: string;
  reason_en: string;
}

/** Body of POST /v1/daily-plan. */
export interface DailyPlan {
  day: string;
  /** False when nothing was logged, so the card says that instead of showing gaps. */
  has_log: boolean;
  logged: DailyPlanLogged;
  targets: Record<string, number>;
  remaining: DailyPlanRemaining | null;
  suggestion: DailyPlanSuggestion | null;
  message_ar: string;
  message_en: string;
  disclaimer?: string;
}

/** Body of POST /v1/chat. Not streamed: one reply comes back when it is ready. */
/**
 * What the account holds for today, sent with the question.
 *
 * The coach used to be told nothing about the reader's day, so it answered from
 * an empty log of its own. These are the account's own numbers, taken from the
 * dashboard the page already loads.
 */
export interface ChatToday {
  date: string;
  water_ml: number | null;
  water_goal_ml: number | null;
  calories_consumed: number | null;
  calories_target: number | null;
  meals: number | null;
}

export interface ChatReply {
  reply: string;
  lang?: string;
  intent?: string;
  engine?: string;
  sources?: unknown[];
  cautions?: string[];
  disclaimers?: string[];
  /** A safety referral fired: show the reply and stop offering to continue. */
  blocked?: boolean;
}

/** The product block POST /v1/barcode/lookup returns. */
export interface BarcodeProduct {
  barcode: string;
  name: string;
  name_ar?: string | null;
  brands?: string | null;
  quantity?: string | null;
  serving_size?: string | null;
  serving_quantity_g?: number | null;
  image_url?: string | null;
}

/** Nutrition for the portion the service settled on, not per 100 g. */
export interface BarcodeNutrition {
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  /** Names of the label fields the product did not publish. */
  missing: string[];
}

/** Body of POST /v1/barcode/lookup. */
export interface BarcodeLookup {
  /** ok, incomplete or not_found. */
  status: string;
  needs_confirmation: boolean;
  barcode: string;
  product: BarcodeProduct | null;
  portion?: { grams: number; basis: string; unit: string } | null;
  nutrition: BarcodeNutrition | null;
  health?: { score: number; label: string } | null;
  percent_of_2000_kcal?: number | null;
  warnings?: string[];
  provenance?: {
    source_name?: string;
    source_url?: string;
    cached?: boolean;
    coverage_note?: string;
  } | null;
  disclaimer?: string;
}

/** What POST /v1/voice/parse understood from a typed sentence. */
export interface VoiceParsed {
  /** water, meal or unknown. */
  action: string;
  dish_id: string | null;
  dish_name: string | null;
  grams: number | null;
  ml: number | null;
  quantity_source?: string;
  confidence?: number;
  needs_clarification?: boolean;
  /** Already written in Egyptian Arabic by the service. */
  message_ar?: string;
  message_en?: string;
  matched?: string[];
  /**
   * The catalog's numbers for the portion above, same shape /food/predict
   * returns. Null for water and for anything the parser could not name.
   */
  nutrition?: {
    grams: number;
    kcal: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    sugar_g: number;
    sodium_mg: number;
  } | null;
}

/** Body of POST /water/predict. Weight and age are the only required fields. */
export interface WaterPredictionRequest {
  weight_kg: number;
  age_years: number;
  sex?: 'male' | 'female';
  height_cm?: number;
}

/** Response of POST /water/predict: litres per day. */
export interface WaterPrediction {
  model: string;
  /** Plain drinking water for the day, in litres. */
  predicted_plain_water_intake_liters_day: number;
  /** Everything the day needs, drinks and food included, in litres. */
  total_water_target_liters_day: number;
  range_liters_day: number[];
  target_meaning?: string;
  /** False when the service wants a clinician to look at it first. */
  not_a_medical_requirement?: boolean;
  status?: string;
  cautions?: string[];
}

/** Response of POST /food/predict. */
export interface FoodPrediction {
  model: string;
  predicted_dish: string;
  selected_dish: string;
  dish_id: string;
  confidence: number;
  portion_multiplier: number;
  top_suggestions: FoodSuggestion[];
  reference_portion_g: number;
  estimated_portion_g: number;
  estimated_calories_kcal: number;
  /** Missing on older service versions; the card then logs the macros as zero. */
  nutrition?: FoodNutrition;
  calories_per_100g_reference: number;
  calorie_source: string;
  calorie_source_url: string;
  recipe_note: string;
  estimate_limit: string;
  /** ok, unsure or not_food. Missing on older service versions. */
  status?: string;
  /** True for anything but ok, so the card asks which dish it really was. */
  needs_confirmation?: boolean;
  /** Up to four lighter alternatives. Missing or empty when there are none. */
  swaps?: FoodSwap[];
}


/** One marker in a lab report, as POST /v1/labs/read returns it. */
export interface LabValue {
  id: string;
  name_en: string;
  name_ar: string;
  value: number;
  unit: string;
  range_low: number | null;
  range_high: number | null;
  range_text: string;
  /** low, normal, high, or check when the printed unit could not be converted. */
  status: string;
  label_en: string;
  label_ar: string;
  explanation_en: string;
  explanation_ar: string;
  /** True when the range came from the report itself, not the built-in one. */
  range_from_report: boolean;
  converted_from?: string | null;
}

/** Body of POST /v1/labs/read and /v1/labs/read-text. */
export interface LabReport {
  /** ok, needs_text (a photo we could not read) or empty (no numbers found). */
  status: string;
  source: string;
  values: LabValue[];
  out_of_range: string[];
  out_of_range_count?: number;
  read_count?: number;
  unread_lines?: number;
  summary_ar: string;
  summary_en: string;
  not_medical_advice: boolean;
  disclaimer_ar: string;
  disclaimer_en: string;
  next_steps_ar: string;
  next_steps_en: string;
}

/** One reading the app sends to POST /v1/vitals/analyze. */
export interface VitalsReadingIn {
  kind: 'blood_pressure' | 'blood_sugar' | 'weight';
  date: string;
  systolic?: number;
  diastolic?: number;
  value?: number;
  context?: 'fasting' | 'after_meal' | 'random';
}

export interface VitalsPoint {
  date: string;
  systolic?: number | null;
  diastolic?: number | null;
  value?: number | null;
  context?: string | null;
}

/** One metric in the vitals read. */
export interface VitalsMetric {
  kind: string;
  title_ar: string;
  title_en: string;
  unit: string;
  count: number;
  latest: Record<string, number | string | null>;
  average?: Record<string, number>;
  change?: number;
  slope_per_week: number | null;
  /** improving, stable, worsening, up, down or no_trend. */
  direction: string;
  bmi?: number | null;
  category: { key: string; label_ar: string; label_en: string; severity: string };
  summary_ar: string;
  summary_en: string;
  points: VitalsPoint[];
  urgent?: boolean;
}

/** Body of POST /v1/vitals/analyze. */
export interface VitalsRead {
  status: string;
  metrics: VitalsMetric[];
  headline_ar: string;
  headline_en: string;
  attention_ar: string[];
  attention_en: string[];
  needs_doctor_now: boolean;
  not_medical_advice: boolean;
  disclaimer_ar: string;
  disclaimer_en: string;
  skipped?: number;
}

/** One over-the-counter option in the medicine guide. */
export interface MedicineOption {
  generic_en: string;
  generic_ar: string;
  brands: string[];
  form_en: string;
  form_ar: string;
  uses_en: string;
  uses_ar: string;
  cautions_en: string;
  cautions_ar: string;
  /** False for a self-care row (steam, a compress, a diet change) that is not a medicine. */
  otc: boolean;
  self_care?: boolean;
}

export interface MedicineNeed {
  id: string;
  title_en: string;
  title_ar: string;
  category?: string;
  options: MedicineOption[];
  doctor_if_en: string[];
  doctor_if_ar: string[];
  note_en: string;
  note_ar: string;
}

/** A group of topics in the browse list. */
export interface MedicineGroup {
  id: string;
  title_en: string;
  title_ar: string;
  needs: { id: string; title_en: string; title_ar: string }[];
}

/** Body of GET /v1/medicines/needs. */
export interface MedicineNeedsList {
  needs: { id: string; title_en: string; title_ar: string; category: string }[];
  categories: { id: string; title_en: string; title_ar: string }[];
}

/** Body of POST /v1/medicines/guide. */
export interface MedicineGuide {
  /** ok, referral (needs a doctor) or no_match. */
  status: string;
  /** exact, or closest when no keyword matched and the nearest topics are shown. */
  match?: string;
  match_note_ar?: string;
  match_note_en?: string;
  /** On no_match: every topic, grouped, so the user always has something to tap. */
  groups?: MedicineGroup[];
  query: string;
  needs: MedicineNeed[];
  safety_ar: string;
  safety_en: string;
  pharmacist_note_ar: string;
  pharmacist_note_en: string;
  disclaimer_ar: string;
  disclaimer_en: string;
  not_prescriptive: boolean;
  no_doses: boolean;
  referral_ar?: string;
  referral_en?: string;
  doctor_advice_ar?: string;
  doctor_advice_en?: string;
  message_ar?: string;
  message_en?: string;
  suggestions?: { id: string; title_ar: string; title_en: string }[];
}

/** What the coach opens a conversation with. */
export interface ChatWelcome {
  greeting: string;
  suggestions: string[];
  /** The service's own spelling of the name, when it sends one. */
  name: string;
}

/**
 * Talks to the AI service through the backend's proxy at AI_BASE (/api/ai).
 *
 * Every call carries the signed-in user's JWT, added by authInterceptor, and
 * nothing else: the backend holds the AI service's address and its key, and
 * takes the user from the token.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = AI_BASE;

  /**
   * True when aiBase is a real http(s) URL.
   *
   * The production build ships the TODO_AI_SERVICE_URL placeholder until the AI
   * teammate deploys, and a value like that is not a URL: the browser would
   * resolve it against the site's own origin and get a 404. Callers check this
   * instead of sending a request that cannot succeed.
   */
  readonly configured = AI_BASE_CONFIGURED;

  /**
   * Identifies the dish in a photo and estimates its calories.
   *
   * @param file the meal photo (camera or gallery, JPG/PNG/WebP, under 12 MB)
   * @param portionMultiplier optional portion size, 0.25 to 4.0, default 1.0
   * @param dishIdOverride optional dish the user picked to correct the model.
   *   Any dish id from GET /v1/catalog/dishes, e.g. koshari, ful_medames,
   *   fattah, taameya.
   */
  predictFood(
    file: File,
    portionMultiplier?: number,
    dishIdOverride?: string
  ): Observable<FoodPrediction> {
    const form = new FormData();
    form.append('image', file, file.name);

    if (portionMultiplier !== undefined && portionMultiplier !== null) {
      form.append('portion_multiplier', String(portionMultiplier));
    }

    if (dishIdOverride) {
      form.append('dish_id_override', dishIdOverride);
    }

    // Never set Content-Type by hand here: the browser has to add the
    // multipart boundary, and a manual header breaks the upload.
    return this.http.post<FoodPrediction>(`${this.baseUrl}/food/predict`, form);
  }

  /**
   * Estimates how much water this person needs in a day.
   *
   * The path has no /v1 prefix: /water/predict is the old service's route and is
   * kept as a compatibility shim, so it must be called exactly as written.
   */
  predictWater(request: WaterPredictionRequest): Observable<WaterPrediction> {
    return this.http.post<WaterPrediction>(`${this.baseUrl}/water/predict`, request);
  }

  /**
   * Reads a sentence the person typed, with no audio involved.
   *
   * This is the fallback when speech recognition is off, so it works on the
   * deployed site even when /v1/voice/status says voice is unavailable.
   */
  parseVoiceText(text: string): Observable<VoiceParsed> {
    return this.http.post<VoiceParsed>(`${this.baseUrl}/v1/voice/parse`, { text });
  }

  /** Whether the service can transcribe audio at all right now. */
  voiceStatus(): Observable<VoiceStatus> {
    return this.http.get<VoiceStatus>(`${this.baseUrl}/v1/voice/status`);
  }

  /**
   * Sends a short clip to be transcribed and parsed.
   *
   * Always called with dryRun: the service's own log is not the app's log, so the
   * app writes the entry itself through the paths it already uses.
   */
  logVoice(clip: Blob, day: string, dryRun = true): Observable<VoiceLogResult> {
    const extension = clip.type.includes('mp4') ? 'm4a' : clip.type.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('audio', clip, `clip.${extension}`);

    // The backend takes the user from the JWT and forwards the clip with the
    // id the AI service files it under, so nothing about the user is sent here.
    return this.http.post<VoiceLogResult>(`${this.baseUrl}/v1/log/voice`, form, {
      params: { day, dry_run: String(dryRun) },
    });
  }

  /**
   * Asks the coach one question. The answer arrives whole, not streamed.
   *
   * The service keeps the last few turns of a conversation for half an hour,
   * keyed by the user the backend forwards, which is what makes a follow-up
   * like "ساعدني" land on the question before it. The browser sends no user
   * id: the backend reads it from the JWT.
   */
  chat(message: string, lang: 'ar' | 'en', profile: ChatProfile | null, today: ChatToday | null = null): Observable<ChatReply> {
    return this.http.post<ChatReply>(`${this.baseUrl}/v1/chat`, {
      message,
      lang,
      profile,
      today,
      include_log_context: true,
    });
  }

  /**
   * What is left of today's targets, and one dish that fits the gap.
   *
   * The app sends its own totals rather than letting the service read a second
   * log, so the numbers on this card match the rest of the dashboard.
   */
  dailyPlan(request: DailyPlanRequest): Observable<DailyPlan> {
    return this.http.post<DailyPlan>(`${this.baseUrl}/v1/daily-plan`, request);
  }

  /**
   * The greeting the coach opens with, plus questions worth tapping.
   *
   * The service's payload is still settling, so the reply is read tolerantly:
   * a plain `greeting`, or `greeting_en` / `greeting_ar`, and suggestions as
   * strings or as objects carrying `title_en` / `title_ar`. Anything missing
   * comes back empty and the drawer uses its own words instead.
   */
  welcome(name: string, lang: 'ar' | 'en'): Observable<ChatWelcome> {
    return this.http
      .post<unknown>(`${this.baseUrl}/v1/chat/welcome`, { name, lang })
      .pipe(map((payload) => this.readWelcome(payload, lang)));
  }

  private readWelcome(payload: unknown, lang: 'ar' | 'en'): ChatWelcome {
    const record = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
    const preferred = lang === 'ar'
      ? [record['greeting_ar'], record['message_ar'], record['greeting'], record['message'], record['welcome']]
      : [record['greeting_en'], record['message_en'], record['greeting'], record['message'], record['welcome']];
    const greeting = preferred.map(text).find((value) => value.length > 0) ?? '';

    const raw = record['suggestions'] ?? record['questions'] ?? record['suggested_questions'];
    const suggestions = (Array.isArray(raw) ? raw : [])
      .map((item) => {
        if (typeof item === 'string') {
          return item.trim();
        }

        if (!item || typeof item !== 'object') {
          return '';
        }

        const entry = item as Record<string, unknown>;
        const arabic = text(entry['title_ar']) || text(entry['question_ar']);
        const english = text(entry['title_en']) || text(entry['question_en']);

        return lang === 'ar' ? arabic || english : english || arabic;
      })
      .filter((item) => item.length > 0)
      .slice(0, 3);

    return { greeting, suggestions, name: text(record['name']) };
  }

  /** Suggestion chips for an empty conversation. */
  chatTopics(): Observable<{ topics: string[] }> {
    return this.http.get<{ topics: string[] }>(`${this.baseUrl}/v1/chat/topics`);
  }

  /**
   * Reads a lab result the person uploaded.
   *
   * The service answers `needs_text` when a photo has no readable text, so the
   * card then asks for the values to be typed instead of guessing a number.
   */
  readLabFile(file: File, sex?: 'male' | 'female' | null): Observable<LabReport> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('lang', 'ar');

    if (sex) {
      form.append('sex', sex);
    }

    return this.http.post<LabReport>(`${this.baseUrl}/v1/labs/read`, form);
  }

  /** The same read, from values the person typed instead of a file. */
  readLabText(text: string, sex?: 'male' | 'female' | null): Observable<LabReport> {
    return this.http.post<LabReport>(`${this.baseUrl}/v1/labs/read-text`, {
      text,
      lang: 'ar',
      sex: sex ?? null,
    });
  }

  /** The direction of a run of blood pressure, sugar and weight readings. */
  analyzeVitals(request: {
    readings: VitalsReadingIn[];
    height_cm?: number | null;
    goal?: string | null;
  }): Observable<VitalsRead> {
    return this.http.post<VitalsRead>(`${this.baseUrl}/v1/vitals/analyze`, {
      ...request,
      lang: 'ar',
    });
  }

  /** Every topic the medicine guide covers, for the "more topics" list. */
  medicineNeeds(): Observable<MedicineNeedsList> {
    return this.http.get<MedicineNeedsList>(`${this.baseUrl}/v1/medicines/needs`);
  }

  /** Common over-the-counter options for a symptom or a need. */
  medicineGuide(query: string): Observable<MedicineGuide> {
    return this.http.post<MedicineGuide>(`${this.baseUrl}/v1/medicines/guide`, {
      query,
      lang: 'ar',
    });
  }

  /**
   * Looks a packaged product up by the digits under the bars.
   *
   * The service takes 6 to 20 digits and an optional weighed portion; without
   * one it uses the pack's serving size, or 100 g when the label has none.
   */
  lookupBarcode(barcode: string, grams?: number | null): Observable<BarcodeLookup> {
    const body: { barcode: string; grams?: number } = { barcode };

    if (typeof grams === 'number' && Number.isFinite(grams) && grams > 0) {
      body.grams = grams;
    }

    return this.http.post<BarcodeLookup>(`${this.baseUrl}/v1/barcode/lookup`, body);
  }
}

