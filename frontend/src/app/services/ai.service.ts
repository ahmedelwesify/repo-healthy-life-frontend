import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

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

/**
 * Talks to the Python FastAPI AI service (AI_BASE, from config/app-config).
 *
 * Nothing in the UI calls this yet: it is groundwork for the AI screens.
 * Endpoint paths, request field names and response fields follow the AI
 * service's api.py contract.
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

    return this.http.post<VoiceLogResult>(`${this.baseUrl}/v1/log/voice`, form, {
      params: { day, dry_run: String(dryRun) },
    });
  }

  /** Asks the coach one question. The answer arrives whole, not streamed. */
  chat(message: string, lang: 'ar' | 'en', profile: ChatProfile | null): Observable<ChatReply> {
    return this.http.post<ChatReply>(`${this.baseUrl}/v1/chat`, {
      message,
      lang,
      profile,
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

  /** Suggestion chips for an empty conversation. */
  chatTopics(): Observable<{ topics: string[] }> {
    return this.http.get<{ topics: string[] }>(`${this.baseUrl}/v1/chat/topics`);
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
