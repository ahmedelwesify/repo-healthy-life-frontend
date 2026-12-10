import { Injectable, effect, inject, signal, untracked } from '@angular/core';

import { AuthService } from './auth.service';

export type WorkoutSplit =
  | 'bro-split'
  | 'arnold-split'
  | 'anterior-posterior'
  | 'push-pull-legs'
  | 'upper-lower';

export interface WorkoutSession {
  id: string;
  split: WorkoutSplit;
  day: string;
  dayTitleKey: string;
  startedAt: string;
  exercises: string[];
}

export interface WorkoutSessionRecord extends WorkoutSession {
  finishedAt: string;
  completedExercises: string[];
}

const SPLIT_LABEL_KEYS: Record<WorkoutSplit, string> = {
  'bro-split': 'broSplit',
  'arnold-split': 'arnoldSplit',
  'anterior-posterior': 'anteriorPosterior',
  'push-pull-legs': 'pplHeroTitle',
  'upper-lower': 'ulHeroTitle',
};

const SPLIT_ROUTES: Record<WorkoutSplit, string> = {
  'bro-split': '/bro-split',
  'arnold-split': '/arnold-split',
  'anterior-posterior': '/anterior-posterior',
  'push-pull-legs': '/push-pull-legs',
  'upper-lower': '/upper-lower',
};

export function workoutSplitLabelKey(split: string): string {
  return SPLIT_LABEL_KEYS[split as WorkoutSplit] ?? '';
}

export function workoutSplitRoute(split: string): string {
  return SPLIT_ROUTES[split as WorkoutSplit] ?? '/workouts';
}

@Injectable({
  providedIn: 'root',
})
export class WorkoutSessionService {
  static readonly activeStorageKey = 'healthy-life-workout-session-v1';
  static readonly historyStorageKey = 'healthy-life-workout-session-history-v1';

  private readonly activeState = signal<WorkoutSession | null>(this.readActive());
  private readonly historyState = signal<WorkoutSessionRecord[]>(this.readHistory());

  private readonly auth = inject(AuthService);

  constructor() {
    // The stored session and history belong to the signed-in account (they are
    // swapped at sign-in), so re-read them whenever the account changes.
    effect(() => {
      const user = this.auth.currentUser();
      untracked(() => {
        this.activeState.set(user ? this.readActive() : null);
        this.historyState.set(user ? this.readHistory() : []);
      });
    });
  }

  readonly active = this.activeState.asReadonly();
  readonly history = this.historyState.asReadonly();

  get activeSession(): WorkoutSession | null {
    return this.activeState();
  }

  isActiveFor(split: string, day: string): boolean {
    const active = this.activeState();
    return !!active && active.split === split && active.day === day;
  }

  start(
    split: WorkoutSplit,
    day: string,
    dayTitleKey: string,
    exercises: string[],
  ): WorkoutSession {
    const session: WorkoutSession = {
      id: this.createId(),
      split,
      day,
      dayTitleKey,
      startedAt: new Date().toISOString(),
      exercises: [...exercises],
    };

    this.activeState.set(session);
    this.write(WorkoutSessionService.activeStorageKey, session);

    return session;
  }

  cancel(): void {
    this.activeState.set(null);
    this.clear(WorkoutSessionService.activeStorageKey);
  }

  finish(completedExercises: string[]): WorkoutSessionRecord | null {
    const active = this.activeState();

    if (!active) {
      return null;
    }

    const done = new Set(completedExercises);
    const record: WorkoutSessionRecord = {
      ...active,
      finishedAt: new Date().toISOString(),
      completedExercises: active.exercises.filter((name) => done.has(name)),
    };

    const history = [...this.historyState(), record];

    this.historyState.set(history);
    this.write(WorkoutSessionService.historyStorageKey, history);
    this.cancel();

    return record;
  }

  /** "Reset day": forget today's finished and running session for that split day. */
  clearToday(split: string, day: string): void {
    const today = this.dateKey(new Date());
    const active = this.activeState();

    if (active && active.split === split && active.day === day) {
      this.cancel();
    }

    const history = this.historyState();
    const kept = history.filter(
      (record) =>
        !(
          record.split === split &&
          record.day === day &&
          this.dateKey(new Date(record.finishedAt)) === today
        ),
    );

    if (kept.length !== history.length) {
      this.historyState.set(kept);
      this.write(WorkoutSessionService.historyStorageKey, kept);
    }
  }

  get todayRecords(): WorkoutSessionRecord[] {
    const today = this.dateKey(new Date());

    return this.historyState().filter(
      (record) => this.dateKey(new Date(record.finishedAt)) === today,
    );
  }

  get todayRecord(): WorkoutSessionRecord | null {
    const records = this.todayRecords;

    return records.length > 0 ? records[records.length - 1] : null;
  }

  get hasTrainedToday(): boolean {
    return this.todayRecords.length > 0;
  }

  private dateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private createId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private readActive(): WorkoutSession | null {
    const saved = this.read<unknown>(WorkoutSessionService.activeStorageKey);

    if (!saved || typeof saved !== 'object') {
      return null;
    }

    const candidate = saved as Partial<WorkoutSession>;

    if (
      typeof candidate.split !== 'string' ||
      typeof candidate.day !== 'string' ||
      typeof candidate.startedAt !== 'string' ||
      !Array.isArray(candidate.exercises)
    ) {
      return null;
    }

    return {
      id: typeof candidate.id === 'string' ? candidate.id : this.createId(),
      split: candidate.split as WorkoutSplit,
      day: candidate.day,
      dayTitleKey: typeof candidate.dayTitleKey === 'string' ? candidate.dayTitleKey : '',
      startedAt: candidate.startedAt,
      exercises: candidate.exercises.filter((name): name is string => typeof name === 'string'),
    };
  }

  private readHistory(): WorkoutSessionRecord[] {
    const saved = this.read<unknown>(WorkoutSessionService.historyStorageKey);

    if (!Array.isArray(saved)) {
      return [];
    }

    return saved.filter(
      (record): record is WorkoutSessionRecord =>
        !!record &&
        typeof record === 'object' &&
        typeof (record as WorkoutSessionRecord).finishedAt === 'string' &&
        Array.isArray((record as WorkoutSessionRecord).completedExercises),
    );
  }

  private read<T>(key: string): T | null {
    try {
      const saved = localStorage.getItem(key);

      if (!saved) {
        return null;
      }

      return JSON.parse(saved) as T;
    } catch (error) {
      console.error(`Could not read ${key} from localStorage`, error);
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(`Could not save ${key} to localStorage`, error);
    }
  }

  private clear(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error(`Could not clear ${key} from localStorage`, error);
    }
  }
}
