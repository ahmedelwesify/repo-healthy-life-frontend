import { WorkoutSessionService } from '../../services/workout-session.service';
import { HlIcon } from '../../shared/hl-icon';
import { Component, OnDestroy, inject } from '@angular/core';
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
  selector: 'app-push-pull-legs',
  standalone: true,
  imports: [RouterLink, WorkoutSessionBar, HlIcon],
  templateUrl: './push-pull-legs.html',
  styleUrl: './push-pull-legs.css',
})
export class PushPullLegs {
  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);

  private readonly storageKey = 'healthy-life-workout-push-pull-legs-v1';

  selectedDay: DayKey = 'saturday';

  readonly dayTitleKeys: Record<DayKey, string> = {
    saturday: 'pplPushDay',
    sunday: 'pplPullDay',
    monday: 'pplLegsDay',
    tuesday: 'pplRestDay',
    wednesday: 'pplPushDay',
    thursday: 'pplPullDay',
    friday: 'pplRestDay',
  };

  readonly weeklySchedule = [
    {
      key: 'saturday',
      name: 'SATURDAY',
      title: 'Push Day',
      description: 'Chest, Shoulders & Triceps',
      type: 'workout',
    },
    {
      key: 'sunday',
      name: 'SUNDAY',
      title: 'Pull Day',
      description: 'Back & Biceps',
      type: 'workout',
    },
    {
      key: 'monday',
      name: 'MONDAY',
      title: 'Legs Day',
      description: 'Quadriceps, Hamstrings & Glutes',
      type: 'workout',
    },
    {
      key: 'tuesday',
      name: 'TUESDAY',
      title: 'Rest Day',
      description: 'Recovery & relaxation',
      type: 'rest',
    },
    {
      key: 'wednesday',
      name: 'WEDNESDAY',
      title: 'Push Day',
      description: 'Chest, Shoulders & Triceps',
      type: 'workout',
    },
    {
      key: 'thursday',
      name: 'THURSDAY',
      title: 'Pull Day',
      description: 'Back & Biceps',
      type: 'workout',
    },
    {
      key: 'friday',
      name: 'FRIDAY',
      title: 'Rest Day',
      description: 'Recovery & relaxation',
      type: 'rest',
    },
  ] as const;

  readonly pushExercises: Exercise[] = [
    { name: 'Barbell Bench Press', muscle: 'Chest', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Barbell_Bench_Press_-_Medium_Grip.jpg' },
    { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Incline_Dumbbell_Press.jpg' },
    { name: 'Chest Fly', muscle: 'Chest', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Dumbbell_Flyes.jpg' },
    { name: 'Seated Shoulder Press', muscle: 'Shoulders', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Seated_Barbell_Military_Press.jpg' },
    { name: 'Dumbbell Lateral Raise', muscle: 'Side Delts', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Side_Lateral_Raise.jpg' },
    { name: 'Triceps Pushdown', muscle: 'Triceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Triceps_Pushdown.jpg' },
    { name: 'Overhead Triceps Extension', muscle: 'Triceps', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Standing_Dumbbell_Triceps_Extension.jpg' },
  ];

  readonly pullExercises: Exercise[] = [
    { name: 'Lat Pulldown', muscle: 'Lats', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Wide-Grip_Lat_Pulldown.jpg' },
    { name: 'Seated Cable Row', muscle: 'Middle Back', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Seated_Cable_Rows.jpg' },
    { name: 'Chest-Supported Dumbbell Row', muscle: 'Upper Back', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Dumbbell_Incline_Row.jpg' },
    { name: 'Straight Arm Pulldown', muscle: 'Lats', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Straight-Arm_Pulldown.jpg' },
    { name: 'Face Pull', muscle: 'Rear Delts', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Face_Pull.jpg' },
    { name: 'Barbell Curl', muscle: 'Biceps', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Barbell_Curl.jpg' },
    { name: 'Hammer Curl', muscle: 'Biceps & Forearms', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Hammer_Curls.jpg' },
  ];

  readonly legsExercises: Exercise[] = [
    { name: 'Barbell Squat', muscle: 'Quadriceps & Glutes', sets: 3, reps: '8–10', completed: false, image: 'assets/exercises/Barbell_Full_Squat.jpg' },
    { name: 'Leg Press', muscle: 'Quadriceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Leg_Press.jpg' },
    { name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Romanian_Deadlift.jpg' },
    { name: 'Leg Extension', muscle: 'Quadriceps', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Leg_Extensions.jpg' },
    { name: 'Lying Leg Curl', muscle: 'Hamstrings', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Lying_Leg_Curls.jpg' },
    { name: 'Standing Calf Raise', muscle: 'Calves', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Standing_Calf_Raises.jpg' },
    { name: 'Hip Thrust', muscle: 'Glutes', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Barbell_Hip_Thrust.jpg' },
  ];

  // Each training day has its own exercise completion state.
  private readonly workouts: Record<DayKey, Exercise[]> = {
    saturday: this.cloneExercises(this.pushExercises),
    sunday: this.cloneExercises(this.pullExercises),
    monday: this.cloneExercises(this.legsExercises),
    tuesday: [],
    wednesday: this.cloneExercises(this.pushExercises),
    thursday: this.cloneExercises(this.pullExercises),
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
      console.error('Could not restore Push Pull Legs progress:', error);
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
      console.error('Could not save Push Pull Legs progress:', error);
      return false;
    }
  }

  get selectedSchedule() {
    return this.weeklySchedule.find((day) => day.key === this.selectedDay);
  }

  get selectedExercises(): Exercise[] {
    return this.workouts[this.selectedDay];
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
    return this.translation.translate(this.dayTitleKeys[this.selectedDay]);
  }

  get isRestDay(): boolean {
    return this.selectedDay === 'tuesday' || this.selectedDay === 'friday';
  }

  get selectedWorkoutTitleKey(): string {
    return this.dayTitleKeys[this.selectedDay] ?? '';
  }

  get completedCount(): number {
    return this.selectedExercises.filter((exercise) => exercise.completed).length;
  }

  get progressPercentage(): number {
    if (this.selectedExercises.length === 0) {
      return 0;
    }

    return Math.round((this.completedCount / this.selectedExercises.length) * 100);
  }

  translateDayName(day: string): string {
    const keys: Record<string, string> = {
      SATURDAY: 'saturday',
      SUNDAY: 'sunday',
      MONDAY: 'monday',
      TUESDAY: 'tuesday',
      WEDNESDAY: 'wednesday',
      THURSDAY: 'thursday',
      FRIDAY: 'friday',
    };

    return this.translation.translate(keys[day] ?? day);
  }

  translateDayDescription(day: DayKey): string {
    const keys: Record<DayKey, string> = {
      saturday: 'pplPushDescription',
      sunday: 'pplPullDescription',
      monday: 'pplLegsDescription',
      tuesday: 'pplRecoveryDescription',
      wednesday: 'pplPushDescription',
      thursday: 'pplPullDescription',
      friday: 'pplRecoveryDescription',
    };

    return this.translation.translate(keys[day]);
  }

  translateExerciseName(name: string): string {
    const keys: Record<string, string> = {
      'Barbell Bench Press': 'pplBarbellBenchPress',
      'Incline Dumbbell Press': 'pplInclineDumbbellPress',
      'Chest Fly': 'pplChestFly',
      'Seated Shoulder Press': 'pplSeatedShoulderPress',
      'Dumbbell Lateral Raise': 'pplDumbbellLateralRaise',
      'Triceps Pushdown': 'pplTricepsPushdown',
      'Overhead Triceps Extension': 'pplOverheadTricepsExtension',
      'Lat Pulldown': 'pplLatPulldown',
      'Seated Cable Row': 'pplSeatedCableRow',
      'Chest-Supported Dumbbell Row': 'pplChestSupportedDumbbellRow',
      'Straight Arm Pulldown': 'pplStraightArmPulldown',
      'Face Pull': 'pplFacePull',
      'Barbell Curl': 'pplBarbellCurl',
      'Hammer Curl': 'pplHammerCurl',
      'Barbell Squat': 'pplBarbellSquat',
      'Leg Press': 'pplLegPress',
      'Romanian Deadlift': 'pplRomanianDeadlift',
      'Leg Extension': 'pplLegExtension',
      'Lying Leg Curl': 'pplLyingLegCurl',
      'Standing Calf Raise': 'pplStandingCalfRaise',
      'Hip Thrust': 'pplHipThrust',
    };

    return this.translation.translate(keys[name] ?? name);
  }

  translateMuscle(muscle: string): string {
    const keys: Record<string, string> = {
      Chest: 'pplMuscleChest',
      'Upper Chest': 'pplMuscleUpperChest',
      Shoulders: 'pplMuscleShoulders',
      'Side Delts': 'pplMuscleSideDelts',
      Triceps: 'pplMuscleTriceps',
      Lats: 'pplMuscleLats',
      'Middle Back': 'pplMuscleMiddleBack',
      'Upper Back': 'pplMuscleUpperBack',
      'Rear Delts': 'pplMuscleRearDelts',
      Biceps: 'pplMuscleBiceps',
      'Biceps & Forearms': 'pplMuscleBicepsForearms',
      'Quadriceps & Glutes': 'pplMuscleQuadricepsGlutes',
      Quadriceps: 'pplMuscleQuadriceps',
      'Hamstrings & Glutes': 'pplMuscleHamstringsGlutes',
      Hamstrings: 'pplMuscleHamstrings',
      Calves: 'pplMuscleCalves',
      Glutes: 'pplMuscleGlutes',
    };

    return this.translation.translate(keys[muscle] ?? muscle);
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
    exercise.completed = !exercise.completed;
    this.saveDayProgress(this.selectedDay);
  }

  resetDay(): void {
    this.selectedExercises.forEach((exercise) => (exercise.completed = false));
    this.saveDayProgress(this.selectedDay);
    this.workoutSessions.clearToday('push-pull-legs', this.selectedDay);
  }
}
