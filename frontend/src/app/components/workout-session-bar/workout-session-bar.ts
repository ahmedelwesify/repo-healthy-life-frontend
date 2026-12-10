import { HlIcon } from '../../shared/hl-icon';
import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslationService } from '../../services/translation.service';
import {
  WorkoutSessionService,
  WorkoutSplit,
  workoutSplitLabelKey,
} from '../../services/workout-session.service';

export interface SessionExercise {
  name: string;
  completed: boolean;
}

type ConfirmMode = 'none' | 'finish' | 'replace' | 'cancel';

@Component({
  selector: 'app-workout-session-bar',
  imports: [HlIcon],
  templateUrl: './workout-session-bar.html',
  styleUrl: './workout-session-bar.css',
  host: { '[class.session-running]': 'activeHere()' },
})
export class WorkoutSessionBar {
  readonly translation = inject(TranslationService);
  private readonly sessions = inject(WorkoutSessionService);

  readonly split = input<string>('');
  readonly day = input<string>('');
  readonly dayTitleKey = input<string>('');
  readonly exercises = input<SessionExercise[]>([]);

  readonly confirmMode = signal<ConfirmMode>('none');
  readonly justFinished = signal(false);

  readonly active = this.sessions.active;

  readonly activeHere = computed(() => {
    const active = this.active();

    return !!active && active.split === this.split() && active.day === this.day();
  });

  readonly activeElsewhere = computed(() => !!this.active() && !this.activeHere());

  readonly session = computed(() => (this.activeHere() ? this.active() : null));

  get sessionExercises(): string[] {
    return this.session()?.exercises ?? this.exercises().map((exercise) => exercise.name);
  }

  get completedNames(): string[] {
    return this.exercises()
      .filter((exercise) => exercise.completed)
      .map((exercise) => exercise.name);
  }

  get doneCount(): number {
    const completed = new Set(this.completedNames);

    return this.sessionExercises.filter((name) => completed.has(name)).length;
  }

  get totalCount(): number {
    return this.sessionExercises.length;
  }

  get remainingCount(): number {
    return Math.max(this.totalCount - this.doneCount, 0);
  }

  get progressPercentage(): number {
    const total = this.totalCount;

    return total === 0 ? 0 : Math.round((this.doneCount / total) * 100);
  }

  readonly activeLabel = computed(() => {
    const active = this.active();

    if (!active) {
      return '';
    }

    const split = this.translation.translate(workoutSplitLabelKey(active.split));
    const day = active.dayTitleKey
      ? this.translation.translate(active.dayTitleKey)
      : '';

    return day ? `${split} · ${day}` : split;
  });

  readonly startedAtLabel = computed(() => {
    const active = this.active();

    return active ? this.timeLabel(active.startedAt) : '';
  });

  t(key: string): string {
    return this.translation.translate(key);
  }

  requestStart(): void {
    if (this.active()) {
      this.confirmMode.set('replace');
      return;
    }

    this.begin();
  }

  begin(): void {
    this.sessions.start(
      this.split() as WorkoutSplit,
      this.day(),
      this.dayTitleKey(),
      this.exercises().map((exercise) => exercise.name),
    );

    this.confirmMode.set('none');
    this.justFinished.set(false);
  }

  requestFinish(): void {
    if (this.remainingCount > 0) {
      this.confirmMode.set('finish');
      return;
    }

    this.finishNow();
  }

  finishNow(): void {
    this.sessions.finish(this.completedNames);
    this.confirmMode.set('none');
    this.justFinished.set(true);
  }

  requestCancel(): void {
    this.confirmMode.set('cancel');
  }

  confirmCancel(): void {
    this.sessions.cancel();
    this.confirmMode.set('none');
    this.justFinished.set(false);
  }

  dismiss(): void {
    this.confirmMode.set('none');
  }

  private timeLabel(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    // 24-hour clock with Western digits in both languages, the same as the Sleep page.
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
}
