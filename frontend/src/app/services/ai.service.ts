import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

/** Body sent to POST /water/predict. */
export interface WaterPredictionRequest {
  age_years: number;
  weight_kg: number;
}

/** Response of POST /water/predict. */
export interface WaterPrediction {
  model: string;
  predicted_plain_water_intake_liters_day: number;
  target_meaning: string;
  not_a_medical_requirement: boolean;
}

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
}

/**
 * Talks to the Python FastAPI AI service (environment.aiBase).
 *
 * Nothing in the UI calls this yet: it is groundwork for the AI screens.
 * Endpoint paths, request field names and response fields follow the AI
 * service's api.py contract.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.aiBase.replace(/\/+$/, '');

  /**
   * True when aiBase is a real http(s) URL.
   *
   * The production build ships the TODO_AI_SERVICE_URL placeholder until the AI
   * teammate deploys, and a value like that is not a URL: the browser would
   * resolve it against the site's own origin and get a 404. Callers check this
   * instead of sending a request that cannot succeed.
   */
  readonly configured = /^https?:\/\//i.test(environment.aiBase.trim());

  /** Predicts the daily plain-water intake in litres from age and weight. */
  predictWater(ageYears: number, weightKg: number): Observable<WaterPrediction> {
    const body: WaterPredictionRequest = {
      age_years: ageYears,
      weight_kg: weightKg,
    };
    return this.http.post<WaterPrediction>(`${this.baseUrl}/water/predict`, body);
  }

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
}
