import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, MedicineGuide, MedicineNeed, MedicineOption } from '../../services/ai.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

const REQUEST_TIMEOUT_MS = 30000;

/**
 * Medicine guide card: a symptom in, common over-the-counter options out.
 *
 * It guides and never prescribes. Every option is named by its generic name,
 * says what it is used for and what to watch for, carries no dose, and the card
 * keeps the ask-the-pharmacist line on screen. Anything that needs a
 * prescription comes back as a referral, and the card shows that instead.
 */
@Component({
  selector: 'app-medicine-guide-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './medicine-guide-card.html',
  styleUrl: './medicine-guide-card.css',
})
export class MedicineGuideCard {
  private readonly ai = inject(AiService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  readonly configured = this.ai.configured;

  /** The examples the card offers, in the order they are shown. */
  readonly chips: { query: string; key: string }[] = [
    { query: 'برد ورشح', key: 'medChipCold' },
    { query: 'ألم في الظهر', key: 'medChipBack' },
    { query: 'مرهم لشد العضل', key: 'medChipMuscle' },
    { query: 'تنميل وألم أعصاب', key: 'medChipNerve' },
    { query: 'فيتامين ب', key: 'medChipVitaminB' },
    { query: 'فيتامين سي', key: 'medChipVitaminC' },
  ];

  query = '';
  result: MedicineGuide | null = null;
  isLoading = false;
  errorKey = '';

  private sub?: Subscription;

  get canSearch(): boolean {
    return !this.isLoading && this.query.trim().length > 1;
  }

  pick(ar: string, en: string): string {
    return this.translation.language() === 'ar' ? ar : en;
  }

  useChip(chip: { query: string }): void {
    this.query = chip.query;
    this.search();
  }

  search(): void {
    if (!this.canSearch) {
      return;
    }

    this.errorKey = '';
    this.isLoading = true;
    this.result = null;
    this.sub?.unsubscribe();

    this.sub = this.ai
      .medicineGuide(this.query.trim())
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError((error: unknown) => {
          this.errorKey = error instanceof HttpErrorResponse ? 'medError' : 'medTimeout';
          return of(null);
        }),
        finalize(() => {
          this.isLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((guide) => {
        if (guide) {
          this.result = guide;
        }
      });
  }

  needTitle(need: MedicineNeed): string {
    return this.pick(need.title_ar, need.title_en);
  }

  needNote(need: MedicineNeed): string {
    return this.pick(need.note_ar, need.note_en);
  }

  doctorIf(need: MedicineNeed): string[] {
    return this.translation.language() === 'ar' ? need.doctor_if_ar : need.doctor_if_en;
  }

  genericName(option: MedicineOption): string {
    return this.pick(option.generic_ar, option.generic_en);
  }

  formOf(option: MedicineOption): string {
    return this.pick(option.form_ar, option.form_en);
  }

  usesOf(option: MedicineOption): string {
    return this.pick(option.uses_ar, option.uses_en);
  }

  cautionsOf(option: MedicineOption): string {
    return this.pick(option.cautions_ar, option.cautions_en);
  }

  suggestionTitle(suggestion: { title_ar: string; title_en: string }): string {
    return this.pick(suggestion.title_ar, suggestion.title_en);
  }

  suggestionQuery(suggestion: { title_ar: string; title_en: string }): void {
    this.query = this.pick(suggestion.title_ar, suggestion.title_en);
    this.search();
  }
}
