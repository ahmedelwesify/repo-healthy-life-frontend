import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** The four lists the backend keeps for one account. */
export interface MedicalHistory {
  allergies: string[];
  conditions: string[];
  surgeries: string[];
  family: string[];
}

const EMPTY: MedicalHistory = { allergies: [], conditions: [], surgeries: [], family: [] };

/**
 * The reader's own medical summary, on the account.
 *
 * GET reads it back, PUT replaces all four lists at once, which is why the card
 * sends the whole summary on every change instead of patching one row.
 */
@Injectable({ providedIn: 'root' })
export class MedicalHistoryService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** The saved summary, or null when it could not be read. */
  async load(): Promise<MedicalHistory | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/medical-history`),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? this.parse(value) : EMPTY;
    } catch {
      return null;
    }
  }

  /** Saves all four lists. True when the backend accepted them. */
  async save(history: MedicalHistory): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      await firstValueFrom(this.http.put<unknown>(`${this.apiBase}/api/medical-history`, history));
      return true;
    } catch {
      return false;
    }
  }

  private parse(value: unknown): MedicalHistory {
    const record = value as Record<string, unknown>;
    const list = (key: keyof MedicalHistory): string[] => {
      const raw = record[key];
      return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
    };

    return {
      allergies: list('allergies'),
      conditions: list('conditions'),
      surgeries: list('surgeries'),
      family: list('family'),
    };
  }

  private unwrap(response: unknown): unknown {
    if (response && typeof response === 'object' && !Array.isArray(response)) {
      const record = response as Record<string, unknown>;

      if ('data' in record && ('succeeded' in record || 'message' in record)) {
        return record['data'];
      }
    }

    return response;
  }
}
