import { TestBed } from '@angular/core/testing';

import { WorkoutSessionService } from './workout-session.service';

describe('WorkoutSessionService', () => {
  let service: WorkoutSessionService;

  function createService(): WorkoutSessionService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});

    return TestBed.inject(WorkoutSessionService);
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    service = createService();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('starts with no active session and nothing trained today', () => {
    expect(service.activeSession).toBeNull();
    expect(service.hasTrainedToday).toBe(false);
    expect(service.history()).toEqual([]);
  });

  it('starts a session and saves it', () => {
    const session = service.start('bro-split', 'saturday', 'broSaturdayTitle', [
      'Bench Press',
      'Cable Fly',
    ]);

    expect(session.exercises).toEqual(['Bench Press', 'Cable Fly']);
    expect(service.isActiveFor('bro-split', 'saturday')).toBe(true);
    expect(service.isActiveFor('bro-split', 'sunday')).toBe(false);

    const saved = JSON.parse(
      localStorage.getItem(WorkoutSessionService.activeStorageKey) ?? 'null',
    );
    expect(saved.split).toBe('bro-split');
    expect(saved.day).toBe('saturday');
  });

  it('restores an active session in a new instance', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', ['Bench Press']);

    const second = createService();

    expect(second.activeSession?.day).toBe('saturday');
    expect(second.activeSession?.exercises).toEqual(['Bench Press']);
  });

  it('records a finished session and clears the active one', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', [
      'Bench Press',
      'Cable Fly',
    ]);

    const record = service.finish(['Bench Press']);

    expect(record?.completedExercises).toEqual(['Bench Press']);
    expect(service.activeSession).toBeNull();
    expect(service.hasTrainedToday).toBe(true);
    expect(service.todayRecords.length).toBe(1);

    const saved = JSON.parse(
      localStorage.getItem(WorkoutSessionService.historyStorageKey) ?? '[]',
    );
    expect(saved.length).toBe(1);
  });

  it('ignores completed exercises that are not part of the session', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', ['Bench Press']);

    const record = service.finish(['Bench Press', 'Something Else']);

    expect(record?.completedExercises).toEqual(['Bench Press']);
  });

  it('keeps only one active session', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', ['Bench Press']);
    service.start('upper-lower', 'monday', 'ulMondayTitle', ['Squat']);

    expect(service.activeSession?.split).toBe('upper-lower');
    expect(service.isActiveFor('bro-split', 'saturday')).toBe(false);
  });

  it('cancels without writing history', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', ['Bench Press']);

    service.cancel();

    expect(service.activeSession).toBeNull();
    expect(service.history()).toEqual([]);
    expect(service.hasTrainedToday).toBe(false);
  });

  it('does not count a session finished yesterday as trained today', () => {
    service.start('bro-split', 'saturday', 'broSaturdayTitle', ['Bench Press']);
    const record = service.finish(['Bench Press']);

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    localStorage.setItem(
      WorkoutSessionService.historyStorageKey,
      JSON.stringify([{ ...record, finishedAt: yesterday.toISOString() }]),
    );

    const fresh = createService();

    expect(fresh.hasTrainedToday).toBe(false);
    expect(fresh.history().length).toBe(1);
  });

  it('survives broken saved data', () => {
    localStorage.setItem(WorkoutSessionService.activeStorageKey, '{broken');
    localStorage.setItem(WorkoutSessionService.historyStorageKey, '{broken');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const broken = createService();

    expect(broken.activeSession).toBeNull();
    expect(broken.history()).toEqual([]);
    consoleError.mockRestore();
  });
});
