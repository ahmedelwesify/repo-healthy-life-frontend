import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { MedicationsCard } from './medications-card';
import { MedicationsService, ServerMedication } from '../../services/medications.service';

describe('MedicationsCard taken doses', () => {
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

  let list: ServerMedication[] | null;
  let removedDoses: string[] = [];

  function createCard(): MedicationsCard {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MedicationsCard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: MedicationsService,
          useValue: {
            list: async () => list,
            logDose: async () => null,
            removeDose: async (id: number, doseId: number) => {
              removedDoses.push(`${id}:${doseId}`);
              return true;
            },
          },
        },
      ],
    });
    return TestBed.createComponent(MedicationsCard).componentInstance;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    removedDoses = [];
    list = [{
      id: 7,
      name: 'Metformin',
      dose: '500 mg',
      times: ['09:00', '21:00'],
      note: '',
      remind: false,
      takenDoses: [
        { id: 1, medicationId: 7, date: today_iso(), time: '09:00' },
        { id: 2, medicationId: 7, date: yesterday_iso(), time: '21:00' },
      ],
    }];
  });

  function today_iso(): string {
    return key;
  }

  function yesterday_iso(): string {
    return yesterdayKey;
  }

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('marks the dose the account recorded today as taken', async () => {
    const card = createCard();
    await card.loadAll();

    expect(card.meds.length).toBe(1);
    expect(card.isTaken(card.meds[0], '09:00')).toBe(true);
  });

  it('does not carry yesterday\'s dose into today', async () => {
    const card = createCard();
    await card.loadAll();

    expect(card.isTaken(card.meds[0], '21:00')).toBe(false);
  });

  it('takes the dose back off the account when the taken dose is tapped again', async () => {
    const card = createCard();
    await card.loadAll();

    await card.markTaken(card.meds[0], '09:00');

    expect(removedDoses).toEqual(['7:1']);
    expect(card.isTaken(card.meds[0], '09:00')).toBe(false);
  });

  it('says the dose is un-marked for a screen reader once it is taken', async () => {
    const card = createCard();
    await card.loadAll();

    expect(card.doseLabel(card.meds[0], '09:00')).toContain('Un-mark');
    expect(card.doseLabel(card.meds[0], '21:00')).toContain('Taken');
  });

  it('shows nothing as taken when the account has no doses', async () => {
    list = [{ id: 7, name: 'Metformin', dose: '500 mg', times: ['09:00'], note: '', remind: false, takenDoses: [] }];
    const card = createCard();
    await card.loadAll();

    expect(card.isTaken(card.meds[0], '09:00')).toBe(false);
  });
});
