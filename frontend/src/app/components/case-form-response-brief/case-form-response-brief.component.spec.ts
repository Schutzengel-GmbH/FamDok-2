import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';

import { CaseFormResponseBrief } from './case-form-response-brief.component';
import { CaseFormResponseSearchHit } from 'src/app/util/caseFormSearch';

describe('CaseFormResponseBrief', () => {
  let fixture: ComponentFixture<CaseFormResponseBrief>;

  const response = {
    id: 'r-1',
    caseId: 'c-1',
    caseFormId: 'f-1',
    caseForm: { id: 'f-1', name: 'Aufnahme' },
    case: { id: 'c-1', family: { name: 'Müller' } },
    child: { name: 'Lina', lastName: 'Müller' },
    caregiver: null,
    answers: [],
  } as any;

  function hit(overrides: Record<string, unknown> = {}): CaseFormResponseSearchHit {
    return {
      response: { ...response, ...overrides },
      answers: [
        {
          questionId: 'q-1',
          label: 'Anlass',
          isSelect: false,
          parts: [[{ text: 'Geburt', match: true }, { text: ' des Kindes', match: false }]],
        },
        {
          questionId: 'q-2',
          label: 'Bedarf',
          isSelect: true,
          parts: [
            [{ text: 'Geburt', match: true }, { text: 'svorbereitung', match: false }],
            [{ text: 'Finanzen', match: false }],
          ],
        },
      ],
    };
  }

  function setup(h: any = hit(), readOnly = false, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      imports: [CaseFormResponseBrief],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(CaseFormResponseBrief);
    fixture.componentRef.setInput('hit', h);
    fixture.componentRef.setInput('readOnly', readOnly);
    for (const [name, value] of Object.entries(inputs))
      fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  }

  it('shows form, family and person in the head', () => {
    setup();
    expect(text()).toContain('Aufnahme');
    expect(text()).toContain('Familie Müller');
    expect(text()).toContain('Lina Müller');
  });

  it('shows one line per matching answer, select options comma-separated', () => {
    setup();
    const rows = fixture.debugElement.queryAll(By.css('li.search-result'));
    expect(rows.length).toBe(2);
    expect(rows[0].nativeElement.textContent).toContain('Anlass:');
    const selectRow = rows[1].nativeElement.textContent.replace(/\s+/g, ' ');
    expect(selectRow).toContain('Bedarf:');
    expect(selectRow).toContain('Geburtsvorbereitung, Finanzen');
    expect(fixture.debugElement.queryAll(By.css('mark.search-hit')).length).toBe(2);
  });

  it('links to the response editor, or read-only view', () => {
    setup();
    let link = fixture.debugElement.query(By.css('a.btn')).nativeElement as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/responses/f-1?id=r-1');

    TestBed.resetTestingModule();
    setup(hit(), true);
    link = fixture.debugElement.query(By.css('a.btn')).nativeElement as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/responses/f-1?id=r-1&readonly=true');
  });

  it('has no edit link when the form definition was deleted', () => {
    setup(hit({ caseFormId: null, caseForm: null }));
    expect(fixture.debugElement.query(By.css('a.btn'))).toBeNull();
    expect(text()).toContain('(Formular gelöscht)');
  });

  it('shows the case by its identifier, without family link, for anonymized roles', () => {
    setup(
      hit({ case: { id: 'c-1', city: 'Berlin', startedAt: '2026-03-04T00:00:00.000Z' } }),
      true,
      { anon: true },
    );
    expect(text()).toContain('Fall BER');
    expect(fixture.debugElement.query(By.css('a.family-link'))).toBeNull();
  });

  it('shows general form responses with their creator and links to them', () => {
    setup(
      {
        response: {
          id: 'gr-1',
          generalFormId: 'g-1',
          createdBy: { id: 'u-1', firstName: 'Kim', lastName: 'Test' },
          answers: [],
        },
        answers: [],
      },
      false,
      { formName: 'Zufriedenheit' },
    );
    expect(text()).toContain('Zufriedenheit');
    expect(text()).toContain('Erstellt von Kim Test');
    expect(fixture.debugElement.query(By.css('a.family-link'))).toBeNull();
    const link = fixture.debugElement.query(By.css('a.btn')).nativeElement as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/general-responses/gr-1?definitionId=g-1');
  });
});
