import { HlIcon } from '../shared/hl-icon';
import { Component, inject } from '@angular/core';

import {
RouterOutlet,
RouterLink,
RouterLinkActive
} from '@angular/router';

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

isSidebarOpen = false;

toggleSidebar(): void {
this.isSidebarOpen = !this.isSidebarOpen;
}

closeSidebar(): void {
this.isSidebarOpen = false;
}
}
