import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { MedicineGuideCard } from './medicine-guide-card';
import { MedicineGuide, MedicineNeed, MedicineOption } from '../../services/ai.service';
import { environment } from '../../../environments/environment';

describe('MedicineGuideCard', () => {
  let fixture: ComponentFixture<MedicineGuideCard>;
  let card: MedicineGuideCard;
  let httpMock: HttpTestingController;

  const aiBase = environment.aiBase.replace(/\/+$/, '');

  const option = (n: number): MedicineOption => ({
    generic_en: `Option ${n}`,
    generic_ar: `خيار ${n}`,
    brands: [],
    form_en: 'Tablet',
    form_ar: 'أقراص',
    uses_en: 'Used for a cold.',
    uses_ar: 'للبرد.',
    cautions_en: 'Ask the pharmacist.',
    cautions_ar: 'اسأل الصيدلي.',
    otc: true,
  });

  const need = (count: number): MedicineNeed => ({
    id: 'cold',
    title_en: 'Cold',
    title_ar: 'البرد',
    options: Array.from({ length: count }, (_, i) => option(i + 1)),
    doctor_if_en: ['fever for 3 days'],
    doctor_if_ar: ['حرارة ٣ أيام'],
    note_en: '',
    note_ar: '',
  });

  const guide = (overrides: Partial<MedicineGuide> = {}): MedicineGuide =>
    ({
      status: 'ok',
      query: 'cold',
      needs: [need(8)],
      safety_ar: '',
      safety_en: '',
      pharmacist_note_ar: '',
      pharmacist_note_en: '',
      disclaimer_ar: '',
      disclaimer_en: '',
      not_prescriptive: true,
      ...overrides,
    }) as MedicineGuide;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MedicineGuideCard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MedicineGuideCard);
    card = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('keeps the chips short so the card does not turn into a wall', () => {
    expect(card.chips.length).toBeLessThanOrEqual(8);
  });

  it('shows the first few options and expands to all of them on request', () => {
    const result = need(8);
    expect(card.hasMore(result)).toBe(true);
    expect(card.shownOptions(result).length).toBe(card.visibleOptions);

    card.toggleOptions(result);
    expect(card.isExpanded(result)).toBe(true);
    expect(card.shownOptions(result).length).toBe(8);

    card.toggleOptions(result);
    expect(card.shownOptions(result).length).toBe(card.visibleOptions);
  });

  it('does not offer "show all" when a need has only a few options', () => {
    const result = need(3);
    expect(card.hasMore(result)).toBe(false);
    expect(card.shownOptions(result).length).toBe(3);
  });

  it('loads the grouped topics once, the first time "more topics" opens', () => {
    if (!card.configured) {
      // The placeholder production URL is not a real address: nothing can be requested.
      return;
    }
    card.toggleTopics();
    const request = httpMock.expectOne(`${aiBase}/v1/medicines/needs`);
    request.flush({
      needs: [
        { id: 'cold', title_en: 'Cold', title_ar: 'البرد', category: 'respiratory' },
        { id: 'acne', title_en: 'Acne', title_ar: 'حب الشباب', category: 'skin' },
        { id: 'orphan', title_en: 'Orphan', title_ar: 'يتيم', category: 'none' },
      ],
      categories: [
        { id: 'respiratory', title_en: 'Cold', title_ar: 'برد' },
        { id: 'skin', title_en: 'Skin', title_ar: 'جلد' },
        { id: 'empty', title_en: 'Empty', title_ar: 'فاضي' },
      ],
    });

    expect(card.topicsOpen).toBe(true);
    expect(card.groups.map((group) => group.id)).toEqual(['respiratory', 'skin']);

    card.toggleTopics();
    card.toggleTopics();
    httpMock.expectNone(`${aiBase}/v1/medicines/needs`);
  });

  /** A fresh card showing this result: the view is checked once, after the state is set. */
  function render(result: MedicineGuide): HTMLElement {
    const next = TestBed.createComponent(MedicineGuideCard);
    next.componentInstance.result = result;
    next.detectChanges();
    return next.nativeElement as HTMLElement;
  }

  it('shows the closest-match note when the service says the match was approximate', () => {
    const view = render(guide({ match: 'closest', match_note_ar: 'أقرب المواضيع', match_note_en: 'Closest topics' }));
    expect(view.querySelector('.closest-note')).not.toBeNull();
    expect(view.querySelectorAll('.option').length).toBe(card.visibleOptions);
  });

  it('shows no closest-match note for an exact match', () => {
    expect(render(guide({ match: 'exact' })).querySelector('.closest-note')).toBeNull();
  });

  it('shows the grouped topics when nothing matched, so there is always something to tap', () => {
    const view = render(
      guide({
        status: 'no_match',
        needs: [],
        message_ar: 'مش لاقي',
        message_en: 'No match',
        groups: [
          { id: 'skin', title_en: 'Skin', title_ar: 'جلد', needs: [{ id: 'acne', title_en: 'Acne', title_ar: 'حب الشباب' }] },
        ],
      })
    );
    expect(view.querySelectorAll('.topic-group').length).toBe(1);
    expect(view.querySelectorAll('.topic-group .chip-button').length).toBe(1);
  });
});
