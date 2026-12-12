import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** One blood-pressure reading, exactly as the backend documents it. */
export interface ServerPressure {
  id: number;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  measuredAt: string;
  note: string | null;
}

/** One blood-sugar reading, exactly as the backend documents it. */
export interface ServerSugar {
  id: number;
  value: number;
  unit: string | null;
  context: string | null;
  measuredAt: string;
  note: string | null;
}

/** One weight record, exactly as the backend documents it. */
export interface ServerWeight {
  id: number;
  weightKg: number;
  recordedAt: string;
  loggedAt: string;
}

/** What the backend says about today: whether it has a reading, and the last one. */
export interface MedicalToday {
  hasPressureToday: boolean;
  hasSugarToday: boolean;
  lastPressure: ServerPressure | null;
  lastSugar: ServerSugar | null;
}

/** Body of POST /api/blood-pressure. */
export interface LogPressureDto {
  systolic: number;
  diastolic: number;
  pulse?: number | null;
  measuredAt?: string;
  note?: string | null;
}

/** Body of POST /api/blood-sugar. */
export interface LogSugarDto {
  value: number;
  unit?: string | null;
  context?: string | null;
  measuredAt?: string;
  note?: string | null;
}

/**
 * Blood pressure, blood sugar and weight on the account.
 *
 * Every method answers null when the call did not produce a usable value, so a
 * card can say "could not load" instead of showing an empty list as if the
 * person had never logged anything.
 */
@Injectable({ providedIn: 'root' })
export class VitalsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  async listPressure(from?: string, to?: string): Promise<ServerPressure[] | null> {
    return this.list<ServerPressure>('/api/blood-pressure', from, to);
  }

  async listSugar(from?: string, to?: string): Promise<ServerSugar[] | null> {
    return this.list<ServerSugar>('/api/blood-sugar', from, to);
  }

  async listWeight(from?: string, to?: string): Promise<ServerWeight[] | null> {
    return this.list<ServerWeight>('/api/weight', from, to);
  }

  async updateWeight(id: number, weightKg: number): Promise<boolean> {
    if (!this.auth.getToken() || !Number.isInteger(id) || id < 1 ||
      !Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300) return false;
    try {
      const response = await firstValueFrom(
        this.http.put<unknown>(`${this.apiBase}/api/weight/${id}`, { weightKg }),
      );
      const row = this.unwrap(response) as Partial<ServerWeight> | null;
      return row?.id === id && row.weightKg === weightKg;
    } catch {
      return false;
    }
  }

  async removeWeight(id: number): Promise<boolean> {
    if (!this.auth.getToken() || !Number.isInteger(id) || id < 1) return false;
    try {
      const response = await firstValueFrom(this.http.delete<unknown>(`${this.apiBase}/api/weight/${id}`));
      return this.unwrap(response) === true;
    } catch {
      return false;
    }
  }

  async logPressure(body: LogPressureDto): Promise<ServerPressure | null> {
    return this.post<ServerPressure>('/api/blood-pressure', body);
  }

  async logSugar(body: LogSugarDto): Promise<ServerSugar | null> {
    return this.post<ServerSugar>('/api/blood-sugar', body);
  }

  /** Whether today already has a pressure and a sugar reading, plus the last ones. */
  async today(): Promise<MedicalToday | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/medical/today`),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as MedicalToday) : null;
    } catch {
      return null;
    }
  }

  private async list<T>(path: string, from?: string, to?: string): Promise<T[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    let params = new HttpParams();
    if (from) {
      params = params.set('from', from);
    }
    if (to) {
      params = params.set('to', to);
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}${path}`, { params }),
      );
      const value = this.unwrap(response);

      return Array.isArray(value) ? (value as T[]) : null;
    } catch {
      return null;
    }
  }

  private async post<T>(path: string, body: unknown): Promise<T | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.apiBase}${path}`, body),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as T) : null;
    } catch {
      return null;
    }
  }

  /** The endpoints answer with the plain payload, or wrapped in the envelope. */
  private unwrap(response: unknown): unknown {
    if (response && typeof response === 'object' && !Array.isArray(response)) {
      const record = response as Record<string, unknown>;

      if (record['succeeded'] === false || record['Succeeded'] === false) return null;
      if ('data' in record && ('succeeded' in record || 'message' in record)) {
        return record['data'];
      }
    }

    return response;
  }
}
