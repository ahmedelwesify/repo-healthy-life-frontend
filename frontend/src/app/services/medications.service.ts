import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** One dose the account has recorded as taken. */
export interface ServerDose {
  id: number;
  medicationId: number;
  /** "yyyy-MM-dd", the day the dose belongs to. */
  date: string | null;
  /** "HH:MM", the dose time that was marked. */
  time: string | null;
}

/** One medicine on the account, exactly as the backend documents it. */
export interface ServerMedication {
  id: number;
  name: string | null;
  dose: string | null;
  times: string[] | null;
  note: string | null;
  remind: boolean;
  /** The doses the account has recorded as taken. */
  takenDoses?: ServerDose[] | null;
}

/** Body of POST /api/medications and PUT /api/medications/{id}. */
export interface SaveMedication {
  name: string;
  dose: string;
  times: string[];
  note: string;
  remind: boolean;
}

/**
 * The reader's medication list on the account.
 *
 * The backend keeps the medicine, the dose, the times and whether reminders are
 * on, and it records and returns the doses that were taken, so the card reads
 * the taken marks from the account instead of keeping its own.
 */
@Injectable({ providedIn: 'root' })
export class MedicationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** Every medicine, or null when the list could not be read. */
  async list(): Promise<ServerMedication[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/medications`),
      );
      const value = this.unwrap(response);

      return Array.isArray(value) ? (value as ServerMedication[]) : null;
    } catch {
      return null;
    }
  }

  async create(body: SaveMedication): Promise<ServerMedication | null> {
    return this.send('post', '/api/medications', body);
  }

  async update(id: number, body: SaveMedication): Promise<ServerMedication | null> {
    return this.send('put', `/api/medications/${id}`, body);
  }

  /** True when the backend deleted the medicine. */
  async remove(id: number): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      await firstValueFrom(this.http.delete<unknown>(`${this.apiBase}/api/medications/${id}`));
      return true;
    } catch {
      return false;
    }
  }

  /** Records one dose as taken. Returns the medicine, or null when it failed. */
  async logDose(id: number, date: string, time: string): Promise<ServerMedication | null> {
    return this.send('post', `/api/medications/${id}/doses`, { date, time });
  }

  /** Takes a recorded dose back off the day. True when the account removed it. */
  async removeDose(id: number, doseId: number): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      const response = await firstValueFrom(
        this.http.delete<unknown>(`${this.apiBase}/api/medications/${id}/doses/${doseId}`),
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

  private async send(
    method: 'post' | 'put',
    path: string,
    body: unknown,
  ): Promise<ServerMedication | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        method === 'post'
          ? this.http.post<unknown>(`${this.apiBase}${path}`, body)
          : this.http.put<unknown>(`${this.apiBase}${path}`, body),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as ServerMedication) : null;
    } catch {
      return null;
    }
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
