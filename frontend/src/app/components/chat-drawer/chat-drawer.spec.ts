import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ChatDrawer } from './chat-drawer';
import { TranslationService } from '../../services/translation.service';
import { environment } from '../../../environments/environment';

describe('ChatDrawer', () => {
  let fixture: ComponentFixture<ChatDrawer>;
  let drawer: ChatDrawer;
  let httpMock: HttpTestingController;
  let translation: TranslationService;

  const aiBase = environment.aiBase.replace(/\/+$/, '');

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ChatDrawer],
      providers: [provideHttpClient(), provideHttpClientTesting()],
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
    // Opening asks for the suggestion chips.
    httpMock.expectOne(`${aiBase}/v1/chat/topics`).flush({ topics: ['فاضل كام مية؟'] });
    drawer.toggle();
    expect(drawer.isOpen).toBe(false);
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
