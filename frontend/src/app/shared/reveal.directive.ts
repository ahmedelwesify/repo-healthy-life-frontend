import {
  AfterViewInit,
  Directive,
  ElementRef,
  Input,
  NgZone,
  OnDestroy,
  inject,
} from '@angular/core';

/**
 * Fades a block up the first time it scrolls into view.
 *
 * The class is added from here, so a block is only hidden when this directive
 * actually runs: no JavaScript, no hidden content. Visitors who asked for
 * reduced motion get the plain, immediately visible version.
 */
@Directive({
  selector: '[hlReveal]',
})
export class RevealDirective implements AfterViewInit, OnDestroy {
  /** Stagger in milliseconds, applied as the transition delay. */
  @Input() hlRevealDelay = 0;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private observer?: IntersectionObserver;

  ngAfterViewInit(): void {
    const element = this.host.nativeElement;

    if (this.prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      return;
    }

    element.classList.add('hl-reveal');
    if (this.hlRevealDelay > 0) {
      element.style.setProperty('--hl-reveal-delay', `${this.hlRevealDelay}ms`);
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          this.zone.runOutsideAngular(() => element.classList.add('is-visible'));
          this.observer?.disconnect();
          this.observer = undefined;
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -6% 0px' },
    );

    this.observer.observe(element);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.observer = undefined;
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }
}
