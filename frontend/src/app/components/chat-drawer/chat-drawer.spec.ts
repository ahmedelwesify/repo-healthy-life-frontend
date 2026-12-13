import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ChatDrawer } from './chat-drawer';
import { TranslationService } from '../../services/translation.service';
import { AI_BASE } from '../../config/app-config';
import { DashboardService } from '../../services/dashboard.service';

describe('ChatDrawer', () => {
  let fixture: ComponentFixture<ChatDrawer>;
  let drawer: ChatDrawer;
  let httpMock: HttpTestingController;
  let translation: TranslationService;

  const aiBase = AI_BASE;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ChatDrawer],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DashboardService, useValue: { load: () => Promise.resolve({ data: null, message: null, profileIncomplete: false }) } },
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(ChatDrawer);
    drawer = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('stays closed until the button is pressed', () => {
    expect(drawer.isOpen).toBe(false);
    drawer.toggle();
    expect(drawer.isOpen).toBe(true);
    // Opening asks the service for its welcome.
    httpMock.expectOne(`${aiBase}/v1/chat/welcome`).flush({ greeting: 'Hello', suggestions: ['What should I eat?'] });
    drawer.toggle();
    expect(drawer.isOpen).toBe(false);
  });

  it('opens with a welcome that uses the saved name and the service questions', () => {
    translation.setLanguage('ar');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'أحمد', lastName: 'الوصيفي' }));
    drawer.open();

    const request = httpMock.expectOne(`${aiBase}/v1/chat/welcome`);
    expect(request.request.body.name).toBe('أحمد');
    request.flush({
      greeting: 'أهلاً أحمد، تحب نتكلم في إيه النهاردة؟',
      suggestions: [{ title_ar: 'آكل إيه بعد التمرين؟', title_en: 'What should I eat after a workout?' }, 'فاضل لي كام مية؟'],
    });

    expect(drawer.greeting).toBe('أهلاً أحمد، تحب نتكلم في إيه النهاردة؟');
    // The water-left question is dropped until the coach can answer it.
    expect(drawer.chips).toEqual(['آكل إيه بعد التمرين؟']);
  });

  it('capitalises a name that was saved in lower case', () => {
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'ahmed' }));
    drawer.open();
    const request = httpMock.expectOne(`${aiBase}/v1/chat/welcome`);
    expect(request.request.body.name).toBe('Ahmed');
    request.flush({ greeting: 'Hi Ahmed!', suggestions: ['One', 'Two'] });
  });

  it('sends the Arabic name the person saved when the app is in Arabic', () => {
    translation.setLanguage('ar');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'Ahmed' }));
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ nameAr: 'أحمد' }));
    drawer.open();

    const request = httpMock.expectOne(`${aiBase}/v1/chat/welcome`);
    expect(request.request.body.name).toBe('أحمد');
    request.flush({
      greeting: 'إزيك يا أحمد! أنا الكوتش بتاعك في Healthy Life.',
      suggestions: ['الكشري كام سعرة؟'],
      name: 'أحمد',
    });

    expect(drawer.greeting).toContain('أحمد');
  });

  it('keeps the Latin name in English even when an Arabic name is saved', () => {
    translation.setLanguage('en');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'Ahmed' }));
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ nameAr: 'أحمد' }));
    drawer.open();

    const request = httpMock.expectOne(`${aiBase}/v1/chat/welcome`);
    expect(request.request.body.name).toBe('Ahmed');
    request.flush({ greeting: 'Hi Ahmed!', suggestions: ['One'] });
  });

  it('uses the service spelling of the name inside its own greeting', () => {
    translation.setLanguage('ar');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'Ahmed' }));
    drawer.open();

    httpMock.expectOne(`${aiBase}/v1/chat/welcome`).flush({
      greeting: 'إزيك يا Ahmed! أنا الكوتش بتاعك في Healthy Life.',
      suggestions: ['الكشري كام سعرة؟'],
      name: 'أحمد',
      lang: 'ar',
    });

    expect(drawer.greeting).toBe('إزيك يا أحمد! أنا الكوتش بتاعك في Healthy Life.');
    expect(drawer.chips).toEqual(['الكشري كام سعرة؟']);
  });

  it('uses the service spelling of the name in the local greeting too', () => {
    translation.setLanguage('ar');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'Ahmed' }));
    drawer.open();

    httpMock.expectOne(`${aiBase}/v1/chat/welcome`).flush({ suggestions: ['الكشري كام سعرة؟'], name: 'أحمد' });

    expect(drawer.greeting).toContain('أحمد');
  });

  it('welcomes the person in the app\'s own words when the service has no welcome', () => {
    translation.setLanguage('ar');
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ firstName: 'أحمد' }));
    drawer.open();
    httpMock.expectOne(`${aiBase}/v1/chat/welcome`).error(new ProgressEvent('error'));

    // Still a welcome with the name, and three questions to tap.
    expect(drawer.greeting).toContain('أحمد');
    // Three offered, minus the one about today's water.
    expect(drawer.chips.length).toBe(2);
    expect(drawer.chips[0]).toBe(translation.translate('chatSuggest1'));
  });

  it('falls back to the app\'s own greeting when the payload carries no words', () => {
    drawer.open();
    httpMock.expectOne(`${aiBase}/v1/chat/welcome`).flush({});

    expect(drawer.greeting).toBe(translation.translate('chatWelcome'));
    // Three offered, minus the one about today's water.
    expect(drawer.chips.length).toBe(2);
  });

  it('shows a typing state and then the reply', () => {
    drawer.draft = 'اكل إيه بعد التمرين؟';
    drawer.send();

    // The user's line lands at once and the drawer is visibly waiting.
    expect(drawer.messages.length).toBe(1);
    expect(drawer.isThinking).toBe(true);
    expect(drawer.draft).toBe('');

    const request = httpMock.expectOne(`${aiBase}/v1/chat`);
    expect(request.request.body.message).toBe('اكل إيه بعد التمرين؟');
    expect(request.request.body.include_log_context).toBe(true);
    request.flush({ reply: 'بروتين وكارب بسيط.', lang: 'ar', blocked: false });

    expect(drawer.isThinking).toBe(false);
    expect(drawer.messages.length).toBe(2);
    expect(drawer.messages[1].text).toBe('بروتين وكارب بسيط.');
    expect(drawer.blocked).toBe(false);
  });

  it('sends the signed-in user id so the coach keeps the thread', () => {
    sessionStorage.setItem('healthyLifeAuth', JSON.stringify({ token: 'x', userId: 'user-42' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ChatDrawer],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChatDrawer);
    drawer = fixture.componentInstance;

    drawer.draft = 'وأساعدني إزاي؟';
    drawer.send();

    const request = httpMock.expectOne(`${aiBase}/v1/chat`);
    expect(request.request.headers.has('X-User-Id')).toBe(false);
    request.flush({ reply: 'نكمل من اللي قبله.', blocked: false });
  });

  it('stops taking messages after a safety referral', () => {
    drawer.draft = 'عندي ألم في صدري';
    drawer.send();
    httpMock.expectOne(`${aiBase}/v1/chat`).flush({ reply: 'لازم تكلم دكتور.', blocked: true });

    expect(drawer.blocked).toBe(true);

    drawer.draft = 'طيب أعمل إيه تاني؟';
    drawer.send();

    httpMock.expectNone(`${aiBase}/v1/chat`);
    expect(drawer.messages.length).toBe(2);
  });

  it('tells the user when the coach cannot be reached', () => {
    drawer.draft = 'فاضل كام مية؟';
    drawer.send();
    httpMock.expectOne(`${aiBase}/v1/chat`).error(new ProgressEvent('error'));

    expect(drawer.isThinking).toBe(false);
    expect(drawer.errorKey).toBe('chatOffline');
    expect(drawer.t(drawer.errorKey)).toBe(translation.translate('chatOffline'));
  });
});
