import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkoutSessionBar } from './workout-session-bar';
import { WorkoutSessionService } from '../../services/workout-session.service';

describe('WorkoutSessionBar', () => {
  let fixture: ComponentFixture<WorkoutSessionBar>;
  let bar: WorkoutSessionBar;
  let sessions: WorkoutSessionService;

  function create(
    exercises: { name: string; completed: boolean }[] = [
      { name: 'Bench Press', completed: true },
      { name: 'Cable Fly', completed: false },
      { name: 'Dips', completed: false },
    ],
    day = 'saturday',
  ): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [WorkoutSessionBar] });

    fixture = TestBed.createComponent(WorkoutSessionBar);
    bar = fixture.componentInstance;

    fixture.componentRef.setInput('split', 'bro-split');
    fixture.componentRef.setInput('day', day);
    fixture.componentRef.setInput('dayTitleKey', 'broSaturdayTitle');
    fixture.componentRef.setInput('exercises', exercises);
    fixture.detectChanges();

    sessions = TestBed.inject(WorkoutSessionService);
  }

  function click(selector: string): void {
    const element = fixture.nativeElement.querySelector(selector) as HTMLButtonElement | null;

    expect(element).toBeTruthy();
    element?.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows the start button before a session begins', () => {
    create();

    expect(fixture.nativeElement.querySelector('.session-start')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.session-finish')).toBeNull();
    expect(bar.activeHere()).toBe(false);
  });

  it('starts a session from the start button', () => {
    create();

    click('.session-start');

    expect(sessions.activeSession?.day).toBe('saturday');
    expect(sessions.activeSession?.exercises).toEqual(['Bench Press', 'Cable Fly', 'Dips']);
    expect(fixture.nativeElement.querySelector('.session-finish')).toBeTruthy();
    expect(bar.doneCount).toBe(1);
    expect(bar.totalCount).toBe(3);
  });

  it('reads the ticked state straight from the page exercises', () => {
    const exercises = [
      { name: 'Bench Press', completed: false },
      { name: 'Cable Fly', completed: false },
    ];
    create(exercises);

    expect(bar.doneCount).toBe(0);

    exercises[0].completed = true;

    expect(bar.doneCount).toBe(1);
    expect(bar.remainingCount).toBe(1);
    expect(bar.progressPercentage).toBe(50);
  });

  it('asks for confirmation when finishing with unticked exercises', () => {
    create();
    click('.session-start');

    click('.session-finish');

    expect(fixture.nativeElement.querySelector('.session-confirm')).toBeTruthy();
    expect(bar.remainingCount).toBe(2);
    expect(sessions.history().length).toBe(0);
  });

  it('finishes the session when the warning is accepted', () => {
    create();
    click('.session-start');
    click('.session-finish');

    click('.session-confirm .session-finish');

    expect(sessions.history().length).toBe(1);
    expect(sessions.todayRecord?.completedExercises).toEqual(['Bench Press']);
    expect(sessions.activeSession).toBeNull();
    expect(fixture.nativeElement.querySelector('.session-saved')).toBeTruthy();
  });

  it('finishes without a warning when every exercise is ticked', () => {
    create([
      { name: 'Bench Press', completed: true },
      { name: 'Cable Fly', completed: true },
    ]);
    click('.session-start');

    click('.session-finish');

    expect(fixture.nativeElement.querySelector('.session-confirm')).toBeNull();
    expect(sessions.history().length).toBe(1);
    expect(sessions.todayRecord?.completedExercises).toEqual(['Bench Press', 'Cable Fly']);
  });

  it('keeps training when the warning is dismissed', () => {
    create();
    click('.session-start');
    click('.session-finish');

    click('.session-confirm .session-ghost');

    expect(fixture.nativeElement.querySelector('.session-confirm')).toBeNull();
    expect(sessions.activeSession).not.toBeNull();
    expect(sessions.history().length).toBe(0);
  });

  it('cancels the session after confirmation', () => {
    create();
    click('.session-start');

    click('.session-ghost');

    expect(fixture.nativeElement.querySelector('.session-confirm')).toBeTruthy();

    click('.session-confirm .session-danger');

    expect(sessions.activeSession).toBeNull();
    expect(sessions.history().length).toBe(0);
  });

  it('warns before replacing a session that runs on another day', () => {
    create();
    sessions.start('bro-split', 'sunday', 'broSundayTitle', ['Squat']);

    fixture.componentRef.setInput('day', 'saturday');
    fixture.detectChanges();

    expect(bar.activeElsewhere()).toBe(true);
    expect(fixture.nativeElement.querySelector('.session-shell-elsewhere')).toBeTruthy();

    click('.session-start');

    expect(fixture.nativeElement.querySelector('.session-confirm')).toBeTruthy();

    click('.session-confirm .session-start');

    expect(sessions.activeSession?.day).toBe('saturday');
  });
});
