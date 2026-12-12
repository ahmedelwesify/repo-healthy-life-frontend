import { Injectable } from '@angular/core';

import { GOOGLE_CLIENT_ID, GOOGLE_SIGN_IN_CONFIGURED } from '../config/app-config';

/**
 * Google sign-in through Google Identity Services.
 *
 * Google's own button is rendered into the login page, and the page's styled
 * button sits underneath it, so the click opens Google's account popup exactly
 * as Google expects and the look of the page does not change.
 *
 * Google answers with an ID token, a signed JWT for the Google account that was
 * picked. The backend verifies it at POST /api/Auth/google-login; nothing here
 * trusts or inspects it.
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
      }): void;
      renderButton(
        parent: HTMLElement,
        options: {
          type?: 'standard' | 'icon';
          theme?: 'outline' | 'filled_blue' | 'filled_black';
          size?: 'large' | 'medium' | 'small';
          text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
          shape?: 'rectangular' | 'pill' | 'circle' | 'square';
          logo_alignment?: 'left' | 'center';
          width?: number;
        },
      ): void;
      cancel(): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityServices;
  }
}

/** Why a Google sign-in produced no token. */
export type GoogleSignInFailure = 'not-configured' | 'script-failed' | 'no-credential';

/** Thrown when Google sign-in cannot be set up or produced no token. */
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

/** How long the Google script may take before the page gives up on it. */
const SCRIPT_TIMEOUT_MS = 15000;

@Injectable({ providedIn: 'root' })
export class GoogleSignInService {
  /** The Google script, fetched once and reused. */
  private script: Promise<void> | null = null;

  private initialized = false;

  private onCredential: ((idToken: string) => void) | null = null;

  private onFailure: ((error: GoogleSignInError) => void) | null = null;

  /** True when a client ID was built in, so the button can be offered at all. */
  readonly configured = GOOGLE_SIGN_IN_CONFIGURED;

  /**
   * Loads Google's script and renders its button inside `container`.
   *
   * `onCredential` receives the ID token when someone picks an account;
   * `onFailure` receives a reason when Google answers without one.
   */
  async mountButton(
    container: HTMLElement,
    onCredential: (idToken: string) => void,
    onFailure: (error: GoogleSignInError) => void,
  ): Promise<void> {
    if (!this.configured) {
      throw new GoogleSignInError('not-configured');
    }

    this.onCredential = onCredential;
    this.onFailure = onFailure;

    await this.loadScript();
    this.initializeOnce();

    const google = window.google;

    if (!google) {
      throw new GoogleSignInError('script-failed');
    }

    google.accounts.id.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'center',
      width: container.clientWidth || 360,
    });
  }

  /**
   * Tells Google where to send the answer.
   *
   * Done once: a second initialize would replace the callback the button uses.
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
          this.onFailure?.(new GoogleSignInError('no-credential'));
          return;
        }

        this.onCredential?.(token);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: 'popup',
    });

    this.initialized = true;
  }

  /**
   * Fetches Google's script on the first use.
   *
   * Loading it here rather than in index.html keeps a third-party script off
   * every other page, and a failed load clears the promise so a later attempt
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
