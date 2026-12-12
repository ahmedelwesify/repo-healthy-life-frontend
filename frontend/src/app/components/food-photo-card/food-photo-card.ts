import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, TimeoutError, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, FoodPrediction, FoodSuggestion, FoodSwap, VoiceLogResult, VoiceParsed } from '../../services/ai.service';
import { API_BASE } from '../../config/app-config';
import { TranslationService } from '../../services/translation.service';
import { trackByIdentity } from '../../shared/track-by';
import { HlIcon } from '../../shared/hl-icon';
import { voiceLoggingEnabled } from '../../shared/feature-settings';

type PhotoMeal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

/** What the card hands to the Nutrition page so the estimate lands in the daily log. */
export interface FoodPhotoLogPayload {
  dishId: string;
  name: string;
  /** The product's brand when the caller knows one; the card never sets it. */
  brand?: string;
  quantity: number;
  meal: PhotoMeal;
  nutrients: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number | null;
    sugar: number | null;
  };
}

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
// The service loads its CLIP model on the first request after a deploy, which
// takes 20 to 60 s. 90 s leaves room for that plus the prediction itself.
const REQUEST_TIMEOUT_MS = 180000;
// A cold start can take a minute; after this long the card says so.
const SLOW_HINT_DELAY_MS = 8000;
const MIN_MULTIPLIER = 0.25;
const MAX_MULTIPLIER = 4;
const MULTIPLIER_STEP = 0.25;

/**
 * The dish ids POST /food/predict accepts as dish_id_override: catalog ids from
 * the AI service. This list is only the fallback for a response whose
 * suggestions carry no dish_id; when the service sends one, that id is used.
 */
const DISH_IDS = [
  'fattah',
  'ful_medames',
  'hawawshi',
  'koshari',
  'kunafa',
  'mahshi_kousa',
  'taameya',
  'umm_ali',
];

/** Spelling the model may use for the same dish, folded onto the accepted id. */
const DISH_ALIASES: Record<string, string> = {
  kushari: 'koshari',
  koshary: 'koshari',
  koshari: 'koshari',
  foul_medames: 'ful_medames',
  ful_medamis: 'ful_medames',
  foule_medames: 'ful_medames',
  falafel: 'taameya',
  ta_meya: 'taameya',
  tameya: 'taameya',
  mahshi: 'mahshi_kousa',
  mahshi_kousa: 'mahshi_kousa',
  om_ali: 'umm_ali',
  omm_ali: 'umm_ali',
  umm_ali: 'umm_ali',
  kunafa: 'kunafa',
  knafeh: 'kunafa',
  // The AI service calls this dish fattah; fattah_beef is the older service's id
  // for the same dish, kept so an older response still maps.
  fattah: 'fattah',
  fattah_beef: 'fattah',
  hawawshi: 'hawawshi',
  hawashi: 'hawawshi',
};

/**
 * "Meal photo" card on the Nutrition page.
 *
 * Sends the photo to the FastAPI model through AiService, shows the estimate
 * it returns, and hands the estimate to the page when the user logs it.
 * Every number here is an estimate from a photo, never a measurement.
 */
@Component({
  selector: 'app-food-photo-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './food-photo-card.html',
  styleUrl: './food-photo-card.css',
})
export class FoodPhotoCard implements OnDestroy {
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

  private readonly ai = inject(AiService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  /** Emitted when the user logs the estimate, so the page can add it to today's log. */
  @Output() estimateAdded = new EventEmitter<FoodPhotoLogPayload>();

  readonly meals: PhotoMeal[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  readonly minMultiplier = MIN_MULTIPLIER;
  readonly maxMultiplier = MAX_MULTIPLIER;
  readonly multiplierStep = MULTIPLIER_STEP;

  selectedFile: File | null = null;
  previewUrl: string | null = null;
  isDragging = false;
  isAnalyzing = false;
  errorKey = '';

  // ---- Recording ----
  isRecording = false;
  /** Paused with the clip kept, the way a chat app pauses a voice note. */
  isPaused = false;
  recordSeconds = 0;
  isUploading = false;
  /**
   * Bar heights 0 to 1, oldest first. One level is pushed per sample, so the
   * row moves with the microphone instead of looping a decoration.
   */
  levelBars: number[] = new Array(48).fill(0.05);
  private recorder: MediaRecorder | null = null;
  private recordStream: MediaStream | null = null;
  private recordChunks: BlobPart[] = [];
  private recordTimer: number | null = null;
  private levelTimer: number | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  /** Set by the delete button: stop the recorder, throw the clip away. */
  private discardClip = false;

  /** 0:07, the way a chat app counts a clip. */
  get recordTimeLabel(): string {
    const minutes = Math.floor(this.recordSeconds / 60);
    const seconds = this.recordSeconds % 60;

    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  /** MediaRecorder is the only way to get audio off a phone browser. */
  get micSupported(): boolean {
    return typeof MediaRecorder !== 'undefined'
      && !!navigator.mediaDevices?.getUserMedia;
  }

  /** The sentence typed in the card, and what the service made of it. */
  /** The clip held back until the person confirms what the service heard. */
  private pendingVoice: VoiceParsed | null = null;

  /** True while the "I heard: …" line waits for an answer. */
  voiceHeardOpen = false;

  /** What the service heard, shown on its own so its direction is its own. */
  voiceHeardText = '';

  /** The numbers it read for that sentence, always left to right. */
  voiceHeardTotals = '';

  /** What the service said when it heard nothing, shown by the microphone. */
  voiceHeardError = '';

  /** True while the confirmed clip is being saved. */
  isSavingVoice = false;

  voiceText = '';
  isParsingText = false;
  voiceResult = '';
  voiceError = '';
  private readonly http = inject(HttpClient);
  private readonly apiBase = API_BASE;
  result: FoodPrediction | null = null;
  portionMultiplier = 1;
  selectedDishId: string | null = null;
  meal: PhotoMeal = this.defaultMeal();
  logged = false;
  /** True once the analysis has been running long enough to explain the wait. */
  showSlowHint = false;

  private analysisSub?: Subscription;
  private slowHintTimer?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
    this.cancelAnalysis();
    this.releasePreview();
    this.stopTimer();
    this.stopLevelMeter();
  }

  // ---------- Photo selection ----------

  openPicker(): void {
    this.fileInput?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.acceptFile(file);
    // Let the same photo be picked again after "remove".
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.acceptFile(file);
  }

  /** Client-side gate: type, then size. Rejections never reach the network. */
  acceptFile(file: File): void {
    // A photo chosen while a request is running replaces that request, so the
    // answer for the old photo can never land on the new one.
    this.cancelAnalysis();
    this.errorKey = '';
    this.logged = false;

    if (!this.isAllowedType(file)) {
      this.errorKey = 'foodPhotoTypeError';
      this.cdr.markForCheck();
      return;
    }

    if (file.size > MAX_BYTES) {
      this.errorKey = 'foodPhotoSizeError';
      this.cdr.markForCheck();
      return;
    }

    this.releasePreview();
    this.selectedFile = file;
    this.previewUrl = URL.createObjectURL(file);
    this.result = null;
    this.selectedDishId = null;
    this.portionMultiplier = 1;
    this.cdr.markForCheck();
  }

  removePhoto(): void {
    this.cancelAnalysis();
    this.releasePreview();
    this.selectedFile = null;
    this.result = null;
    this.selectedDishId = null;
    this.portionMultiplier = 1;
    this.errorKey = '';
    this.logged = false;
    this.isAnalyzing = false;
    this.cdr.markForCheck();
  }

  replacePhoto(): void {
    this.openPicker();
  }

  private isAllowedType(file: File): boolean {
    if (ALLOWED_TYPES.includes(file.type)) return true;
    // Some phone pickers report an empty type for a real image; fall back to the name.
    return file.type === '' && ALLOWED_EXTENSIONS.test(file.name);
  }

  private releasePreview(): void {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
  }

  // ---------- Analysis ----------

  analyze(): void {
    if (!this.selectedFile || this.isAnalyzing) return;

    // Without a real aiBase URL the request would be resolved against the
    // site's own origin and come back 404, so say what is missing instead.
    if (!this.ai.configured) {
      this.errorKey = 'foodPhotoNotConfigured';
      this.cdr.markForCheck();
      return;
    }

    this.runAnalysis(this.selectedFile, this.portionMultiplier, this.selectedDishId ?? undefined);
  }

  /**
   * True when the service itself says the photo is not clear enough to name a
   * dish. The AI contract asks for the top picks instead of a result, so the
   * card says it is not sure and shows no calories until a dish is chosen.
   */
  get needsPick(): boolean {
    const status = (this.result?.status ?? '').toLowerCase();
    if (status === 'unsure' || status === 'ambiguous' || status === 'not_food') return true;
    // needs_confirmation is the older way the service says the same thing.
    return this.result?.needs_confirmation === true && status !== 'ok';
  }

  /** True when the service found no food in the photo at all. */
  get notFood(): boolean {
    return (this.result?.status ?? '').toLowerCase() === 'not_food';
  }

  /** A suggestion chip: resend the same photo with dish_id_override. */
  selectDish(suggestion: FoodSuggestion | string): void {
    const dishId = this.idFor(suggestion);
    if (!dishId || !this.selectedFile || this.isAnalyzing) return;
    this.selectedDishId = dishId;
    this.runAnalysis(this.selectedFile, this.portionMultiplier, dishId);
  }

  /** The id a suggestion chip would send, or null when it has none. */
  suggestionId(suggestion: FoodSuggestion): string | null {
    return this.idFor(suggestion);
  }

  /** Prefer the id the service sent; fall back to the name map for older responses. */
  private idFor(suggestion: FoodSuggestion | string): string | null {
    if (typeof suggestion === 'string') return this.dishIdFor(suggestion);
    return suggestion.dish_id ?? this.dishIdFor(suggestion.dish);
  }

  /** The portion multiplier is part of the request, so changing it asks again. */
  setMultiplier(value: number): void {
    const next = this.clampMultiplier(value);
    if (next === this.portionMultiplier) return;
    this.portionMultiplier = next;
    if (!this.result || !this.selectedFile || this.isAnalyzing) {
      this.cdr.markForCheck();
      return;
    }
    this.runAnalysis(this.selectedFile, next, this.selectedDishId ?? undefined);
  }

  stepMultiplier(direction: 1 | -1): void {
    this.setMultiplier(this.portionMultiplier + direction * MULTIPLIER_STEP);
  }

  private clampMultiplier(value: number): number {
    const number = Number(value);
    if (!Number.isFinite(number)) return this.portionMultiplier;
    const stepped = Math.round(number / MULTIPLIER_STEP) * MULTIPLIER_STEP;
    return Math.min(MAX_MULTIPLIER, Math.max(MIN_MULTIPLIER, Number(stepped.toFixed(2))));
  }

  private runAnalysis(file: File, multiplier: number, override?: string): void {
    this.cancelAnalysis();
    this.isAnalyzing = true;
    this.errorKey = '';
    this.logged = false;
    this.cdr.markForCheck();

    this.slowHintTimer = setTimeout(() => {
      this.showSlowHint = true;
      this.cdr.markForCheck();
    }, SLOW_HINT_DELAY_MS);

    this.analysisSub = this.ai
      .predictFood(file, multiplier, override)
      .pipe(
        // Unsubscribing on timeout aborts the upload, which is this app's
        // equivalent of the search's AbortController.
        timeout(REQUEST_TIMEOUT_MS),
        catchError((error: unknown) => {
          this.errorKey = this.errorKeyFor(error);
          return of(null);
        }),
        finalize(() => {
          this.clearSlowHint();
          this.isAnalyzing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((prediction) => {
        if (prediction) {
          this.result = prediction;
          this.portionMultiplier = this.clampMultiplier(prediction.portion_multiplier ?? multiplier);
          this.selectedDishId = prediction.dish_id ?? this.selectedDishId;
        }
        this.cdr.markForCheck();
      });
  }

  /** Stops the running request so a late answer cannot change the card. */
  private cancelAnalysis(): void {
    this.analysisSub?.unsubscribe();
    this.analysisSub = undefined;
    this.clearSlowHint();
    this.isAnalyzing = false;
  }

  private clearSlowHint(): void {
    if (this.slowHintTimer !== undefined) {
      clearTimeout(this.slowHintTimer);
      this.slowHintTimer = undefined;
    }

    this.showSlowHint = false;
  }

  private errorKeyFor(error: unknown): string {
    if (error instanceof TimeoutError) return 'foodPhotoTimeout';

    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0:
          return 'foodPhotoOffline';
        case 400:
          return 'foodPhotoBadRequest';
        case 413:
          return 'foodPhotoTooLarge';
        case 422:
          return 'foodPhotoUnsupported';
        case 503:
          return 'foodPhotoUnavailable';
        default:
          return 'foodPhotoServer';
      }
    }

    return 'foodPhotoServer';
  }

  // ---------- Display helpers ----------

  /** Folds a suggestion name from the model onto an accepted dish id, or null. */
  dishIdFor(dishName: string): string | null {
    const normalized = String(dishName ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (DISH_IDS.includes(normalized)) return normalized;
    return DISH_ALIASES[normalized] ?? null;
  }

  /**
   * Records one sentence and sends it to /v1/log/voice.
   *
   * The service is asked first whether it can transcribe at all, so a phone that
   * records into a switched-off service is told so instead of uploading for nothing.
   */
  startRecording(): void {
    if (this.isRecording || this.isUploading) {
      return;
    }

    // The Settings switch decides whether the microphone may open at all. It is
    // read here, at the moment of use, so turning it off stops the next attempt.
    if (!voiceLoggingEnabled()) {
      this.voiceError = this.t('voiceOffInSettings');
      this.cdr.markForCheck();
      return;
    }

    this.voiceError = '';
    this.voiceResult = '';
    this.voiceHeardError = '';

    this.ai.voiceStatus().subscribe({
      next: (status) => void this.openMicrophone(status?.available === true),
      error: () => void this.openMicrophone(false),
    });
  }

  /**
   * Opens the microphone, but not forever: a prompt that is never answered
   * resolves to the same message as a refusal, so the button is never silent.
   */
  private microphoneStream(): Promise<MediaStream> {
    const request = navigator.mediaDevices.getUserMedia({ audio: true });
    return new Promise<MediaStream>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('microphone-timeout')), 20000);
      request.then(
        (stream) => { clearTimeout(timer); resolve(stream); },
        (error) => { clearTimeout(timer); reject(error); },
      );
    });
  }

  private async openMicrophone(available: boolean): Promise<void> {
    if (!available) {
      this.voiceError = this.t('voiceUnavailable');
      this.cdr.markForCheck();
      return;
    }

    // A permission prompt nobody answers used to leave the button idle with no
    // message at all, so the page says what it waits for and the wait is bounded.
    this.voiceError = this.t('voiceMicWaiting');
    this.cdr.markForCheck();

    try {
      this.recordStream = await this.microphoneStream();
    } catch {
      this.voiceError = this.t('voiceMicDenied');
      this.cdr.markForCheck();
      return;
    }

    this.voiceError = '';
    this.cdr.markForCheck();

    const type = ['audio/webm', 'audio/mp4', 'audio/ogg']
      .find((candidate) => MediaRecorder.isTypeSupported?.(candidate));

    this.recorder = type
      ? new MediaRecorder(this.recordStream, { mimeType: type })
      : new MediaRecorder(this.recordStream);
    this.recordChunks = [];
    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) {
        this.recordChunks.push(event.data);
      }
    };
    this.recorder.onstop = () => this.finishRecording();
    this.recorder.start();

    this.isRecording = true;
    this.isPaused = false;
    this.discardClip = false;
    this.recordSeconds = 0;
    this.startTimer();
    this.startLevelMeter(this.recordStream);
    this.cdr.markForCheck();
  }

  /**
   * One sentence is seconds; half a minute is a generous ceiling for a clip.
   * Pausing stops the clock too, so the ceiling counts recorded time only.
   */
  private startTimer(): void {
    this.stopTimer();

    this.recordTimer = window.setInterval(() => {
      this.recordSeconds += 1;

      if (this.recordSeconds >= 30) {
        this.stopRecording();
        return;
      }

      this.cdr.markForCheck();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.recordTimer !== null) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
  }

  /** Freezes the clip where it is; the microphone stays open for resume. */
  togglePause(): void {
    if (!this.isRecording) {
      return;
    }

    if (this.isPaused) {
      this.recorder?.resume();
      this.isPaused = false;
      this.startTimer();
      this.startLevelMeter(this.recordStream);
    } else {
      this.recorder?.pause();
      this.isPaused = true;
      this.stopTimer();
      this.stopLevelMeter();
    }

    this.cdr.markForCheck();
  }

  /** Throws the clip away without uploading it, back to the idle microphone. */
  discardRecording(): void {
    if (!this.isRecording) {
      return;
    }

    this.discardClip = true;
    this.isRecording = false;
    this.isPaused = false;
    this.stopTimer();
    this.stopLevelMeter();
    this.recorder?.stop();
    this.cdr.markForCheck();
  }

  /**
   * Drives the live bars from the microphone's own level.
   *
   * Sampled on a timer rather than every frame: the bars only need to look
   * alive, and one sample per frame would re-render the card 60 times a second.
   */
  private startLevelMeter(stream: MediaStream | null): void {
    this.stopLevelMeter();

    if (!stream || typeof AudioContext === 'undefined') {
      return;
    }

    try {
      this.audioContext = new AudioContext();
    } catch {
      return;
    }

    const source = this.audioContext.createMediaStreamSource(stream);
    const analyser = this.audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    this.analyser = analyser;

    const samples = new Uint8Array(analyser.fftSize);

    this.levelTimer = window.setInterval(() => {
      if (!this.analyser) {
        return;
      }

      this.analyser.getByteTimeDomainData(samples);

      let sum = 0;
      for (let index = 0; index < samples.length; index += 1) {
        const value = (samples[index] - 128) / 128;
        sum += value * value;
      }

      // Decibels, not raw RMS: a quiet syllable would sit on the floor of a
      // linear scale, and the bars would look frozen while he talks.
      const rms = Math.sqrt(sum / samples.length);
      const decibels = 20 * Math.log10(Math.max(rms, 0.0001));
      const level = Math.min(1, Math.max(0.05, (decibels + 60) / 55));
      // The newest bar follows the voice and the older ones fall away, so the
      // row reads as a moving level instead of one flat line.
      const tail = this.levelBars[this.levelBars.length - 1] ?? 0.05;
      this.levelBars = [...this.levelBars.slice(1), Math.max(level, tail * 0.9)];
      this.cdr.markForCheck();
    }, 70);
  }

  private stopLevelMeter(): void {
    if (this.levelTimer !== null) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }

    this.analyser = null;

    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }

    this.levelBars = this.levelBars.map(() => 0.05);
  }

  stopRecording(): void {
    this.stopTimer();
    this.stopLevelMeter();
    this.isRecording = false;
    this.isPaused = false;
    this.recorder?.stop();
    this.cdr.markForCheck();
  }

  private finishRecording(): void {
    const type = this.recorder?.mimeType || 'audio/webm';
    const clip = new Blob(this.recordChunks, { type });
    const discarded = this.discardClip;

    this.discardClip = false;
    this.recordChunks = [];
    this.recorder = null;
    this.recordStream?.getTracks().forEach((track) => track.stop());
    this.recordStream = null;
    this.stopLevelMeter();

    if (discarded) {
      this.recordSeconds = 0;
      this.cdr.markForCheck();
      return;
    }

    if (!clip.size) {
      this.voiceError = this.t('voiceRecordFailed');
      this.cdr.markForCheck();
      return;
    }

    this.isUploading = true;
    this.pendingVoice = null;
    this.closeHeard();
    this.cdr.markForCheck();

    // Whisper on a CPU takes seconds; the service asks clients for 90 s or more.
    // The clip is only read here: nothing is written until the person confirms
    // that the sentence and the numbers are theirs.
    this.ai.logVoice(clip, this.today(), true).pipe(timeout(180000)).subscribe({
      next: (result) => {
        this.isUploading = false;
        this.readHeard(result);
        this.cdr.markForCheck();
      },
      error: () => {
        this.isUploading = false;
        this.pendingVoice = null;
        this.voiceError = this.t('voiceRecordFailed');
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * Turns the dry run into the line the person answers.
   *
   * An empty or unclear clip has no action to save, so the service's own message
   * is shown and the clip is dropped instead of opening a confirm step.
   */
  private readHeard(result: VoiceLogResult | null): void {
    const parsed = result?.parsed;
    const text = String(result?.transcription?.text ?? '').trim();
    const action = String(parsed?.action ?? '').toLowerCase();
    const understood = parsed && !parsed.needs_clarification && (action === 'water' || (action === 'meal' && !!parsed.dish_name));

    if (!text || !understood) {
      this.pendingVoice = null;
      this.closeHeard();
      // Said next to the microphone, where the recording happened.
      this.voiceHeardError = this.serviceMessage(parsed) || this.t('voiceHeardNothing');
      return;
    }

    if (action === 'water' && !this.validWaterAmount(Number(parsed.ml))) {
      this.pendingVoice = null;
      this.closeHeard();
      this.voiceHeardError = this.t('voiceTextWaterRange');
      return;
    }
    this.pendingVoice = parsed;
    this.voiceHeardError = '';

    this.voiceError = '';
    this.voiceHeardText = text;
    this.voiceHeardTotals = this.totalsLine(parsed);
    this.voiceHeardOpen = true;
  }

  /** The service writes its own line in both languages; the app's language wins. */
  private serviceMessage(parsed: VoiceParsed | undefined): string {
    if (!parsed) {
      return '';
    }

    const ar = String(parsed.message_ar ?? '').trim();
    const en = String(parsed.message_en ?? '').trim();

    return this.translation.language() === 'ar' ? ar || en : en || ar;
  }

  /** "420 kcal · 30 g protein · …" for a meal, "500 ml" for water. */
  private totalsLine(parsed: VoiceParsed | undefined): string {
    const ml = Number(parsed?.ml);
    if (String(parsed?.action ?? '').toLowerCase() === 'water' && Number.isFinite(ml) && ml > 0) {
      return `${ml} ml`;
    }

    const nutrition = parsed?.nutrition;
    if (!nutrition) {
      return '';
    }

    const g = this.t('unitG');
    const kcal = Math.round(Number(nutrition.kcal) || 0);
    const protein = this.macro(nutrition.protein_g);
    const carbs = this.macro(nutrition.carbs_g);
    const fat = this.macro(nutrition.fat_g);

    const parts = [`${kcal} ${this.t('unitKcal')}`];
    if (protein !== null) parts.push(`${protein} ${g} ${this.t('nutritionProtein').toLowerCase()}`);
    if (carbs !== null) parts.push(`${carbs} ${g} ${this.t('nutritionCarbs').toLowerCase()}`);
    if (fat !== null) parts.push(`${fat} ${g} ${this.t('nutritionFat').toLowerCase()}`);

    return parts.join(' · ');
  }

  /** Save exactly what the preview showed, without writing a second AI-side log. */
  confirmVoice(): void {
    const parsed = this.pendingVoice;
    if (!parsed) return;
    this.pendingVoice = null;
    this.closeHeard();
    this.voiceError = '';
    this.applyParsedSentence(parsed);
    this.cdr.markForCheck();
  }

  /** Throws the held clip away without saving anything. */
  discardVoice(): void {
    this.pendingVoice = null;
    this.closeHeard();
    this.voiceError = '';
    this.voiceResult = '';
    this.cdr.markForCheck();
  }

  private closeHeard(): void {
    this.voiceHeardOpen = false;
    this.voiceHeardError = '';
    this.voiceHeardText = '';
    this.voiceHeardTotals = '';
  }

  private today(): string {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');

    return `${now.getFullYear()}-${month}-${day}`;
  }

  /** The typed box and the recorder need a live AI service behind them. */
  get aiReady(): boolean {
    return this.ai.configured;
  }

  /**
   * Sends the typed sentence to /v1/voice/parse and acts on what came back.
   *
   * Water the service recognised is added to today's log straight away, so the
   * "I logged it" sentence it writes is true. A meal goes through the same
   * estimateAdded payload the photo uses, with the nutrition the parser returns.
   */
  parseTypedSentence(): void {
    const text = this.voiceText.trim();

    if (!text || this.isParsingText) {
      return;
    }

    this.isParsingText = true;
    this.voiceResult = '';
    this.voiceError = '';

    this.ai.parseVoiceText(text).subscribe({
      next: (parsed) => {
        this.isParsingText = false;
        this.applyParsedSentence(parsed);
        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        this.isParsingText = false;
        this.voiceError = this.t(this.voiceErrorKey(error));
        this.cdr.markForCheck();
      },
    });
  }

  private applyParsedSentence(parsed: VoiceParsed): void {
    const action = (parsed?.action ?? '').toLowerCase();
    const ml = Number(parsed?.ml);

    if (parsed?.needs_clarification) {
      this.voiceResult = this.serviceText(parsed.message_ar, parsed.message_en, 'voiceTextNothingUnderstood');
      return;
    }
    if (action === 'water') {
      if (!this.validWaterAmount(ml)) {
        this.voiceResult = this.t('voiceTextWaterRange');
        return;
      }
      // The service falls back to "one glass" when it cannot read an amount, for
      // example "3 litres" with a plural unit it does not know. Saving that would
      // store a number the reader never said, so the page asks for it instead.
      if (parsed?.quantity_source === 'default') {
        this.voiceResult = this.t('voiceTextWaterAskAmount');
        return;
      }
      this.logWater(ml, parsed);
      return;
    }

    if (action === 'meal' && parsed.dish_name) {
      const grams = Math.round(Number(parsed.grams) || 0);
      const nutrition = parsed.nutrition ?? null;
      const what = grams > 0 ? `${parsed.dish_name} · ${grams} g` : parsed.dish_name;

      if (!nutrition || grams <= 0) {
        // The service sent no numbers for this dish, so it cannot go through the
        // same log the photo uses without inventing calories. Say so instead.
        this.voiceResult = `${this.t('voiceTextUnderstood').replace('{what}', what)} ${this.t('voiceTextMealNotLogged')}`;
        return;
      }

      // Same payload and the same handler the photo estimate uses, so a typed meal
      // lands in the daily log exactly like a photographed one.
      this.estimateAdded.emit({
        dishId: parsed.dish_id || 'typed',
        name: parsed.dish_name,
        quantity: grams,
        meal: this.meal,
        nutrients: {
          calories: Math.round(Number(nutrition.kcal) || 0),
          protein: this.macro(nutrition.protein_g) ?? 0,
          carbs: this.macro(nutrition.carbs_g) ?? 0,
          fat: this.macro(nutrition.fat_g) ?? 0,
          fiber: this.macro(nutrition.fiber_g),
          sugar: this.macro(nutrition.sugar_g),
        },
      });

      this.voiceResult = this.serviceText(parsed.message_ar, parsed.message_en, 'voiceTextUnderstood')
        .replace('{what}', what);
      return;
    }

    this.voiceResult = this.serviceText(parsed?.message_ar, parsed?.message_en, 'voiceTextNothingUnderstood');
  }

  private validWaterAmount(ml: number): boolean {
    return Number.isFinite(ml) && ml >= 50 && ml <= 2000;
  }

  /** Adds a recognised amount of water to today, through the same route the Water page uses. */
  private logWater(ml: number, parsed: VoiceParsed): void {
    this.http.post<unknown>(`${this.apiBase}/api/Water`, { amountMl: Math.round(ml) }).subscribe({
      next: (response: unknown) => {
        const envelope = response as Record<string, unknown> | null;
        const failed = envelope?.['succeeded'] === false || envelope?.['Succeeded'] === false;

        this.voiceResult = failed
          ? this.t('voiceTextWaterFailed')
          : this.serviceText(parsed?.message_ar, parsed?.message_en, 'voiceTextWaterLogged');
        this.cdr.markForCheck();
      },
      error: () => {
        this.voiceResult = this.t('voiceTextWaterFailed');
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * The service words its sentences twice; pick the one that matches the page,
   * and fall back to the app's own string when it sent neither.
   */
  private serviceText(arabic: string | undefined, english: string | undefined, fallbackKey: string): string {
    const preferred = this.translation.language() === 'ar' ? arabic : english;

    return preferred || english || arabic || this.t(fallbackKey);
  }

  private voiceErrorKey(error: unknown): string {
    const status = (error as HttpErrorResponse | null)?.status;

    if (status === 0) return 'voiceTextOffline';
    if (status === 400 || status === 422) return 'voiceTextBadSentence';
    if (status === 503) return 'voiceTextUnavailable';

    return 'voiceTextFailed';
  }

  /** Keeps the swap rows stable: a suggestion is identified by its dish. */
  trackBySwap(_index: number, swap: FoodSwap): string {
    return swap.to_dish ?? swap.to_name;
  }

  /**
   * What one swap saves on the plate in the photo, not per 100 g: the service
   * reports the saving per 100 g, so it is scaled to the estimated portion.
   */
  plateSaving(swap: FoodSwap): number {
    const portion = Number(this.result?.estimated_portion_g);

    if (!Number.isFinite(portion) || portion <= 0) {
      return 0;
    }

    const saved = (Number(swap.kcal_saved_per_100g) * portion) / 100;

    return Number.isFinite(saved) && saved > 0 ? Math.round(saved) : 0;
  }

  percent(confidence: number): number {
    const value = Number(confidence);
    return Number.isFinite(value) ? Math.round(value * 100) : 0;
  }

  formatSize(bytes: number): string {
    return (bytes / (1024 * 1024)).toFixed(1);
  }

  multiplierLabel(value: number): string {
    return `×${Number(value).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`;
  }

  // ---------- Logging ----------

  addToLog(): void {
    if (!this.result) return;

    const grams = Math.round(Number(this.result.estimated_portion_g) || 0);
    const calories = Math.round(Number(this.result.estimated_calories_kcal) || 0);
    const nutrition = this.result.nutrition;

    this.estimateAdded.emit({
      dishId: this.result.dish_id || this.selectedDishId || 'photo',
      name: this.result.selected_dish || this.result.predicted_dish,
      quantity: grams,
      meal: this.meal,
      nutrients: {
        calories,
        // Macros come from the service's own nutrition block. Without one
        // (older service) they stay at zero rather than inventing numbers.
        protein: this.macro(nutrition?.protein_g) ?? 0,
        carbs: this.macro(nutrition?.carbs_g) ?? 0,
        fat: this.macro(nutrition?.fat_g) ?? 0,
        fiber: this.macro(nutrition?.fiber_g),
        sugar: this.macro(nutrition?.sugar_g),
      },
    });

    this.logged = true;
    this.cdr.markForCheck();
  }

  /** A finite, non-negative gram value rounded to 0.1 g, or null when absent. */
  private macro(value: number | null | undefined): number | null {
    const number = Number(value);
    if (value === null || value === undefined || !Number.isFinite(number) || number < 0) return null;
    return Math.round(number * 10) / 10;
  }

  /** The log has four meals; start on the one the clock points at. */
  private defaultMeal(): PhotoMeal {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 11) return 'Breakfast';
    if (hour >= 11 && hour < 16) return 'Lunch';
    if (hour >= 16 && hour < 19) return 'Snack';
    return 'Dinner';
  }
}
