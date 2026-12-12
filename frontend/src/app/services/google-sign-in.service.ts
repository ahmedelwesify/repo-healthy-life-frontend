import { Injectable } from '@angular/core';

import { GOOGLE_CLIENT_ID, GOOGLE_SIGN_IN_CONFIGURED } from '../config/app-config';

/**
 * Google sign-in through Google Identity Services.
 *
 * The login page keeps its own button, so nothing is drawn by Google here: the
 * click asks Identity Services for its account prompt, which is the documented
 * way to start the flow from a button of your own. Google answers with an ID
 * token, a signed JWT for the Google account that was picked, and the backend
 * verifies it at POST /api/Auth/google-login.
 *
 * The client ID is not a secret. It names this app to Google and is in the page
 * either way. Nothing else about the Google account is read or kept here.
 */

/** The parts of the Google Identity Services global this app uses. */
interface GoogleIdentityServices {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        auto_select?: boolean;
        cancel_on_tap_outside?: boolean;
        ux_mode?: 'popup' | 'redirect';
        use_fedcm_for_prompt?: boolean;
      }): void;
      prompt(listener?: (notification: PromptNotification) => void): void;
      cancel(): void;
    };
  };
}

/** What Google reports about the prompt it was asked to show. */
interface PromptNotification {
  isNotDisplayed(): boolean;
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getNotDisplayedReason(): string;
  getSkippedReason(): string;
  getDismissedReason(): string;
}

declare global {
  interface Window {
    google?: GoogleIdentityServices;
  }
}

/** Why a Google sign-in produced no token. */
export type GoogleSignInFailure =
  | 'not-configured'
  | 'script-failed'
  | 'dismissed'
  | 'no-credential';

/** Thrown when Google sign-in cannot produce a token. */
export class GoogleSignInError extends Error {
  constructor(
    readonly reason: GoogleSignInFailure,
    message?: string,
  ) {
    super(message ?? reason);
    this.name = 'GoogleSignInError';
  }
}

const SCRIPT_ID = 'google-identity-services';
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** How long the Google script may take before the click is given up on. */
const SCRIPT_TIMEOUT_MS = 15000;

/** A guard for a prompt that is never answered and never reported on. */
const PROMPT_TIMEOUT_MS = 120000;

@Injectable({ providedIn: 'root' })
export class GoogleSignInService {
  /** The Google script, fetched once on the first click and reused after. */
  private script: Promise<void> | null = null;

  /** The click that is waiting for Google's answer, if there is one. */
  private waiting: {
    resolve: (token: string) => void;
    reject: (error: GoogleSignInError) => void;
  } | null = null;

  private initialized = false;

  /** True when a client ID was built in, so the button can be offered at all. */
  readonly configured = GOOGLE_SIGN_IN_CONFIGURED;

  /**
   * Opens Google's account prompt and resolves with the ID token.
   *
   * Rejects with a GoogleSignInError. 'dismissed' means the person closed the
   * prompt, which the page treats as a cancel rather than a failure.
   */
  async requestIdToken(): Promise<string> {
    if (!this.configured) {
      throw new GoogleSignInError('not-configured');
    }

    await this.loadScript();

    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => this.settle(new GoogleSignInError('dismissed', 'timeout')),
        PROMPT_TIMEOUT_MS,
      );

      this.waiting = {
        resolve: (token) => {
          clearTimeout(timer);
          resolve(token);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };

      this.initializeOnce();
      window.google?.accounts.id.prompt((notification) => this.onPrompt(notification));
    });
  }

  /**
   * Tells Google how to start and where to send the answer.
   *
   * Done once: a second initialize would replace the callback the first click
   * is still waiting on.
   */
  private initializeOnce(): void {
    const google = window.google;

    if (!google || this.initialized) {
      return;
    }

    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        const token = response.credential?.trim();

        if (!token) {
          this.settle(new GoogleSignInError('no-credential'));
          return;
        }

        this.settle(null, token);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: 'popup',
      // The newer prompt path: it keeps the account chooser working in Chrome
      // after the third-party-cookie changes.
      use_fedcm_for_prompt: true,
    });

    this.initialized = true;
  }

  /** Reads Google's own report on a prompt that did not end in a token. */
  private onPrompt(notification: PromptNotification): void {
    if (!this.waiting) {
      return;
    }

    if (notification.isNotDisplayed()) {
      this.settle(new GoogleSignInError('no-credential', notification.getNotDisplayedReason()));
      return;
    }

    if (notification.isSkippedMoment()) {
      this.settle(new GoogleSignInError('dismissed', notification.getSkippedReason()));
      return;
    }

    if (notification.isDismissedMoment()) {
      this.settle(new GoogleSignInError('dismissed', notification.getDismissedReason()));
    }
  }

  /** Answers the waiting click exactly once. */
  private settle(error: GoogleSignInError | null, token?: string): void {
    const waiting = this.waiting;

    if (!waiting) {
      return;
    }

    this.waiting = null;

    if (error) {
      waiting.reject(error);
      return;
    }

    waiting.resolve(token ?? '');
  }

  /**
   * Fetches Google's script on the first click.
   *
   * Loading it here rather than in index.html keeps a third-party script off
   * every other page, and a failed load clears the promise so a later click
   * can try again instead of being stuck with the failure.
   */
  private loadScript(): Promise<void> {
    if (window.google?.accounts?.id) {
      return Promise.resolve();
    }

    if (this.script) {
      return this.script;
    }

    this.script = new Promise<void>((resolve, reject) => {
      const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      const script = existing ?? document.createElement('script');

      const timer = setTimeout(
        () => reject(new GoogleSignInError('script-failed', 'timeout')),
        SCRIPT_TIMEOUT_MS,
      );

      script.addEventListener(
        'load',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );

      script.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new GoogleSignInError('script-failed'));
        },
        { once: true },
      );

      if (!existing) {
        script.id = SCRIPT_ID;
        script.src = SCRIPT_URL;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
    }).catch((error: unknown) => {
      this.script = null;
      throw error;
    });

    return this.script;
  }
}
