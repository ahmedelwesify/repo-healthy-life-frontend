import { HlIcon } from '../shared/hl-icon';
import { Component, HostListener, inject } from '@angular/core';

import {
Router,
RouterOutlet,
RouterLink,
RouterLinkActive
} from '@angular/router';

import { AuthService } from '../services/auth.service';
import { TranslationService } from '../services/translation.service';
import { ChatDrawer } from '../components/chat-drawer/chat-drawer';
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
export class MainLayout {

readonly translation = inject(TranslationService);

private readonly auth = inject(AuthService);
private readonly router = inject(Router);

isSidebarOpen = false;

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
