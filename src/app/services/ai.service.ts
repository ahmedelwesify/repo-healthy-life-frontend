import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

/** Body sent to POST /water/predict. */
export interface WaterPredictionRequest {
  age: number;
  weight: number;
}

/** Response of POST /water/predict. */
export interface WaterPrediction {
  predicted_plain_water_intake_liters_day: number;
  target_meaning: string;
  not_a_medical_requirement: string;
}

/** One row of the model's alternative dishes in the food response. */
export interface FoodSuggestion {
  dish: string;
  confidence: number;
  dish_id?: string;
}

/** Response of POST /food/predict. */
export interface FoodPrediction {
  predicted_dish: string;
  selected_dish: string;
  dish_id: string;
  confidence: number;
  top_suggestions: FoodSuggestion[];
  reference_portion_g: number;
  estimated_portion_g: number;
  estimated_calories_kcal: number;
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
 * The response interfaces follow the AI service contract; the request field
 * names (age, weight, file, portion_multiplier, dish_id) should be confirmed
 * against the service's /docs before the first screen uses them.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.aiBase.replace(/\/+$/, '');

  /** Predicts the daily plain-water intake in litres from age and weight. */
  predictWater(ageYears: number, weightKg: number): Observable<WaterPrediction> {
    const body: WaterPredictionRequest = { age: ageYears, weight: weightKg };
    return this.http.post<WaterPrediction>(`${this.baseUrl}/water/predict`, body);
  }

  /**
   * Identifies the dish in a photo and estimates its calories.
   *
   * @param file the meal photo (camera or gallery, under 12 MB)
   * @param portionMultiplier optional portion size, 0.25 to 4
   * @param dishIdOverride optional dish the user picked to correct the model
   */
  predictFood(
    file: File,
    portionMultiplier?: number,
    dishIdOverride?: string
  ): Observable<FoodPrediction> {
    const form = new FormData();
    form.append('file', file, file.name);

    if (portionMultiplier !== undefined && portionMultiplier !== null) {
      form.append('portion_multiplier', String(portionMultiplier));
    }

    if (dishIdOverride) {
      form.append('dish_id', dishIdOverride);
    }

    // Never set Content-Type by hand here: the browser has to add the
    // multipart boundary, and a manual header breaks the upload.
    return this.http.post<FoodPrediction>(`${this.baseUrl}/food/predict`, form);
  }
}
