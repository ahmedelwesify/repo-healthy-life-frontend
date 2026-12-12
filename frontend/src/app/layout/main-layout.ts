import { HlIcon } from '../shared/hl-icon';
import { Component, HostListener, OnDestroy, inject } from '@angular/core';

import {
Router,
RouterOutlet,
RouterLink,
RouterLinkActive
} from '@angular/router';

import { AuthService } from '../services/auth.service';
import { TranslationService } from '../services/translation.service';
import { ChatDrawer } from '../components/chat-drawer/chat-drawer';
import { ReminderService } from '../services/reminder.service';
import { PlanDrawer } from '../components/plan-drawer/plan-drawer';

@Component({
selector: 'app-main-layout',
standalone: true,
imports: [
RouterOutlet,
RouterLink,
RouterLinkActive, HlIcon, ChatDrawer, PlanDrawer],
templateUrl: './main-layout.html',
styleUrl: './main-layout.css'
})
export class MainLayout implements OnDestroy {

readonly translation = inject(TranslationService);

private readonly auth = inject(AuthService);
private readonly router = inject(Router);

/**
 * The reminders set in Settings. Started here because this shell wraps every
 * signed-in page, so a reminder fires on whatever page the reader is on, and
 * stops when they leave the app.
 */
readonly reminder = inject(ReminderService);

isSidebarOpen = false;

constructor() {
  this.reminder.start();
}

ngOnDestroy(): void {
  this.reminder.stop();
}

dismissReminder(): void {
  this.reminder.dismiss();
}

toggleSidebar(): void {
this.isSidebarOpen = !this.isSidebarOpen;
}

closeSidebar(): void {
this.isSidebarOpen = false;
}

/**
 * Ends the session and returns to the sign-in page.
 *
 * Same order as the sign-out on My Profile: the backend is told while the
 * stored token is still there, the session is cleared, then the route changes.
 */
signOut(): void {
this.closeSidebar();
this.auth.signOut();
void this.router.navigate(['/login']);
}

private lastScrollY = 0;

/** Marks the page as scrolling down so phone-only CSS can move the floating buttons aside. */
@HostListener('window:scroll')
onWindowScroll(): void {
const y = window.scrollY;
const delta = y - this.lastScrollY;
if (Math.abs(delta) < 8) {
return;
}
document.documentElement.classList.toggle('hl-scrolling-down', delta > 0 && y > 80 && !this.isSidebarOpen);
this.lastScrollY = y;
}
}
