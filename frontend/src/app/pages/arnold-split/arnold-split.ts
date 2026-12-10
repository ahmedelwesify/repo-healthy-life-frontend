import { WorkoutSessionService } from '../../services/workout-session.service';
import { HlIcon } from '../../shared/hl-icon';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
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

@Component({
  selector: 'app-arnold-split',
  standalone: true,
  imports: [RouterLink, WorkoutSessionBar, HlIcon],
  templateUrl: './arnold-split.html',
  styleUrl: './arnold-split.css',
})
export class ArnoldSplit implements OnInit, OnDestroy {
  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);

  // Exercise photos are stored inside the project (public/assets/exercises/<folder>.jpg),
  // so the page no longer depends on an external website to show them.
  private readonly imageBaseUrl = 'assets/exercises/';

  private readonly exerciseImageFolders: Record<string, string> = {
    'Incline Dumbbell Press': 'Incline_Dumbbell_Press',
    'T-Bar Row': 'Lying_T-Bar_Row',
    'Flat Barbell Bench Press': 'Barbell_Bench_Press_-_Medium_Grip',
    'Lat Pulldown': 'Wide-Grip_Lat_Pulldown',
    'Pec Deck Fly': 'Butterfly',
    'Seated Cable Row': 'Seated_Cable_Rows',
    'Decline Chest Press': 'Wide-Grip_Decline_Barbell_Bench_Press',
    'Dumbbell Front Raise': 'Front_Dumbbell_Raise',
    'Dumbbell Lateral Raise': 'Side_Lateral_Raise',
    'Reverse Pec Deck Fly': 'Reverse_Flyes',
    'Preacher Curl': 'Preacher_Curl',
    'Triangle-Grip Cable Pushdown': 'Triceps_Pushdown',
    'Incline Dumbbell Curl': 'Alternate_Incline_Dumbbell_Curl',
    'Overhead Cable Triceps Extension': 'Cable_Rope_Overhead_Triceps_Extension',
    'Hammer Curl': 'Hammer_Curls',
    Squat: 'Barbell_Full_Squat',
    'Leg Extension': 'Leg_Extensions',
    'Leg Curl': 'Lying_Leg_Curls',
    'Hip Thrust': 'Barbell_Hip_Thrust',
    'Calf Raises': 'Standing_Calf_Raises',
    'Wrist Curls': 'Seated_Dumbbell_Palms-Up_Wrist_Curl',
  };

  private readonly storageKey = 'healthy-life-workout-arnold-split-v1';

  private readonly fallbackImage =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" width="700" height="450" viewBox="0 0 700 450">
        <rect width="700" height="450" fill="#f0f1f3"/>
        <g fill="none" stroke="#2a3361" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
          <path d="M270 165h160M300 165v120m100-120v120M250 285h200"/>
          <path d="M235 150v30m230-30v30M285 285v28m130-28v28"/>
        </g>
        <text x="350" y="365" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" fill="#383c4a">Exercise image unavailable</text>
      </svg>
    `);

  selectedDay = '';
  selectedExercises: Exercise[] = [];

  readonly workoutTitleKeys: Record<string, string> = {
    saturday: 'arnoldSaturdayTitle',
    sunday: 'arnoldSundayTitle',
    monday: 'arnoldMondayTitle',
    tuesday: 'arnoldTuesdayTitle',
    wednesday: 'arnoldWednesdayTitle',
    thursday: 'arnoldThursdayTitle',
    friday: 'arnoldFridayTitle',
  };

  readonly chestBackExercises: Exercise[] = [
    {
      name: 'Incline Dumbbell Press',
      muscle: 'Upper Chest',
      sets: 3,
      reps: '8–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'T-Bar Row',
      muscle: 'Back',
      sets: 3,
      reps: '8–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Flat Barbell Bench Press',
      muscle: 'Chest',
      sets: 3,
      reps: '8–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Lat Pulldown',
      muscle: 'Back',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Pec Deck Fly',
      muscle: 'Chest',
      sets: 3,
      reps: '12–15',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Seated Cable Row',
      muscle: 'Back',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Decline Chest Press',
      muscle: 'Lower Chest',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
  ];

  readonly shouldersArmsExercises: Exercise[] = [
    {
      name: 'Dumbbell Front Raise',
      muscle: 'Front Delts',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Dumbbell Lateral Raise',
      muscle: 'Side Delts',
      sets: 3,
      reps: '12–15',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Reverse Pec Deck Fly',
      muscle: 'Rear Delts',
      sets: 3,
      reps: '12–15',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Preacher Curl',
      muscle: 'Biceps',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Triangle-Grip Cable Pushdown',
      muscle: 'Triceps',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Incline Dumbbell Curl',
      muscle: 'Biceps',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Overhead Cable Triceps Extension',
      muscle: 'Triceps',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Hammer Curl',
      muscle: 'Biceps & Forearms',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
  ];

  readonly legsForearmsExercises: Exercise[] = [
    {
      name: 'Squat',
      muscle: 'Quadriceps & Glutes',
      sets: 3,
      reps: '8–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Leg Extension',
      muscle: 'Quadriceps',
      sets: 3,
      reps: '10–15',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Leg Curl',
      muscle: 'Hamstrings',
      sets: 3,
      reps: '10–15',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Hip Thrust',
      muscle: 'Glutes',
      sets: 3,
      reps: '10–12',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Calf Raises',
      muscle: 'Calves',
      sets: 4,
      reps: '12–20',
      completed: false,
      image: this.fallbackImage,
    },
    {
      name: 'Wrist Curls',
      muscle: 'Forearms',
      sets: 3,
      reps: '12–15',
      completed: false,
      image: this.fallbackImage,
    },
  ];

  private readonly workouts: Record<string, Exercise[]> = {
    saturday: this.cloneExercises(this.chestBackExercises),
    sunday: this.cloneExercises(this.shouldersArmsExercises),
    monday: this.cloneExercises(this.legsForearmsExercises),
    wednesday: this.cloneExercises(this.chestBackExercises),
    thursday: this.cloneExercises(this.shouldersArmsExercises),
  };

  ngOnInit(): void {
    this.restoreSavedProgress();
    void this.loadExerciseImages();
  }

  private readSavedProgress(): Record<string, Record<string, boolean>> {
    try {
      const saved = localStorage.getItem(this.storageKey);

      if (!saved) {
        return {};
      }

      const parsed: unknown = JSON.parse(saved);

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }

      return parsed as Record<string, Record<string, boolean>>;
    } catch (error) {
      console.error('Unable to read Arnold Split progress:', error);
      return {};
    }
  }

  private restoreSavedProgress(): void {
    const savedProgress = this.readSavedProgress();

    for (const [day, exercises] of Object.entries(this.workouts)) {
      const dayProgress = savedProgress[day];

      if (!dayProgress || typeof dayProgress !== 'object') {
        continue;
      }

      for (const exercise of exercises) {
        const savedStatus = dayProgress[exercise.name];

        if (typeof savedStatus === 'boolean') {
          exercise.completed = savedStatus;
        }
      }
    }

    if (this.selectedDay) {
      this.refreshSelectedExercises();
    }
  }

  private saveDayProgress(day: string): void {
    const exercises = this.workouts[day];

    if (!exercises) {
      return;
    }

    try {
      const savedProgress = this.readSavedProgress();

      savedProgress[day] = Object.fromEntries(
        exercises.map((exercise) => [
          exercise.name,
          exercise.completed,
        ]),
      );

      localStorage.setItem(this.storageKey, JSON.stringify(savedProgress));
    } catch (error) {
      console.error('Unable to save Arnold Split progress:', error);
    }
  }

  private cloneExercises(exercises: Exercise[]): Exercise[] {
    return exercises.map((exercise) => ({ ...exercise }));
  }

  translateExerciseName(name: string): string {
    const keys: Record<string, string> = {
      'Incline Dumbbell Press': 'inclineDumbbellPress',
      'T-Bar Row': 'tBarRow',
      'Flat Barbell Bench Press': 'flatBarbellBenchPress',
      'Lat Pulldown': 'latPulldown',
      'Pec Deck Fly': 'pecDeckFly',
      'Seated Cable Row': 'seatedCableRow',
      'Decline Chest Press': 'declineChestPress',

      'Dumbbell Front Raise': 'dumbbellFrontRaise',
      'Dumbbell Lateral Raise': 'dumbbellLateralRaise',
      'Reverse Pec Deck Fly': 'reversePecDeckFly',
      'Preacher Curl': 'preacherCurl',
      'Triangle-Grip Cable Pushdown': 'triangleGripCablePushdown',
      'Incline Dumbbell Curl': 'inclineDumbbellCurl',
      'Overhead Cable Triceps Extension': 'overheadCableTricepsExtension',
      'Hammer Curl': 'hammerCurl',

      Squat: 'squat',
      'Leg Extension': 'legExtension',
      'Leg Curl': 'legCurl',
      'Hip Thrust': 'hipThrust',
      'Calf Raises': 'calfRaises',
      'Wrist Curls': 'wristCurls',
    };

    const key = keys[name];

    return key ? this.translation.translate(key) : name;
  }

  translateMuscle(muscle: string): string {
    const keys: Record<string, string> = {
      'Upper Chest': 'muscleUpperChest',
      'Lower Chest': 'muscleLowerChest',
      Chest: 'muscleChest',
      Back: 'muscleBack',
      'Front Delts': 'muscleFrontDelts',
      'Side Delts': 'muscleSideDelts',
      'Rear Delts': 'muscleRearDelts',
      Biceps: 'muscleBiceps',
      Triceps: 'muscleTriceps',
      'Biceps & Forearms': 'muscleBicepsForearms',
      'Quadriceps & Glutes': 'muscleQuadricepsGlutes',
      Quadriceps: 'muscleQuadriceps',
      Hamstrings: 'muscleHamstrings',
      Glutes: 'muscleGlutes',
      Calves: 'muscleCalves',
      Forearms: 'muscleForearms',
    };

    const key = keys[muscle];

    return key ? this.translation.translate(key) : muscle;
  }

  private async loadExerciseImages(): Promise<void> {
    const allExercises = [
      ...this.chestBackExercises,
      ...this.shouldersArmsExercises,
      ...this.legsForearmsExercises,
    ];

    for (const exercise of allExercises) {
      const folder = this.exerciseImageFolders[exercise.name];

      if (folder) {
        exercise.image = `${this.imageBaseUrl}${folder}.jpg`;
      }
    }

    for (const dayExercises of Object.values(this.workouts)) {
      for (const exercise of dayExercises) {
        const sourceExercise = allExercises.find(
          (item) => item.name === exercise.name,
        );

        if (sourceExercise) {
          exercise.image = sourceExercise.image;
        }
      }
    }

    if (this.selectedDay) {
      this.refreshSelectedExercises();
    }
  }

  private refreshSelectedExercises(): void {
    this.selectedExercises =
      this.workouts[this.selectedDay] ?? [];
  }

  get selectedWorkoutTitle(): string {
    const key = this.workoutTitleKeys[this.selectedDay];

    return key ? this.translation.translate(key) : '';
  }

  get isRestDay(): boolean {
    return (
      this.selectedDay === 'tuesday' ||
      this.selectedDay === 'friday'
    );
  }

  get selectedWorkoutTitleKey(): string {
    return this.workoutTitleKeys[this.selectedDay] ?? '';
  }

  get completedCount(): number {
    return this.selectedExercises.filter(
      (exercise) => exercise.completed,
    ).length;
  }

  get progressPercentage(): number {
    if (this.selectedExercises.length === 0) {
      return 0;
    }

    return Math.round(
      (this.completedCount / this.selectedExercises.length) * 100,
    );
  }

  selectDay(day: string): void {
    this.selectedDay = day;
    this.refreshSelectedExercises();

    this.scrollToSelectedWorkout();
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

  toggleExercise(exercise: Exercise): void {
    exercise.completed = !exercise.completed;

    if (this.selectedDay && this.workouts[this.selectedDay]) {
      this.saveDayProgress(this.selectedDay);
    }
  }

  onImageError(exercise: Exercise): void {
    if (exercise.image !== this.fallbackImage) {
      exercise.image = this.fallbackImage;
    }
  }

  resetDay(): void {
    if (!this.selectedDay || !this.workouts[this.selectedDay]) return;
    this.selectedExercises.forEach((exercise) => (exercise.completed = false));
    this.saveDayProgress(this.selectedDay);
    this.workoutSessions.clearToday('arnold-split', this.selectedDay);
  }
}
