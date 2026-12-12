import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Dashboard } from './dashboard';
import { DashboardService } from '../../services/dashboard.service';
import { NotificationsService } from '../../services/notifications.service';
import { TranslationService } from '../../services/translation.service';

/**
 * NotificationDto carries the Arabic title/message and the English pair
 * (titleEn, messageEn). The bell used to show only the Arabic pair in both
 * languages; these tests hold the page to the field the reader's language needs.
 */
describe('Dashboard notification language', () => {
  function create(): Dashboard {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useValue: { load: () => Promise.resolve({ data: null, message: null, profileIncomplete: true }) } },
        { provide: NotificationsService, useValue: { list: () => Promise.resolve(null), unreadCount: () => Promise.resolve(0), markRead: () => Promise.resolve(true) } },
      ],
    });

    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  const item = {
    id: 1,
    title: 'تذكير المية',
    message: 'لسه فاضل 1.2 لتر',
    titleEn: 'Water reminder',
    messageEn: '1.2 L still to go',
    type: 'water',
    isRead: false,
    link: '/water',
    createdAt: '2026-12-12T10:00:00',
  };

  it('shows the English pair when the page is in English', () => {
    const page = create();
    const translation = TestBed.inject(TranslationService);
    translation.setLanguage('en');

    expect(page.notificationTitle(item)).toBe('Water reminder');
    expect(page.notificationMessage(item)).toBe('1.2 L still to go');
  });

  it('shows the Arabic pair when the page is in Arabic', () => {
    const page = create();
    TestBed.inject(TranslationService).setLanguage('ar');

    expect(page.notificationTitle(item)).toBe('تذكير المية');
    expect(page.notificationMessage(item)).toBe('لسه فاضل 1.2 لتر');
  });

  it('falls back to whichever pair the server sent', () => {
    const page = create();
    TestBed.inject(TranslationService).setLanguage('en');

    expect(page.notificationTitle({ ...item, titleEn: undefined })).toBe('تذكير المية');
    TestBed.inject(TranslationService).setLanguage('ar');
    expect(page.notificationTitle({ ...item, title: '' })).toBe('Water reminder');
  });
});
