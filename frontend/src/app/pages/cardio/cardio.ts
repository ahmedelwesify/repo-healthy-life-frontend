import { HlIcon } from '../../shared/hl-icon';
import { ChangeDetectorRef, Component, ElementRef, HostListener, inject, OnInit, viewChild, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { CommonModule, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslationService } from '../../services/translation.service';
import { API_BASE } from '../../config/app-config';
import { CardioService, SaveCardioSession, ServerCardioSession } from '../../services/cardio.service';
import { trackByIdentity } from '../../shared/track-by';
import { ConfirmService } from '../../services/confirm.service';
import { dateLabel } from '../../shared/date-label';

interface CardioExercise {
id: number;
name: string;
category: 'Indoor' | 'Outdoor' | 'Bodyweight';
type: 'Low Impact' | 'Moderate' | 'High Intensity';
description: string;
target: string;
difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
duration: string;
image: string;
}

interface CardioActivity {
id: number;
exerciseName: string;
intensity: CardioExercise['type'];
duration: number;
distance: number | null;
calories: number | null;
date: string;
server?: ServerCardioSession;
}

interface CardioWeekDay {
  date: string;
  durationMinutes: number | null;
}

interface TodayCardio {
  isDone: boolean;
  durationMinutes: number | null;
}

// Treadmill walking MET bands from the 2024 Adult Compendium of Physical Activities.
// https://pacompendium.com/wp-content/uploads/2024/01/2024-adult-compendium_1_2024.pdf (codes 17342-17366)
const TREADMILL_WALKING_MET_BANDS: ReadonlyArray<{ minSpeedKmh: number; maxSpeedKmh: number; met: number }> = [
  { minSpeedKmh: 0, maxSpeedKmh: 3.99, met: 3.0 },
  { minSpeedKmh: 4.0, maxSpeedKmh: 4.7, met: 3.5 },
  { minSpeedKmh: 4.8, maxSpeedKmh: 5.5, met: 3.8 },
  { minSpeedKmh: 5.6, maxSpeedKmh: 6.3, met: 4.8 },
  { minSpeedKmh: 6.4, maxSpeedKmh: 7.1, met: 5.8 },
  { minSpeedKmh: 7.2, maxSpeedKmh: 7.9, met: 6.8 },
  { minSpeedKmh: 8.0, maxSpeedKmh: 8.9, met: 8.3 },
  { minSpeedKmh: 9.0, maxSpeedKmh: 10.0, met: 9.8 },
  { minSpeedKmh: 10.1, maxSpeedKmh: Number.POSITIVE_INFINITY, met: 11.0 },
];

const LEVEL_WALKING_MET_BANDS: ReadonlyArray<{ minSpeedKmh: number; maxSpeedKmh: number; met: number }> = [
  { minSpeedKmh: 0, maxSpeedKmh: 3.99, met: 3.0 },
  { minSpeedKmh: 4.0, maxSpeedKmh: 4.7, met: 3.5 },
  { minSpeedKmh: 4.8, maxSpeedKmh: 5.5, met: 3.8 },
  { minSpeedKmh: 5.6, maxSpeedKmh: 6.3, met: 4.8 },
  { minSpeedKmh: 6.4, maxSpeedKmh: 7.1, met: 5.8 },
  { minSpeedKmh: 7.2, maxSpeedKmh: 7.9, met: 7.0 },
  { minSpeedKmh: 8.0, maxSpeedKmh: 8.9, met: 8.5 },
  { minSpeedKmh: 9.0, maxSpeedKmh: 10.0, met: 9.8 },
  { minSpeedKmh: 10.1, maxSpeedKmh: Number.POSITIVE_INFINITY, met: 11.0 },
];
@Component({
selector: 'app-cardio',
standalone: true,
imports: [CommonModule, FormsModule, DecimalPipe, HlIcon],
templateUrl: './cardio.html',
styleUrl: './cardio.css',
})
export class Cardio implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

readonly translation = inject(TranslationService);
private readonly http = inject(HttpClient);
private readonly cdr = inject(ChangeDetectorRef);
  private readonly cardio = inject(CardioService);
  private readonly confirm = inject(ConfirmService);
private readonly apiBase = API_BASE;
private readonly activitiesStorageKey = 'healthyLifeCardioActivities';
private todayState: TodayCardio | null = null;
private weeklyDays: CardioWeekDay[] | null = null;
private serverWeeklyTotal: number | null = null;
isLoading = true;
apiError = '';

ngOnInit(): void {
  this.loadActivities();
  this.loadCardioData();
}

private loadCardioData(): void {
  this.isLoading = true;
  this.apiError = '';
  let pending = 3;
  const finish = (): void => {
    pending -= 1;
    if (pending === 0) {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  };
  this.http.get<unknown>(`${this.apiBase}/api/Cardio/today`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
    next: response => {
      try { this.todayState = this.parseToday(response); }
      catch { this.apiError = this.translation.translate('cardioApiReadError'); }
      finish();
    },
    error: error => { this.apiError = this.getApiErrorMessage(error); finish(); },
  });
  // The week's sessions, so the history below is what the account holds rather
  // than only what this browser remembers.
  this.cardio.list(this.daysAgo(6), this.getLocalToday()).then(sessions => {
    if (sessions) {
      this.recentActivities = sessions
        .map(session => this.sessionToActivity(session))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
      this.persistActivities();
    }
    finish();
  });
  this.http.get<unknown>(`${this.apiBase}/api/Cardio/weekly`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
    next: response => {
      try {
        const weekly = this.parseWeekly(response);
        this.weeklyDays = weekly.days;
        this.serverWeeklyTotal = weekly.totalMinutes;
      } catch { this.apiError = this.translation.translate('cardioApiReadError'); }
      finish();
    },
    error: error => { this.apiError = this.getApiErrorMessage(error); finish(); },
  });
}

private unwrap(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const envelope = value as Record<string, unknown>;
  if (envelope['succeeded'] === false) throw new Error('Cardio API request failed');
  return 'data' in envelope ? envelope['data'] : value;
}

/**
 * Reads a field whatever its casing. The backend publishes no response
 * schema, so a PascalCase payload must not break the page.
 */
private field(record: Record<string, unknown>, name: string): unknown {
  const key = Object.keys(record).find(candidate => candidate.toLowerCase() === name.toLowerCase());
  return key ? record[key] : undefined;
}

/** Accepts a real boolean, or the 0/1 and "true"/"false" the API may send. */
private flag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true' || value.trim() === '1';
  return false;
}

private parseToday(value: unknown): TodayCardio {
  const data = this.unwrap(value);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid today cardio');
  const row = data as Record<string, unknown>;
  const isDone = this.flag(this.field(row, 'isDone'));
  const rawMinutes = this.field(row, 'durationMinutes');
  const durationMinutes = rawMinutes === null || rawMinutes === undefined ? null : Number(rawMinutes);
  if (typeof isDone !== 'boolean' || (durationMinutes !== null && (!Number.isInteger(durationMinutes) || durationMinutes < 0))) {
    throw new Error('Invalid today cardio shape');
  }
  return { isDone, durationMinutes };
}

private parseWeekly(value: unknown): { days: CardioWeekDay[]; totalMinutes: number } {
  const data = this.unwrap(value);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid cardio weekly');
  const row = data as Record<string, unknown>;
  const rawDays = this.field(row, 'days');
  if (!Array.isArray(rawDays)) throw new Error('Invalid cardio days');
  const totalMinutes = Number(this.field(row, 'totalMinutes'));
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) throw new Error('Invalid cardio weekly total');
  // A day the page cannot read is skipped, so one bad row never blanks the week.
  const days: CardioWeekDay[] = [];
  for (const value of rawDays) {
    const day = this.parseDay(value);
    if (day) days.push(day);
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return { days, totalMinutes };
}

  private parseDay(value: unknown): CardioWeekDay | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const day = value as Record<string, unknown>;
    const date = this.field(day, 'date');
    const raw = this.field(day, 'durationMinutes');
    const durationMinutes = raw === null || raw === undefined ? null : Number(raw);
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(date) ||
        (durationMinutes !== null && (!Number.isInteger(durationMinutes) || durationMinutes < 0))) return null;
    return { date: date.slice(0, 10), durationMinutes };
}

private isApiFailure(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    (value as Record<string, unknown>)['succeeded'] === false;
}

private getApiErrorMessage(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 400) return this.translation.translate('cardioApiValidationError');
  if (status === 401 || status === 403) return this.translation.translate('cardioApiAuthError');
  return this.translation.translate('cardioApiError');
}

get todayDone(): boolean { return this.todayState?.isDone ?? false; }
get todayDurationMinutes(): number | null { return this.todayState?.durationMinutes ?? null; }
get weekDays(): CardioWeekDay[] { return this.weeklyDays ?? []; }
/**
 * The week's minutes as the account on the server holds them. Null when that
 * read failed, so the card can say so instead of showing a confident zero.
 */
get weekTotalMinutes(): number | null {
  // The account sums the week from its own sessions, so nothing is added to it
  // here. Null when that read failed, so the card can say so rather than show a
  // confident zero.
  return this.serverWeeklyTotal;
}

private daysAgo(days: number): string {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** A session the account holds, in the shape this page lists. */
private sessionToActivity(session: ServerCardioSession): CardioActivity {
  return {
    id: session.id,
    exerciseName: session.activityId ?? this.translation.translate('cardioSessionFallbackName'),
    intensity: 'Moderate',
    duration: session.durationMinutes,
    distance: session.distanceKm,
    calories: session.calories,
    date: session.date ?? this.getLocalToday(),
    server: session,
  };
}

/** The account's word for the kind of exercise the reader picked. */
private activityTypeFor(exercise: CardioExercise): SaveCardioSession['activityType'] {
  const category = exercise.category.toLowerCase();
  return category === 'outdoor' || category === 'bodyweight' ? category : 'indoor';
}

/** The session's own day, written the way the reader writes dates. */
dateText(value: string | null): string {
  return dateLabel(value, this.translation.language());
}

private getLocalToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

private loadActivities(): void {
  try {
    const savedActivities = localStorage.getItem(this.activitiesStorageKey);
    if (!savedActivities) {
      this.recentActivities = [];
      return;
    }

    const parsed: unknown = JSON.parse(savedActivities);
    if (!Array.isArray(parsed)) {
      this.recentActivities = [];
      return;
    }

    this.recentActivities = parsed
      .filter((item): item is CardioActivity => {
        return !!item &&
          typeof item.id === 'number' &&
          typeof item.exerciseName === 'string' &&
          (item.intensity === undefined || item.intensity === 'Low Impact' || item.intensity === 'Moderate' || item.intensity === 'High Intensity') &&
          typeof item.duration === 'number' &&
          (item.distance === null || typeof item.distance === 'number') &&
          (item.calories === null || typeof item.calories === 'number') &&
          typeof item.date === 'string';
      })
      .map(activity => {
        const intensity = activity.intensity ?? 'Moderate';
        return {
          ...activity,
          intensity,
          calories: this.estimateCalories(intensity, activity.duration, activity.distance, activity.exerciseName),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  } catch {
    this.recentActivities = [];
    this.activityMessage = this.translation.translate('cardioErrorLoad');
  }
}

private persistActivities(): boolean {
  try {
    localStorage.setItem(
      this.activitiesStorageKey,
      JSON.stringify(this.recentActivities)
    );
    return true;
  } catch {
    this.activityMessage = this.translation.translate('cardioErrorSave');
    return false;
  }
}

translateExerciseName(name: string): string {
  const keys: Record<string, string> = {
    'Treadmill Walking': 'cardioTreadmillWalking', 'Treadmill Running': 'cardioTreadmillRunning',
    'Incline Walking': 'cardioInclineWalking', 'Stationary Cycling': 'cardioStationaryCycling',
    'Elliptical Machine': 'cardioEllipticalMachine', 'Rowing Machine': 'cardioRowingMachine',
    'Stair Climber': 'cardioStairClimber', 'Jump Rope': 'cardioJumpRope',
    'Outdoor Walking': 'cardioOutdoorWalking', 'Outdoor Running': 'cardioOutdoorRunning',
    'Jogging': 'cardioJogging', 'Outdoor Cycling': 'cardioOutdoorCycling',
    'Swimming': 'cardioSwimming', 'Hiking': 'cardioHiking', 'Outdoor Sprinting': 'cardioOutdoorSprinting',
    'Jumping Jacks': 'cardioJumpingJacks', 'Burpees': 'cardioBurpees',
    'Mountain Climbers': 'cardioMountainClimbers', 'High Knees': 'cardioHighKnees',
    'Butt Kicks': 'cardioButtKicks', 'Jump Squats': 'cardioJumpSquats',
    'Skater Jumps': 'cardioSkaterJumps', 'Shadow Boxing': 'cardioShadowBoxing',
    'Bear Crawl': 'cardioBearCrawl'
  };
  const key = keys[name];
  return key ? this.translation.translate(key) : name;
}

translateValue(value: string): string {
  const keys: Record<string, string> = {
    'All': 'cardioAll', 'Indoor': 'cardioIndoor', 'Outdoor': 'cardioOutdoor',
    'Bodyweight': 'cardioBodyweight', 'Low Impact': 'cardioLowImpact',
    'Moderate': 'cardioModerate', 'High Intensity': 'cardioHighIntensity',
    'Beginner': 'cardioBeginner', 'Intermediate': 'cardioIntermediate', 'Advanced': 'cardioAdvanced',
    'Cardiovascular Endurance': 'cardioTargetEndurance',
    'Cardiovascular Fitness & Lower Body': 'cardioTargetFitnessLower',
    'Cardiovascular Fitness & Legs': 'cardioTargetFitnessLegs',
    'Full Body & Cardiovascular Fitness': 'cardioTargetFullBodyFitness',
    'Glutes & Legs': 'cardioTargetGlutesLegs', 'Legs & Cardiovascular Endurance': 'cardioTargetLegsEndurance',
    'Legs & Cardiovascular Fitness': 'cardioTargetLegsFitness', 'Full Body': 'cardioTargetFullBody',
    'Core & Full Body': 'cardioTargetCoreFull', 'Legs & Core': 'cardioTargetLegsCore',
    'Hamstrings & Cardiovascular Fitness': 'cardioTargetHamstringsFitness',
    'Quadriceps & Glutes': 'cardioTargetQuadsGlutes',
    'Upper Body & Cardiovascular Fitness': 'cardioTargetUpperBodyFitness'
  };
  const key = keys[value];
  return key ? this.translation.translate(key) : value;
}

translateDescription(description: string): string {
  const keys: Record<string, string> = {
    'Walk at a comfortable pace using a treadmill.':'cardioDescTreadmillWalking',
    'Run at a steady or challenging pace on a treadmill.':'cardioDescTreadmillRunning',
    'Walk on an inclined treadmill to increase workout intensity.':'cardioDescInclineWalking',
    'Cycle using a stationary bike at a controlled pace.':'cardioDescStationaryCycling',
    'Use an elliptical machine for a low-impact full-body workout.':'cardioDescElliptical',
    'Perform continuous rowing movements using a rowing machine.':'cardioDescRowing',
    'Climb continuous steps using a stair climbing machine.':'cardioDescStairClimber',
    'Jump continuously using a skipping rope.':'cardioDescJumpRope',
    'Walk outdoors at a comfortable and consistent pace.':'cardioDescOutdoorWalking',
    'Run outdoors while maintaining a steady pace.':'cardioDescOutdoorRunning',
    'Perform light continuous running at a comfortable pace.':'cardioDescJogging',
    'Ride a bicycle outdoors at a consistent pace.':'cardioDescOutdoorCycling',
    'Swim continuously using a comfortable swimming style.':'cardioDescSwimming',
    'Walk along outdoor trails with varying terrain and elevation.':'cardioDescHiking',
    'Perform short bursts of fast running with recovery periods.':'cardioDescSprinting',
    'Perform repeated jumps while moving your arms and legs.':'cardioDescJumpingJacks',
    'Combine squats, plank positions, and jumps in one movement.':'cardioDescBurpees',
    'Alternate driving your knees toward your chest from a plank position.':'cardioDescMountainClimbers',
    'Run in place while lifting your knees toward hip level.':'cardioDescHighKnees',
    'Jog in place while bringing your heels toward your glutes.':'cardioDescButtKicks',
    'Perform squats followed by controlled vertical jumps.':'cardioDescJumpSquats',
    'Jump laterally from one leg to the other with controlled landings.':'cardioDescSkaterJumps',
    'Practice boxing movements and punches without a partner.':'cardioDescShadowBoxing',
    'Move forward and backward while maintaining a bear crawl position.':'cardioDescBearCrawl'
  };
  const key = keys[description];
  return key ? this.translation.translate(key) : description;
}


// Category Filters
readonly categories: string[] = [
'All',
'Indoor',
'Outdoor',
'Bodyweight',
];

readonly intensityFilters: string[] = [
'All',
'Low Impact',
'Moderate',
'High Intensity',
];

selectedCategory = 'All';
selectedIntensity = 'All';
searchTerm = '';

// Selected Exercise
selectedExercise: CardioExercise | null = null;

// Activity Recording Fields
activityDuration = 30;
activityDistance: number | null = null;
activityDate = this.getLocalToday();
activityMessage = '';
  /** True while the account is taking the session. */
  isSavingActivity = false;

// User activity history is loaded from LocalStorage.
recentActivities: CardioActivity[] = [];

// Activity Summary
get totalCalories(): number | null {
  // Sessions saved before the backend recorded calories carry none. They are
  // left out of the sum instead of turning the whole total into a dash: the
  // sessions that do have a figure are real and the card should show them.
  const known = this.recentActivities.filter(
    (activity) => typeof activity.calories === 'number' && Number.isFinite(activity.calories),
  );

  if (!known.length) return null;

  return known.reduce((total, activity) => total + (activity.calories ?? 0), 0);
}

get caloriesSummaryLabel(): string {
  return this.totalCalories === null
    ? this.translation.translate('cardioCaloriesNotTracked')
    : this.translation.translate('cardioCaloriesLocalEstimate');
}

private readProfileWeightKg(): number | null {
  try {
    const profile = JSON.parse(localStorage.getItem('healthyLifeProfile') ?? 'null') as { currentWeightKg?: unknown; weight?: unknown } | null;
    const rawWeight = profile?.currentWeightKg ?? profile?.weight;
    const weight = Number(rawWeight);
    return Number.isFinite(weight) && weight >= 20 && weight <= 300 ? weight : null;
  } catch { return null; }
}

private estimateCalories(type: CardioExercise['type'], durationMinutes: number, distanceKm: number | null = null, exerciseName = ''): number | null {
  const weightKg = this.readProfileWeightKg();
  if (weightKg === null) return null;
  let met: number;
  const normalizedExerciseName = exerciseName.toLowerCase();
  const isWalkingOrRunning = /walk|run|jog|sprint/.test(normalizedExerciseName);
  const isTreadmill = normalizedExerciseName.includes('treadmill');
  if (isWalkingOrRunning && distanceKm !== null && distanceKm > 0 && durationMinutes > 0) {
    const speedKmh = Math.round((distanceKm / (durationMinutes / 60)) * 10) / 10;
    const walkingBands = isTreadmill ? TREADMILL_WALKING_MET_BANDS : LEVEL_WALKING_MET_BANDS;
    met = walkingBands.find(band => speedKmh >= band.minSpeedKmh && speedKmh <= band.maxSpeedKmh)?.met
      ?? walkingBands[walkingBands.length - 1].met;
  } else {
    const lowerImpact = type === 'Low Impact';
    const highIntensity = type === 'High Intensity';
    if (normalizedExerciseName.includes('swim')) {
      met = highIntensity ? 8.0 : 5.8;
    } else if (normalizedExerciseName.includes('cycl')) {
      met = highIntensity ? 10.0 : lowerImpact ? 4.0 : 8.0;
    } else if (normalizedExerciseName.includes('row')) {
      met = highIntensity ? 8.5 : lowerImpact ? 4.8 : 7.0;
    } else if (normalizedExerciseName.includes('elliptical')) {
      met = 5.0;
    } else if (/weight|resistance|strength|lifting/.test(normalizedExerciseName)) {
      met = lowerImpact ? 3.5 : 5.0;
    } else if (isWalkingOrRunning) {
      const metByIntensity: Record<CardioExercise['type'], number> = {
        'Low Impact': 3.5,
        Moderate: 5.0,
        'High Intensity': 8.5,
      };
      met = metByIntensity[type];
    } else {
      met = 5.0;
    }
  }
  return Math.round(0.0175 * met * weightKg * durationMinutes);
}

/**
 * Distance only exists for sessions logged on this device; the server keeps
 * minutes. With nothing logged the honest value is "not known", shown as a
 * dash like the other cards, not 0.0 next to real minutes.
 */
get totalDistance(): number | null {
  const known = this.recentActivities.filter(
    (activity) => typeof activity.distance === 'number',
  );

  // Nothing logged, or nothing logged with a distance: the honest answer is a
  // dash, not 0.0 next to real minutes.
  if (!known.length) {
    return null;
  }

  return known.reduce((total, activity) => total + (activity.distance ?? 0), 0);
}

/**
 * The server keeps minutes, not sessions, so a count can only come from this
 * device's log. With server minutes and an empty log the honest answer is
 * "not known", not 0 next to 330 minutes.
 */
get totalActivities(): number | null {
  if (this.recentActivities.length) return this.recentActivities.length;
  return (this.weekTotalMinutes ?? 0) > 0 ? null : 0;
}

// Cardio Exercises Library
readonly exercises: CardioExercise[] = [


// Indoor Exercises
{
  id: 1,
  name: 'Treadmill Walking',
  category: 'Indoor',
  type: 'Low Impact',
  description: 'Walk at a comfortable pace using a treadmill.',
  target: 'Cardiovascular Endurance',
  difficulty: 'Beginner',
  duration: '20–40 min',
  image: 'assets/exercises/Walking_Treadmill.jpg',
},
{
  id: 2,
  name: 'Treadmill Running',
  category: 'Indoor',
  type: 'High Intensity',
  description: 'Run at a steady or challenging pace on a treadmill.',
  target: 'Cardiovascular Endurance',
  difficulty: 'Intermediate',
  duration: '15–30 min',
  image: 'assets/exercises/Running_Treadmill.jpg',
},
{
  id: 3,
  name: 'Incline Walking',
  category: 'Indoor',
  type: 'Moderate',
  description: 'Walk on an inclined treadmill to increase workout intensity.',
  target: 'Cardiovascular Fitness & Lower Body',
  difficulty: 'Beginner',
  duration: '15–30 min',
  image: 'assets/exercises/Incline_Walking.jpg',
},
{
  id: 4,
  name: 'Stationary Cycling',
  category: 'Indoor',
  type: 'Low Impact',
  description: 'Cycle using a stationary bike at a controlled pace.',
  target: 'Cardiovascular Fitness & Legs',
  difficulty: 'Beginner',
  duration: '20–40 min',
  image: 'assets/exercises/Bicycling_Stationary.jpg',
},
{
  id: 5,
  name: 'Elliptical Machine',
  category: 'Indoor',
  type: 'Moderate',
  description: 'Use an elliptical machine for a low-impact full-body workout.',
  target: 'Full Body & Cardiovascular Fitness',
  difficulty: 'Beginner',
  duration: '20–30 min',
  image: 'assets/exercises/Elliptical_Trainer.jpg',
},
{
  id: 6,
  name: 'Rowing Machine',
  category: 'Indoor',
  type: 'High Intensity',
  description: 'Perform continuous rowing movements using a rowing machine.',
  target: 'Full Body & Cardiovascular Fitness',
  difficulty: 'Intermediate',
  duration: '10–25 min',
  image: 'assets/exercises/Rowing_Stationary.jpg',
},
{
  id: 7,
  name: 'Stair Climber',
  category: 'Indoor',
  type: 'High Intensity',
  description: 'Climb continuous steps using a stair climbing machine.',
  target: 'Glutes & Legs',
  difficulty: 'Intermediate',
  duration: '10–20 min',
  image: 'assets/exercises/Stairmaster.jpg',
},
{
  id: 8,
  name: 'Jump Rope',
  category: 'Indoor',
  type: 'High Intensity',
  description: 'Jump continuously using a skipping rope.',
  target: 'Full Body & Cardiovascular Fitness',
  difficulty: 'Intermediate',
  duration: '5–20 min',
  image: 'assets/exercises/Rope_Jumping.jpg',
},

// Outdoor Exercises
{
  id: 9,
  name: 'Outdoor Walking',
  category: 'Outdoor',
  type: 'Low Impact',
  description: 'Walk outdoors at a comfortable and consistent pace.',
  target: 'Cardiovascular Endurance',
  difficulty: 'Beginner',
  duration: '20–60 min',
  image: 'assets/exercises/Outdoor_Walking.jpg',
},
{
  id: 10,
  name: 'Outdoor Running',
  category: 'Outdoor',
  type: 'High Intensity',
  description: 'Run outdoors while maintaining a steady pace.',
  target: 'Cardiovascular Endurance',
  difficulty: 'Intermediate',
  duration: '15–40 min',
  image: 'assets/exercises/Trail_Running_Walking.jpg',
},
{
  id: 11,
  name: 'Jogging',
  category: 'Outdoor',
  type: 'Moderate',
  description: 'Perform light continuous running at a comfortable pace.',
  target: 'Cardiovascular Endurance',
  difficulty: 'Beginner',
  duration: '15–30 min',
  image: 'assets/exercises/Jogging.jpg',
},
{
  id: 12,
  name: 'Outdoor Cycling',
  category: 'Outdoor',
  type: 'Moderate',
  description: 'Ride a bicycle outdoors at a consistent pace.',
  target: 'Cardiovascular Fitness & Legs',
  difficulty: 'Beginner',
  duration: '20–60 min',
  image: 'assets/exercises/Outdoor_Cycling.jpg',
},
{
  id: 13,
  name: 'Swimming',
  category: 'Outdoor',
  type: 'Moderate',
  description: 'Swim continuously using a comfortable swimming style.',
  target: 'Full Body & Cardiovascular Fitness',
  difficulty: 'Intermediate',
  duration: '15–40 min',
  image: 'assets/exercises/Swimming.jpg',
},
{
  id: 14,
  name: 'Hiking',
  category: 'Outdoor',
  type: 'Moderate',
  description: 'Walk along outdoor trails with varying terrain and elevation.',
  target: 'Legs & Cardiovascular Endurance',
  difficulty: 'Intermediate',
  duration: '30–90 min',
  image: 'assets/exercises/Hiking.jpg',
},
{
  id: 15,
  name: 'Outdoor Sprinting',
  category: 'Outdoor',
  type: 'High Intensity',
  description: 'Perform short bursts of fast running with recovery periods.',
  target: 'Legs & Cardiovascular Fitness',
  difficulty: 'Advanced',
  duration: '10–20 min',
  image: 'assets/exercises/Outdoor_Sprinting.jpg',
},

// Bodyweight Exercises
{
  id: 16,
  name: 'Jumping Jacks',
  category: 'Bodyweight',
  type: 'Moderate',
  description: 'Perform repeated jumps while moving your arms and legs.',
  target: 'Full Body',
  difficulty: 'Beginner',
  duration: '5–15 min',
  image: 'assets/exercises/Jumping_Jacks.jpg',
},
{
  id: 17,
  name: 'Burpees',
  category: 'Bodyweight',
  type: 'High Intensity',
  description: 'Combine squats, plank positions, and jumps in one movement.',
  target: 'Full Body',
  difficulty: 'Advanced',
  duration: '5–15 min',
  image: 'assets/exercises/Burpees.jpg',
},
{
  id: 18,
  name: 'Mountain Climbers',
  category: 'Bodyweight',
  type: 'High Intensity',
  description: 'Alternate driving your knees toward your chest from a plank position.',
  target: 'Core & Full Body',
  difficulty: 'Intermediate',
  duration: '5–15 min',
  image: 'assets/exercises/Mountain_Climbers.jpg',
},
{
  id: 19,
  name: 'High Knees',
  category: 'Bodyweight',
  type: 'High Intensity',
  description: 'Run in place while lifting your knees toward hip level.',
  target: 'Legs & Core',
  difficulty: 'Intermediate',
  duration: '5–10 min',
  image: 'assets/exercises/High_Knees.jpg',
},
{
  id: 20,
  name: 'Butt Kicks',
  category: 'Bodyweight',
  type: 'Moderate',
  description: 'Jog in place while bringing your heels toward your glutes.',
  target: 'Hamstrings & Cardiovascular Fitness',
  difficulty: 'Beginner',
  duration: '5–10 min',
  image: 'assets/exercises/Butt_Kicks.jpg',
},
{
  id: 21,
  name: 'Jump Squats',
  category: 'Bodyweight',
  type: 'High Intensity',
  description: 'Perform squats followed by controlled vertical jumps.',
  target: 'Quadriceps & Glutes',
  difficulty: 'Advanced',
  duration: '5–10 min',
  image: 'assets/exercises/Freehand_Jump_Squat.jpg',
},
{
  id: 22,
  name: 'Skater Jumps',
  category: 'Bodyweight',
  type: 'High Intensity',
  description: 'Jump laterally from one leg to the other with controlled landings.',
  target: 'Glutes & Legs',
  difficulty: 'Intermediate',
  duration: '5–15 min',
  image: 'assets/exercises/Skater_Jumps.jpg',
},
{
  id: 23,
  name: 'Shadow Boxing',
  category: 'Bodyweight',
  type: 'Moderate',
  description: 'Practice boxing movements and punches without a partner.',
  target: 'Upper Body & Cardiovascular Fitness',
  difficulty: 'Beginner',
  duration: '10–20 min',
  image: 'assets/exercises/Shadow_Boxing.jpg',
},
{
  id: 24,
  name: 'Bear Crawl',
  category: 'Bodyweight',
  type: 'Moderate',
  description: 'Move forward and backward while maintaining a bear crawl position.',
  target: 'Core & Full Body',
  difficulty: 'Intermediate',
  duration: '5–10 min',
  image: 'assets/exercises/Bear_Crawl.jpg',
},


];

// Filter Exercises
get filteredExercises(): CardioExercise[] {
return this.exercises.filter((exercise) => {


  const matchesCategory =
    this.selectedCategory === 'All' ||
    exercise.category === this.selectedCategory;

  const matchesIntensity =
    this.selectedIntensity === 'All' ||
    exercise.type === this.selectedIntensity;

  const term = this.searchTerm.trim().toLowerCase();
  const matchesSearch =
    exercise.name.toLowerCase().includes(term) ||
    this.translateExerciseName(exercise.name).toLowerCase().includes(term);

  return matchesCategory && matchesIntensity && matchesSearch;
});


}

// Filter Selection
selectCategory(category: string): void {
this.selectedCategory = category;
}

selectIntensity(intensity: string): void {
this.selectedIntensity = intensity;
}

// Search
searchExercises(value: string): void {
this.searchTerm = value;
}

// Exercise Details
viewExercise(exercise: CardioExercise): void {
this.openerElement = document.activeElement as HTMLElement | null;
this.selectedExercise = exercise;
// The dialog renders on the next tick, so focus moves once it exists.
setTimeout(() => this.focusDialog(), 0);
this.activityMessage = '';
this.activityDuration = 30;
this.activityDistance = null;
this.activityDate = this.getLocalToday();
}

closeExerciseDetails(): void {
this.selectedExercise = null;
// Put the keyboard back where it was before the dialog opened.
this.restoreFocus();
}

  /** The close button inside the dialog, focused as soon as it appears. */
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  /** The element that opened the dialog, so focus can return to it. */
  private openerElement: HTMLElement | null = null;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedExercise) {
      this.closeExerciseDetails();
    }
  }

  /** Called after the dialog renders: move focus into it. */
  focusDialog(): void {
    this.closeButton()?.nativeElement.focus();
  }

  private restoreFocus(): void {
    const opener = this.openerElement;
    this.openerElement = null;
    opener?.focus?.();
  }

// Save Activity (temporary frontend-only implementation)
saveActivity(): void {
  if (!this.selectedExercise) {
    return;
  }

  if (!Number.isInteger(this.activityDuration) || this.activityDuration < 5 || this.activityDuration > 300) {
    this.activityMessage = this.translation.translate('cardioErrorDuration');
    return;
  }

  if (!this.activityDate) {
    this.activityMessage = this.translation.translate('cardioErrorDate');
    return;
  }
  if (this.activityDate !== this.getLocalToday()) {
    this.activityMessage = this.translation.translate('cardioTodayOnlyError');
    return;
  }

  if (
    this.activityDistance !== null &&
    (!Number.isFinite(this.activityDistance) || this.activityDistance < 0)
  ) {
    this.activityMessage = this.translation.translate('cardioErrorDistance');
    return;
  }

  const exercise = this.selectedExercise;
  const newActivity: CardioActivity = {
    id: Date.now(), exerciseName: exercise.name, intensity: exercise.type,
    duration: this.activityDuration, distance: this.activityDistance,
    calories: this.estimateCalories(exercise.type, this.activityDuration, this.activityDistance, exercise.name), date: this.activityDate,
  };

  // The day's limit is checked against what the account already holds for that
  // day, plus this session, once - never against a local copy of the same
  // minutes added on top of the server's sum.
  const todayServerMinutes = this.activityDate === this.getLocalToday()
    ? (this.todayState?.durationMinutes ?? 0)
    : 0;
  if (todayServerMinutes + this.activityDuration > 300) {
    this.activityMessage = this.translation.translate('cardioDailyDurationLimitError');
    this.cdr.markForCheck();
    return;
  }

  const body: SaveCardioSession = {
    activityType: this.activityTypeFor(exercise),
    durationMinutes: this.activityDuration,
    distanceKm: this.activityDistance,
    calories: newActivity.calories,
    activityId: exercise.name.slice(0, 50),
    performedAt: this.performedAtFor(this.activityDate),
  };

  this.isSavingActivity = true;
  this.activityMessage = '';
  this.cdr.markForCheck();
  void this.cardio.create(body).then(saved => {
    this.isSavingActivity = false;

    if (!saved) {
      this.activityMessage = this.translation.translate('cardioApiError');
      this.cdr.markForCheck();
      return;
    }

    this.selectedExercise = null;
    this.activityDuration = 30;
    this.activityDistance = null;
    this.activityDate = this.getLocalToday();
    this.loadCardioData();
    this.cdr.markForCheck();
  });
}

/** The moment the session happened, as an ISO instant the backend can place. */
private performedAtFor(date: string): string {
  const today = this.getLocalToday();
  const now = new Date();
  const time = date === today
    ? now
    : new Date(`${date}T12:00:00`);
  return time.toISOString();
}

editingActivityId: number | null = null;
editingDuration: number | null = null;
activityEditBusy = false;
activityEditError = '';

private editActivityType(session: ServerCardioSession): SaveCardioSession['activityType'] | null {
  switch (String(session.activityType ?? session.activityTypeId).toLowerCase()) {
    case '1': case 'indoor': return 'indoor';
    case '2': case 'outdoor': return 'outdoor';
    case '3': case 'bodyweight': return 'bodyweight';
    default: return null;
  }
}

canEditActivity(activity: CardioActivity): boolean {
  const session = activity.server;
  return !!session?.performedAt && Number.isFinite(Date.parse(session.performedAt)) && this.editActivityType(session) !== null;
}

startActivityEdit(activity: CardioActivity): void {
  if (this.activityEditBusy || !this.canEditActivity(activity)) return;
  this.editingActivityId = activity.id;
  this.editingDuration = activity.duration;
  this.activityEditError = '';
}

cancelActivityEdit(): void {
  if (this.activityEditBusy) return;
  this.editingActivityId = null;
  this.editingDuration = null;
  this.activityEditError = '';
}

async saveActivityEdit(activity: CardioActivity): Promise<void> {
  const session = activity.server;
  const performedAt = session?.performedAt;
  const activityType = session ? this.editActivityType(session) : null;
  if (!session || !performedAt || !activityType || this.activityEditBusy || this.editingActivityId !== activity.id) return;
  const minutes = this.editingDuration;
  if (minutes === null || !Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    this.activityEditError = 'cardioEditDurationRange';
    return;
  }
  if (minutes === activity.duration) { this.cancelActivityEdit(); return; }
  const total = this.todayState?.durationMinutes;
  if (activity.date === this.getLocalToday() && total != null && total - activity.duration + minutes > 300 && minutes > activity.duration) {
    this.activityEditError = 'cardioDailyDurationLimitError';
    return;
  }
  // The endpoint replaces the row. Keep its original timestamp, type,
  // distance and estimation inputs. Don't leave a calorie estimate for the
  // old duration or estimate from a different weight.
  const met = session.met;
  const weightKg = session.weightKg;
  const stored = session.calories;
  // Sessions the app created carry the estimate itself but not always the MET
  // and weight behind it, so recompute from those when they are there and
  // otherwise scale the stored estimate to the new duration. The formula is the
  // same one the estimate came from, so the row keeps a real figure instead of
  // going blank the moment its duration is edited.
  const calories = met != null && met > 0 && weightKg != null && weightKg > 0
    ? Math.round(met * 3.5 * weightKg / 200 * minutes)
    : (stored != null && stored > 0 && activity.duration > 0
        ? Math.round(stored * minutes / activity.duration)
        : null);
  this.activityEditBusy = true;
  this.activityEditError = '';
  const saved = await this.cardio.update(activity.id, { activityType, durationMinutes: minutes,
    distanceKm: session.distanceKm, calories, activityId: session.activityId, met, weightKg, performedAt });
  this.activityEditBusy = false;
  if (saved) {
    this.cancelActivityEdit();
    this.loadCardioData();
  } else this.activityEditError = 'cardioApiError';
  this.cdr.markForCheck();
}

/** Deletes one session from the account, leaving the rest of the day alone. */
async deleteActivity(activity: CardioActivity): Promise<void> {
  if (!(await this.confirm.ask(this.translation.translate('cardioConfirmDeleteSession')))) return;

  this.apiError = '';
  void this.cardio.remove(activity.id).then((removed) => {
    if (!removed) {
      this.apiError = this.translation.translate('cardioApiError');
      this.cdr.markForCheck();
      return;
    }

    this.recentActivities = this.recentActivities.filter(item => item.id !== activity.id);
    this.persistActivities();
    this.loadCardioData();
    this.cdr.markForCheck();
  });
}

async deleteTodayActivity(): Promise<void> {
  if (!(await this.confirm.ask(this.translation.translate('cardioConfirmDeleteToday')))) return;
  this.apiError = '';
  const today = this.recentActivities.filter(activity => activity.date === this.getLocalToday());
  if (!today.length) {
    this.loadCardioData();
    return;
  }
  void Promise.all(today.map(activity => this.cardio.remove(activity.id))).then(results => {
    if (results.some(removed => !removed)) {
      this.apiError = this.translation.translate('cardioApiError');
    }
    this.loadCardioData();
    this.cdr.markForCheck();
  });
}

// Activity Form
updateDuration(value: number): void {
// Keep what was typed. Saving checks the 5 to 300 range and says so.
this.activityDuration = Math.round(Number(value) || 0);
}

updateDistance(value: number): void {
this.activityDistance =
value > 0 ? Number(value) : null;
}

// Reset Filters
resetFilters(): void {
this.selectedCategory = 'All';
this.selectedIntensity = 'All';
this.searchTerm = '';
}
}
