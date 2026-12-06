import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslationService } from '../../services/translation.service';
import { FoodPhotoCard, FoodPhotoLogPayload } from '../../components/food-photo-card/food-photo-card';

type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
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
  id: string;
  name: string;
  brand: string;
  image: string | null;
  nutrients: Nutrients;
}

interface OFFProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  image_front_small_url?: string;
  nutriments?: Record<string, number | string | undefined>;
}

interface OFFResponse {
  products?: OFFProduct[];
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
}

@Component({
  selector: 'app-nutrition',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FoodPhotoCard,
  ],
  templateUrl: './nutrition.html',
  styleUrl: './nutrition.css',
})
export class Nutrition implements OnInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}
  readonly Math = Math;
  t(key: string): string { return this.translation.translate(key); }

  // Food search and daily log
  private readonly storageKey = 'healthy-life-nutrition-log-v1';
  private readonly planStorageKey = 'healthy-life-nutrition-plan-v1';
  searchQuery = '';
  quantity = 100;
  selectedMeal: MealType = 'Breakfast';
  foods: FoodResult[] = [];
  selectedFood: FoodResult | null = null;
  loggedFoods: LoggedFood[] = [];
  isLoading = false;
  hasSearched = false;
  errorMessage = '';
  storageMessage = '';
  private requestId = 0;

  readonly meals: MealType[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  readonly quickQuantities = [50, 100, 150, 200];

  // Meal plan and profile
  profile: UserProfile | null = null;
  weight = 0;
  weightInput = 0;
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
  private reminderInterval: ReturnType<typeof setInterval> | null = null;
  private lastReminderDate: Record<string, string> = {};

  ngOnInit(): void {
    this.loadLoggedFoods();
    this.loadProfile();
    this.loadPlan();
    this.loadReminderSettings();
    this.startReminderChecker();
  }

  ngOnDestroy(): void {
    if (this.reminderInterval !== null) {
      clearInterval(this.reminderInterval);
    }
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const params = new URLSearchParams({
        search_terms: query,
        search_simple: '1',
        action: 'process',
        json: '1',
        page_size: '24',
        fields: 'code,product_name,brands,image_front_small_url,nutriments',
      });

      const response = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?${params.toString()}`,
        { headers: { Accept: 'application/json' }, signal: controller.signal }
      );

      if (!response.ok) throw new Error('Food search failed.');
      const data = (await response.json()) as OFFResponse;
      if (requestId !== this.requestId) return;

      this.foods = (data.products ?? [])
        .map((product) => this.mapProduct(product))
        .filter((food): food is FoodResult => food !== null)
        .filter((food, index, list) =>
          list.findIndex((item) => item.id === food.id) === index
        );

      if (this.foods.length === 0) {
        this.errorMessage = this.t('nutSearchNone');
      }
    } catch (error) {
      if (requestId === this.requestId) {
        const name = (error as { name?: string } | null)?.name;
        this.errorMessage = this.t(
          name === 'AbortError'
            ? 'nutSearchTimeout'
            : name === 'TypeError'
              ? 'nutSearchOffline'
              : 'nutSearchServer'
        );
      }
    } finally {
      clearTimeout(timer);
      if (requestId === this.requestId) this.isLoading = false;
      // The app has no zone.js: tell Angular to redraw after the async search.
      this.cdr.markForCheck();
    }
  }

  private mapProduct(product: OFFProduct): FoodResult | null {
    const name = String(product.product_name ?? '').trim();
    const nutrients = product.nutriments ?? {};
    const calories = this.readNutrient(nutrients, 'energy-kcal_100g', 'energy-kcal');
    const protein = this.readNutrient(nutrients, 'proteins_100g', 'proteins');
    const carbs = this.readNutrient(nutrients, 'carbohydrates_100g', 'carbohydrates');
    const fat = this.readNutrient(nutrients, 'fat_100g', 'fat');

    if (!name || calories === null || protein === null || carbs === null || fat === null) {
      return null;
    }

    return {
      id: String(product.code ?? `${name}-${product.brands ?? ''}`),
      name,
      brand: String(product.brands ?? '').trim(),
      image: product.image_front_small_url || null,
      nutrients: {
        calories,
        protein,
        carbs,
        fat,
        fiber: this.readNutrient(nutrients, 'fiber_100g', 'fiber'),
        sugar: this.readNutrient(nutrients, 'sugars_100g', 'sugars'),
      },
    };
  }

  private readNutrient(
    nutrients: Record<string, number | string | undefined>,
    primary: string,
    fallback: string
  ): number | null {
    const raw = nutrients[primary] ?? nutrients[fallback];
    if (raw === undefined || raw === null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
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
      foodId: this.selectedFood.id,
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
    this.saveLoggedFoods();
    this.storageMessage = `${entry.name} added to ${entry.meal}.`;
  }

  /** Adds the estimate from the meal-photo card to today's log. */
  addPhotoEstimate(payload: FoodPhotoLogPayload): void {
    const entry: LoggedFood = {
      id: this.createId(),
      foodId: `photo-${payload.dishId}`,
      name: payload.name,
      brand: this.t('foodPhotoBrandLabel'),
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
    this.saveLoggedFoods();
    this.cdr.markForCheck();
  }

  deleteFood(id: string): void {
    this.loggedFoods = this.loggedFoods.filter((food) => food.id !== id);
    this.saveLoggedFoods();
    this.storageMessage = 'Food removed from today’s log.';
  }

  clearDailyLog(): void {
    if (this.todayFoods.length === 0) return;
    const todayIds = new Set(this.todayFoods.map((food) => food.id));
    this.loggedFoods = this.loggedFoods.filter((food) => !todayIds.has(food.id));
    this.saveLoggedFoods();
    this.plan = this.plan.map((meal) => ({ ...meal, eaten: false }));
    this.savePlan();
    this.storageMessage = 'Today’s food log has been cleared.';
  }

  foodsForMeal(meal: MealType): LoggedFood[] {
    return this.loggedFoods.filter((food) => food.meal === meal && this.isToday(food.loggedAt));
  }

  mealCalories(meal: MealType): number {
    return this.foodsForMeal(meal).reduce((sum, food) => sum + food.nutrients.calories, 0);
  }

  get todayFoods(): LoggedFood[] {
    return this.loggedFoods.filter((food) => this.isToday(food.loggedAt));
  }

  get totalCalories(): number { return this.total('calories'); }
  get totalProtein(): number { return this.total('protein'); }
  get totalCarbs(): number { return this.total('carbs'); }
  get totalFat(): number { return this.total('fat'); }

  private total(key: MacroKey): number {
    return this.todayFoods.reduce((sum, food) => sum + food.nutrients[key], 0);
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
    } catch {
      this.loggedFoods = [];
      this.storageMessage = 'Saved food log could not be read, so a new log was started.';
    }
  }

  private saveLoggedFoods(): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.loggedFoods));
    } catch {
      this.storageMessage = 'Could not save the food log in this browser.';
    }
  }

  private localDateKey(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  private loadPlan(): void {
    try {
      const saved = localStorage.getItem(this.planStorageKey);
      if (!saved) return;
      const data = JSON.parse(saved) as SavedPlan;
      if (!data || !Array.isArray(data.plan)) return;

      const plan = data.plan.filter((meal) =>
        meal && Number.isFinite(Number(meal.id))
        && typeof meal.food === 'string' && typeof meal.meal === 'string'
        && typeof meal.time === 'string' && Number.isFinite(Number(meal.quantity))
      );
      if (plan.length === 0) return;

      const favorites = data.favorites;
      if (favorites) {
        if (Array.isArray(favorites.breakfast)) this.favoriteBreakfast = favorites.breakfast;
        if (Array.isArray(favorites.lunch)) this.favoriteLunch = favorites.lunch;
        if (Array.isArray(favorites.snack)) this.favoriteSnack = favorites.snack;
        if (Array.isArray(favorites.dinner)) this.favoriteDinner = favorites.dinner;
      }

      // Tick marks belong to one day: a plan from an earlier day comes back unticked.
      const sameDay = data.savedOn === this.localDateKey(new Date());
      this.plan = plan.map((meal) => ({ ...meal, eaten: sameDay ? Boolean(meal.eaten) : false }));
      this.generated = true;
    } catch {
      // Ignore a saved meal plan that cannot be read.
    }
  }

  private savePlan(): void {
    try {
      const payload: SavedPlan = {
        generated: this.generated,
        plan: this.plan,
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
      this.storageMessage = 'Could not save the meal plan in this browser.';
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
      this.profileMessage =
        'Complete your profile first to calculate your personalized meal plan.';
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
        this.profileMessage =
          'Your date of birth is missing or invalid. Please complete your profile again.';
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
        this.profileMessage =
          'Your saved profile is incomplete. Please update your profile first.';
        return;
      }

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
      this.profileMessage = 'We could not read your saved profile. Please complete it again.';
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

  get proteinTarget(): number { return Math.round(this.weight * 1.6); }
  get fatTarget(): number { return Math.round((this.dailyTarget * 0.25) / 9); }
  get carbsTarget(): number {
    return Math.max(0, Math.round(
      (this.dailyTarget - this.proteinTarget * 4 - this.fatTarget * 9) / 4
    ));
  }

  updateWeight(): void {
    const newWeight = Number(this.weightInput);
    if (!Number.isFinite(newWeight) || newWeight < 1 || newWeight > 500) {
      this.message = 'Please enter a valid weight between 1 and 500 kg.';
      return;
    }
    if (!this.profile) {
      this.message = 'Complete your profile before updating your weight.';
      return;
    }

    const updatedProfile: UserProfile = { ...this.profile, currentWeightKg: newWeight };
    localStorage.setItem('healthyLifeProfile', JSON.stringify(updatedProfile));
    this.profile = updatedProfile;
    this.weight = newWeight;
    this.weightInput = newWeight;
    this.message = 'Weight saved. Your nutrition targets have been updated.';

    if (this.generated) {
      this.generatePlan();
      this.message = 'Weight saved and your meal plan has been recalculated.';
    }
  }

  private isMale(): boolean {
    return Number(this.gender) === 1;
  }

  // Generated meal plan
  get consumedCalories(): number {
    return this.plan.filter((meal) => meal.eaten)
      .reduce((total, meal) => total + meal.calories, 0);
  }
  get caloriesRemaining(): number {
    return Math.max(0, this.dailyTarget - this.consumedCalories);
  }
  get consumedProtein(): number {
    return this.plan.filter((meal) => meal.eaten)
      .reduce((total, meal) => total + meal.protein, 0);
  }
  get consumedCarbs(): number {
    return this.plan.filter((meal) => meal.eaten)
      .reduce((total, meal) => total + meal.carbs, 0);
  }
  get consumedFat(): number {
    return this.plan.filter((meal) => meal.eaten)
      .reduce((total, meal) => total + meal.fat, 0);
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

  generatePlan(): void {
    this.message = '';
    if (!this.profile) {
      this.message = 'Please complete your profile before generating a meal plan.';
      return;
    }

    const mealSelections = [
      { label: 'Breakfast', time: this.breakfastTime, foods: this.favoriteBreakfast },
      { label: 'Lunch', time: this.lunchTime, foods: this.favoriteLunch },
      { label: 'Snack', time: this.snackTime, foods: this.favoriteSnack },
      { label: 'Dinner', time: this.dinnerTime, foods: this.favoriteDinner },
    ];
    const missingMeals = mealSelections
      .filter((item) => item.foods.length === 0)
      .map((item) => item.label);
    if (missingMeals.length > 0) {
      this.message = `Please select at least one food for: ${missingMeals.join(', ')}.`;
      return;
    }

    // Remove entries created by the previous generated plan before replacing it.
    this.loggedFoods = this.loggedFoods.filter((food) => !food.id.startsWith('plan-'));
    this.saveLoggedFoods();

    let nextId = 1;
    const generatedPlan: PlannedMeal[] = [];
    for (const selection of mealSelections) {
      const items = this.createMealItems(
        nextId, selection.label, selection.time, selection.foods
      );
      generatedPlan.push(...items);
      nextId += items.length;
    }
    this.plan = generatedPlan;
    this.generated = true;
    this.message = 'Your meal plan has been generated with all the foods you selected.';
    this.saveReminderSettings();
    this.savePlan();
  }

  toggleEaten(id: number, checked: boolean): void {
    const target = this.plan.find((meal) => meal.id === id);
    if (!target) return;

    this.plan = this.plan.map((meal) =>
      meal.id === id ? { ...meal, eaten: checked } : meal
    );

    if (checked) {
      const updated = this.plan.find((meal) => meal.id === id);
      if (updated) this.syncPlannedMealToLog(updated);
      this.storageMessage = `${target.food} added to today's food log.`;
    } else {
      this.loggedFoods = this.loggedFoods.filter((food) => food.id !== `plan-${id}`);
      this.saveLoggedFoods();
      this.storageMessage = `${target.food} removed from today's food log.`;
    }

    this.savePlan();
  }

  private syncPlannedMealToLog(meal: PlannedMeal): void {
    const logId = `plan-${meal.id}`;
    const entry: LoggedFood = {
      id: logId,
      foodId: logId,
      name: meal.food,
      brand: 'Meal plan',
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
    this.saveLoggedFoods();
  }

  updateFood(id: number, foodName: string): void {
    const food = this.availableFoods.find((item) => item.name === foodName);
    if (!food) return;
    this.plan = this.plan.map((meal) => {
      if (meal.id !== id) return meal;
      const factor = Number(meal.quantity) / 100;
      return {
        ...meal,
        food: food.name,
        calories: Math.round(food.calories * factor),
        protein: Math.round(food.protein * factor * 10) / 10,
        carbs: Math.round(food.carbs * factor * 10) / 10,
        fat: Math.round(food.fat * factor * 10) / 10,
      };
    });
    const updated = this.plan.find((meal) => meal.id === id);
    if (updated?.eaten) this.syncPlannedMealToLog(updated);
    this.savePlan();
  }

  updateQuantity(id: number, quantityValue: number): void {
    const quantity = Number(quantityValue);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 3000) return;
    this.plan = this.plan.map((meal) => {
      if (meal.id !== id) return meal;
      const food = this.availableFoods.find((item) => item.name === meal.food);
      if (!food) return meal;
      const factor = quantity / 100;
      return {
        ...meal,
        quantity,
        calories: Math.round(food.calories * factor),
        protein: Math.round(food.protein * factor * 10) / 10,
        carbs: Math.round(food.carbs * factor * 10) / 10,
        fat: Math.round(food.fat * factor * 10) / 10,
      };
    });
    const updated = this.plan.find((meal) => meal.id === id);
    if (updated?.eaten) this.syncPlannedMealToLog(updated);
    this.savePlan();
  }

  updateTime(id: number, time: string): void {
    this.plan = this.plan.map((meal) =>
      meal.id === id ? { ...meal, time } : meal
    );
    this.saveReminderSettings();
    this.savePlan();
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
    this.saveReminderSettings();
    if (!('Notification' in window)) return;

    const enabled = [
      { category: 'breakfast' as const, label: 'Breakfast', time: this.breakfastTime, active: this.breakfastReminder },
      { category: 'lunch' as const, label: 'Lunch', time: this.lunchTime, active: this.lunchReminder },
      { category: 'snack' as const, label: 'Snack', time: this.snackTime, active: this.snackReminder },
      { category: 'dinner' as const, label: 'Dinner', time: this.dinnerTime, active: this.dinnerReminder },
    ];

    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

    for (const reminder of enabled) {
      if (!reminder.active || reminder.time !== currentTime) continue;
      const key = `${reminder.category}-${today}`;
      if (this.lastReminderDate[key] === today) continue;
      this.lastReminderDate[key] = today;
      void this.sendReminder(reminder.label);
    }
  }

  private async sendReminder(mealName: string): Promise<void> {
    if (!('Notification' in window)) {
      this.reminderMessage = `It's time for ${mealName.toLowerCase()}!`;
      return;
    }
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        this.reminderMessage =
          `Reminder enabled for ${mealName}, but browser notifications are blocked.`;
        return;
      }
    }
    if (Notification.permission === 'granted') {
      new Notification('Healthy Life 🍽️', {
        body: `It's time for ${mealName.toLowerCase()}!`,
      });
      this.reminderMessage = `Reminder sent: It's time for ${mealName.toLowerCase()}!`;
    } else {
      this.reminderMessage = `It's time for ${mealName.toLowerCase()}!`;
    }
  }

  enableReminders(): void {
    this.saveReminderSettings();
    if (!('Notification' in window)) {
      this.reminderMessage = 'This browser does not support notifications.';
      return;
    }
    Notification.requestPermission().then((permission) => {
      if (permission === 'granted') {
        this.reminderMessage =
          'Notifications enabled. Keep the website open to receive meal reminders.';
      } else {
        this.reminderMessage =
          'Notifications are blocked. Allow them in your browser settings.';
      }
    });
  }
}

