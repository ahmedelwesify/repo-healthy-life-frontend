import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ChangePassword } from './change-password';
import { AuthService } from '../../services/auth.service';
import { TranslationService } from '../../services/translation.service';

/**
 * The change-password form's cases, moved here with the form when it left the
 * Settings card. The page must not ask the server for a change it can already
 * tell is wrong, and it must not report success when the server refused the
 * current password.
 */
describe('Change password page', () => {
  let calls: Array<[string, string, string]>;
  let serverAccepts: boolean;

  function create(): ChangePassword {
    calls = [];
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ChangePassword],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            changePassword: (current: string, next: string, confirm: string) => {
              calls.push([current, next, confirm]);
              return Promise.resolve(serverAccepts);
            },
          },
        },
      ],
    });

    TestBed.inject(TranslationService).setLanguage('en');
    const fixture = TestBed.createComponent(ChangePassword);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('refuses a new password shorter than eight characters without asking the server', async () => {
    serverAccepts = true;
    const page = create();
    page.currentPassword = 'OldPassword1';
    page.newPassword = 'short';
    page.confirmPassword = 'short';

    expect(page.canChangePassword).toBe(false);
    expect(page.passwordHint).toContain('at least 8 characters');

    await page.changePassword();
    expect(calls).toEqual([]);
  });

  it('refuses a confirmation that does not match, without asking the server', async () => {
    serverAccepts = true;
    const page = create();
    page.currentPassword = 'OldPassword1';
    page.newPassword = 'NewPassword1';
    page.confirmPassword = 'NewPassword2';

    expect(page.canChangePassword).toBe(false);
    expect(page.passwordHint).toContain('do not match');

    await page.changePassword();
    expect(calls).toEqual([]);
  });

  it('reports a refusal when the current password is wrong, and keeps the fields', async () => {
    serverAccepts = false;
    const page = create();
    page.currentPassword = 'NotMyPassword';
    page.newPassword = 'NewPassword1';
    page.confirmPassword = 'NewPassword1';

    await page.changePassword();

    expect(calls).toEqual([['NotMyPassword', 'NewPassword1', 'NewPassword1']]);
    expect(page.passwordState).toBe('error');
    expect(page.passwordHint).toContain('Check the current password');
    expect(page.currentPassword).toBe('NotMyPassword');
  });

  it('clears the form only when the server accepted the change', async () => {
    serverAccepts = true;
    const page = create();
    page.currentPassword = 'OldPassword1';
    page.newPassword = 'NewPassword1';
    page.confirmPassword = 'NewPassword1';

    await page.changePassword();

    expect(page.passwordState).toBe('done');
    expect(page.passwordHint).toContain('has been changed');
    expect(page.currentPassword).toBe('');
    expect(page.newPassword).toBe('');
    expect(page.confirmPassword).toBe('');
  });
  it('shows what is wrong with the form now, not the last attempt\'s refusal', async () => {
    serverAccepts = false;
    const page = create();
    page.currentPassword = 'NotMyPassword';
    page.newPassword = 'NewPassword1';
    page.confirmPassword = 'NewPassword1';

    await page.changePassword();
    expect(page.passwordHint).toContain('Check the current password');

    // The reader starts fixing the form: the field's own problem wins.
    page.newPassword = 'short';
    page.onPasswordInput();
    expect(page.passwordHint).toContain('at least 8 characters');

    page.newPassword = 'NewPassword1';
    page.confirmPassword = 'NewPassword2';
    page.onPasswordInput();
    expect(page.passwordHint).toContain('do not match');
  });

});
