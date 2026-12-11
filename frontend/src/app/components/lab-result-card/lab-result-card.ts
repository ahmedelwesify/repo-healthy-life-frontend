import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, LabReport, LabValue } from '../../services/ai.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const REQUEST_TIMEOUT_MS = 180000;
const PROFILE_KEY = 'healthyLifeProfile';

/**
 * Lab result card: a photo or a PDF of a report in, the numbers explained out.
 *
 * The card never decides anything. It shows what the report printed, whether
 * each value sits inside its range, one plain sentence per marker, and a line
 * saying a doctor reads the result. When a photo cannot be read, it asks for the
 * values to be typed instead of guessing them.
 */
@Component({
  selector: 'app-lab-result-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './lab-result-card.html',
  styleUrl: './lab-result-card.css',
})
export class LabResultCard {
  private readonly ai = inject(AiService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  readonly configured = this.ai.configured;

  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  mode: 'file' | 'text' = 'file';
  selectedFile: File | null = null;
  typedText = '';
  isDragging = false;
  isReading = false;
  errorKey = '';
  result: LabReport | null = null;

  private sub?: Subscription;

  get canRead(): boolean {
    if (this.isReading) {
      return false;
    }
    return this.mode === 'file' ? !!this.selectedFile : this.typedText.trim().length > 2;
  }

  pick(ar: string, en: string): string {
    return this.translation.language() === 'ar' ? ar : en;
  }

  setMode(mode: 'file' | 'text'): void {
    this.mode = mode;
    this.errorKey = '';
  }

  openPicker(): void {
    this.fileInput?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.acceptFile(file);
    }
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.acceptFile(file);
    }
  }

  /** Type first, then size: a rejected file never reaches the network. */
  acceptFile(file: File): void {
    this.errorKey = '';
    this.result = null;

    const typeOk = ALLOWED_TYPES.includes(file.type) || /\.(jpe?g|png|webp|pdf)$/i.test(file.name);
    if (!typeOk) {
      this.errorKey = 'labTypeError';
      this.cdr.markForCheck();
      return;
    }
    if (file.size > MAX_BYTES) {
      this.errorKey = 'labSizeError';
      this.cdr.markForCheck();
      return;
    }

    this.selectedFile = file;
    this.mode = 'file';
    this.cdr.markForCheck();
  }

  removeFile(): void {
    this.selectedFile = null;
    this.result = null;
    this.errorKey = '';
    this.cdr.markForCheck();
  }

  read(): void {
    if (!this.canRead) {
      return;
    }

    this.errorKey = '';
    this.isReading = true;
    this.result = null;
    this.sub?.unsubscribe();

    const sex = this.profileSex();
    const request$ =
      this.mode === 'file' && this.selectedFile
        ? this.ai.readLabFile(this.selectedFile, sex)
        : this.ai.readLabText(this.typedText, sex);

    this.sub = request$
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError((error: unknown) => {
          this.errorKey =
            error instanceof HttpErrorResponse && error.status === 415
              ? 'labTypeError'
              : error instanceof HttpErrorResponse
                ? 'labError'
                : 'labTimeout';
          return of(null);
        }),
        finalize(() => {
          this.isReading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((report) => {
        if (!report) {
          return;
        }
        this.result = report;
        // A photo the service could not read: offer the box for the values.
        if (report.status === 'needs_text') {
          this.mode = 'text';
        }
      });
  }

  statusClass(value: LabValue): string {
    return `status-${value.status}`;
  }

  valueName(value: LabValue): string {
    return this.pick(value.name_ar, value.name_en);
  }

  valueLabel(value: LabValue): string {
    return this.pick(value.label_ar, value.label_en);
  }

  valueExplanation(value: LabValue): string {
    return this.pick(value.explanation_ar, value.explanation_en);
  }

  get summary(): string {
    return this.result ? this.pick(this.result.summary_ar, this.result.summary_en) : '';
  }

  get disclaimer(): string {
    return this.result ? this.pick(this.result.disclaimer_ar, this.result.disclaimer_en) : '';
  }

  get nextSteps(): string {
    return this.result ? this.pick(this.result.next_steps_ar, this.result.next_steps_en) : '';
  }

  private profileSex(): 'male' | 'female' | null {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) {
        return null;
      }
      const gender = String((JSON.parse(raw) as Record<string, unknown>)['gender'] ?? '').toLowerCase();
      if (gender === 'male' || gender === 'female') {
        return gender;
      }
      return null;
    } catch {
      return null;
    }
  }
}
