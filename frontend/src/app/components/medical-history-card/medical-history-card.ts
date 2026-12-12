import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { MedicalHistory, MedicalHistoryService } from '../../services/medical-history.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

export type HistoryGroup = 'allergies' | 'conditions' | 'surgeries' | 'family';

export interface HistoryEntry {
  id: string;
  text: string;
}

/**
 * The reader's own medical summary: allergies, long-term conditions, past
 * operations and what runs in the family.
 *
 * It is written by the reader, saved on their account, and shown back to them:
 * the card never suggests a diagnosis, never scores anything, and says on screen
 * that a doctor reads it with the rest of the picture.
 */
@Component({
  selector: 'app-medical-history-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './medical-history-card.html',
  styleUrl: './medical-history-card.css',
})
export class MedicalHistoryCard implements OnInit {
  private readonly store = inject(MedicalHistoryService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  readonly groups: HistoryGroup[] = ['allergies', 'conditions', 'surgeries', 'family'];

  history: Record<HistoryGroup, HistoryEntry[]> = this.empty();

  drafts: Record<HistoryGroup, string> = {
    allergies: '',
    conditions: '',
    surgeries: '',
    family: '',
  };

  /** loading, ready, saving, saved or error. */
  state: 'loading' | 'ready' | 'saving' | 'saved' | 'error' = 'loading';

  ngOnInit(): void {
    void this.load();
  }

  t(key: string): string {
    return this.translation.translate(key);
  }

  async load(): Promise<void> {
    const saved = await this.store.load();
    if (saved) {
      this.history = this.fromLists(saved);
      this.state = 'ready';
    } else {
      this.state = 'error';
    }
    this.cdr.markForCheck();
  }

  async add(group: HistoryGroup): Promise<void> {
    const text = (this.drafts[group] ?? '').trim();
    if (!text) {
      return;
    }

    this.history = {
      ...this.history,
      [group]: [...this.history[group], { id: this.newId(), text }],
    };
    this.drafts = { ...this.drafts, [group]: '' };
    await this.save();
  }

  async remove(group: HistoryGroup, id: string): Promise<void> {
    this.history = {
      ...this.history,
      [group]: this.history[group].filter((entry) => entry.id !== id),
    };
    await this.save();
  }

  get total(): number {
    return this.groups.reduce((sum, group) => sum + this.history[group].length, 0);
  }

  /**
   * The backend replaces all four lists in one call, so the whole summary goes
   * with every change. A failed save says so instead of pretending it landed.
   */
  private async save(): Promise<void> {
    this.state = 'saving';
    this.cdr.markForCheck();

    const saved = await this.store.save(this.toLists());
    this.state = saved ? 'saved' : 'error';
    this.cdr.markForCheck();
  }

  private toLists(): MedicalHistory {
    return {
      allergies: this.history.allergies.map((entry) => entry.text),
      conditions: this.history.conditions.map((entry) => entry.text),
      surgeries: this.history.surgeries.map((entry) => entry.text),
      family: this.history.family.map((entry) => entry.text),
    };
  }

  private fromLists(lists: MedicalHistory): Record<HistoryGroup, HistoryEntry[]> {
    const build = (texts: string[]): HistoryEntry[] =>
      texts.map((text) => ({ id: this.newId(), text }));

    return {
      allergies: build(lists.allergies),
      conditions: build(lists.conditions),
      surgeries: build(lists.surgeries),
      family: build(lists.family),
    };
  }

  private empty(): Record<HistoryGroup, HistoryEntry[]> {
    return { allergies: [], conditions: [], surgeries: [], family: [] };
  }

  private newId(): string {
    return `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  }
}
