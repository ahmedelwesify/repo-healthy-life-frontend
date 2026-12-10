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

interface ExerciseData {
  name: string;
  muscle: string;
  sets: number;
  reps: string;
  imageFolder: string;
}

// Exercise photos are stored inside the project (public/assets/exercises/<folder>.jpg),
// so the page no longer depends on an external website to show them.
const EXERCISE_IMAGE_BASE = 'assets/exercises/';

function exerciseImage(folder: string): string {
  return `${EXERCISE_IMAGE_BASE}${folder}.jpg`;
}

function createExercises(items: ExerciseData[]): Exercise[] {
  return items.map((item) => ({
    name: item.name,
    muscle: item.muscle,
    sets: item.sets,
    reps: item.reps,
    completed: false,
    image: exerciseImage(item.imageFolder),
  }));
}

@Component({
  selector: 'app-bro-split',
  standalone: true,
  imports: [RouterLink, WorkoutSessionBar, HlIcon],
  templateUrl: './bro-split.html',
  styleUrl: './bro-split.css',
})
export class BroSplit {
  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);
  private readonly storageKey = 'healthy-life-workout-bro-split-v1';

  selectedDay = '';
  selectedExercises: Exercise[] = [];

  readonly workoutTitleKeys: Record<string, string> = {
    saturday: 'broSaturdayTitle',
    sunday: 'broSundayTitle',
    monday: 'broMondayTitle',
    tuesday: 'broTuesdayTitle',
    wednesday: 'broWednesdayTitle',
    thursday: 'broThursdayTitle',
    friday: 'broFridayTitle',
  };

  readonly chestExercises: Exercise[] = createExercises([
    { name: 'Flat Barbell Bench Press', muscle: 'Chest', sets: 3, reps: '8–12', imageFolder: 'Barbell_Bench_Press_-_Medium_Grip' },
    { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', sets: 3, reps: '8–12', imageFolder: 'Incline_Dumbbell_Press' },
    { name: 'Decline Chest Press', muscle: 'Lower Chest', sets: 3, reps: '10–12', imageFolder: 'Leverage_Decline_Chest_Press' },
    { name: 'Pec Deck Fly', muscle: 'Chest', sets: 3, reps: '12–15', imageFolder: 'Butterfly' },
  ]);

  readonly backExercises: Exercise[] = createExercises([
    { name: 'Lat Pulldown', muscle: 'Lats', sets: 3, reps: '10–12', imageFolder: 'Wide-Grip_Lat_Pulldown' },
    { name: 'T-Bar Row', muscle: 'Back', sets: 3, reps: '8–12', imageFolder: 'Bent_Over_Two-Arm_Long_Bar_Row' },
    { name: 'Seated Cable Row', muscle: 'Back', sets: 3, reps: '10–12', imageFolder: 'Seated_Cable_Rows' },
    { name: 'Straight Arm Pulldown', muscle: 'Lats', sets: 3, reps: '12–15', imageFolder: 'Straight-Arm_Pulldown' },
  ]);

  readonly shouldersExercises: Exercise[] = createExercises([
    { name: 'Shoulder Press', muscle: 'Shoulders', sets: 3, reps: '8–12', imageFolder: 'Dumbbell_Shoulder_Press' },
    { name: 'Dumbbell Lateral Raise', muscle: 'Side Delts', sets: 3, reps: '12–15', imageFolder: 'Side_Lateral_Raise' },
    { name: 'Reverse Pec Deck Fly', muscle: 'Rear Delts', sets: 3, reps: '12–15', imageFolder: 'Reverse_Machine_Flyes' },
    { name: 'Front Raise', muscle: 'Front Delts', sets: 3, reps: '10–12', imageFolder: 'Front_Dumbbell_Raise' },
  ]);

  readonly armsExercises: Exercise[] = createExercises([
    { name: 'Barbell Curl', muscle: 'Biceps', sets: 3, reps: '10–12', imageFolder: 'Barbell_Curl' },
    { name: 'Incline Dumbbell Curl', muscle: 'Biceps', sets: 3, reps: '10–12', imageFolder: 'Incline_Dumbbell_Curl' },
    { name: 'Triceps Pushdown', muscle: 'Triceps', sets: 3, reps: '10–12', imageFolder: 'Triceps_Pushdown' },
    { name: 'Overhead Cable Triceps Extension', muscle: 'Triceps', sets: 3, reps: '10–12', imageFolder: 'Cable_Rope_Overhead_Triceps_Extension' },
    { name: 'Hammer Curl', muscle: 'Biceps & Forearms', sets: 3, reps: '10–12', imageFolder: 'Hammer_Curls' },
  ]);

  readonly legsExercises: Exercise[] = createExercises([
    { name: 'Squat', muscle: 'Quadriceps & Glutes', sets: 3, reps: '8–12', imageFolder: 'Barbell_Full_Squat' },
    { name: 'Leg Press', muscle: 'Quadriceps', sets: 3, reps: '10–12', imageFolder: 'Leg_Press' },
    { name: 'Leg Extension', muscle: 'Quadriceps', sets: 3, reps: '10–15', imageFolder: 'Leg_Extensions' },
    { name: 'Leg Curl', muscle: 'Hamstrings', sets: 3, reps: '10–15', imageFolder: 'Lying_Leg_Curls' },
    { name: 'Calf Raises', muscle: 'Calves', sets: 4, reps: '12–20', imageFolder: 'Standing_Calf_Raises' },
  ]);

  private readonly workouts: Record<string, Exercise[]> = {
    saturday: this.chestExercises.map((exercise) => ({ ...exercise })),
    sunday: this.backExercises.map((exercise) => ({ ...exercise })),
    monday: this.shouldersExercises.map((exercise) => ({ ...exercise })),
    wednesday: this.armsExercises.map((exercise) => ({ ...exercise })),
    thursday: this.legsExercises.map((exercise) => ({ ...exercise })),
  };

  private readSavedProgress(): Record<string, Record<string, boolean>> {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return parsed as Record<string, Record<string, boolean>>;
    } catch (error) {
      console.error('Unable to read Bro Split progress:', error);
      return {};
    }
  }

  private saveDayProgress(day: string): void {
    const exercises = this.workouts[day];
    if (!exercises) return;

    try {
      const progress = this.readSavedProgress();
      progress[day] = Object.fromEntries(
        exercises.map((exercise) => [exercise.name, exercise.completed]),
      );
      localStorage.setItem(this.storageKey, JSON.stringify(progress));
    } catch (error) {
      console.error('Unable to save Bro Split progress:', error);
    }
  }

  selectDay(day: string): void {
    this.selectedDay = day;
    const savedProgress = this.readSavedProgress();
    const dayProgress = savedProgress[day] ?? {};

    this.selectedExercises = (this.workouts[day] ?? []).map((exercise) => ({
      ...exercise,
      completed: typeof dayProgress[exercise.name] === 'boolean'
        ? dayProgress[exercise.name]
        : exercise.completed,
    }));

    if (this.workouts[day]) {
      this.workouts[day] = this.selectedExercises;
    }

    setTimeout(() => {
      document.getElementById('selected-workout')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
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
    const key = this.workoutTitleKeys[this.selectedDay];
    return key ? this.translation.translate(key) : '';
  }

  translateExerciseName(name: string): string {
    const translations: Record<string, string> = {
      'Flat Barbell Bench Press': 'flatBarbellBenchPress',
      'Incline Dumbbell Press': 'inclineDumbbellPress',
      'Decline Chest Press': 'declineChestPress',
      'Pec Deck Fly': 'pecDeckFly',
      'Lat Pulldown': 'latPulldown',
      'T-Bar Row': 'tBarRow',
      'Seated Cable Row': 'seatedCableRow',
      'Straight Arm Pulldown': 'straightArmPulldown',
      'Shoulder Press': 'shoulderPress',
      'Dumbbell Lateral Raise': 'dumbbellLateralRaise',
      'Reverse Pec Deck Fly': 'reversePecDeckFly',
      'Front Raise': 'frontRaise',
      'Barbell Curl': 'barbellCurl',
      'Incline Dumbbell Curl': 'inclineDumbbellCurl',
      'Triceps Pushdown': 'tricepsPushdown',
      'Overhead Cable Triceps Extension': 'overheadCableTricepsExtension',
      'Hammer Curl': 'hammerCurl',
      Squat: 'squat',
      'Leg Press': 'legPress',
      'Leg Extension': 'legExtension',
      'Leg Curl': 'legCurl',
      'Calf Raises': 'calfRaises',
    };
    const key = translations[name];
    return key ? this.translation.translate(key) : name;
  }

  translateMuscle(muscle: string): string {
    const translations: Record<string, string> = {
      Chest: 'muscleChest',
      'Upper Chest': 'muscleUpperChest',
      'Lower Chest': 'muscleLowerChest',
      Lats: 'muscleLats',
      Back: 'muscleBack',
      Shoulders: 'muscleShoulders',
      'Side Delts': 'muscleSideDelts',
      'Rear Delts': 'muscleRearDelts',
      'Front Delts': 'muscleFrontDelts',
      Biceps: 'muscleBiceps',
      Triceps: 'muscleTriceps',
      'Biceps & Forearms': 'muscleBicepsForearms',
      'Quadriceps & Glutes': 'muscleQuadricepsGlutes',
      Quadriceps: 'muscleQuadriceps',
      Hamstrings: 'muscleHamstrings',
      Calves: 'muscleCalves',
    };
    const key = translations[muscle];
    return key ? this.translation.translate(key) : muscle;
  }

  get selectedWorkoutTitleKey(): string {
    return this.workoutTitleKeys[this.selectedDay] ?? '';
  }

  get completedCount(): number {
    return this.selectedExercises.filter((exercise) => exercise.completed).length;
  }

  get progressPercentage(): number {
    if (this.selectedExercises.length === 0) return 0;
    return Math.round((this.completedCount / this.selectedExercises.length) * 100);
  }

  toggleExercise(exercise: Exercise): void {
    exercise.completed = !exercise.completed;
    if (this.selectedDay && this.workouts[this.selectedDay]) {
      this.workouts[this.selectedDay] = this.selectedExercises;
      this.saveDayProgress(this.selectedDay);
    }
  }

  resetDay(): void {
    if (!this.selectedDay || !this.workouts[this.selectedDay]) return;
    this.selectedExercises.forEach((exercise) => (exercise.completed = false));
    this.workouts[this.selectedDay] = this.selectedExercises;
    this.saveDayProgress(this.selectedDay);
    this.workoutSessions.clearToday('bro-split', this.selectedDay);
  }
}
