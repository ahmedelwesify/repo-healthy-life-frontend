/**
 * True when the person asked their system to reduce motion.
 *
 * Anything that moves on its own asks this first, the way count-up and reveal
 * do, so the setting is honoured by scrolling as well as by animation.
 */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
