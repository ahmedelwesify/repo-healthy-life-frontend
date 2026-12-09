import {
  Directive,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
} from '@angular/core';

/**
 * Writes a number into the host element, counting up from zero the first time
 * the value arrives. Falls straight to the final value when the user asked for
 * reduced motion.
 */
@Directive({
  selector: '[hlCountUp]',
})
export class CountUpDirective implements OnChanges, OnDestroy {
  @Input('hlCountUp') value: number | null = null;
  @Input() hlCountUpDecimals = 0;
  @Input() hlCountUpDuration = 900;

  private frame = 0;
  private current = 0;
  private hasRendered = false;

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['value'] || changes['hlCountUpDecimals']) {
      this.animateTo(this.value);
    }
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  private animateTo(target: number | null): void {
    this.cancel();

    const end = typeof target === 'number' && Number.isFinite(target) ? target : 0;
    const from = this.hasRendered ? this.current : 0;
    this.hasRendered = true;

    if (this.prefersReducedMotion() || end === from) {
      this.current = end;
      this.render(end);
      return;
    }

    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / this.hlCountUpDuration);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.current = from + (end - from) * eased;
      this.render(this.current);

      if (progress < 1) {
        this.frame = requestAnimationFrame(step);
        return;
      }

      this.current = end;
      this.render(end);
      this.frame = 0;
    };

    this.frame = requestAnimationFrame(step);
  }

  private render(value: number): void {
    this.host.nativeElement.textContent = value.toFixed(this.hlCountUpDecimals);
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private cancel(): void {
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }
}
