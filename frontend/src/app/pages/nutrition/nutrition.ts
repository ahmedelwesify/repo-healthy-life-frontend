import { HlIcon } from '../../shared/hl-icon';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslationService } from '../../services/translation.service';
import { FoodPhotoCard, FoodPhotoLogPayload } from '../../components/food-photo-card/food-photo-card';
import { ProfileCacheService } from '../../services/profile-cache.service';
import { AiService, BarcodeLookup } from '../../services/ai.service';
import { AuthError, AuthService } from '../../services/auth.service';
import { NutritionEntriesService, SaveNutritionEntry, ServerNutritionEntry } from '../../services/nutrition-entries.service';
import { API_BASE } from '../../config/app-config';
import { trackByIdentity } from '../../shared/track-by';

type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

/**
 * The bit of the BarcodeDetector API the card uses.
 *
 * It ships in Chrome and Android Chrome and nowhere else yet, so it is typed
 * here and feature-detected rather than pulled in as a dependency.
 */
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'];

/** The barcode result, flattened for the template. */
interface BarcodeView {
  name: string;
  brand: string;
  grams: number | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  sugar: number | null;
  percentOfDay: number | null;
  source: string;
  note: string;
  /** True only when the service sent every macro for this portion, so it can be logged. */
  canLog: boolean;
}
type MacroKey = 'calories' | 'protein' | 'carbs' | 'fat';
type Goal = 'lose' | 'maintain' | 'gain';
type ActivityLevel = 'low' | 'moderate' | 'high';
type MealCategory = 'breakfast' | 'lunch' | 'snack' | 'dinner';

interface Nutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
}

interface FoodResult {
  id: number;
  name: string;
  brand: string;
  image: string | null;
  nutrients: Nutrients;
}

interface BackendFood {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  caloriesPer100g?: unknown;
  proteinPer100g?: unknown;
  carbsPer100g?: unknown;
  fatPer100g?: unknown;
}

interface LoggedFood {
  id: string;
  foodId: string;
  name: string;
  brand: string;
  image: string | null;
  quantity: number;
  meal: MealType;
  nutrients: Nutrients;
  loggedAt: string;
  /** The account's nutrition entry for this food, once it has one. */
  entryId?: number;
  /** True when the account cannot hold this food, so it lives here only. */
  localOnly?: boolean;
}

interface UserProfile {
  dateOfBirth: string;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  gender: number;
  activityLevel: number;
  goal: number;
}

interface FoodOption {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface PlannedMeal {
  id: number;
  meal: string;
  time: string;
  food: string;
  quantity: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  eaten: boolean;
}

interface MealPlanSummary {
  targetCalories: number | null;
  plannedCalories: number | null;
  totalCalories: number | null;
  consumedCalories: number | null;
  remainingCalories: number | null;
  proteinConsumed: number | null;
  carbsConsumed: number | null;
  fatConsumed: number | null;
  proteinTarget: number | null;
  carbsTarget: number | null;
  fatTarget: number | null;
  notice: string;
}

interface ReminderSettings {
  breakfast: boolean;
  lunch: boolean;
  snack: boolean;
  dinner: boolean;
}

interface SavedPlan {
  generated: boolean;
  plan: PlannedMeal[];
  favorites: Record<MealCategory, string[]>;
  savedOn: string;
  summary?: Omit<MealPlanSummary, 'notice'>;
  notice?: string;
}

@Component({
  selector: 'app-nutrition',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FoodPhotoCard, HlIcon],
  templateUrl: './nutrition.html',
  styleUrl: './nutrition.css',
})
export class Nutrition implements OnInit, OnDestroy {
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly http = inject(HttpClient);
  private readonly profileCache = inject(ProfileCacheService);
  private readonly auth = inject(AuthService);
  private readonly ai = inject(AiService);
  private readonly entries = inject(NutritionEntriesService);
  private readonly apiBase = API_BASE;

  constructor(public translation: TranslationService) {}
  readonly Math = Math;
  t(key: string): string { return this.translation.translate(key); }

  /**
   * The backend's notice sentence is in Arabic only, so it is never shown. The
   * app's own translated summary line (total, target and the gap) says the same
   * thing in the language the page is in.
   */
  get displayPlanNotice(): string {
    return this.planSummaryLine || this.t('nutritionNotice');
  }

  private formatKcal(value: number): string {
    return value.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }

  /**
   * The sum of the numbers the table prints, rounded the same way, so the line
   * under the plan can never disagree with the rows above it.
   */
  get planTotalCalories(): number {
    return this.plan.reduce((sum, item) => sum + (Number.isFinite(item.calories) ? Math.round(item.calories) : 0), 0);
  }

  /**
   * The plan total next to the target, in both directions: the plan lands above
   * the target as easily as below it, and the line has to say which one it is.
   */
  get planSummaryLine(): string {
    if (!this.generated || this.plan.length === 0) return '';
    const total = this.planTotalCalories;
    const target = this.dailyTarget;
    if (target <= 0) return this.t('nutritionPlanSummaryNoTarget').replace('{total}', this.formatKcal(total));
    const gap = Math.round(Math.abs(target - total) * 10) / 10;
    if (gap < 1) {
      return this.t('nutritionPlanSummaryEven')
        .replace('{total}', this.formatKcal(total))
        .replace('{target}', this.formatKcal(target));
    }
    const key = total > target ? 'nutritionPlanSummaryOver' : 'nutritionPlanSummaryShort';
    return this.t(key)
      .replace('{total}', this.formatKcal(total))
      .replace('{target}', this.formatKcal(target))
      .replace('{gap}', this.formatKcal(gap));
  }

  // Food search and daily log
  /**
   * Today's totals as the account holds them, from /api/nutrition/today-summary.
   * The endpoint counts only the meal-plan items marked as eaten, because food
   * added by hand in this browser is never sent anywhere. So it is a fallback
   * for a browser with no log of its own, never a replacement for one.
   */
  private accountToday: { calories: number; protein: number; carbs: number; fat: number } | null = null;

  private readonly storageKey = 'healthy-life-nutrition-log-v1';
  private readonly planStorageKey = 'healthy-life-nutrition-plan-v1';
  searchQuery = '';
  quantity = 100;
  selectedMeal: MealType = 'Breakfast';
  foods: FoodResult[] = [];
  selectedFood: FoodResult | null = null;
  loggedFoods: LoggedFood[] = [];
  foodsByMeal: Record<MealType, LoggedFood[]> = { Breakfast: [], Lunch: [], Dinner: [], Snack: [] };
  todayFoods: LoggedFood[] = [];
  isLoading = false;
  hasSearched = false;
  errorMessage = '';
  storageMessage = '';
  /**
   * Whether the last food added also reached the account.
   *
   * 'idle' means nothing was added yet this visit, 'saved' means the account
   * has it, 'local' means it is only in this browser and the page says so
   * instead of pretending it was saved.
   */
  private accountSave: 'idle' | 'saving' | 'saved' | 'local' = 'idle';
  private requestId = 0;

  readonly meals: MealType[] = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
  readonly quickQuantities = [50, 100, 150, 200];

  // Meal plan and profile
  profile: UserProfile | null = null;
  weight = 0;
  weightInput = 0;
  isSavingWeight = false;
  height = 0;
  gender = '';
  activity: ActivityLevel = 'moderate';
  goal: Goal = 'maintain';

  profileMessage = '';
  message = '';
  reminderMessage = '';

  availableFoods: FoodOption[] = [
    { name: 'Eggs', calories: 155, protein: 13, carbs: 1, fat: 11 },
    { name: 'Chicken', calories: 165, protein: 31, carbs: 0, fat: 4 },
    { name: 'Beef', calories: 250, protein: 26, carbs: 0, fat: 15 },
    { name: 'Rice', calories: 130, protein: 3, carbs: 28, fat: 0.3 },
    { name: 'Pasta', calories: 157, protein: 6, carbs: 31, fat: 1 },
    { name: 'Potatoes', calories: 87, protein: 2, carbs: 20, fat: 0.1 },
    { name: 'Bread', calories: 265, protein: 9, carbs: 49, fat: 3 },
    { name: 'Beans', calories: 127, protein: 9, carbs: 23, fat: 0.5 },
    { name: 'Tomatoes', calories: 18, protein: 1, carbs: 4, fat: 0.2 },
    { name: 'Cucumbers', calories: 15, protein: 1, carbs: 4, fat: 0.1 },
    { name: 'Bananas', calories: 89, protein: 1, carbs: 23, fat: 0.3 },
    { name: 'Apples', calories: 52, protein: 0.3, carbs: 14, fat: 0.2 },
    { name: 'Yogurt', calories: 61, protein: 4, carbs: 5, fat: 3 },
    { name: 'Oats', calories: 389, protein: 17, carbs: 66, fat: 7 },
    { name: 'Fish', calories: 140, protein: 24, carbs: 0, fat: 5 },
    { name: 'Cheese', calories: 265, protein: 18, carbs: 2, fat: 21 },
  ];

  breakfastOptions = ['Eggs', 'Beans', 'Bread', 'Cheese', 'Yogurt', 'Oats'];
  lunchOptions = [
    'Chicken', 'Beef', 'Fish', 'Rice', 'Pasta', 'Potatoes',
    'Tomatoes', 'Cucumbers',
  ];
  snackOptions = ['Bananas', 'Apples', 'Yogurt', 'Oats'];
  dinnerOptions = [
    'Eggs', 'Beans', 'Cheese', 'Bread', 'Potatoes', 'Yogurt', 'Chicken',
  ];

  favoriteBreakfast = ['Eggs', 'Bread'];
  favoriteLunch = ['Chicken', 'Rice'];
  favoriteSnack = ['Bananas', 'Yogurt'];
  favoriteDinner = ['Eggs', 'Potatoes'];

  breakfastTime = '08:00';
  lunchTime = '14:00';
  snackTime = '17:00';
  dinnerTime = '20:00';

  breakfastReminder = false;
  lunchReminder = false;
  snackReminder = false;
  dinnerReminder = false;

  reminders: ReminderSettings = {
    breakfast: false,
    lunch: false,
    snack: false,
    dinner: false,
  };

  generated = false;
  plan: PlannedMeal[] = [];
  planSummary: MealPlanSummary = this.emptyPlanSummary();
  groupedPlan: { meal: string; items: PlannedMeal[] }[] = [];
  planNotice = '';
  planLoading = false;
  planError = '';
  generateValidationMessage = '';
  private localWeightTargetsUpdated = false;
  private readonly localWeightTargetsOverrideKey = 'healthy-life-nutrition-local-weight-targets-v1';
  private reminderInterval: ReturnType<typeof setInterval> | null = null;
  private lastReminderDate: Record<string, string> = {};

  ngOnInit(): void {
    this.loadLoggedFoods();
    this.loadProfile();
    this.loadPlan();
    this.loadAccountToday();
    this.syncAccountEntries();
    this.loadReminderSettings();
    this.startReminderChecker();
    void this.refreshProfileCache();
  }

  /**
   * The profile is saved on the backend, and the local cache was only written
   * after the user opened the Profile page. Read it once from the API so the
   * plan does not ask for a profile that already exists.
   */
  private async refreshProfileCache(): Promise<void> {
    const before = localStorage.getItem('healthyLifeProfile');
    await this.profileCache.ensure();

    if (localStorage.getItem('healthyLifeProfile') !== before) {
      this.loadProfile();
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void {
    if (this.reminderInterval !== null) {
      clearInterval(this.reminderInterval);
    }

    // Never leave the camera on after the page is gone.
    this.stopBarcodeScan();
  }

  // Food search
  async searchFoods(): Promise<void> {
    const query = this.searchQuery.trim();
    this.selectedFood = null;
    this.quantity = 100;
    this.errorMessage = '';
    this.hasSearched = true;
    this.foods = [];

    if (query.length < 2) {
      this.errorMessage = this.t('nutSearchMin');
      return;
    }

    const requestId = ++this.requestId;
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.http.get<unknown>(`${this.apiBase}/api/FoodSearch/foods`, {
        params: { query },
      }));
      if (requestId !== this.requestId) return;
      const data = this.unwrapApi(response);
      const items = Array.isArray(data) ? data : [];
      this.foods = items
        .map((item) => this.mapBackendFood(item))
        .filter((food): food is FoodResult => food !== null)
        .filter((food, index, list) => list.findIndex((item) => item.id === food.id) === index);
      if (this.foods.length === 0) this.errorMessage = this.t('nutSearchNone');
    } catch (error) {
      if (requestId === this.requestId) this.errorMessage = this.getApiErrorMessage(error);
    } finally {
      if (requestId === this.requestId) this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  private unwrapApi(value: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const envelope = value as Record<string, unknown>;
    if (envelope['succeeded'] === false) throw new Error('Nutrition API request failed');
    return 'data' in envelope ? envelope['data'] : value;
  }

  private getApiErrorMessage(error: unknown): string {
    const status = (error as { status?: number } | null)?.status;
    if (status === 400 || status === 415) return this.t('nutritionApiValidationError');
    return this.t('nutritionApiError');
  }

  private mapBackendFood(value: unknown): FoodResult | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const item = value as BackendFood;
    const id = Number(item.id);
    const name = String(item.name ?? '').trim();
    const calories = Number(item.caloriesPer100g);
    const protein = Number(item.proteinPer100g);
    const carbs = Number(item.carbsPer100g);
    const fat = Number(item.fatPer100g);
    if (!Number.isInteger(id) || id <= 0 || !name ||
        ![calories, protein, carbs, fat].every((number) => Number.isFinite(number) && number >= 0)) return null;
    return {
      id,
      name,
      brand: '',
      image: null,
      nutrients: { calories, protein, carbs, fat, fiber: null, sugar: null },
    };
  }

  selectFood(food: FoodResult): void {
    this.selectedFood = food;
    this.quantity = 100;
    this.errorMessage = '';
  }

  setQuantity(value: number): void {
    this.quantity = Number(value);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.foods = [];
    this.selectedFood = null;
    this.quantity = 100;
    this.hasSearched = false;
    this.errorMessage = '';
    this.requestId++;
    this.isLoading = false;
  }

  get validQuantity(): boolean {
    return Number.isFinite(this.quantity) && this.quantity > 0 && this.quantity <= 10000;
  }

  private calc(key: MacroKey): number {
    if (!this.selectedFood || !this.validQuantity) return 0;
    return (this.selectedFood.nutrients[key] * this.quantity) / 100;
  }

  private calcOptional(key: 'fiber' | 'sugar'): number | null {
    const value = this.selectedFood?.nutrients[key];
    if (value === null || value === undefined || !this.validQuantity) return null;
    return (value * this.quantity) / 100;
  }

  get calories(): number { return this.calc('calories'); }
  get protein(): number { return this.calc('protein'); }
  get carbs(): number { return this.calc('carbs'); }
  get fat(): number { return this.calc('fat'); }
  get fiber(): number | null { return this.calcOptional('fiber'); }
  get sugar(): number | null { return this.calcOptional('sugar'); }

  addFoodToLog(): void {
    if (!this.selectedFood) {
      this.errorMessage = this.t('nutPickFood');
      return;
    }
    if (!this.validQuantity) {
      this.errorMessage = this.t('nutBadAmount');
      return;
    }

    const entry: LoggedFood = {
      id: this.createId(),
      foodId: String(this.selectedFood.id),
      name: this.selectedFood.name,
      brand: this.selectedFood.brand,
      image: this.selectedFood.image,
      quantity: this.quantity,
      meal: this.selectedMeal,
      nutrients: {
        calories: this.calories,
        protein: this.protein,
        carbs: this.carbs,
        fat: this.fat,
        fiber: this.fiber,
        sugar: this.sugar,
      },
      loggedAt: new Date().toISOString(),
    };

    this.loggedFoods = [entry, ...this.loggedFoods];
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
    this.savePlan();
    this.storageMessage = `${this.t('nutAddedToLog')}: ${entry.name} (${this.mealLabel(entry.meal)})`;
    this.pushFoodToAccount(entry);
  }

  // ---- Barcode: the digits under the bars, typed ----
  barcodeValue = '';
  barcodeGrams: number | null = null;
  isLookingUpBarcode = false;
  barcodeError = '';
  barcodeView: BarcodeView | null = null;

  // ---- Adding a looked-up product to today's log ----
  /** The meal the product goes into; starts on the one the clock points at. */
  barcodeMeal: MealType = this.mealForNow();
  barcodeLogged = false;

  // ---- Camera scanner for the digits field ----
  barcodeScanOpen = false;
  barcodeScanError = '';
  private barcodeStream: MediaStream | null = null;
  private barcodeScanTimer: number | null = null;
  private barcodeVideo: HTMLVideoElement | null = null;

  @ViewChild('barcodeVideo')
  set barcodeVideoRef(ref: ElementRef<HTMLVideoElement> | undefined) {
    this.barcodeVideo = ref?.nativeElement ?? null;
  }

  /** Only offered where the browser can actually decode a barcode from video. */
  get barcodeScannerSupported(): boolean {
    return typeof window !== 'undefined'
      && 'BarcodeDetector' in window
      && !!navigator.mediaDevices?.getUserMedia;
  }

  async startBarcodeScan(): Promise<void> {
    if (!this.barcodeScannerSupported || this.barcodeScanOpen) {
      return;
    }

    this.barcodeScanError = '';
    this.barcodeScanOpen = true;
    this.cdr.markForCheck();

    // Let the panel render before the video element is looked up.
    await new Promise((resolve) => requestAnimationFrame(resolve));

    try {
      this.barcodeStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
    } catch {
      this.barcodeScanError = this.t('barcodeScanDenied');
      this.stopBarcodeScan();
      return;
    }

    const video = this.barcodeVideo;

    if (!video) {
      this.stopBarcodeScan();
      return;
    }

    video.srcObject = this.barcodeStream;
    await video.play().catch(() => undefined);
    void this.scanFrame();
  }

  stopBarcodeScan(): void {
    if (this.barcodeScanTimer !== null) {
      clearTimeout(this.barcodeScanTimer);
      this.barcodeScanTimer = null;
    }

    this.barcodeStream?.getTracks().forEach((track) => track.stop());
    this.barcodeStream = null;

    if (this.barcodeVideo) {
      this.barcodeVideo.srcObject = null;
    }

    this.barcodeScanOpen = false;
    this.cdr.markForCheck();
  }

  /** One decode attempt, then another a quarter second later while the panel is open. */
  private async scanFrame(): Promise<void> {
    const video = this.barcodeVideo;

    if (!this.barcodeScanOpen || !video) {
      return;
    }

    const detector = await this.barcodeDetector();

    if (detector) {
      try {
        const found = await detector.detect(video);
        const digits = (found.find((code) => code.rawValue)?.rawValue ?? '').replace(/[^0-9]/g, '');

        if (digits.length >= 6) {
          this.barcodeValue = digits;
          this.stopBarcodeScan();
          this.lookupBarcode();
          return;
        }
      } catch {
        // A frame can fail while the camera is still warming up; try the next one.
      }
    }

    if (this.barcodeScanOpen) {
      this.barcodeScanTimer = window.setTimeout(() => void this.scanFrame(), 250);
    }
  }

  private async barcodeDetector(): Promise<BarcodeDetectorLike | null> {
    const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

    if (!ctor) {
      return null;
    }

    let formats = BARCODE_FORMATS;

    if (ctor.getSupportedFormats) {
      try {
        const supported = await ctor.getSupportedFormats();
        const usable = BARCODE_FORMATS.filter((format) => supported.includes(format));

        if (usable.length) {
          formats = usable;
        }
      } catch {
        // Keep the full list when the browser will not say what it supports.
      }
    }

    try {
      return new ctor({ formats });
    } catch {
      return null;
    }
  }

  /** The card needs a live AI service behind it, like the photo card. */
  get aiReady(): boolean {
    return this.ai.configured;
  }

  lookupBarcode(): void {
    const code = String(this.barcodeValue ?? '').replace(/[^0-9]/g, '');

    if (code.length < 6 || code.length > 20) {
      this.barcodeView = null;
      this.barcodeError = this.t('barcodeInvalid');
      return;
    }

    const grams = this.barcodeGrams === null ? null : Number(this.barcodeGrams);

    if (grams !== null && (!Number.isFinite(grams) || grams <= 0 || grams > 5000)) {
      this.barcodeError = this.t('barcodeGramsInvalid');
      return;
    }

    this.isLookingUpBarcode = true;
    this.barcodeError = '';
    this.barcodeView = null;
    this.barcodeLogged = false;

    this.ai.lookupBarcode(code, grams).subscribe({
      next: (result) => {
        this.isLookingUpBarcode = false;
        this.barcodeView = this.barcodeViewFrom(result);
        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        this.isLookingUpBarcode = false;
        const status = (error as { status?: number } | null)?.status;
        this.barcodeError = this.t(
          status === 422 ? 'barcodeInvalid'
            : status === 502 ? 'barcodeUpstream'
            : status === 0 ? 'barcodeOffline'
            : 'barcodeFailed',
        );
        this.cdr.markForCheck();
      },
    });
  }

  private barcodeViewFrom(result: BarcodeLookup): BarcodeView {
    const product = result?.product ?? null;
    const nutrition = result?.nutrition ?? null;
    const name = product?.name_ar || product?.name || this.t('barcodeUnknownProduct');
    const source = result?.provenance?.source_name ?? '';

    if (!nutrition) {
      return {
        name,
        brand: product?.brands ?? '',
        grams: null,
        kcal: null,
        protein: null,
        carbs: null,
        fat: null,
        fiber: null,
        sugar: null,
        percentOfDay: null,
        source,
        note: this.t('barcodeNoNutrition'),
        // No numbers for this portion: there is nothing honest to put in the log.
        canLog: false,
      };
    }

    // A label that does not publish every macro is not loggable: the service reports
    // the gaps in `missing` and fills the absent macro with 0, so logging it would put
    // invented zeros in the day's totals. Fiber and sugar are optional in the log.
    const missingMacro = (nutrition.missing ?? []).some(field =>
      ['energy', 'protein', 'carbohydrate', 'fat'].includes(field)
    );
    const macrosPresent =
      !missingMacro &&
      Number.isFinite(nutrition.kcal) &&
      Number.isFinite(nutrition.protein_g) &&
      Number.isFinite(nutrition.carbs_g) &&
      Number.isFinite(nutrition.fat_g);

    return {
      name,
      brand: product?.brands ?? '',
      grams: nutrition.grams,
      kcal: nutrition.kcal,
      protein: nutrition.protein_g,
      carbs: nutrition.carbs_g,
      fat: nutrition.fat_g,
      fiber: nutrition.fiber_g,
      sugar: nutrition.sugar_g,
      percentOfDay: result.percent_of_2000_kcal ?? null,
      source,
      note: this.t(macrosPresent ? 'barcodeNotePortion' : 'barcodeNoteIncomplete'),
      canLog: macrosPresent && nutrition.grams > 0,
    };
  }

  /**
   * Puts the looked-up product in today's log.
   *
   * Same entry and the same handler the photo and the typed meal use, with the
   * service's numbers for the portion that was looked up. The button only exists
   * when the response carried every macro for the portion, so nothing here is a guess.
   */
  addBarcodeToLog(): void {
    const view = this.barcodeView;

    if (!view || !view.canLog || view.grams === null || view.kcal === null) {
      return;
    }

    this.addPhotoEstimate({
      dishId: 'barcode',
      name: view.name,
      brand: view.brand || undefined,
      quantity: view.grams,
      meal: this.barcodeMeal,
      nutrients: {
        calories: view.kcal,
        protein: view.protein ?? 0,
        carbs: view.carbs ?? 0,
        fat: view.fat ?? 0,
        fiber: view.fiber,
        sugar: view.sugar,
      },
    });

    this.barcodeLogged = true;
    this.cdr.markForCheck();
  }

  /** The log has four meals; start on the one the clock points at. */
  private mealForNow(): MealType {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 11) return 'Breakfast';
    if (hour >= 11 && hour < 16) return 'Lunch';
    if (hour >= 16 && hour < 19) return 'Snack';
    return 'Dinner';
  }

  /** Adds the estimate from the meal-photo card, or a typed sentence, to today's log. */
  addPhotoEstimate(payload: FoodPhotoLogPayload): void {
    const entry: LoggedFood = {
      id: this.createId(),
      foodId: `photo-${payload.dishId}`,
      name: payload.name,
      brand: payload.brand ?? this.t('foodPhotoBrandLabel'),
      image: null,
      quantity: payload.quantity,
      meal: payload.meal,
      nutrients: {
        calories: payload.nutrients.calories,
        protein: payload.nutrients.protein,
        carbs: payload.nutrients.carbs,
        fat: payload.nutrients.fat,
        fiber: payload.nutrients.fiber,
        sugar: payload.nutrients.sugar,
      },
      loggedAt: new Date().toISOString(),
    };

    this.loggedFoods = [entry, ...this.loggedFoods];
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
    this.cdr.markForCheck();
    this.pushFoodToAccount(entry);
  }

  /**
   * Unmarks the plan item this food came from, so the plan and the log agree.
   *
   * A meal-plan item marked as eaten is what put an entry on the account, so
   * removing the entry without unmarking it would leave the plan claiming a food
   * that no longer counts anywhere. One tap on the row therefore clears both.
   */
  private releasePlanItem(entry: LoggedFood): void {
    const item = this.plan.find(meal =>
      meal.eaten
      && meal.meal === entry.meal
      && Math.round(meal.quantity) === Math.round(entry.quantity)
      && this.sameFoodName(meal.food, entry.name)
    );

    if (!item) {
      return;
    }

    this.plan = this.plan.map(meal => meal.id === item.id ? { ...meal, eaten: false } : meal);
    this.recomputeGroupedPlan();
    this.savePlan();

    this.http.put<unknown>(`${this.apiBase}/api/nutrition/meal-plan/items/${item.id}/eaten`, { isEaten: false })
      .subscribe({
        next: () => { this.cdr.markForCheck(); },
        error: () => {
          // The account did not take it, so the plan goes back to how it was and
          // the two are left saying the same thing.
          this.plan = this.plan.map(meal => meal.id === item.id ? { ...meal, eaten: true } : meal);
          this.recomputeGroupedPlan();
          this.savePlan();
          this.cdr.markForCheck();
        },
      });
  }

  async deleteFood(id: string): Promise<void> {
    const entry = this.loggedFoods.find((food) => food.id === id);
    if (!entry) return;

    // A food the account holds is deleted there too, and the row only goes when
    // that worked: a row that disappears while the account keeps the food would
    // be a lie about what is stored.
    if (entry.entryId) {
      if (!window.confirm(this.t('nutritionRemoveConfirm'))) return;

      const removed = await this.entries.remove(entry.entryId);
      if (!removed) {
        this.storageMessage = this.t('nutritionRemoveFailed');
        this.cdr.markForCheck();
        return;
      }
    }

    this.releasePlanItem(entry);
    this.loggedFoods = this.loggedFoods.filter((food) => food.id !== id);
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
    this.storageMessage = this.t('nutFoodRemoved');
    this.cdr.markForCheck();
  }

  clearDailyLog(): void {
    if (this.todayFoods.length === 0) return;
    const todayIds = new Set(this.todayFoods.map((food) => food.id));
    // Clearing the day clears the account's rows for it as well, or the two
    // would disagree about what was eaten.
    for (const food of this.todayFoods) {
      if (food.entryId) void this.entries.remove(food.entryId);
      this.releasePlanItem(food);
    }
    this.loggedFoods = this.loggedFoods.filter((food) => !todayIds.has(food.id));
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
    this.plan = this.plan.map((meal) => ({ ...meal, eaten: false }));
    this.recomputeGroupedPlan();
    this.planSummary.consumedCalories = null;
    this.planSummary.remainingCalories = null;
    this.planSummary.proteinConsumed = null;
    this.planSummary.carbsConsumed = null;
    this.planSummary.fatConsumed = null;
    this.savePlan();
    this.storageMessage = this.t('nutLogCleared');
  }

  foodsForMeal(meal: MealType): LoggedFood[] {
    return this.foodsByMeal[meal];
  }

  mealCalories(meal: MealType): number {
    return this.foodsByMeal[meal].reduce((sum, food) => sum + food.nutrients.calories, 0);
  }

  private recomputeLoggedFoods(): void {
    this.todayFoods = this.loggedFoods.filter(food => this.isToday(food.loggedAt));
    this.foodsByMeal = {
      Breakfast: this.todayFoods.filter(food => food.meal === 'Breakfast'),
      Lunch: this.todayFoods.filter(food => food.meal === 'Lunch'),
      Dinner: this.todayFoods.filter(food => food.meal === 'Dinner'),
      Snack: this.todayFoods.filter(food => food.meal === 'Snack'),
    };
  }

  // The local log already holds every meal the user logged by hand, every
  // photo estimate, and every plan item marked as eaten, so it is the one
  // complete source for today's intake. The backend summary counts only the
  // plan items, which made the number disagree with the progress bar.
  get dailyConsumedCalories(): number {
    return this.totalCalories;
  }
  get dailyConsumedProtein(): number {
    return this.totalProtein;
  }
  get dailyConsumedCarbs(): number {
    return this.totalCarbs;
  }
  get dailyConsumedFat(): number {
    return this.totalFat;
  }

  get totalCalories(): number { return this.total('calories'); }
  get totalProtein(): number { return this.total('protein'); }
  get totalCarbs(): number { return this.total('carbs'); }
  get totalFat(): number { return this.total('fat'); }

  private total(key: MacroKey): number {
    const local = this.todayFoods.reduce((sum, food) => sum + food.nutrients[key], 0);

    // Nothing logged in this browser today: the account may still know about
    // the plan meals eaten, and a zero would read as "ate nothing".
    if (this.todayFoods.length > 0 || !this.accountToday) {
      return local;
    }

    return this.accountToday[key] > 0 ? this.accountToday[key] : local;
  }

  /** True when the four summary cards are showing the account's numbers. */
  get totalsFromAccount(): boolean {
    return this.todayFoods.length === 0 && this.accountToday !== null && this.accountToday.calories > 0;
  }

  /**
   * Reads today's totals from the account once, for a browser with no log.
   * A failed read leaves the page exactly as it was: its own log is still there.
   */
  /**
   * Rebuilds today's rows from the account, which is the store the dashboard and
   * the summaries count.
   *
   * The account answers with the entries it holds, so a row the account has is
   * shown once from there and the local copy of it is dropped - the backend
   * decides what a day contains, including when two identical adds become one
   * entry. A row the account cannot hold (a photo estimate, a barcode lookup, a
   * meal-plan item) or one whose save has not landed yet stays here.
   */
  private syncAccountEntries(): void {
    void this.entries.forDay(new Date()).then((rows) => {
      if (!rows) return;

      const accountRows: LoggedFood[] = rows.map((row) => ({
        id: `entry-${row.id}`,
        foodId: String(row.foodId),
        name: row.foodName ?? this.t('nutritionEntryFallbackName'),
        brand: '',
        image: null,
        quantity: row.grams,
        meal: this.mealFromApi(row.mealType),
        nutrients: {
          calories: row.calories,
          protein: row.protein,
          carbs: row.carbs,
          fat: row.fat,
          fiber: null,
          sugar: null,
        },
        loggedAt: row.eatenAt ?? new Date().toISOString(),
        entryId: row.id,
      }));

      const heldByAccount = new Set(rows.map(row => row.id));
      // The account's row for a food is the one that counts. A plan item marked
      // eaten is written to the account as an entry, and the page keeps its own
      // mirror row for instant feedback; without this the day counted the same
      // food twice after a reload.
      const accountRowKeys = new Set(accountRows.map(row => this.foodRowKey(row)));
      const keptLocal = this.loggedFoods.filter((food) => {
        if (!this.isToday(food.loggedAt)) return true;
        if (food.entryId && heldByAccount.has(food.entryId)) return false;
        if (!food.entryId && accountRowKeys.has(this.foodRowKey(food))) return false;
        return true;
      });

      this.loggedFoods = [...accountRows, ...keptLocal];
      this.recomputeLoggedFoods();
      this.saveLoggedFoods();
      this.cdr.markForCheck();
    });
  }

  /** The same food, meal and portion: how a local row and an account row match. */
  private rowKey(name: string, meal: string, grams: number): string {
    return `${(name ?? '').trim().toLowerCase()}|${(meal ?? '').toLowerCase()}|${Math.round(Number(grams))}`;
  }

  private foodRowKey(food: LoggedFood): string {
    return this.rowKey(food.name, food.meal, food.quantity);
  }

  /** The account's meal word as this page's meal. */
  private mealFromApi(meal: string | null): MealType {
    switch ((meal ?? '').toLowerCase()) {
      case 'breakfast': return 'Breakfast';
      case 'lunch': return 'Lunch';
      case 'dinner': return 'Dinner';
      default: return 'Snack';
    }
  }

  private loadAccountToday(): void {
    this.http.get<unknown>(`${this.apiBase}/api/nutrition/today-summary`).subscribe({
      next: (response) => {
        try {
          const data = this.unwrapApi(response) as Record<string, unknown>;
          const calories = this.readOptionalNumber(data['calories'] ?? data['consumedCalories']);
          const protein = this.readOptionalNumber(data['proteinConsumed']);
          const carbs = this.readOptionalNumber(data['carbsConsumed']);
          const fat = this.readOptionalNumber(data['fatConsumed']);
          if (calories === null) {
            return;
          }
          this.accountToday = { calories, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 };
        } catch {
          this.accountToday = null;
        }
      },
      error: () => {
        this.accountToday = null;
      },
    });
  }

  private isToday(dateValue: string): boolean {
    const date = new Date(dateValue);
    const now = new Date();
    return date.getFullYear() === now.getFullYear()
      && date.getMonth() === now.getMonth()
      && date.getDate() === now.getDate();
  }

  private loadLoggedFoods(): void {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved) as LoggedFood[];
      this.loggedFoods = Array.isArray(parsed)
        ? parsed.filter((item) =>
            item && typeof item.id === 'string' && typeof item.name === 'string'
            && typeof item.loggedAt === 'string' && item.nutrients
          )
        : [];
      this.recomputeLoggedFoods();
    } catch {
      this.loggedFoods = [];
      this.recomputeLoggedFoods();
      this.storageMessage = this.t('nutLogReadError');
    }
  }

  private saveLoggedFoods(): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.loggedFoods));
    } catch {
      this.storageMessage = this.t('nutLogSaveError');
    }
  }

  /** What the log card says about where today's foods are kept. */
  get logSaveLine(): string {
    if (this.accountSave === 'saved') {
      return this.t('nutritionLogOnAccount');
    }

    if (this.accountSave === 'local') {
      return this.t('nutritionLogLocalOnly');
    }

    return this.t('nutritionLocalSaveInfo');
  }

  /**
   * Sends one food to the account, so it is not only in this browser.
   *
   * The backend keeps the name, the grams and the calories for a day and a
   * meal and nothing else, so the macros stay in the app's own log. A meal the
   * plan already sends to the account is left out here, or the account would
   * count it twice. A food the backend would refuse stays in the log and the
   * line under the heading says it is in this browser only, rather than
   * pretending it was saved.
   */
  private pushFoodToAccount(entry: LoggedFood): void {
    const body = this.accountEntryFor(entry);

    if (!body) {
      // No FoodItems row behind this food, so the account cannot hold it: a photo
      // estimate, a barcode lookup or a meal-plan item. It stays here and the card
      // says so instead of pretending it was saved.
      this.markLocalOnly(entry);
      return;
    }

    this.accountSave = 'saving';
    this.cdr.markForCheck();
    void this.entries.create(body).then((saved) => {
      this.accountSave = saved ? 'saved' : 'local';

      if (saved && typeof saved.id === 'number') {
        this.loggedFoods = this.loggedFoods.map((food) =>
          food.id === entry.id ? { ...food, entryId: saved.id, localOnly: false } : food
        );
        this.recomputeLoggedFoods();
        this.saveLoggedFoods();
        this.syncAccountEntries();
      } else {
        this.markLocalOnly(entry);
      }

      this.cdr.markForCheck();
    });
  }

  private markLocalOnly(entry: LoggedFood): void {
    this.accountSave = 'local';
    this.loggedFoods = this.loggedFoods.map((food) =>
      food.id === entry.id ? { ...food, localOnly: true } : food
    );
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
    this.cdr.markForCheck();
  }

  /** The POST body for a logged food, or null when the account cannot hold it. */
  private accountEntryFor(entry: LoggedFood): SaveNutritionEntry | null {
    const grams = Math.round(entry.quantity);
    const meal = entry.meal.toLowerCase();
    const foodId = Number(entry.foodId);

    if (!Number.isFinite(foodId) || foodId < 1) {
      return null;
    }

    if (grams < 1 || grams > 5000) {
      return null;
    }

    if (meal !== 'breakfast' && meal !== 'lunch' && meal !== 'dinner' && meal !== 'snack') {
      return null;
    }

    return { foodId, grams, mealType: meal, eatenAt: entry.loggedAt };
  }

  private localDateKey(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  private loadPlan(): void {
    try {
      const saved = localStorage.getItem(this.planStorageKey);
      if (saved) {
        const data = JSON.parse(saved) as SavedPlan;
        if (data?.summary) this.planSummary = { ...this.emptyPlanSummary(), ...data.summary };
        if (typeof data?.notice === 'string') this.planNotice = data.notice;
      }
    } catch { /* Ignore an invalid local selection cache. */ }

    this.planLoading = true;
    this.planError = '';
    this.http.get<unknown>(`${this.apiBase}/api/nutrition/meal-plan`).subscribe({
      next: response => {
        try {
          const data = this.unwrapApi(response);
          this.plan = this.parsePlan(data);
          this.recomputeGroupedPlan();
          this.generated = this.plan.length > 0;
          this.planError = '';
          this.savePlan();
        } catch {
          this.planError = this.t('nutritionApiReadError');
        }
        this.planLoading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        const status = (error as { status?: number } | null)?.status;
        if (status === 404) {
          this.plan = [];
          this.recomputeGroupedPlan();
          this.generated = false;
          this.planSummary = this.emptyPlanSummary();
          this.planNotice = '';
          this.planError = '';
        } else {
          this.planError = this.getApiErrorMessage(error);
        }
        this.planLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private emptyPlanSummary(): MealPlanSummary {
    return {
      targetCalories: null, plannedCalories: null, totalCalories: null, consumedCalories: null,
      remainingCalories: null, proteinConsumed: null, carbsConsumed: null,
      fatConsumed: null, proteinTarget: null, carbsTarget: null, fatTarget: null,
      notice: '',
    };
  }

  private parsePlan(value: unknown): PlannedMeal[] {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid plan payload');
    const data = value as Record<string, unknown>;
    this.planSummary = {
        targetCalories: this.readOptionalNumber(data['targetCalories']),
        plannedCalories: this.readOptionalNumber(data['plannedCalories']),
        totalCalories: this.readOptionalNumber(data['totalCalories']),
        consumedCalories: this.readOptionalNumber(data['consumedCalories']),
        remainingCalories: this.readOptionalNumber(data['remainingCalories']),
        proteinConsumed: this.readOptionalNumber(data['proteinConsumed']),
        carbsConsumed: this.readOptionalNumber(data['carbsConsumed']),
        fatConsumed: this.readOptionalNumber(data['fatConsumed']),
        proteinTarget: this.readOptionalNumber(data['proteinTarget']),
        carbsTarget: this.readOptionalNumber(data['carbsTarget']),
        fatTarget: this.readOptionalNumber(data['fatTarget']),
        notice: typeof data['notice'] === 'string' ? data['notice'] : '',
    };
    this.planNotice = this.planSummary.notice;
    const meals = data['meals'];
    if (!Array.isArray(meals)) throw new Error('Invalid plan meals');
    const rows: PlannedMeal[] = [];
    for (const mealValue of meals) {
      if (!mealValue || typeof mealValue !== 'object' || Array.isArray(mealValue)) throw new Error('Invalid meal');
      const meal = mealValue as Record<string, unknown>;
      if (!Array.isArray(meal['items'])) throw new Error('Invalid meal items');
      for (const itemValue of meal['items']) {
        if (!itemValue || typeof itemValue !== 'object' || Array.isArray(itemValue)) throw new Error('Invalid plan item');
        const item = itemValue as Record<string, unknown>;
        const id = Number(item['id']);
        const food = String(item['foodName'] ?? '').trim();
        const quantity = Number(item['quantityInGrams']);
        const calories = Number(item['calories']);
        const protein = Number(item['protein']);
        const carbs = Number(item['carbs']);
        const fat = Number(item['fat']);
        if (!Number.isInteger(id) || id <= 0 || !food ||
          ![quantity, calories, protein, carbs, fat].every(number => Number.isFinite(number) && number >= 0)) {
          throw new Error('Invalid plan item');
        }
        rows.push({
          id,
          meal: String(meal['mealType'] ?? ''),
          time: String(meal['scheduledTime'] ?? ''),
          food,
          quantity,
          calories,
          protein,
          carbs,
          fat,
          eaten: Boolean(item['isEaten']),
        });
      }
    }
    return rows;
  }

  private readOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  private savePlan(): void {
    try {
      const payload: SavedPlan = {
        generated: this.generated,
        plan: this.plan,
        summary: {
          targetCalories: this.planSummary.targetCalories,
          plannedCalories: this.planSummary.plannedCalories,
          totalCalories: this.planSummary.totalCalories,
          consumedCalories: this.planSummary.consumedCalories,
          remainingCalories: this.planSummary.remainingCalories,
          proteinConsumed: this.planSummary.proteinConsumed,
          carbsConsumed: this.planSummary.carbsConsumed,
          fatConsumed: this.planSummary.fatConsumed,
          proteinTarget: this.planSummary.proteinTarget,
          carbsTarget: this.planSummary.carbsTarget,
          fatTarget: this.planSummary.fatTarget,
        },
        notice: this.planNotice,
        favorites: {
          breakfast: this.favoriteBreakfast,
          lunch: this.favoriteLunch,
          snack: this.favoriteSnack,
          dinner: this.favoriteDinner,
        },
        savedOn: this.localDateKey(new Date()),
      };
      localStorage.setItem(this.planStorageKey, JSON.stringify(payload));
    } catch {
      this.storageMessage = this.t('nutPlanSaveError');
    }
  }

  private createId(): string {
    return globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  // Profile and calorie targets
  loadProfile(): void {
    const savedProfile = localStorage.getItem('healthyLifeProfile');
    if (!savedProfile) {
      this.profileMessage = this.t('nutProfileNeeded');
      return;
    }

    try {
      const data = JSON.parse(savedProfile) as Record<string, unknown>;
      let dateOfBirth = this.normalizeBirthDate(data['dateOfBirth']);

      if (!dateOfBirth) {
        const savedRegistration = localStorage.getItem('healthyLifeRegistration');
        if (savedRegistration) {
          try {
            const registration = JSON.parse(savedRegistration) as Record<string, unknown>;
            dateOfBirth = this.normalizeBirthDate(registration['dateOfBirth']);
          } catch {
            // A missing registration date is handled by validation below.
          }
        }
      }

      const height = Number(data['heightCm']);
      const currentWeight = Number(data['currentWeightKg']);
      const targetWeight = Number(data['targetWeightKg']);
      const gender = Number(data['gender']);
      const activityLevel = Number(data['activityLevel']);
      const goal = Number(data['goal']);

      if (!dateOfBirth) {
        this.profileMessage = this.t('nutProfileDobMissing');
        return;
      }

      if (
        !Number.isFinite(height) || height <= 0 ||
        !Number.isFinite(currentWeight) || currentWeight <= 0 ||
        !Number.isFinite(targetWeight) || targetWeight <= 0 ||
        ![1, 2].includes(gender) ||
        ![1, 2, 3, 4, 5].includes(activityLevel) ||
        ![1, 2, 3].includes(goal)
      ) {
        this.profileMessage = this.t('nutProfileIncomplete');
        return;
      }

      this.localWeightTargetsUpdated = localStorage.getItem(this.localWeightTargetsOverrideKey) === 'true';
      this.profile = {
        dateOfBirth,
        heightCm: height,
        currentWeightKg: currentWeight,
        targetWeightKg: targetWeight,
        gender,
        activityLevel,
        goal,
      };

      localStorage.setItem('healthyLifeProfile', JSON.stringify(this.profile));
      this.height = height;
      this.weight = currentWeight;
      this.weightInput = currentWeight;
      this.gender = String(gender);
      this.activity = this.normalizeActivity(activityLevel);
      this.goal = this.normalizeGoal(goal);
      this.profileMessage = '';
    } catch {
      this.profileMessage = this.t('nutProfileReadError');
    }
  }

  private normalizeBirthDate(value: unknown): string | null {
    if (typeof value !== 'string' || value.trim() === '') return null;

    const candidate = value.trim();
    let normalized: string | null = null;
    const dateOnly = candidate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const isoDateTime = candidate.match(
      /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/
    );
    const localizedDate = candidate.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);

    if (dateOnly) {
      normalized = candidate;
    } else if (isoDateTime) {
      normalized = isoDateTime[1];
    } else if (localizedDate) {
      const day = Number(localizedDate[1]);
      const month = Number(localizedDate[2]);
      const year = Number(localizedDate[3]);
      normalized = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    if (!normalized) return null;
    const [year, month, day] = normalized.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (date > today) return null;
    return normalized;
  }

  private normalizeGoal(value: number): Goal {
    switch (Number(value)) {
      case 1: return 'lose';
      case 2: return 'maintain';
      case 3: return 'gain';
      default: return 'maintain';
    }
  }

  private normalizeActivity(value: number): ActivityLevel {
    switch (Number(value)) {
      case 1:
      case 2: return 'low';
      case 3: return 'moderate';
      case 4:
      case 5: return 'high';
      default: return 'low';
    }
  }

  get goalLabel(): string {
    const keys: Record<Goal, string> = {
      lose: 'nutritionGoalLose',
      maintain: 'nutritionGoalMaintain',
      gain: 'nutritionGoalGain',
    };
    return this.t(keys[this.goal]);
  }

  get activityLabel(): string {
    const keys: Record<ActivityLevel, string> = {
      low: 'nutritionActivityLow',
      moderate: 'nutritionActivityModerate',
      high: 'nutritionActivityHigh',
    };
    return this.t(keys[this.activity]);
  }

  foodLabel(food: string): string {
    const normalized = food.trim().toLowerCase();
    const keys: Record<string, string> = {
      eggs: 'nutritionFoodEggs',
      beans: 'nutritionFoodBeans',
      bread: 'nutritionFoodBread',
      cheese: 'nutritionFoodCheese',
      yogurt: 'nutritionFoodYogurt',
      oats: 'nutritionFoodOats',
      chicken: 'nutritionFoodChicken',
      beef: 'nutritionFoodBeef',
      fish: 'nutritionFoodFish',
      rice: 'nutritionFoodRice',
      pasta: 'nutritionFoodPasta',
      potatoes: 'nutritionFoodPotatoes',
      tomatoes: 'nutritionFoodTomatoes',
      cucumbers: 'nutritionFoodCucumbers',
      bananas: 'nutritionFoodBananas',
      apples: 'nutritionFoodApples',
    };
    const key = keys[normalized];
    return key ? this.t(key) : food;
  }

  private recomputeGroupedPlan(): void {
    const order = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
    const groups = order
      .map(meal => ({ meal, items: this.plan.filter(item => item.meal.toLowerCase() === meal.toLowerCase()) }))
      .filter(group => group.items.length > 0);
    const known = new Set(order.map(meal => meal.toLowerCase()));
    const unknownMeals = [...new Set(this.plan.map(item => item.meal).filter(meal => !known.has(meal.toLowerCase())))];
    this.groupedPlan = [...groups, ...unknownMeals.map(meal => ({ meal, items: this.plan.filter(item => item.meal === meal) }))];
  }

  mealLabel(meal: string): string {
    const normalized = meal.trim().toLowerCase();
    const keys: Record<string, string> = {
      breakfast: 'nutritionBreakfast',
      lunch: 'nutritionLunch',
      snack: 'nutritionSnack',
      dinner: 'nutritionDinner',
    };
    const key = keys[normalized];
    return key ? this.t(key) : meal;
  }

  private getAge(birthDateValue: string): number {
    const birthDate = new Date(`${birthDateValue}T00:00:00`);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const birthdayNotReached =
      today.getMonth() < birthDate.getMonth() ||
      (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());
    if (birthdayNotReached) age--;
    return age;
  }

  get dailyTarget(): number {
    if (!this.localWeightTargetsUpdated && this.planSummary.targetCalories !== null) return this.planSummary.targetCalories;
    if (!this.profile || this.weight <= 0 || this.height <= 0) return 0;
    const age = this.getAge(this.profile.dateOfBirth);
    if (age < 0) return 0;

    const activityFactors: Record<number, number> = {
      1: 1.2, 2: 1.375, 3: 1.55, 4: 1.725, 5: 1.9,
    };
    const multiplier = activityFactors[this.profile.activityLevel];
    if (multiplier === undefined) return 0;

    const genderOffset = this.isMale() ? 5 : -161;
    const bmr = 10 * this.weight + 6.25 * this.height - 5 * age + genderOffset;
    const tdee = bmr * multiplier;
    if (this.goal === 'lose') return Math.round(tdee - 500);
    if (this.goal === 'gain') return Math.round(tdee + 500);
    return Math.round(tdee);
  }

  // The backend sets protein at 2.0 g per kg of body weight, so the fallback uses
  // the same constant: a second formula here printed 190 g where the server says
  // 238 g for the same profile. The server value still wins whenever it is known.
  get proteinTarget(): number { return !this.localWeightTargetsUpdated && this.planSummary.proteinTarget !== null ? this.planSummary.proteinTarget : Math.round(this.weight * 2.0); }
  get fatTarget(): number { return !this.localWeightTargetsUpdated && this.planSummary.fatTarget !== null ? this.planSummary.fatTarget : Math.round((this.dailyTarget * 0.25) / 9); }
  get carbsTarget(): number {
    return (!this.localWeightTargetsUpdated && this.planSummary.carbsTarget !== null) ? this.planSummary.carbsTarget : Math.max(0, Math.round(
      (this.dailyTarget - this.proteinTarget * 4 - this.fatTarget * 9) / 4
    ));
  }

  updateWeight(): void {
    const newWeight = Number(this.weightInput);
    if (!Number.isFinite(newWeight) || newWeight < 1 || newWeight > 500) {
      this.message = this.t('nutWeightInvalid');
      return;
    }
    if (!this.profile) {
      this.message = this.t('nutWeightProfileRequired');
      return;
    }

    const profile = this.profile;
    if (this.isSavingWeight) return;

    // The weight lives on the profile, so it is saved on the backend first:
    // the calorie goal, the meal plan and every other page read it from there.
    // A local-only copy left the server on the old number for good.
    this.isSavingWeight = true;
    this.message = '';
    this.auth
      .updateProfile({
        gender: Number(profile.gender),
        heightCm: profile.heightCm,
        targetWeightKg: profile.targetWeightKg,
        currentWeightKg: newWeight,
        activityLevel: Number(profile.activityLevel),
        goal: Number(profile.goal),
      })
      .subscribe({
        next: () => {
          this.isSavingWeight = false;
          const updatedProfile: UserProfile = { ...profile, currentWeightKg: newWeight };
          localStorage.setItem('healthyLifeProfile', JSON.stringify(updatedProfile));
          this.profile = updatedProfile;
          this.localWeightTargetsUpdated = true;
          localStorage.setItem(this.localWeightTargetsOverrideKey, 'true');
          this.planSummary.targetCalories = null;
          this.planSummary.proteinTarget = null;
          this.planSummary.carbsTarget = null;
          this.planSummary.fatTarget = null;
          this.weight = newWeight;
          this.weightInput = newWeight;
          this.message = this.t('nutWeightSaved');

          if (this.generated) {
            this.generatePlan();
            this.message = this.t('nutWeightSavedPlan');
          }
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          this.isSavingWeight = false;
          this.message = error instanceof AuthError && error.message
            ? error.message
            : this.t('nutWeightSaveFailed');
          this.cdr.markForCheck();
        },
      });
  }

  private isMale(): boolean {
    return Number(this.gender) === 1;
  }

  // Generated meal plan
  // The food log is the one complete record of today's intake, so these read it
  // directly. Two different totals for the same day could not agree before.
  get consumedCalories(): number {
    return this.dailyConsumedCalories;
  }
  get caloriesRemaining(): number {
    return Math.max(0, this.dailyTarget - this.dailyConsumedCalories);
  }
  get consumedProtein(): number {
    return this.dailyConsumedProtein;
  }
  get consumedCarbs(): number {
    return this.dailyConsumedCarbs;
  }
  get consumedFat(): number {
    return this.dailyConsumedFat;
  }

  toggleFood(category: MealCategory, food: string, checked: boolean): void {
    if (category === 'breakfast') {
      this.favoriteBreakfast = this.updateSelection(this.favoriteBreakfast, food, checked);
    } else if (category === 'lunch') {
      this.favoriteLunch = this.updateSelection(this.favoriteLunch, food, checked);
    } else if (category === 'snack') {
      this.favoriteSnack = this.updateSelection(this.favoriteSnack, food, checked);
    } else {
      this.favoriteDinner = this.updateSelection(this.favoriteDinner, food, checked);
    }
    this.savePlan();
  }

  private updateSelection(current: string[], food: string, checked: boolean): string[] {
    if (checked && !current.includes(food)) return [...current, food];
    if (!checked) return current.filter((item) => item !== food);
    return current;
  }

  private createMealItems(
    startId: number,
    meal: string,
    time: string,
    selectedFoods: string[]
  ): PlannedMeal[] {
    const items: PlannedMeal[] = [];
    const mealCalorieShares: Record<string, number> = {
      Breakfast: 0.25, Lunch: 0.35, Snack: 0.1, Dinner: 0.3,
    };
    const validFoods = selectedFoods
      .map((name) => this.availableFoods.find((item) => item.name === name))
      .filter((item): item is FoodOption => Boolean(item));
    const share = mealCalorieShares[meal] ?? 0.25;
    const calorieBudgetPerFood = validFoods.length > 0
      ? (this.dailyTarget * share) / validFoods.length
      : 0;

    selectedFoods.forEach((selectedFood) => {
      const food = this.availableFoods.find((item) => item.name === selectedFood);
      if (!food) return;
      const quantity = Math.max(10, Math.min(1000,
        Math.round((calorieBudgetPerFood / food.calories) * 100)
      ));
      const factor = quantity / 100;
      items.push({
        id: startId + items.length,
        meal,
        time,
        food: food.name,
        quantity,
        calories: Math.round(food.calories * factor),
        protein: Math.round(food.protein * factor * 10) / 10,
        carbs: Math.round(food.carbs * factor * 10) / 10,
        fat: Math.round(food.fat * factor * 10) / 10,
        eaten: false,
      });
    });
    return items;
  }

  async generatePlan(): Promise<void> {
    this.message = '';
    this.generateValidationMessage = '';
    this.planError = '';
    if (!this.profile) {
      this.message = this.t('nutProfileRequired');
      return;
    }

    const mealSelections = [
      { key: 'breakfast', label: 'Breakfast', names: this.favoriteBreakfast, time: this.breakfastTime, reminder: this.breakfastReminder },
      { key: 'lunch', label: 'Lunch', names: this.favoriteLunch, time: this.lunchTime, reminder: this.lunchReminder },
      { key: 'dinner', label: 'Dinner', names: this.favoriteDinner, time: this.dinnerTime, reminder: this.dinnerReminder },
      { key: 'snack', label: 'Snack', names: this.favoriteSnack, time: this.snackTime, reminder: this.snackReminder },
    ] as const;
    const required = mealSelections.filter(meal => meal.key !== 'snack');
    const missing = required.filter(meal => meal.names.length === 0).map(meal => meal.label);
    if (missing.length) {
      this.generateValidationMessage = `${this.t('nutSelectFoodFor')}: ${missing.join(', ')}`;
      this.message = this.generateValidationMessage;
      return;
    }

    this.planLoading = true;
    this.planError = '';
    try {
      const resolutionCache = new Map<string, Promise<{ name: string; id: number | null }>>();
      for (const meal of mealSelections) {
        for (const name of meal.names) {
          const cacheKey = name.trim().toLocaleLowerCase();
          if (!resolutionCache.has(cacheKey)) resolutionCache.set(cacheKey, this.resolveFoodName(name));
        }
      }
      const resolved = await Promise.all(mealSelections.map(async meal => {
        const results = await Promise.all(meal.names.map(name => resolutionCache.get(name.trim().toLocaleLowerCase())!));
        return { ...meal, resolved: results };
      }));
      const unresolved = resolved.flatMap(meal => meal.resolved
        .filter(item => item.id === null)
        .map(item => `${meal.label}: ${item.name}`));
      if (unresolved.length) {
        this.generateValidationMessage = `${this.t('nutFoodNotFound')}: ${unresolved.join(', ')}`;
        this.message = this.generateValidationMessage;
        return;
      }

      const body: Record<string, unknown> = {};
      for (const meal of resolved) {
        if (meal.key === 'snack' && meal.resolved.length === 0) continue;
        body[meal.key] = {
          foodItemIds: meal.resolved.map(item => item.id as number),
          mealTime: this.toApiMealTime(meal.time),
          isReminderEnabled: meal.reminder,
        };
      }
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.apiBase}/api/nutrition/meal-plan/generate`, body),
      );
      this.plan = this.parsePlan(this.unwrapApi(response));
      this.recomputeGroupedPlan();
      this.generated = this.plan.length > 0;
      this.generateValidationMessage = '';
      this.message = this.t('nutPlanGenerated');
      this.saveReminderSettings();
      this.savePlan();
    } catch (error) {
      this.planError = this.getApiErrorMessage(error);
    } finally {
      this.planLoading = false;
      this.cdr.markForCheck();
    }
  }

  private async resolveFoodName(name: string): Promise<{ name: string; id: number | null }> {
    for (const query of this.foodLookupQueries(name)) {
      try {
        const response = await firstValueFrom(this.http.get<unknown>(`${this.apiBase}/api/FoodSearch/foods`, {
          params: { query },
        }));
        const data = this.unwrapApi(response);
        const items = Array.isArray(data) ? data : [];
        const match = items.map(item => this.mapBackendFood(item))
          .find((food): food is FoodResult => food !== null && this.sameFoodName(food.name, name));
        if (match) return { name, id: match.id };
      } catch {
        // A candidate lookup can fail without preventing the remaining name variants.
      }
    }
    return { name, id: null };
  }

  private foodLookupQueries(name: string): string[] {
    const exact = name.trim().split(/\s+/)[0] ?? '';
    const stripS = exact.replace(/s$/i, '');
    const stripEs = exact.replace(/es$/i, '');
    return [...new Set([exact, stripS, stripEs].filter(Boolean))].slice(0, 3);
  }

  private toApiMealTime(time: string): string {
    return /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time;
  }

  private sameFoodName(backendName: string, selectedName: string): boolean {
    const normalize = (value: string) => value.trim().toLocaleLowerCase();
    const backend = normalize(backendName);
    const selected = normalize(selectedName);
    return (
      backend === selected ||
      backend === selected.replace(/s$/, '') ||
      backend === selected.replace(/es$/, '')
    );
  }

  toggleEaten(id: number, checked: boolean): void {
    const target = this.plan.find(meal => meal.id === id);
    if (!target) return;
    const previous = target.eaten;
    this.plan = this.plan.map(meal => meal.id === id ? { ...meal, eaten: checked } : meal);
    this.recomputeGroupedPlan();
    this.planSummary.consumedCalories = null;
    this.planSummary.remainingCalories = null;
    this.planSummary.proteinConsumed = null;
    this.planSummary.carbsConsumed = null;
    this.planSummary.fatConsumed = null;
    this.http.put<unknown>(`${this.apiBase}/api/nutrition/meal-plan/items/${id}/eaten`, { isEaten: checked }).subscribe({
      next: response => {
        try { this.unwrapApi(response); }
        catch { this.plan = this.plan.map(meal => meal.id === id ? { ...meal, eaten: previous } : meal); this.recomputeGroupedPlan(); this.planError = this.t('nutritionApiError'); }
        this.applyEatenSideEffects(target, checked);
        this.savePlan();
        // The account holds the entry for a meal eaten, so read the day back and
        // let its rows replace the local mirror. Un-marking has to take the
        // entry with it: the account kept counting a meal the plan no longer
        // says was eaten.
        void (checked ? Promise.resolve(true) : this.removeEntryFor(target))
          .then(() => this.syncAccountEntries());
        this.cdr.markForCheck();
      },
      error: error => {
        this.plan = this.plan.map(meal => meal.id === id ? { ...meal, eaten: previous } : meal);
        this.recomputeGroupedPlan();
        this.planError = this.getApiErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * Deletes the entry the account holds for this plan meal, matched on the same
   * food, meal and portion the item carries. The account gives an entry no plan
   * item id, so those three are what identifies it.
   */
  private async removeEntryFor(meal: PlannedMeal): Promise<boolean> {
    const rows = await this.entries.forDay(new Date());
    if (!rows) return false;
    const key = this.rowKey(meal.food, meal.meal, meal.quantity);
    const match = rows.find(row => this.rowKey(row.foodName ?? '', this.mealFromApi(row.mealType), row.grams) === key);
    if (!match) return false;
    return this.entries.remove(match.id);
  }

  private applyEatenSideEffects(target: PlannedMeal, checked: boolean): void {
    if (checked) {
      const updated = this.plan.find(meal => meal.id === target.id);
      if (updated) this.syncPlannedMealToLog(updated);
      this.storageMessage = `${target.food} ${this.t('nutLogAdded')}`;
    } else {
      this.loggedFoods = this.loggedFoods.filter(food => food.id !== `plan-${target.id}`);
      this.recomputeLoggedFoods();
      this.saveLoggedFoods();
      this.storageMessage = `${target.food} ${this.t('nutLogRemoved')}`;
    }
  }

  private syncPlannedMealToLog(meal: PlannedMeal): void {
    const logId = `plan-${meal.id}`;
    const entry: LoggedFood = {
      id: logId,
      foodId: logId,
      name: meal.food,
      brand: this.t('nutMealPlanBrand'),
      image: null,
      quantity: meal.quantity,
      meal: meal.meal as MealType,
      nutrients: {
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        fiber: null,
        sugar: null,
      },
      loggedAt: new Date().toISOString(),
    };
    this.loggedFoods = [entry, ...this.loggedFoods.filter((food) => food.id !== logId)];
    this.recomputeLoggedFoods();
    this.saveLoggedFoods();
  }

  /**
   * The plan's meal time as the table prints it. The account holds one time per
   * meal, so it belongs on the meal's heading, not on every row.
   */
  mealTimeLabel(time: string): string {
    const match = /^(\d{1,2}):(\d{2})/.exec((time ?? '').trim());
    if (!match) return '';
    const hour = Number(match[1]);
    const minute = match[2];
    if (!Number.isFinite(hour) || hour > 23) return '';
    const isPm = hour >= 12;
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour12}:${minute} ${this.t(isPm ? 'nutritionTimePm' : 'nutritionTimeAm')}`;
  }

  private loadReminderSettings(): void {
    const saved = localStorage.getItem('healthyLifeMealReminders');
    if (!saved) return;

    try {
      const data = JSON.parse(saved) as {
        enabled?: ReminderSettings;
        times?: Partial<Record<MealCategory, string>>;
      };
      this.reminders = {
        breakfast: data.enabled?.breakfast ?? false,
        lunch: data.enabled?.lunch ?? false,
        snack: data.enabled?.snack ?? false,
        dinner: data.enabled?.dinner ?? false,
      };
      this.breakfastReminder = this.reminders.breakfast;
      this.lunchReminder = this.reminders.lunch;
      this.snackReminder = this.reminders.snack;
      this.dinnerReminder = this.reminders.dinner;
      if (data.times?.breakfast) this.breakfastTime = data.times.breakfast;
      if (data.times?.lunch) this.lunchTime = data.times.lunch;
      if (data.times?.snack) this.snackTime = data.times.snack;
      if (data.times?.dinner) this.dinnerTime = data.times.dinner;
    } catch {
      // Ignore invalid saved reminder settings.
    }
  }

  saveReminderSettings(): void {
    this.reminders = {
      breakfast: this.breakfastReminder,
      lunch: this.lunchReminder,
      snack: this.snackReminder,
      dinner: this.dinnerReminder,
    };
    localStorage.setItem('healthyLifeMealReminders', JSON.stringify({
      enabled: this.reminders,
      times: {
        breakfast: this.breakfastTime,
        lunch: this.lunchTime,
        snack: this.snackTime,
        dinner: this.dinnerTime,
      },
    }));
  }

  private startReminderChecker(): void {
    this.reminderInterval = setInterval(() => this.checkReminders(), 30_000);
  }

  private checkReminders(): void {
    if (!('Notification' in window)) return;

    const enabled = [
      { category: 'breakfast' as const, label: 'Breakfast', time: this.breakfastTime, active: this.breakfastReminder },
      { category: 'lunch' as const, label: 'Lunch', time: this.lunchTime, active: this.lunchReminder },
      { category: 'snack' as const, label: 'Snack', time: this.snackTime, active: this.snackReminder },
      { category: 'dinner' as const, label: 'Dinner', time: this.dinnerTime, active: this.dinnerReminder },
    ];

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

    for (const reminder of enabled) {
      if (!reminder.active) continue;
      const [hour, minute] = reminder.time.split(':').map(Number);
      if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;
      // Fire once the meal time has arrived, so a reminder set for 14:00 still
      // reaches the user if the page was closed or asleep at 14:00 sharp.
      if (nowMinutes < hour * 60 + minute) continue;
      const key = `${reminder.category}-${today}`;
      if (this.lastReminderDate[key] === today) continue;
      this.lastReminderDate[key] = today;
      void this.sendReminder(reminder.label);
    }
  }

  private async sendReminder(mealName: string): Promise<void> {
    const text = `${this.t('nutReminderDue')} ${this.mealLabel(mealName)}`;

    if (!('Notification' in window)) {
      this.reminderMessage = text;
      return;
    }
    if (Notification.permission === 'default') {
      // Browsers ignore a permission prompt that no click asked for, so show
      // the reminder in the page and let the user enable notifications from
      // the reminders card instead.
      this.reminderMessage = text;
      return;
    }
    if (Notification.permission === 'granted') {
      new Notification('Healthy Life', { body: text });
      this.reminderMessage = text;
    } else {
      this.reminderMessage = text;
    }
  }

  enableReminders(): void {
    this.saveReminderSettings();
    if (!('Notification' in window)) {
      this.reminderMessage = this.t('nutReminderUnsupported');
      return;
    }
    Notification.requestPermission().then((permission) => {
      if (permission === 'granted') {
        this.reminderMessage = this.t('nutReminderEnabled');
      } else {
        this.reminderMessage = this.t('nutReminderBlocked');
      }
      this.cdr.markForCheck();
    });
  }
}

