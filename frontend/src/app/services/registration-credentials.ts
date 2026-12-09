import { Injectable } from '@angular/core';

/**
 * Holds the email and password typed on the register form until the emailed
 * code is verified, so the verify page can sign the new user in.
 *
 * The values live in memory for the lifetime of the page and nowhere else.
 * They used to be mirrored to sessionStorage so a reload kept the flow going,
 * but browser storage is readable by any script on the page, so a password
 * kept there is exposed to any XSS bug. After a reload the verify page still
 * works: it shows its Sign In link and the user signs in normally.
 */
@Injectable({ providedIn: 'root' })
export class RegistrationCredentials {
  private email = '';
  private password = '';

  /** Remembers the credentials of the registration that is waiting for its code. */
  hold(email: string, password: string): void {
    this.email = email;
    this.password = password;
  }

  /**
   * Returns the credentials held for this email, or null when none are held or
   * they belong to a different address.
   */
  take(email: string): { email: string; password: string } | null {
    if (!this.email || !this.password) {
      this.clear();
      return null;
    }

    if (this.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
      this.clear();
      return null;
    }

    return { email: this.email, password: this.password };
  }

  clear(): void {
    this.email = '';
    this.password = '';
  }
}
