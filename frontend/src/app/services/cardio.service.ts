import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** One cardio session on the account, exactly as the backend documents it. */
export interface ServerCardioSession {
  id: number;
  /** indoor, outdoor or bodyweight. */
  activityType: string | null;
  activityTypeId: number | null;
  /** The exercise itself, such as "Treadmill Walking". */
  activityId: string | null;
  durationMinutes: number;
  met: number | null;
  weightKg: number | null;
  distanceKm: number | null;
  calories: number | null;
  /** "yyyy-MM-dd" in the reader's own timezone. */
  date: string | null;
  time: string | null;
  performedAt?: string | null;
}

/** Body of POST /api/Cardio. */
export interface SaveCardioSession {
  activityType: 'indoor' | 'outdoor' | 'bodyweight';
  durationMinutes: number;
  distanceKm: number | null;
  calories: number | null;
  activityId: string | null;
  met?: number | null;
  weightKg?: number | null;
  performedAt: string;
}

/**
 * The reader's cardio sessions on the account.
 *
 * A session is a row the backend keeps, so the day's minutes and the week's
 * minutes are its own sums and the page never has to add them up itself.
 */
@Injectable({ providedIn: 'root' })
export class CardioService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** Sessions between two "yyyy-MM-dd" days, both included. */
  async list(from: string, to: string): Promise<ServerCardioSession[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/Cardio`, {
          params: new HttpParams().set('from', from).set('to', to),
        }),
      );
      const value = this.unwrap(response);

      return Array.isArray(value) ? (value as ServerCardioSession[]) : null;
    } catch {
      return null;
    }
  }

  /** Saves one session. Null when the account did not take it. */
  async create(body: SaveCardioSession): Promise<ServerCardioSession | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.apiBase}/api/Cardio`, body),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as ServerCardioSession) : null;
    } catch {
      return null;
    }
  }

  async update(id: number, body: SaveCardioSession): Promise<boolean> {
    if (!this.auth.getToken() || !Number.isInteger(id) || id < 1) return false;
    try {
      const response = await firstValueFrom(this.http.put<unknown>(`${this.apiBase}/api/Cardio/${id}`, body));
      const row = this.unwrap(response) as Partial<ServerCardioSession> | null;
      return row?.id === id && row.durationMinutes === body.durationMinutes;
    } catch {
      return false;
    }
  }

  /** Deletes one session. True when the account deleted it. */
  async remove(id: number): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      const response = await firstValueFrom(
        this.http.delete<unknown>(`${this.apiBase}/api/Cardio/${id}`),
      );

      if (response && typeof response === 'object' && !Array.isArray(response)) {
        const record = response as Record<string, unknown>;

        if (record['succeeded'] === false) {
          return false;
        }
      }

      return true;
    } catch {
      return false;
    }
  }

  private unwrap(response: unknown): unknown {
    if (response && typeof response === 'object' && !Array.isArray(response)) {
      const record = response as Record<string, unknown>;

      if (record['succeeded'] === false) {
        throw new Error('Cardio request failed');
      }

      if ('data' in record) {
        return record['data'];
      }
    }

    return response;
  }
}
