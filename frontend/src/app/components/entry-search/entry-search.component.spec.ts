import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import Keycloak from 'keycloak-js';

import { EntrySearchComponent } from './entry-search.component';
import { mockKeycloak } from 'src/app/testing/keycloak-mock';
import { buildUser } from 'src/app/testing/fixtures';
import { environment } from 'src/environments/environment';
import { Role } from '../../../../../shared/generated/prisma/enums';

describe('EntrySearchComponent', () => {
  let component: EntrySearchComponent;
  let fixture: ComponentFixture<EntrySearchComponent>;
  let httpMock: HttpTestingController;

  const me = buildUser({ id: 'me', role: Role.User });
  const ownCase = { id: 'c-1', responsibleUsers: [{ id: 'me' }], family: { name: 'Müller' } };
  const otherCase = { id: 'c-2', responsibleUsers: [{ id: 'other' }], family: { name: 'Schmidt' } };

  const textQuestion = {
    id: 'q-1',
    type: 'Text',
    text: 'Anlass',
    order: 0,
    selectOptions: [],
  };

  function response(id: string, text: string, c: any = ownCase): any {
    return {
      id,
      caseId: c.id,
      caseFormId: 'f-1',
      caseForm: { id: 'f-1', name: 'Aufnahme' },
      case: c,
      child: null,
      caregiver: null,
      answers: [
        {
          id: `a-${id}`,
          questionId: 'q-1',
          question: textQuestion,
          answerText: text,
          answerSelectId: [],
        },
      ],
    };
  }

  function doc(id: string, zusammenfassung: string, c: any = ownCase): any {
    return {
      id,
      caseId: c.id,
      case: c,
      date: new Date('2026-01-15'),
      beratungsThemenEltern: [],
      beratungsThemenKinder: [],
      beratungsThemenAllgemein: [],
      zusammenfassung,
      dokumentation: null,
    };
  }

  function setup() {
    TestBed.configureTestingModule({
      imports: [EntrySearchComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Keycloak, useValue: mockKeycloak() },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EntrySearchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(`${environment.apiUrl}/me`).flush(me);
  }

  function type(term: string) {
    const input = fixture.debugElement.query(By.css('input[type=search]'))
      .nativeElement as HTMLInputElement;
    input.value = term;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function submit() {
    fixture.debugElement
      .query(By.css('form'))
      .triggerEventHandler('submit', new Event('submit'));
    fixture.detectChanges();
  }

  function flushEntries(responses: any[], docs: any[]) {
    const responseReq = httpMock.expectOne((r) =>
      r.url.includes('/case-form-response'),
    );
    expect(decodeURIComponent(responseReq.request.url)).toContain('"userId":"me"');
    responseReq.flush(responses);
    httpMock.expectOne((r) => r.url.includes('/case/documentation/my')).flush(docs);
    fixture.detectChanges();
  }

  afterEach(() => httpMock.verify());

  it('only searches from the minimum keyword length on', () => {
    setup();
    type('kit');
    expect(component.canSearch()).toBeFalse();
    const button = fixture.debugElement.query(By.css('button[type=submit]'))
      .nativeElement as HTMLButtonElement;
    expect(button.disabled).toBeTrue();

    submit();
    httpMock.expectNone((r) => r.url.includes('/case-form-response'));
  });

  it('searches the own form responses and contact documentations', () => {
    setup();
    type('Kita');
    submit();
    expect(component.searching()).toBeTrue();

    flushEntries(
      [response('r-1', 'Kitaplatz gesucht'), response('r-2', 'Geburt')],
      [doc('d-1', 'Gespräch mit der Kita'), doc('d-2', 'Telefonat')],
    );

    expect(component.searching()).toBeFalse();
    expect(component.searchedTerm()).toBe('Kita');
    expect(component.caseFormHits().map((h) => h.response.id)).toEqual(['r-1']);
    expect(component.contactHits().map((h) => h.doc.id)).toEqual(['d-1']);
    expect(fixture.debugElement.queryAll(By.css('app-case-form-response-brief')).length).toBe(1);
    expect(fixture.debugElement.queryAll(By.css('app-contact-brief')).length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('2 Treffer für „Kita“');
  });

  it('loads the entries only once while the page is open', () => {
    setup();
    type('Kita');
    submit();
    flushEntries([response('r-1', 'Kitaplatz')], []);

    type('Kitaplatz');
    submit();
    httpMock.expectNone((r) => r.url.includes('/case-form-response'));
    expect(component.searchedTerm()).toBe('Kitaplatz');
    expect(component.caseFormHits().length).toBe(1);
  });

  it('says so when nothing matches', () => {
    setup();
    type('Jugendamt');
    submit();
    flushEntries([response('r-1', 'Kita')], [doc('d-1', 'Kita')]);

    expect(component.hitCount()).toBe(0);
    expect(fixture.nativeElement.textContent).toContain(
      'Keine Eingaben mit „Jugendamt“ gefunden.',
    );
  });

  it('opens entries of cases the user is no longer responsible for read-only', () => {
    setup();
    expect(component.canEdit(ownCase as any)).toBeTrue();
    expect(component.canEdit(otherCase as any)).toBeFalse();
  });

  it('reports a failed load and retries on the next search', () => {
    setup();
    type('Kita');
    submit();
    httpMock
      .expectOne((r) => r.url.includes('/case-form-response'))
      .flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.match((r) => r.url.includes('/case/documentation/my'));
    fixture.detectChanges();

    expect(component.searchFailed()).toBeTrue();
    expect(component.searchedTerm()).toBeNull();

    submit();
    flushEntries([response('r-1', 'Kita')], []);
    expect(component.searchFailed()).toBeFalse();
    expect(component.caseFormHits().length).toBe(1);
  });

  it('clear empties the field and drops the results', () => {
    setup();
    type('Kita');
    submit();
    flushEntries([response('r-1', 'Kita')], []);

    component.clear();
    fixture.detectChanges();

    expect(component.searchInput()).toBe('');
    expect(component.searchedTerm()).toBeNull();
    expect(component.caseFormHits()).toEqual([]);
    expect(fixture.debugElement.query(By.css('app-case-form-response-brief'))).toBeNull();
  });
});
