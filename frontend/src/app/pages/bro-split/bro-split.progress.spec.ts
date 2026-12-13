import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BroSplit } from './bro-split';

describe('BroSplit workout progress', () => {
  const storageKey = 'healthy-life-workout-bro-split-v1';

  function createComponent(): BroSplit {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BroSplit],
      providers: [provideRouter([])],
    });
    return TestBed.createComponent(BroSplit).componentInstance;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('starts a training day with nothing completed', () => {
    const component = createComponent();

    component.selectDay('saturday');

    expect(component.selectedExercises.length).toBeGreaterThan(0);
    expect(component.completedCount).toBe(0);
    expect(component.progressPercentage).toBe(0);
  });

  it('marks an exercise as done and updates the progress', () => {
    const component = createComponent();
    component.selectDay('saturday');

    component.toggleExercise(component.selectedExercises[0]);

    expect(component.completedCount).toBe(1);
    expect(component.progressPercentage).toBe(
      Math.round((1 / component.selectedExercises.length) * 100),
    );
  });

  it('saves the completed exercises in localStorage under the same key', () => {
    const component = createComponent();
    component.selectDay('saturday');
    const first = component.selectedExercises[0];

    component.toggleExercise(first);

    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    expect(saved.saturday[first.name]).toBe(true);
  });

  it('restores the saved progress in a new component', () => {
    const first = createComponent();
    first.selectDay('saturday');
    const name = first.selectedExercises[1].name;
    first.toggleExercise(first.selectedExercises[1]);

    const second = createComponent();
    second.selectDay('saturday');

    const restored = second.selectedExercises.find((exercise) => exercise.name === name);
    expect(restored?.completed).toBe(true);
    expect(second.completedCount).toBe(1);
  });

  it('can un-mark an exercise', () => {
    const component = createComponent();
    component.selectDay('saturday');
    const exercise = component.selectedExercises[0];

    component.toggleExercise(exercise);
    component.toggleExercise(exercise);

    expect(component.completedCount).toBe(0);
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    expect(saved.saturday[exercise.name]).toBe(false);
  });

  it('keeps each day separate', () => {
    const component = createComponent();
    component.selectDay('saturday');
    component.toggleExercise(component.selectedExercises[0]);

    component.selectDay('sunday');

    expect(component.completedCount).toBe(0);
  });

  it('survives broken saved data', () => {
    localStorage.setItem(storageKey, '{broken');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const component = createComponent();

    component.selectDay('saturday');

    expect(component.completedCount).toBe(0);
    consoleError.mockRestore();
  });
});
