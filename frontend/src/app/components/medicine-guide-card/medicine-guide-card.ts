import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, MedicineGroup, MedicineGuide, MedicineNeed, MedicineOption } from '../../services/ai.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

const REQUEST_TIMEOUT_MS = 180000;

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

  /**
   * The few examples shown up front. The rest of the catalogue sits behind "More topics",
   * grouped, so the card does not turn into a wall of chips.
   */
  readonly chips: { query: string; key: string }[] = [
    { query: 'برد ورشح', key: 'medChipCold' },
    { query: 'صداع', key: 'medChipHeadache' },
    { query: 'وجع بطن', key: 'medChipStomach' },
    { query: 'حساسية', key: 'medChipAllergy' },
    { query: 'ألم في الظهر', key: 'medChipBack' },
    { query: 'تنميل وألم أعصاب', key: 'medChipNerve' },
    { query: 'فيتامين سي', key: 'medChipVitaminC' },
  ];

  /** Options shown per topic before "Show all". */
  readonly visibleOptions = 4;

  /** All topics, grouped, loaded the first time "More topics" is opened. */
  groups: MedicineGroup[] = [];
  topicsOpen = false;
  topicsLoading = false;
  private expanded = new Set<string>();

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

  useChip(chip: { query: string; key?: string }): void {
    // The chip's search words are Arabic; in the English UI the field gets the English label.
    this.query = this.translation.language() === 'ar' || !chip.key ? chip.query : this.t(chip.key);
    this.search();
  }

  search(): void {
    if (this.isLoading) {
      return;
    }

    if (this.query.trim().length < 2) {
      this.result = null;
      this.errorKey = 'medEmptyQuery';
      return;
    }

    this.errorKey = '';
    this.isLoading = true;
    this.result = null;
    this.expanded.clear();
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

  toggleTopics(): void {
    this.topicsOpen = !this.topicsOpen;
    if (!this.topicsOpen || this.groups.length || this.topicsLoading) {
      return;
    }
    this.topicsLoading = true;
    this.ai
      .medicineNeeds()
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError(() => of(null)),
        finalize(() => {
          this.topicsLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((list) => {
        if (!list) {
          return;
        }
        this.groups = list.categories
          .map((category) => ({
            id: category.id,
            title_en: category.title_en,
            title_ar: category.title_ar,
            needs: list.needs.filter((item) => item.category === category.id),
          }))
          .filter((group) => group.needs.length > 0);
      });
  }

  groupTitle(group: { title_ar: string; title_en: string }): string {
    return this.pick(group.title_ar, group.title_en);
  }

  /** The options to show now: the first few, or all once the user asks for them. */
  shownOptions(need: MedicineNeed): MedicineOption[] {
    return this.expanded.has(need.id) ? need.options : need.options.slice(0, this.visibleOptions);
  }

  hasMore(need: MedicineNeed): boolean {
    return need.options.length > this.visibleOptions;
  }

  isExpanded(need: MedicineNeed): boolean {
    return this.expanded.has(need.id);
  }

  toggleOptions(need: MedicineNeed): void {
    if (this.expanded.has(need.id)) {
      this.expanded.delete(need.id);
    } else {
      this.expanded.add(need.id);
    }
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

