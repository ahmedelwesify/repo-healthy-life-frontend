import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

export type HistoryGroup = 'allergies' | 'conditions' | 'surgeries' | 'family';

export interface HistoryEntry {
  id: string;
  text: string;
}

const STORAGE_KEY = 'healthy-life-medical-history-v1';

/**
 * The reader's own medical summary: allergies, long-term conditions, past
 * operations and what runs in the family.
 *
 * It is written by the reader, shown back to them, and nothing else: the card
 * never suggests a diagnosis, never scores anything, and says on screen that a
 * doctor reads it with the rest of the picture. It lives in this browser until
 * the backend has a place for it.
 */
@Component({
  selector: 'app-medical-history-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './medical-history-card.html',
  styleUrl: './medical-history-card.css',
})
export class MedicalHistoryCard {
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  readonly groups: HistoryGroup[] = ['allergies', 'conditions', 'surgeries', 'family'];

  history: Record<HistoryGroup, HistoryEntry[]> = this.load();

  drafts: Record<HistoryGroup, string> = {
    allergies: '',
    conditions: '',
    surgeries: '',
    family: '',
  };

  t(key: string): string {
    return this.translation.translate(key);
  }

  add(group: HistoryGroup): void {
    const text = (this.drafts[group] ?? '').trim();
    if (!text) {
      return;
    }

    this.history = {
      ...this.history,
      [group]: [...this.history[group], { id: this.newId(), text }],
    };
    this.drafts = { ...this.drafts, [group]: '' };
    this.save();
    this.cdr.markForCheck();
  }

  remove(group: HistoryGroup, id: string): void {
    this.history = {
      ...this.history,
      [group]: this.history[group].filter((entry) => entry.id !== id),
    };
    this.save();
    this.cdr.markForCheck();
  }

  get total(): number {
    return this.groups.reduce((sum, group) => sum + this.history[group].length, 0);
  }

  private newId(): string {
    return `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  }

  private load(): Record<HistoryGroup, HistoryEntry[]> {
    const empty: Record<HistoryGroup, HistoryEntry[]> = {
      allergies: [],
      conditions: [],
      surgeries: [],
      family: [],
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<Record<HistoryGroup, unknown>>) : null;
      if (!parsed) {
        return empty;
      }

      for (const group of Object.keys(empty) as HistoryGroup[]) {
        const rows = parsed[group];
        if (Array.isArray(rows)) {
          empty[group] = rows
            .filter(
              (row): row is HistoryEntry =>
                !!row && typeof row === 'object' && typeof (row as HistoryEntry).text === 'string'
            )
            .map((row) => ({ id: row.id || this.newId(), text: row.text }));
        }
      }

      return empty;
    } catch {
      return empty;
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.history));
    } catch {
      // A blocked storage must not break the card.
    }
  }
}
