import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * The single icon set: 24px grid, 1.6px stroke, currentColor.
 *
 * Every emoji and every icon font in the app is replaced by one of these, so
 * icons scale, inherit the text colour and look the same in both themes.
 */
@Component({
  selector: 'hl-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size"
      [attr.height]="size"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      @switch (name) {
        @case ('grid') {
          <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
        }
        @case ('apple') {
          <path d="M12 8.2c-1.3-1.6-3.6-2-5.2-.7C4.9 9 5 13 6.9 16.3c1 1.7 2.2 2.7 3.6 2.7.9 0 1.3-.4 2-.4s1.1.4 2 .4c1.4 0 2.6-1 3.6-2.7 1.9-3.3 2-7.3.1-8.8-1.6-1.3-3.9-.9-5.2.7Z" />
          <path d="M12 8.2c0-2 1.1-3.5 3-4" />
        }
        @case ('drop') {
          <path d="M12 3.5c3.2 3.6 5.5 6.4 5.5 9.3a5.5 5.5 0 1 1-11 0c0-2.9 2.3-5.7 5.5-9.3Z" />
        }
        @case ('dumbbell') {
          <path d="M4 9v6M7 7.5v9M17 7.5v9M20 9v6M7 12h10" />
        }
        @case ('moon') {
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        }
        @case ('chart') {
          <path d="M4 19V5M4 19h16M8 15l3.5-4.5 3 2.5L20 7" />
        }
        @case ('user') {
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 20c.8-3.4 3.6-5 7-5s6.2 1.6 7 5" />
        }
        @case ('settings') {
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M18 6l-1.4 1.4M7.4 16.6 6 18M18 18l-1.4-1.4M7.4 7.4 6 6" />
        }
        @case ('bell') {
          <path d="M18 16V11a6 6 0 1 0-12 0v5l-1.5 2.5h15L18 16Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        }
        @case ('check') {
          <path d="M5 12.5 10 17.5 19 7.5" />
        }
        @case ('plus') {
          <path d="M12 5v14M5 12h14" />
        }
        @case ('chev') {
          <path d="M14.5 6 8.5 12l6 6" />
        }
        @case ('target') {
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.4" />
        }
        @case ('flame') {
          <path d="M12 3c.6 3-1.6 4.2-2.8 5.8A6 6 0 0 0 8 12.4 6 6 0 0 0 12 21a6 6 0 0 0 4-10.6c-.8-.7-1.6-1.5-1.8-2.6-1 .6-1.6 1.5-1.8 2.6-.3-2.4-.2-5-.4-7.4Z" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4.3l2.8 1.7" />
        }
        @case ('calendar') {
          <rect x="3.5" y="5.5" width="17" height="15" rx="3" />
          <path d="M8 3.5v4M16 3.5v4M3.5 10.5h17" />
        }
        @case ('camera') {
          <path d="M4 8.5h2.6L8 6.5h8l1.4 2H20v10H4z" />
          <circle cx="12" cy="13" r="3" />
        }
        @case ('scale') {
          <path d="M12 4v16M7 20h10M4 9h16M8 9l-3 6h6zM16 9l-3 6h6z" />
        }
        @case ('trophy') {
          <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
          <path d="M8 5H5v2a3 3 0 0 0 3 3M16 5h3v2a3 3 0 0 1-3 3M12 13v4M9 20h6" />
        }
        @case ('heart') {
          <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z" />
        }
        @case ('edit') {
          <path d="M4 20h4l10-10-4-4L4 16z" />
          <path d="M14.5 5.5 18.5 9.5" />
        }
        @case ('trash') {
          <path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13" />
        }
        @case ('lock') {
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        }
        @case ('mail') {
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        }
        @case ('phone') {
          <rect x="7" y="3" width="10" height="18" rx="2.5" />
          <path d="M11 18h2" />
        }
        @case ('star') {
          <path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8z" />
        }
        @case ('activity') {
          <path d="M3 12h4l2.5-6 3.5 12 2.5-6h5" />
        }
        @case ('leaf') {
          <path d="M20 4c-8 0-14 3.5-14 10a6 6 0 0 0 6 6c6.5 0 8-6 8-16Z" />
          <path d="M6 20c2-5 5.5-8 11-10" />
        }
        @case ('warning') {
          <path d="M12 4 3 20h18z" />
          <path d="M12 10v4.5M12 17.2v.3" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="8" />
          <path d="M12 11v5.5M12 8v.4" />
        }
        @case ('search') {
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        }
        @case ('globe') {
          <circle cx="12" cy="12" r="8" />
          <path d="M4 12h16M12 4c2.2 2.4 3.2 5.1 3.2 8s-1 5.6-3.2 8c-2.2-2.4-3.2-5.1-3.2-8s1-5.6 3.2-8Z" />
        }
        @case ('close') {
          <path d="M6 6l12 12M18 6 6 18" />
        }
        @case ('menu') {
          <path d="M4 7h16M4 12h16M4 17h16" />
        }
        @case ('utensils') {
          <path d="M7 3v7a2 2 0 0 0 4 0V3M9 10v11M15 3c-1.5 2-2 3.5-2 5.5 0 1.6.8 2.5 2 2.5V21" />
        }
        @case ('chat') {
          <path d="M4 5.5h16v10H9.5L5 19v-3.5H4z" />
        }
        @case ('sun') {
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1.5 1.5M16.5 16.5 18 18M18 6l-1.5 1.5M7.5 16.5 6 18" />
        }
        @case ('plan') {
          <path d="M4 6.5h8" />
          <path d="M4 11h6" />
          <path d="M4 15.5h5" />
          <path d="M17.4 2.8l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9Z" />
          <path d="M18.2 14.5l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7Z" />
        }
        @case ('mic') {
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
          <path d="M12 17.5V21" />
          <path d="M8.5 21h7" />
        }
        @case ('pause') {
          <rect x="9" y="5" width="2.6" height="14" rx="1.2" />
          <rect x="14.4" y="5" width="2.6" height="14" rx="1.2" />
        }
        @case ('play') {
          <path d="M8.5 5.6v12.8L19 12Z" />
        }
        @case ('send') {
          <path d="M20 4 4 11l7 2.6L13.6 21Z" />
        }
        @default {
          <circle cx="12" cy="12" r="8" />
        }
      }
    </svg>
  `,
  styles: [':host{display:inline-flex;align-items:center;justify-content:center;line-height:0}'],
})
export class HlIcon {
  @Input({ required: true }) name = '';
  @Input() size = 20;
}
