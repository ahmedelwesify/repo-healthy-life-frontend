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

@Component({
  selector: 'app-anterior-posterior',
  standalone: true,
  imports: [RouterLink, WorkoutSessionBar, HlIcon],
  templateUrl: './anterior-posterior.html',
  styleUrl: './anterior-posterior.css',
})
export class AnteriorPosterior implements OnDestroy {
  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);

  private readonly storageKey =
    'healthy-life-workout-anterior-posterior-v1';

  selectedDay: DayKey = 'saturday';

  readonly dayTitleKeys: Record<DayKey, string> = {
    saturday: 'anteriorDay',
    sunday: 'posteriorDay',
    monday: 'restDay',
    tuesday: 'anteriorDay',
    wednesday: 'posteriorDay',
    thursday: 'coreAbs',
    friday: 'restDay',
  };

  readonly weeklySchedule = [
    {
      key: 'saturday',
      name: 'SATURDAY',
      title: 'Anterior Day',
      description: 'Front muscle groups',
      type: 'workout',
    },
    {
      key: 'sunday',
      name: 'SUNDAY',
      title: 'Posterior Day',
      description: 'Back muscle groups',
      type: 'workout',
    },
    {
      key: 'monday',
      name: 'MONDAY',
      title: 'Rest Day',
      description: 'Recovery & relaxation',
      type: 'rest',
    },
    {
      key: 'tuesday',
      name: 'TUESDAY',
      title: 'Anterior Day',
      description: 'Front muscle groups',
      type: 'workout',
    },
    {
      key: 'wednesday',
      name: 'WEDNESDAY',
      title: 'Posterior Day',
      description: 'Back muscle groups',
      type: 'workout',
    },
    {
      key: 'thursday',
      name: 'THURSDAY',
      title: 'Core & Abs',
      description: 'Core strength and abdominal training',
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

  readonly anteriorExercises: Exercise[] = [
    { name: 'Barbell Bench Press', muscle: 'Chest', sets: 3, reps: '8–12', completed: false, image: 'assets/exercises/Barbell_Bench_Press_-_Medium_Grip.jpg' },
    { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Incline_Dumbbell_Press.jpg' },
    { name: 'Shoulder Press', muscle: 'Front Delts', sets: 3, reps: '8–12', completed: false, image: 'assets/exercises/Machine_Shoulder_Military_Press.jpg' },
    { name: 'Lateral Raises', muscle: 'Side Delts', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Side_Lateral_Raise.jpg' },
    { name: 'Triceps Pushdown', muscle: 'Triceps', sets: 3, reps: '10–15', completed: false, image: 'assets/exercises/Triceps_Pushdown.jpg' },
    { name: 'Leg Extensions', muscle: 'Quadriceps', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Leg_Extensions.jpg' },
    { name: 'Standing Calf Raises', muscle: 'Calves', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Standing_Calf_Raises.jpg' },
  ];

  readonly posteriorExercises: Exercise[] = [
    { name: 'Lat Pulldown', muscle: 'Back', sets: 3, reps: '8–12', completed: false, image: 'assets/exercises/Wide-Grip_Lat_Pulldown.jpg' },
    { name: 'Seated Cable Row', muscle: 'Middle Back', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Seated_Cable_Rows.jpg' },
    { name: 'Face Pull', muscle: 'Rear Delts', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Face_Pull.jpg' },
    { name: 'Barbell Curl', muscle: 'Biceps', sets: 3, reps: '10–12', completed: false, image: 'assets/exercises/Barbell_Curl.jpg' },
    { name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', sets: 3, reps: '8–12', completed: false, image: 'assets/exercises/Romanian_Deadlift.jpg' },
    { name: 'Lying Leg Curl', muscle: 'Hamstrings', sets: 3, reps: '10–15', completed: false, image: 'assets/exercises/Lying_Leg_Curls.jpg' },
    { name: 'Back Extensions', muscle: 'Lower Back', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Hyperextensions_Back_Extensions.jpg' },
  ];

  readonly coreExercises: Exercise[] = [
    { name: 'Crunches', muscle: 'Upper Abs', sets: 3, reps: '15–20', completed: false, image: 'assets/exercises/Crunches.jpg' },
    { name: 'Reverse Crunches', muscle: 'Lower Abs', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Reverse_Crunch.jpg' },
    { name: 'Plank', muscle: 'Core', sets: 3, reps: '30–60 sec', completed: false, image: 'assets/exercises/Plank.jpg' },
    { name: 'Leg Raises', muscle: 'Lower Abs', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Hanging_Leg_Raise.jpg' },
    { name: 'Russian Twists', muscle: 'Obliques', sets: 3, reps: '20', completed: false, image: 'assets/exercises/Russian_Twist.jpg' },
    { name: 'Cable Crunches', muscle: 'Abdominals', sets: 3, reps: '12–15', completed: false, image: 'assets/exercises/Cable_Crunch.jpg' },
  ];

  private readonly workouts: Record<DayKey, Exercise[]> = {
    saturday: this.cloneExercises(this.anteriorExercises),
    sunday: this.cloneExercises(this.posteriorExercises),
    monday: [],
    tuesday: this.cloneExercises(this.anteriorExercises),
    wednesday: this.cloneExercises(this.posteriorExercises),
    thursday: this.cloneExercises(this.coreExercises),
    friday: [],
  };

  constructor() {
    this.restoreSavedProgress();
  }

  private cloneExercises(exercises: Exercise[]): Exercise[] {
    return exercises.map((exercise) => ({ ...exercise }));
  }

  private readSavedProgress(): Partial<
    Record<DayKey, Record<string, boolean>>
  > {
    try {
      const saved = localStorage.getItem(this.storageKey);

      if (!saved) {
        return {};
      }

      const parsed: unknown = JSON.parse(saved);

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }

      return parsed as Partial<Record<DayKey, Record<string, boolean>>>;
    } catch (error) {
      console.error('Unable to read Anterior/Posterior progress:', error);
      return {};
    }
  }

  private restoreSavedProgress(): void {
    const savedProgress = this.readSavedProgress();

    for (const day of Object.keys(this.workouts) as DayKey[]) {
      const dayProgress = savedProgress[day];

      if (!dayProgress || typeof dayProgress !== 'object') {
        continue;
      }

      for (const exercise of this.workouts[day]) {
        const savedStatus = dayProgress[exercise.name];

        if (typeof savedStatus === 'boolean') {
          exercise.completed = savedStatus;
        }
      }
    }
  }

  private saveDayProgress(day: DayKey): void {
    const dayExercises = this.workouts[day];

    if (dayExercises.length === 0) {
      return;
    }

    try {
      const savedProgress = this.readSavedProgress();

      savedProgress[day] = Object.fromEntries(
        dayExercises.map((exercise) => [
          exercise.name,
          exercise.completed,
        ]),
      );

      localStorage.setItem(
        this.storageKey,
        JSON.stringify(savedProgress),
      );
    } catch (error) {
      console.error('Unable to save Anterior/Posterior progress:', error);
    }
  }

  get selectedSchedule() {
    return this.weeklySchedule.find(
      (day) => day.key === this.selectedDay,
    );
  }

  get selectedExercises(): Exercise[] {
    return this.workouts[this.selectedDay];
  }

  get selectedWorkoutTitle(): string {
    return this.translation.translate(
      this.dayTitleKeys[this.selectedDay],
    );
  }

  get isRestDay(): boolean {
    return (
      this.selectedDay === 'monday' ||
      this.selectedDay === 'friday'
    );
  }

  get selectedWorkoutTitleKey(): string {
    return this.dayTitleKeys[this.selectedDay] ?? '';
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

  translateExerciseName(name: string): string {
    const keys: Record<string, string> = {
      'Barbell Bench Press': 'barbellBenchPress',
      'Incline Dumbbell Press': 'inclineDumbbellPress',
      'Shoulder Press': 'shoulderPress',
      'Lateral Raises': 'lateralRaises',
      'Triceps Pushdown': 'tricepsPushdown',
      'Leg Extensions': 'legExtensions',
      'Standing Calf Raises': 'standingCalfRaises',
      'Lat Pulldown': 'latPulldown',
      'Seated Cable Row': 'seatedCableRow',
      'Face Pull': 'facePull',
      'Barbell Curl': 'barbellCurl',
      'Romanian Deadlift': 'romanianDeadlift',
      'Lying Leg Curl': 'lyingLegCurl',
      'Back Extensions': 'backExtensions',
      Crunches: 'crunches',
      'Reverse Crunches': 'reverseCrunches',
      Plank: 'plank',
      'Leg Raises': 'legRaises',
      'Russian Twists': 'russianTwists',
      'Cable Crunches': 'cableCrunches',
    };

    return this.translation.translate(keys[name] ?? name);
  }

  translateMuscle(muscle: string): string {
    const keys: Record<string, string> = {
      Chest: 'muscleChest',
      'Upper Chest': 'muscleUpperChest',
      'Front Delts': 'muscleFrontDelts',
      'Side Delts': 'muscleSideDelts',
      Triceps: 'muscleTriceps',
      Quadriceps: 'muscleQuadriceps',
      Calves: 'muscleCalves',
      Back: 'muscleBack',
      'Middle Back': 'muscleMiddleBack',
      'Rear Delts': 'muscleRearDelts',
      Biceps: 'muscleBiceps',
      'Hamstrings & Glutes': 'muscleHamstringsGlutes',
      Hamstrings: 'muscleHamstrings',
      'Lower Back': 'muscleLowerBack',
      'Upper Abs': 'muscleUpperAbs',
      'Lower Abs': 'muscleLowerAbs',
      Core: 'muscleCore',
      Obliques: 'muscleObliques',
      Abdominals: 'muscleAbdominals',
    };

    return this.translation.translate(keys[muscle] ?? muscle);
  }

  selectDay(day: DayKey): void {
    this.selectedDay = day;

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

    if (this.selectedDay && !this.isRestDay) {
      this.saveDayProgress(this.selectedDay);
    }
  }

  resetDay(): void {
    if (!this.selectedDay || this.isRestDay) return;
    this.selectedExercises.forEach((exercise) => (exercise.completed = false));
    this.saveDayProgress(this.selectedDay);
    this.workoutSessions.clearToday('anterior-posterior', this.selectedDay);
  }
}
