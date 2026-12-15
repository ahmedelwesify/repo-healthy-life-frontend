import { HlIcon } from '../../shared/hl-icon';

import { DOCUMENT } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, inject, OnDestroy, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslationService } from '../../services/translation.service';
import { DashboardData, DashboardService } from '../../services/dashboard.service';
import { notificationRoute } from '../../services/notification-route';
import {
  AppNotification,
  NotificationsService,
} from '../../services/notifications.service';
import { storedSleepGoalHours } from '../../shared/sleep-goal';
import { CountUpDirective } from '../../shared/count-up.directive';
import { RevealDirective } from '../../shared/reveal.directive';
import {
  WorkoutSessionService,
  workoutSplitLabelKey,
  workoutSplitRoute,
} from '../../services/workout-session.service';

/** One line of Today's Meals, as the card renders it. */
interface DashboardMeal {
  id: string;
  name: string;
  meal: string;
  calories: number;
}

/** One column of the weekly charts. */
interface WeeklyDay {
  date: string;
  dayLabel: string;
  /** null on a day with no food logged: the column stays empty. */
  calories: number | null;
  waterMl: number;
  /** null on a day with no session: the column stays empty. */
  cardioMinutes: number | null;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CountUpDirective, RevealDirective, HlIcon],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit, OnDestroy {

  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);
  private readonly dashboard = inject(DashboardService);
  private readonly notificationsService = inject(NotificationsService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly doc = inject(DOCUMENT);
  private readonly cdr = inject(ChangeDetectorRef);

  t(key: string): string {
    return this.translation.translate(key);
  }
  readonly Math = Math;

  // =====================================
  // Page state
  // =====================================

  /** True while the one dashboard request is still open. */
  metricsLoading = true;

  /** The backend's own message when the request failed, shown above the cards. */
  loadError: string | null = null;

  /** True when the backend answered 400: the profile has no goals yet. */
  profileIncomplete = false;

  /** True when the read failed, so the card says so instead of showing 0. */
  waterUnavailable = false;
  sleepUnavailable = false;

  /** Today's date on the server ("yyyy-MM-dd", Egypt time). */
  serverDate = '';

  // =====================================
  // Today's Nutrition
  // =====================================

  todayCalories = 0;
  todayProtein = 0;
  todayCarbs = 0;
  todayFat = 0;

  todayMeals: DashboardMeal[] = [];
  /** nutrition.entriesCount: the number of lines in Today's Meals. */
  mealsCount = 0;

  // =====================================
  // Today's Water
  // =====================================

  todayWaterMl = 0;
  /** water.dailyGoalMl, computed by the server (weight x 35, 1500 to 4000 ml). */
  waterGoalMl = 0;
  /** water.percentCompleted as the server sent it, which can pass 100. */
  waterPercent = 0;

  // =====================================
  // Today's Sleep
  // =====================================

  /** The last night's sleep in hours, or null when sleep.hasRecord is false. */
  todaySleepHours: number | null = null;
  /** sleep.goalMinutes in hours (480 minutes = 8). */
  sleepGoalHours = 0;
  /** sleep.goalPercent as the server sent it, which can pass 100. */
  sleepPercent = 0;

  // =====================================
  // Today's Cardio
  // =====================================

  todayCardioMinutes = 0;

  // =====================================
  // Weekly Overview
  // =====================================

  weeklyData: WeeklyDay[] = [];

  weeklyCaloriesTotal = 0;
  weeklyCardioTotal = 0;

  private weeklyCaloriesMax = 0;
  private weeklyWaterMax = 0;
  private weeklyCardioMax = 0;

  // =====================================
  // Macronutrients Chart
  // =====================================

  proteinPercentage = 0;
  carbsPercentage = 0;
  fatPercentage = 0;

  /** 0 to 1 ramp that draws the macro ring from zero. */
  private ringReveal = 1;
  private ringFrame = 0;

  // =====================================
  // Initialization
  // =====================================

  ngOnInit(): void {
    this.startRingReveal();
    this.loadWorkoutData();
    void this.loadDashboard();
    void this.loadUnreadCount();

    this.doc.addEventListener('click', this.onDocumentClick);
    this.doc.addEventListener('keydown', this.onDocumentKeydown);
  }

  ngOnDestroy(): void {
    if (this.ringFrame) {
      cancelAnimationFrame(this.ringFrame);
      this.ringFrame = 0;
    }

    this.doc.removeEventListener('click', this.onDocumentClick);
    this.doc.removeEventListener('keydown', this.onDocumentKeydown);
  }

  // =====================================
  // Notifications (the bell in the top bar)
  // =====================================

  /** True while the panel under the bell is open. */
  notificationsOpen = false;

  notifications: AppNotification[] = [];

  notificationsLoading = false;

  /** True when the last read failed, so the panel says so instead of "empty". */
  notificationsError = false;

  /** Drives the badge. Read from GET /api/Notifications/unread-count. */
  unreadCount = 0;

  private notificationsLoaded = false;

  private readonly onDocumentClick = (event: MouseEvent): void => {
    if (!this.notificationsOpen) {
      return;
    }

    const target = event.target as Node | null;
    if (target && this.host.nativeElement.contains(target)) {
      return;
    }

    this.notificationsOpen = false;
    this.cdr.markForCheck();
  };

  private readonly onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.notificationsOpen) {
      this.notificationsOpen = false;
      this.cdr.markForCheck();
    }
  };

  toggleNotifications(event: Event): void {
    event.stopPropagation();

    this.notificationsOpen = !this.notificationsOpen;

    if (this.notificationsOpen && !this.notificationsLoaded) {
      void this.loadNotifications();
    }
  }

  /** Marks the notification read, closes the panel, then follows its link. */
  notificationTitle(item: AppNotification): string {
    return this.translation.language() === 'en' ? item.titleEn || item.title : item.title || item.titleEn || '';
  }

  notificationMessage(item: AppNotification): string {
    return this.translation.language() === 'en' ? item.messageEn || item.message : item.message || item.messageEn || '';
  }

  async openNotification(item: AppNotification, event: Event): Promise<void> {
    event.stopPropagation();

    if (!item.isRead) {
      const marked = await this.notificationsService.markRead(item.id);

      if (marked) {
        item.isRead = true;
        this.unreadCount = Math.max(0, this.unreadCount - 1);
      }
    }

    this.notificationsOpen = false;

    // The backend's link values are not the app's routes ("/water" for a water
    // reminder, where the page is "/water-tracker"), so the route is resolved
    // first. An unresolved one stays here: marked read, no 404.
    const route = notificationRoute(item.link, item.type);
    if (route) {
      void this.router.navigateByUrl(route);
    }

    this.cdr.markForCheck();
  }

  private async loadUnreadCount(): Promise<void> {
    const count = await this.notificationsService.unreadCount();

    if (count !== null) {
      this.unreadCount = count;
      this.cdr.markForCheck();
    }
  }

  private async loadNotifications(): Promise<void> {
    this.notificationsLoading = true;
    this.notificationsError = false;

    const items = await this.notificationsService.list();

    this.notificationsLoading = false;

    if (!items) {
      this.notificationsError = true;
    } else {
      this.notifications = items;
      this.notificationsLoaded = true;
      this.unreadCount = items.filter((item) => !item.isRead).length;
    }

    this.cdr.markForCheck();
  }

  /** Which icon a notification type gets. Unknown types fall back to the bell. */
  notificationIcon(type: string): string {
    if (type.includes('water')) return 'drop';
    if (type.includes('sleep')) return 'moon';
    if (type.includes('cardio') || type.includes('activity')) return 'activity';
    if (type.includes('meal') || type.includes('food') || type.includes('nutrition')) return 'utensils';
    if (type.includes('weight')) return 'scale';
    if (type.includes('workout') || type.includes('exercise')) return 'dumbbell';
    return 'bell';
  }

  /** "3 minutes ago", in the page's language, from the server's timestamp. */
  relativeTime(value: string | null): string {
    if (!value) {
      return '';
    }

    const then = new Date(value).getTime();
    if (Number.isNaN(then)) {
      return '';
    }

    const locale = this.translation.language() === 'ar' ? 'ar-EG' : 'en';
    const minutes = Math.round((Date.now() - then) / 60000);

    if (Math.abs(minutes) < 60) {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-minutes, 'minute');
    }

    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-hours, 'hour');
    }

    const days = Math.round(hours / 24);
    if (Math.abs(days) < 30) {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-days, 'day');
    }

    return new Date(then).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  }

  /**
   * One GET /api/dashboard fills every card and both weekly charts.
   *
   * Nothing is read from this browser and nothing is cached: water, sleep,
   * cardio and food are all logged on their own pages, so the numbers are
   * whatever the server holds for this user right now.
   */
  private async loadDashboard(): Promise<void> {
    try {
      const result = await this.dashboard.load();

      this.loadError = result.message;
      this.profileIncomplete = result.profileIncomplete;

      if (!result.data) {
        // A read that failed says so on the cards. A 400 (no profile yet) is
        // not a failure to load, so the cards keep their empty state and the
        // message above them explains what to do.
        this.waterUnavailable = !result.profileIncomplete;
        this.sleepUnavailable = !result.profileIncomplete;
        return;
      }

      this.waterUnavailable = false;
      this.sleepUnavailable = false;
      this.apply(result.data);
    } finally {
      this.metricsLoading = false;
      this.cdr.markForCheck();
    }
  }

  private apply(data: DashboardData): void {
    this.serverDate = data.date;

    // ----- Nutrition -----
    this.todayCalories = data.nutrition.consumedCalories;
    this.mealsCount = data.nutrition.entriesCount;
    this.todayMeals = data.nutrition.meals.map((meal, index) => ({
      id: `${data.date}-${index}`,
      name: meal.foodName,
      meal: meal.mealType,
      calories: meal.calories ?? 0,
    }));

    this.todayProtein = data.nutrition.proteinConsumed;
    this.todayCarbs = data.nutrition.carbsConsumed;
    this.todayFat = data.nutrition.fatConsumed;
    this.applyMacroPercentages(data);

    // ----- Water -----
    this.todayWaterMl = data.water.consumedMl;
    this.waterGoalMl = data.water.dailyGoalMl ?? data.weekly.dailyGoalMl ?? 0;
    this.waterPercent = data.water.percentCompleted !== null
      ? Math.round(data.water.percentCompleted)
      : this.percentage(this.todayWaterMl, this.waterGoalMl);

    // ----- Sleep -----
    // The dashboard's sleep block carries the latest saved record, which is not
    // necessarily today's: an account that last logged sleep on the 14th gets
    // that record back on the 15th. Counting it as today's would print a real
    // night's hours under a day with no sleep, so only a record dated the
    // dashboard's own day counts, and the card stays empty otherwise.
    const sleepIsToday = this.recordIsForDashboardDay(data.sleep.sleepDate, data.date);
    this.todaySleepHours = data.sleep.hasRecord && sleepIsToday && data.sleep.durationMinutes !== null
      ? data.sleep.durationMinutes / 60
      : null;
    // The goal set in Profile wins; the server's is the fallback for an account
    // that never set one. Its goalPercent is worked out against its own goal, so
    // it is only used when the server's goal is the one in force.
    const storedSleepGoal = storedSleepGoalHours();
    this.sleepGoalHours = storedSleepGoal !== null
      ? storedSleepGoal
      : data.sleep.goalMinutes !== null ? data.sleep.goalMinutes / 60 : 0;
    this.sleepPercent = this.todaySleepHours === null
      ? 0
      : storedSleepGoal === null && data.sleep.goalPercent !== null
        ? Math.round(data.sleep.goalPercent)
        : this.percentage(this.todaySleepHours, this.sleepGoalHours);

    // ----- Cardio -----
    this.todayCardioMinutes = data.cardio.durationMinutes ?? 0;

    // ----- Weekly -----
    this.weeklyData = data.weekly.days.map((day) => ({
      date: day.date,
      dayLabel: this.dayLabel(day.date),
      calories: day.calories,
      waterMl: day.waterMl,
      cardioMinutes: day.cardioMinutes,
    }));

    this.weeklyCaloriesTotal = data.weekly.caloriesTotal;
    this.weeklyCardioTotal = data.weekly.cardioTotalMinutes;

    this.weeklyCaloriesMax = Math.max(...this.weeklyData.map((day) => day.calories ?? 0), 1);
    this.weeklyWaterMax = Math.max(...this.weeklyData.map((day) => day.waterMl), 1);
    this.weeklyCardioMax = Math.max(...this.weeklyData.map((day) => day.cardioMinutes ?? 0), 1);
  }

  // =====================================
  // Today's Workout (local session state)
  // =====================================

  workoutTrainedToday = false;
  workoutInProgress = false;
  workoutHeadline = '';
  workoutMetaLine = '';
  workoutRoute = '/workouts';

  private loadWorkoutData(): void {
    const records = this.workoutSessions.todayRecords;
    const active = this.workoutSessions.activeSession;
    const record = records.length > 0 ? records[records.length - 1] : null;
    const source = record ?? active;

    if (!source) {
      this.workoutTrainedToday = false;
      this.workoutInProgress = false;
      this.workoutHeadline = this.t('dashTrainingNone');
      this.workoutMetaLine = this.t('dashTrainingNoneHint');
      this.workoutRoute = '/workouts';

      return;
    }

    const splitLabel = this.t(workoutSplitLabelKey(source.split));
    const dayLabel = source.dayTitleKey ? this.t(source.dayTitleKey) : '';
    const title = dayLabel ? `${splitLabel} · ${dayLabel}` : splitLabel;

    this.workoutRoute = workoutSplitRoute(source.split);
    this.workoutTrainedToday = !!record;
    this.workoutInProgress = !record;

    if (record) {
      const parts: string[] = [];

      if (records.length > 1) {
        parts.push(`${records.length} ${this.t('dashTrainingSessions')}`);
      }

      parts.push(title);
      parts.push(
        `${record.completedExercises.length} / ${record.exercises.length} ${this.t('dashTrainingExercises')}`,
      );

      const finishedAt = this.timeLabel(record.finishedAt);

      if (finishedAt) {
        parts.push(`${this.t('dashTrainingFinishedAt')} ${finishedAt}`);
      }

      // A session finished with nothing ticked is not training: it says so
      // instead of claiming a workout that never happened.
      this.workoutHeadline = record.completedExercises.length
        ? this.t('dashTrainedToday')
        : this.t('dashTrainedNothing');
      this.workoutMetaLine = parts.join(' · ');

      return;
    }

    this.workoutHeadline = this.t('dashTrainingInProgress');
    this.workoutMetaLine = `${title} · ${this.t('sessionStartedAt')} ${this.timeLabel(source.startedAt)}`;
  }

  private timeLabel(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    // 24-hour clock with Western digits in both languages, the same as the Sleep page.
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  // =====================================
  // Date Helpers
  // =====================================

  /** Greeting by the hour of the day on this device. */
  get greetingKey(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'goodMorning';
    if (hour < 18) return 'goodAfternoon';
    return 'goodEvening';
  }

  /**
   * The weekday under a column, taken from the server's "yyyy-MM-dd" by its own
   * parts. `new Date("2026-12-10")` reads the string as UTC and can show the
   * day before on this device, so it is never used here.
   */
  private dayLabel(date: string): string {
    const [year, month, day] = date.split('-').map(Number);

    if (!year || !month || !day) {
      return '';
    }

    const local = new Date(year, month - 1, day);

    return local.toLocaleDateString(
      this.translation.language() === 'ar' ? 'ar-EG' : undefined,
      { weekday: 'short' },
    );
  }

  private percentage(value: number, goal: number): number {
    if (!(goal > 0)) {
      return 0;
    }

    return Math.round((value / goal) * 100);
  }

  /**
   * True when a dated record belongs to the day the dashboard is showing.
   *
   * A payload without either date cannot be checked, so it is trusted: only a
   * record that is provably for another day is left out.
   */
  private recordIsForDashboardDay(recordDate: string | null, dashboardDate: string): boolean {
    const record = (recordDate ?? '').slice(0, 10);
    const day = (dashboardDate ?? '').slice(0, 10);

    if (!record || !day) return true;

    return record === day;
  }

  // =====================================
  // Progress Calculations
  // =====================================

  /** Bar width: the guide's percentages can pass 100, the bar stops at 100. */
  get waterProgress(): number {
    return Math.min(Math.max(this.waterPercent, 0), 100);
  }

  get sleepProgress(): number {
    return Math.min(Math.max(this.sleepPercent, 0), 100);
  }

  // =====================================
  // Weekly Totals
  // =====================================

  /** weekly.water has no total field, so the days are summed here. */
  get weeklyWaterTotal(): number {
    return this.weeklyData.reduce((total, day) => total + day.waterMl, 0);
  }

  // =====================================
  // Chart Helpers
  // =====================================

  getCaloriesBarHeight(calories: number | null): number {
    if (calories === null || this.weeklyCaloriesMax <= 0) {
      return 0;
    }

    return Math.max((calories / this.weeklyCaloriesMax) * 100, calories > 0 ? 3 : 0);
  }

  getWaterBarHeight(waterMl: number): number {
    if (this.weeklyWaterMax <= 0) {
      return 0;
    }

    return Math.max((waterMl / this.weeklyWaterMax) * 100, waterMl > 0 ? 3 : 0);
  }

  getCardioBarHeight(minutes: number | null): number {
    if (minutes === null || this.weeklyCardioMax <= 0) {
      return 0;
    }

    return Math.max((minutes / this.weeklyCardioMax) * 100, minutes > 0 ? 3 : 0);
  }

  // =====================================
  // Macronutrients Chart
  // =====================================

  /** The server's own macro percentages; grams are only a fallback. */
  private applyMacroPercentages(data: DashboardData): void {
    const { proteinPercent, carbsPercent, fatPercent } = data.nutrition;

    if (proteinPercent !== null || carbsPercent !== null || fatPercent !== null) {
      this.proteinPercentage = Math.round(proteinPercent ?? 0);
      this.carbsPercentage = Math.round(carbsPercent ?? 0);
      this.fatPercentage = Math.round(fatPercent ?? 0);
      return;
    }

    this.updateMacroPercentages();
  }

  updateMacroPercentages(): void {
    const proteinCalories = this.todayProtein * 4;
    const carbsCalories = this.todayCarbs * 4;
    const fatCalories = this.todayFat * 9;

    const total =
      proteinCalories +
      carbsCalories +
      fatCalories;

    if (total <= 0) {
      this.proteinPercentage = 0;
      this.carbsPercentage = 0;
      this.fatPercentage = 0;
      return;
    }

    this.proteinPercentage = Math.round(
      (proteinCalories / total) * 100
    );

    this.carbsPercentage = Math.round(
      (carbsCalories / total) * 100
    );

    this.fatPercentage =
      100 -
      this.proteinPercentage -
      this.carbsPercentage;
  }

  get macroChartGradient(): string {
    const proteinEnd = this.proteinPercentage * this.ringReveal;
    const carbsEnd =
      proteinEnd + this.carbsPercentage * this.ringReveal;

    return `conic-gradient(
      #2c3362 0% ${proteinEnd}%,
      #d9a25a ${proteinEnd}% ${carbsEnd}%,
      #6f99b8 ${carbsEnd}% 100%
    )`;
  }

  // =====================================
  // Macro ring reveal
  // =====================================

  /**
   * Sweeps the macro ring from zero. The ring is a conic gradient built in
   * TypeScript, so the ramp drives the gradient itself rather than a CSS
   * property the browser would have to interpolate.
   */
  private startRingReveal(): void {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.ringReveal = 1;
      return;
    }

    const duration = 240;
    const startedAt = performance.now();
    this.ringReveal = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      this.ringReveal = 1 - Math.pow(1 - progress, 2);
      this.cdr.markForCheck();

      if (progress < 1) {
        this.ringFrame = requestAnimationFrame(step);
        return;
      }

      this.ringReveal = 1;
      this.ringFrame = 0;
      this.cdr.markForCheck();
    };

    this.ringFrame = requestAnimationFrame(step);
  }
}
