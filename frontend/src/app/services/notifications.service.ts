import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/**
 * One notification, exactly as the backend documents it.
 *
 * The shape comes from the live swagger document (NotificationDto):
 * id, title, message, type, isRead, link, createdAt. Nothing here is invented;
 * a field the server leaves null stays null and is rendered as absent.
 */
export interface AppNotification {
  id: number;
  title: string;
  message: string;
  titleEn?: string;
  messageEn?: string;
  type: string;
  isRead: boolean;
  link: string | null;
  createdAt: string | null;
}

/**
 * The three notification endpoints the backend exposes.
 *
 *   GET  /api/Notifications            -> NotificationDto[]
 *   GET  /api/Notifications/unread-count -> integer
 *   PUT  /api/Notifications/{id}/read  -> 200, no body
 *
 * Each method answers null when the call did not produce a usable value, so
 * the caller can say "could not load" instead of showing an empty list as if
 * the user had no notifications.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** The bell's badge. Returns null when the count could not be read. */
  async unreadCount(): Promise<number | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/Notifications/unread-count`),
      );

      const value = this.unwrap(response);
      const count = typeof value === 'number' ? value : Number(value);

      return Number.isFinite(count) ? count : null;
    } catch {
      return null;
    }
  }

  /** The list behind the bell. Returns null when the call failed. */
  async list(): Promise<AppNotification[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/Notifications`),
      );

      const value = this.unwrap(response);
      if (!Array.isArray(value)) {
        return null;
      }

      return value
        .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
        .map((row) => this.parse(row));
    } catch (error) {
      // A 401 has already ended the session in the interceptor.
      if (error instanceof HttpErrorResponse && error.status === 401) {
        return null;
      }

      return null;
    }
  }

  /** Marks one notification as read. True when the server accepted it. */
  async markRead(id: number): Promise<boolean> {
    try {
      await firstValueFrom(
        this.http.put<unknown>(`${this.apiBase}/api/Notifications/${id}/read`, {}),
      );

      return true;
    } catch {
      return false;
    }
  }

  // ---------- Payload ----------

  private parse(row: Record<string, unknown>): AppNotification {
    return {
      id: Number(row['id']) || 0,
      title: this.text(row['title']),
      message: this.text(row['message']),
      titleEn: this.text(row['titleEn']).trim(),
      messageEn: this.text(row['messageEn']).trim(),
      type: this.text(row['type']).toLowerCase(),
      isRead: row['isRead'] === true,
      link: this.text(row['link']) || null,
      createdAt: this.text(row['createdAt']) || null,
    };
  }

  /**
   * The endpoints answer with the plain payload, but the API also wraps some
   * answers in { succeeded, message, error, data }. Accept either, so a change
   * on the server side does not blank the bell.
   */
  private unwrap(response: unknown): unknown {
    if (response && typeof response === 'object' && !Array.isArray(response)) {
      const record = response as Record<string, unknown>;

      if ('data' in record && ('succeeded' in record || 'message' in record)) {
        return record['data'];
      }
    }

    return response;
  }

  private text(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }
}
