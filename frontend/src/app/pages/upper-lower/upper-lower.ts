import { WorkoutSessionService } from '../../services/workout-session.service';
import { HlIcon } from '../../shared/hl-icon';
import { Component, OnDestroy, inject } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../services/translation.service';
import { prefersReducedMotion } from '../../shared/prefers-reduced-motion';
import { WorkoutSessionBar } from '../../components/workout-session-bar/workout-session-bar';

interface Exercise {
  name: string;
  muscle: string;
  sets: number;
  reps: string;
  completed: boolean;
  image: string;
}

type DayKey =
  | 'saturday'
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday';

type SavedWorkoutProgress = Partial<Record<DayKey, boolean[]>>;

@Component({
  selector: 'app-upper-lower',
  standalone: true,
  imports: [RouterLink, UpperCasePipe, WorkoutSessionBar, HlIcon],
  templateUrl: './upper-lower.html',
  styleUrl: './upper-lower.css',
})
export class UpperLower {
  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);

  private readonly storageKey = 'healthy-life-workout-upper-lower-v1';

  selectedDay: DayKey | '' = '';

  readonly dayTitleKeys: Record<DayKey, string> = {
    saturday: 'ulSaturdayUpper',
    sunday: 'ulSundayLower',
    monday: 'ulMondayRest',
    tuesday: 'ulTuesdayUpper',
    wednesday: 'ulWednesdayLower',
    thursday: 'ulThursdayRest',
    friday: 'ulFridayRest',
  };

  readonly workoutTitles: Record<DayKey, string> = {
    saturday: 'Saturday — Upper Body',
    sunday: 'Sunday — Lower Body',
    monday: 'Monday — Rest Day',
    tuesday: 'Tuesday — Upper Body',
    wednesday: 'Wednesday — Lower Body',
    thursday: 'Thursday — Rest Day',
    friday: 'Friday — Rest Day',
  };

  readonly upperExercises: Exercise[] = [
    { name: 'Barbell Bench Press', muscle: 'Chest', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Barbell_Bench_Press_-_Medium_Grip.jpg' },
    { name: 'Lat Pulldown', muscle: 'Back', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Wide-Grip_Lat_Pulldown.jpg' },
    { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Incline_Dumbbell_Press.jpg' },
    { name: 'Seated Cable Row', muscle: 'Middle Back', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Seated_Cable_Rows.jpg' },
    { name: 'Dumbbell Shoulder Press', muscle: 'Shoulders', sets: 3, reps: '8–12', completed: false, image: 'assets/exercises/Dumbbell_Shoulder_Press.jpg' },
    { name: 'Dumbbell Lateral Raise', muscle: 'Side Delts', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Side_Lateral_Raise.jpg' },
    { name: 'Barbell Curl', muscle: 'Biceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Barbell_Curl.jpg' },
    { name: 'Triceps Pushdown', muscle: 'Triceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Triceps_Pushdown.jpg' },
  ];

  readonly lowerExercises: Exercise[] = [
    { name: 'Barbell Squat', muscle: 'Quadriceps & Glutes', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Barbell_Full_Squat.jpg' },
    { name: 'Leg Press', muscle: 'Quadriceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Leg_Press.jpg' },
    { name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Romanian_Deadlift.jpg' },
    { name: 'Leg Extension', muscle: 'Quadriceps', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Leg_Extensions.jpg' },
    { name: 'Lying Leg Curl', muscle: 'Hamstrings', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Lying_Leg_Curls.jpg' },
    { name: 'Standing Calf Raise', muscle: 'Calves', sets: 4, reps: '12–15', completed: false, image: 'assets/exercises/Standing_Calf_Raises.jpg' },
    { name: 'Hip Thrust', muscle: 'Glutes', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Barbell_Hip_Thrust.jpg' },
  ];

  private readonly workouts: Record<DayKey, Exercise[]> = {
    saturday: this.cloneExercises(this.upperExercises),
    sunday: this.cloneExercises(this.lowerExercises),
    monday: [],
    tuesday: this.cloneExercises(this.upperExercises),
    wednesday: this.cloneExercises(this.lowerExercises),
    thursday: [],
    friday: [],
  };

  constructor() {
    this.restoreSavedProgress();
  }

  private cloneExercises(exercises: Exercise[]): Exercise[] {
    return exercises.map((exercise) => ({ ...exercise }));
  }

  private restoreSavedProgress(): void {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (!saved) return;

      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

      const progress = parsed as SavedWorkoutProgress;
      const days: DayKey[] = [
        'saturday',
        'sunday',
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
      ];

      for (const day of days) {
        const savedStates = progress[day];
        const exercises = this.workouts[day];

        if (!Array.isArray(savedStates)) continue;

        exercises.forEach((exercise, index) => {
          if (typeof savedStates[index] === 'boolean') {
            exercise.completed = savedStates[index];
          }
        });
      }
    } catch (error) {
      console.error('Could not restore Upper Lower progress:', error);
    }
  }

  private saveDayProgress(day: DayKey): boolean {
    try {
      const saved: SavedWorkoutProgress = {};
      const existing = localStorage.getItem(this.storageKey);

      if (existing) {
        const parsed: unknown = JSON.parse(existing);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.assign(saved, parsed);
        }
      }

      saved[day] = this.workouts[day].map((exercise) => exercise.completed);
      localStorage.setItem(this.storageKey, JSON.stringify(saved));
      return true;
    } catch (error) {
      console.error('Could not save Upper Lower progress:', error);
      return false;
    }
  }

  get selectedExercises(): Exercise[] {
    return this.selectedDay ? this.workouts[this.selectedDay] : [];
  }

  private scrollTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    if (this.scrollTimer !== null) {
      clearTimeout(this.scrollTimer);
    }
  }

  /**
   * Brings the chosen day's exercises into view. The timer is kept so leaving
   * the page cannot scroll a document that is already gone, and people who ask
   * for less motion get a jump instead of a smooth glide.
   */
  private scrollToSelectedWorkout(): void {
    if (this.scrollTimer !== null) {
      clearTimeout(this.scrollTimer);
    }

    this.scrollTimer = setTimeout(() => {
      this.scrollTimer = null;
      document.getElementById('selected-workout')?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  }

  get selectedWorkoutTitle(): string {
    return this.selectedDay
      ? this.translation.translate(this.dayTitleKeys[this.selectedDay])
      : '';
  }

  get isRestDay(): boolean {
    return this.selectedDay === 'monday'
      || this.selectedDay === 'thursday'
      || this.selectedDay === 'friday';
  }

  get selectedWorkoutTitleKey(): string {
    return this.selectedDay ? this.dayTitleKeys[this.selectedDay] ?? '' : '';
  }

  get completedCount(): number {
    return this.selectedExercises.filter((exercise) => exercise.completed).length;
  }

  get progressPercentage(): number {
    if (this.selectedExercises.length === 0) return 0;
    return Math.round((this.completedCount / this.selectedExercises.length) * 100);
  }

  translateExerciseName(name: string): string {
    const keys: Record<string, string> = {
      'Barbell Bench Press': 'ulBarbellBenchPress',
      'Lat Pulldown': 'ulLatPulldown',
      'Incline Dumbbell Press': 'ulInclineDumbbellPress',
      'Seated Cable Row': 'ulSeatedCableRow',
      'Dumbbell Shoulder Press': 'ulDumbbellShoulderPress',
      'Dumbbell Lateral Raise': 'ulDumbbellLateralRaise',
      'Barbell Curl': 'ulBarbellCurl',
      'Triceps Pushdown': 'ulTricepsPushdown',
      'Barbell Squat': 'ulBarbellSquat',
      'Leg Press': 'ulLegPress',
      'Romanian Deadlift': 'ulRomanianDeadlift',
      'Leg Extension': 'ulLegExtension',
      'Lying Leg Curl': 'ulLyingLegCurl',
      'Standing Calf Raise': 'ulStandingCalfRaise',
      'Hip Thrust': 'ulHipThrust',
    };

    const key = keys[name];
    return key ? this.translation.translate(key) : name;
  }

  translateMuscle(muscle: string): string {
    const keys: Record<string, string> = {
      'Chest': 'ulMuscleChest',
      'Back': 'ulMuscleBack',
      'Upper Chest': 'ulMuscleUpperChest',
      'Middle Back': 'ulMuscleMiddleBack',
      'Shoulders': 'ulMuscleShoulders',
      'Side Delts': 'ulMuscleSideDelts',
      'Biceps': 'ulMuscleBiceps',
      'Triceps': 'ulMuscleTriceps',
      'Quadriceps & Glutes': 'ulMuscleQuadricepsGlutes',
      'Quadriceps': 'ulMuscleQuadriceps',
      'Hamstrings & Glutes': 'ulMuscleHamstringsGlutes',
      'Hamstrings': 'ulMuscleHamstrings',
      'Calves': 'ulMuscleCalves',
      'Glutes': 'ulMuscleGlutes',
    };

    const key = keys[muscle];
    return key ? this.translation.translate(key) : muscle;
  }

  translateDayName(day: DayKey): string {
    const keys: Record<DayKey, string> = {
      saturday: 'ulDaySaturday',
      sunday: 'ulDaySunday',
      monday: 'ulDayMonday',
      tuesday: 'ulDayTuesday',
      wednesday: 'ulDayWednesday',
      thursday: 'ulDayThursday',
      friday: 'ulDayFriday',
    };

    return this.translation.translate(keys[day]);
  }

  selectDay(day: DayKey): void {
    this.selectedDay = day;

    setTimeout(() => {
      document.getElementById('selected-workout')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  toggleExercise(exercise: Exercise): void {
    if (!this.selectedDay || this.isRestDay) return;

    exercise.completed = !exercise.completed;
    this.saveDayProgress(this.selectedDay);
  }

  resetDay(): void {
    if (!this.selectedDay || this.isRestDay) return;
    this.selectedExercises.forEach((exercise) => (exercise.completed = false));
    this.saveDayProgress(this.selectedDay);
    this.workoutSessions.clearToday('upper-lower', this.selectedDay);
  }
}
