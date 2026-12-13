import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Register } from './register';
import { TranslationService } from '../../services/translation.service';

describe('Register', () => {
  let component: Register;
  let fixture: ComponentFixture<Register>;

  beforeEach(async () => {
    // The page follows the app's language, which the test runner shares across
    // files: a spec that left Arabic behind made this one look for English
    // text in an Arabic page. Start every case from a known state.
    localStorage.clear();
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideRouter([])],
    }).compileComponents();

    TestBed.inject(TranslationService).setLanguage('en');

    fixture = TestBed.createComponent(Register);
    component = fixture.componentInstance;

    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('says the confirm password is required when it is left empty', () => {
    component.onSubmit();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Please confirm your password.');
  });
});