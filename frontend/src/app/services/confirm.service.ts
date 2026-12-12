import { Injectable, signal } from '@angular/core';

/** One question waiting for an answer, worded by the page that asked it. */
export interface ConfirmRequest {
  message: string;
}

/**
 * Asks the reader to confirm something before it happens, in the page itself.
 *
 * The browser's own confirm() is a modal that a page cannot style, and an
 * embedded or automated browser can dismiss it without the reader ever seeing
 * it. This one is a real part of the app: it takes focus, Escape cancels, and
 * it answers the same yes/no the call site asked for.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly current = signal<ConfirmRequest | null>(null);
  private answerer: ((answer: boolean) => void) | null = null;

  /** The question on screen, or null when nothing is being asked. */
  readonly request = this.current.asReadonly();

  /** Resolves true when the reader confirms, false when they cancel. */
  ask(message: string): Promise<boolean> {
    // A second question replaces the first: the page never stacks them, and the
    // one it replaces counts as a cancel so its caller does not hang.
    this.answer(false);

    this.current.set({ message });

    return new Promise<boolean>((resolve) => {
      this.answerer = resolve;
    });
  }

  /** Answers the question on screen and closes it. */
  answer(confirmed: boolean): void {
    const resolve = this.answerer;
    this.answerer = null;
    this.current.set(null);
    resolve?.(confirmed);
  }
}
