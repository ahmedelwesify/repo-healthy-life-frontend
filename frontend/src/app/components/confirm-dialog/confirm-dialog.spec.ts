import { TestBed } from '@angular/core/testing';

import { ConfirmDialog } from './confirm-dialog';
import { ConfirmService } from '../../services/confirm.service';
import { TranslationService } from '../../services/translation.service';

describe('ConfirmDialog', () => {
  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ConfirmDialog] });
    const fixture = TestBed.createComponent(ConfirmDialog);
    fixture.detectChanges();
    return { fixture, service: TestBed.inject(ConfirmService), translation: TestBed.inject(TranslationService) };
  }

  it('shows the question the page asked and answers yes', async () => {
    const { fixture, service, translation } = create();

    const answer = service.ask(translation.translate('waterDeleteConfirm'));
    fixture.detectChanges();

    const card = (fixture.nativeElement as HTMLElement).querySelector('.confirm-card');
    expect(card?.textContent).toContain(translation.translate('waterDeleteConfirm'));

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.confirm-delete')?.click();
    fixture.detectChanges();

    expect(await answer).toBe(true);
    expect(service.request()).toBeNull();
  });

  it('answers no when cancelled, and leaves nothing on screen', async () => {
    const { fixture, service } = create();

    const answer = service.ask('Delete this?');
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.confirm-cancel')?.click();
    fixture.detectChanges();

    expect(await answer).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.confirm-card')).toBeNull();
  });

  it('cancels on Escape', async () => {
    const { fixture, service } = create();

    const answer = service.ask('Delete this?');
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(await answer).toBe(false);
  });

  it('counts a second question as a cancel of the first, so no caller hangs', async () => {
    const { service } = create();

    const first = service.ask('First?');
    const second = service.ask('Second?');

    expect(await first).toBe(false);
    expect(service.request()?.message).toBe('Second?');

    service.answer(true);
    expect(await second).toBe(true);
  });
});
