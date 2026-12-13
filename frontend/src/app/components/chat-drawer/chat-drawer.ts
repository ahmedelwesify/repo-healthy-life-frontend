import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, timeout } from 'rxjs';

import { AiService, ChatProfile, ChatReply, ChatToday } from '../../services/ai.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';
import { trackByIdentity } from '../../shared/track-by';
import { DashboardData, DashboardService } from '../../services/dashboard.service';

/**
 * A reply that has not arrived by now is not coming: the service loads its
 * models on the first request after a deploy, which is the slowest it gets.
 */
const REPLY_TIMEOUT_MS = 180000;

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * The coach chat: a button on every page that opens a drawer over the page.
 *
 * The service answers in one piece rather than streaming, so the drawer shows a
 * "typing" bubble from the moment a message is sent until the reply lands.
 */
@Component({
  selector: 'app-chat-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './chat-drawer.html',
  styleUrl: './chat-drawer.css',
})
export class ChatDrawer implements OnDestroy {
  private readonly ai = inject(AiService);
  private readonly dashboard = inject(DashboardService);

  /** The account's own today, sent with the question once it has been read. */
  private todaySnapshot: ChatToday | null = null;

  /** The same dashboard read, kept so the question can carry the numbers too. */
  private todayData: DashboardData | null = null;
  private readonly translation = inject(TranslationService);
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('messagesEnd') messagesEnd?: ElementRef<HTMLElement>;

  isOpen = false;
  isThinking = false;
  draft = '';
  messages: ChatMessage[] = [];

  readonly trackByIdentity = trackByIdentity;
  /** Set when the service fired a safety referral: the drawer stops taking messages. */
  blocked = false;
  errorKey = '';

  /** The coach's opening line, in the language the drawer is showing. */
  welcomeGreeting = '';
  /** Questions worth tapping, from the service or the app's own words. */
  private welcomeSuggestions: string[] = [];
  /** The name the service wrote back, when it sent one. */
  private welcomeName = '';

  private pending: Subscription | null = null;
  private welcomeLang: 'ar' | 'en' | null = null;

  /** Nothing to talk to when no AI service is configured. */
  get aiReady(): boolean {
    return this.ai.configured;
  }

  t(key: string): string {
    return this.translation.translate(key);
  }

  /**
   * The chips under the greeting: the service's questions when it sent any,
   * otherwise the app's own three, so there is always something to tap.
   */
  get chips(): string[] {
    const offered = this.welcomeSuggestions.length
      ? this.welcomeSuggestions
      : ['chatSuggest1', 'chatSuggest2', 'chatSuggest3'].map((key) => this.t(key));

    // The coach cannot see today's log yet, so a chip asking what is left of
    // today's water would only invite the wrong answer.
    return offered.filter((chip) => !this.asksAboutTodaysLog(chip));
  }

  /** True for a suggestion the coach has no data to answer today. */
  private asksAboutTodaysLog(chip: string): boolean {
    const text = chip.toLowerCase();
    const asksWater = text.includes('water') || chip.includes('مية');

    return asksWater && (text.includes('left') || text.includes('remain') || chip.includes('فاضل') || chip.includes('باقي'));
  }

  /** The greeting the drawer shows before anything is asked. */
  get greeting(): string {
    return this.welcomeGreeting || this.t('chatEmpty');
  }

  /**
   * The signed-in person's first name, from what the app already saved.
   *
   * The profile page keeps the server's full name in healthyLifeRegistration,
   * so the first word of that is the name. A login handle that is an email
   * address is not a name, so it is skipped instead of being shown.
   */
  private firstName(): string {
    const read = (key: string): Record<string, unknown> | null => {
      try {
        const raw = localStorage.getItem(key);

        return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };

    // In Arabic the person can give the app their own spelling, and that wins.
    if (this.translation.language() === 'ar') {
      const arabic = String(read('healthyLifeProfile')?.['nameAr'] ?? '').trim();

      if (arabic) {
        return arabic;
      }
    }

    const registration = read('healthyLifeRegistration');
    const fromRegistration = String(registration?.['firstName'] ?? '').trim();

    if (fromRegistration) {
      return this.asName(fromRegistration);
    }

    const profile = read('healthyLifeProfile');
    const fromProfile = String(profile?.['firstName'] ?? '').trim();

    if (fromProfile) {
      return this.asName(fromProfile);
    }

    // The session lives in sessionStorage now, so it is read from there rather
    // than through the localStorage helper above.
    const session = ((): Record<string, unknown> | null => {
      try {
        const raw = sessionStorage.getItem('healthyLifeAuth');

        return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    })();

    const handle = String(session?.['userName'] ?? '').trim();

    return handle && !handle.includes('@') ? this.asName(handle) : '';
  }

  /**
   * The first word of a saved name, with a lower-case Latin name capitalised.
   *
   * Registration stores the name as it was typed, so "ahmed" would open the
   * chat as "Hi ahmed". A name that already carries its own capitals, or one
   * in a script without case, is left exactly as saved.
   */
  private asName(value: string): string {
    const first = value.split(/\s+/)[0] ?? '';

    return /^[a-z][a-z'’-]*$/.test(first)
      ? first.charAt(0).toUpperCase() + first.slice(1)
      : first;
  }

  /**
   * Fills the greeting from the service, and never leaves the drawer blank.
   *
   * A missing endpoint, a failed call or a payload without words all end in the
   * app's own greeting, so the first thing the person sees is still a welcome
   * with their name and three questions they can tap.
   */
  private loadWelcome(): void {
    const lang = this.translation.language();

    if (this.welcomeLang === lang && this.welcomeGreeting) {
      return;
    }

    this.welcomeLang = lang;
    const name = this.firstName();
    this.welcomeGreeting = this.localGreeting(name);

    if (!this.aiReady) {
      this.cdr.markForCheck();
      return;
    }

    this.ai.welcome(name, lang).subscribe({
      next: (welcome) => {
        // The service may spell the name in the language of the greeting, so
        // its own spelling wins over the one stored on this device.
        this.welcomeName = welcome.name || name;

        if (welcome.greeting) {
          this.welcomeGreeting = this.withServiceName(welcome.greeting, name, this.welcomeName);
        } else {
          this.welcomeGreeting = this.localGreeting(this.welcomeName);
        }

        this.welcomeSuggestions = welcome.suggestions;
        this.cdr.markForCheck();
      },
      error: () => {
        // The app's own greeting and its three questions are already showing.
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * Puts the service's spelling of the name into the sentence it sent.
   *
   * The service builds the greeting with the name the app gave it, so an Arabic
   * greeting would otherwise read "إزيك يا Ahmed". Only the name is swapped,
   * and only as a whole word, so the rest of the sentence is left alone.
   */
  private withServiceName(greeting: string, sentName: string, serviceName: string): string {
    if (!sentName || !serviceName || sentName === serviceName) {
      return greeting;
    }

    const escaped = sentName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    return greeting.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), serviceName);
  }

  private localGreeting(name: string): string {
    return name
      ? this.t('chatWelcomeName').replace('{name}', name)
      : this.t('chatWelcome');
  }

  toggle(): void {
    this.isOpen ? this.close() : this.open();
  }

  open(): void {
    this.isOpen = true;
    this.errorKey = '';
    this.loadWelcome();
    this.loadToday();
    this.cdr.markForCheck();
    this.scrollToEnd();
  }

  close(): void {
    this.isOpen = false;
    this.cdr.markForCheck();
  }

  send(text?: string): void {
    const message = (text ?? this.draft).trim();

    if (!message || this.isThinking || this.blocked) {
      return;
    }

    this.messages = [...this.messages, { role: 'user', text: message }];
    this.draft = '';
    this.isThinking = true;
    this.errorKey = '';
    this.cdr.markForCheck();
    this.scrollToEnd();

    this.pending = this.ai
      .chat(this.withTodayContext(message), this.translation.language(), this.profile(), this.todaySnapshot)
      .pipe(timeout(REPLY_TIMEOUT_MS))
      .subscribe({
        next: (reply: ChatReply) => {
          this.isThinking = false;
          this.messages = [...this.messages, { role: 'assistant', text: reply?.reply ?? '' }];
          this.blocked = reply?.blocked === true;
          this.cdr.markForCheck();
          this.scrollToEnd();
        },
        error: (error: unknown) => {
          this.isThinking = false;
          const status = (error as { status?: number } | null)?.status;
          this.errorKey = status === 0 ? 'chatOffline' : status === 503 ? 'chatUnavailable' : 'chatFailed';
          this.cdr.markForCheck();
          this.scrollToEnd();
        },
      });
  }

  ngOnDestroy(): void {
    this.pending?.unsubscribe();
  }

  /**
   * Today as the account has it, read once when the drawer opens.
   *
   * The read is a plain dashboard GET, the same one the Dashboard shows, so the
   * coach is told the account's own water and calories instead of guessing. Null
   * until it arrives, or when the read fails: a question sent in that moment
   * carries no snapshot rather than a made-up number.
   */
  private loadToday(): void {
    void this.dashboard.load().then((result) => {
      if (!result.data) {
        return;
      }

      const data = result.data;
      this.todayData = data;
      this.todaySnapshot = {
        date: data.date,
        water_ml: data.water.consumedMl,
        water_goal_ml: data.water.dailyGoalMl,
        calories_consumed: data.nutrition.consumedCalories,
        calories_target: data.nutrition.targetCalories,
        meals: data.nutrition.entriesCount,
      };
    });
  }

  /**
   * The question plus the account's own numbers for today.
   *
   * The same figures travel in `today`, but the service answers the question on
   * its own, so they are put where the model reads them: a few labelled lines
   * after the question. Only what the account really holds is listed, and a
   * value that is missing says so rather than being sent as a zero, because a
   * zero would be repeated back as if it were measured. Nothing here is read
   * from another account: it all comes from this tab's own dashboard call.
   */
  private withTodayContext(message: string): string {
    const block = this.todayContext();

    return block ? `${message}\n\n${block}` : message;
  }

  private todayContext(): string {
    const data = this.todayData;

    if (!data) {
      return '';
    }

    const litres = (ml: number | null): string => (ml === null ? '' : String(Number((ml / 1000).toFixed(2))));
    const nutrition = data.nutrition;
    const lines: string[] = [`My Healthy Life log for ${data.date} (these are the real figures; use them, do not estimate):`];

    const waterGoalMl = data.water.dailyGoalMl;
    const waterGoal = litres(waterGoalMl);
    lines.push(data.water.entriesCount > 0
      ? `- Water drunk today: ${data.water.consumedMl} ml (${litres(data.water.consumedMl)} L)`
      : '- Water drunk today: nothing logged yet');
    lines.push(waterGoalMl === null
      ? '- Water goal today: not set on my profile'
      : `- Water goal today: ${waterGoalMl} ml (${waterGoal} L). Quote this figure; it is not weight x 35 and must not be recalculated.`);

    const calorieTarget = nutrition.targetCalories === null ? '' : ` of a ${nutrition.targetCalories} kcal target`;
    lines.push(nutrition.entriesCount > 0
      ? `- Food today: ${nutrition.consumedCalories} kcal eaten${calorieTarget}, protein ${nutrition.proteinConsumed} g, carbs ${nutrition.carbsConsumed} g, fat ${nutrition.fatConsumed} g, ${nutrition.entriesCount} items logged`
      : `- Food today: nothing logged yet${calorieTarget}`);

    const sleep = data.sleep;
    lines.push(sleep.hasRecord && sleep.durationMinutes !== null
      ? `- Sleep: ${Math.floor(sleep.durationMinutes / 60)}h ${sleep.durationMinutes % 60}m${sleep.goalMinutes ? ` (goal ${Math.floor(sleep.goalMinutes / 60)}h ${sleep.goalMinutes % 60}m)` : ''}`
      : '- Sleep: no record today');

    lines.push(data.cardio.durationMinutes !== null
      ? `- Cardio today: ${data.cardio.durationMinutes} minutes`
      : '- Cardio today: none logged');

    lines.push(
      'Rules for this answer: use only the figures above for anything about me, my day, my goal or my log.',
      'Never replace one of my numbers with a population default, a recommended range or a typical value.',
      'If a figure I ask about is not listed above, say it is not logged yet instead of estimating it.',
    );

    return lines.join('\n');
  }

  /** The profile the service asks for, built from the cached one, field by field. */
  private profile(): ChatProfile | null {
    let cached: Record<string, unknown> | null = null;

    try {
      const raw = localStorage.getItem('healthyLifeProfile');
      cached = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      cached = null;
    }

    if (!cached) {
      return null;
    }

    const profile: ChatProfile = {};
    const weight = Number(cached['currentWeightKg']);
    const height = Number(cached['heightCm']);
    const age = this.ageInYears(String(cached['dateOfBirth'] ?? ''));

    if (Number.isFinite(weight) && weight >= 20 && weight <= 300) profile.weight_kg = weight;
    if (Number.isFinite(height) && height >= 50 && height <= 250) profile.height_cm = height;
    if (age !== null) profile.age_years = age;
    if (Number(cached['gender']) === 1 || Number(cached['gender']) === 2) {
      profile.sex = Number(cached['gender']) === 2 ? 'female' : 'male';
    }

    return Object.keys(profile).length ? profile : null;
  }

  private ageInYears(dateOfBirth: string): number | null {
    if (!dateOfBirth) {
      return null;
    }

    const born = new Date(dateOfBirth);

    if (Number.isNaN(born.getTime())) {
      return null;
    }

    const now = new Date();
    let age = now.getFullYear() - born.getFullYear();
    const beforeBirthday = now.getMonth() < born.getMonth()
      || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate());

    if (beforeBirthday) {
      age -= 1;
    }

    return age >= 0 && age <= 120 ? age : null;
  }

  private scrollToEnd(): void {
    setTimeout(() => this.messagesEnd?.nativeElement.scrollIntoView({ block: 'end' }), 0);
  }
}
