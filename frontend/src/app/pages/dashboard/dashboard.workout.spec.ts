import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Dashboard } from './dashboard';
import { WorkoutSessionService } from '../../services/workout-session.service';

describe('Dashboard workout signal', () => {
  function create(): Dashboard {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([])],
    });

    const fixture = TestBed.createComponent(Dashboard);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  function seedRecord(finishedAt: Date, completed = ['Bench Press', 'Cable Fly']): void {
    const record = {
      id: 'session-1',
      split: 'bro-split',
      day: 'saturday',
      dayTitleKey: 'broSaturdayTitle',
      startedAt: new Date(finishedAt.getTime() - 45 * 60 * 1000).toISOString(),
      finishedAt: finishedAt.toISOString(),
      exercises: ['Bench Press', 'Cable Fly', 'Dips'],
      completedExercises: completed,
    };

    localStorage.setItem(
      WorkoutSessionService.historyStorageKey,
      JSON.stringify([record]),
    );
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // The workout state belongs to the signed-in account.
    sessionStorage.setItem('healthyLifeAuth',
      JSON.stringify({ token: 'test-token', userId: 'user-1', userName: 'A', email: 'a@example.com', role: 'User' }),
    );
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows the empty workout state when nothing is logged today', () => {
    const component = create();

    expect(component.workoutTrainedToday).toBe(false);
    expect(component.workoutInProgress).toBe(false);
    expect(component.workoutRoute).toBe('/workouts');
  });

  it('shows that the user trained today after a finished session', () => {
    seedRecord(new Date());

    const component = create();

    expect(component.workoutTrainedToday).toBe(true);
    expect(component.workoutInProgress).toBe(false);
    expect(component.workoutRoute).toBe('/bro-split');
    expect(component.workoutMetaLine).toContain('2 / 3');
    expect(component.workoutMetaLine).toContain('Bro Split');
  });

  it('does not show yesterday as trained today', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    seedRecord(yesterday);

    const component = create();

    expect(component.workoutTrainedToday).toBe(false);
  });

  it('shows a session in progress', () => {
    localStorage.setItem(
      WorkoutSessionService.activeStorageKey,
      JSON.stringify({
        id: 'active-1',
        split: 'upper-lower',
        day: 'monday',
        dayTitleKey: 'ulMondayTitle',
        startedAt: new Date().toISOString(),
        exercises: ['Squat', 'Bench Press'],
      }),
    );

    const component = create();

    expect(component.workoutInProgress).toBe(true);
    expect(component.workoutTrainedToday).toBe(false);
    expect(component.workoutRoute).toBe('/upper-lower');
  });
});
