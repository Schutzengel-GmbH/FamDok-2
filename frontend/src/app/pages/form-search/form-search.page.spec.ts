import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import Keycloak from 'keycloak-js';

import { FormSearchPage, RESULT_PAGE_SIZE } from './form-search.page';
import { mockKeycloak } from 'src/app/testing/keycloak-mock';
import { buildUser } from 'src/app/testing/fixtures';
import { environment } from 'src/environments/environment';
import { Role } from '../../../../../shared/generated/prisma/enums';

describe('FormSearchPage', () => {
  let httpMock: HttpTestingController;
  let harness: RouterTestingHarness;
  let page: FormSearchPage;

  const textQ = { id: 'q-text', type: 'Text', text: 'Anlass', order: 0, selectOptions: [] };
  const selectQ = {
    id: 'q-select',
    type: 'Select',
    text: 'Bedarf',
    order: 1,
    selectOptions: [
      { id: 0, text: 'Wohnen' },
      { id: 1, text: 'Finanzen' },
    ],
  };
  const caseForm = { id: 'f-1', name: 'Aufnahme', questions: [textQ, selectQ] };

  function kase(id: string, family: any, responsibleIds = ['me']): any {
    return { id, family, responsibleUsers: responsibleIds.map((rid) => ({ id: rid })) };
  }

  function response(id: string, c: any, text = 'Kita'): any {
    return {
      id,
      caseId: c.id,
      caseFormId: 'f-1',
      caseForm,
      case: c,
      answers: [
        { questionId: 'q-text', question: textQ, answerText: text, answerSelectId: [] },
      ],
    };
  }

  async function setup(url: string, role: Role = Role.User) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'form-search/case/:formId', component: FormSearchPage, data: { kind: 'case' } },
          { path: 'form-search/general/:formId', component: FormSearchPage, data: { kind: 'general' } },
          {
            path: 'form-search/contact-documentation',
            component: FormSearchPage,
            data: { kind: 'contact' },
          },
        ]),
        { provide: Keycloak, useValue: mockKeycloak() },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    page = await harness.navigateByUrl(url, FormSearchPage);
    httpMock.expectOne(`${environment.apiUrl}/me`).flush(buildUser({ id: 'me', role }));
  }

  function whereOf(req: TestRequest): any {
    const q = req.request.url.split('?q=')[1];
    return q ? JSON.parse(decodeURIComponent(q)).where : undefined;
  }

  function text(): string {
    return (harness.routeNativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  }

  function submit() {
    harness.routeDebugElement!.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  afterEach(() => httpMock.verify());

  describe('case form', () => {
    async function setupCase(role: Role = Role.User) {
      await setup('/form-search/case/f-1', role);
      httpMock.expectOne(`${environment.apiUrl}/case-form-definition/i/f-1`).flush(caseForm);
      harness.detectChanges();
    }

    it('offers the case filters and the questions of the form', async () => {
      await setupCase();
      expect(text()).toContain('Aufnahme');
      const groups = (page as any).addableGroups();
      expect(groups.map((g: any) => g.label)).toEqual(['Fall', 'Fragen']);
      expect(groups[0].defs.map((d: any) => d.label)).toEqual([
        'Familienname',
        'Adresse',
        'Fallbeginn',
        'Fallabschluss',
      ]);
      expect(groups[1].defs.map((d: any) => d.label)).toEqual(['Anlass', 'Bedarf']);
    });

    it('offers no family filters to anonymized roles', async () => {
      await setupCase(Role.Controller);
      const caseDefs = (page as any).addableGroups()[0].defs.map((d: any) => d.label);
      expect(caseDefs).toEqual(['Fallbeginn', 'Fallabschluss']);
    });

    it('adds each filter once and removes it again', async () => {
      await setupCase();
      page.addFilter('question:q-select');
      page.addFilter('question:q-select');
      expect(page.filters().length).toBe(1);
      expect((page as any).addableGroups()[1].defs.map((d: any) => d.label)).toEqual(['Anlass']);

      page.removeFilter('question:q-select');
      expect(page.filters()).toEqual([]);
    });

    it('searches only open cases until a Fallabschluss filter is added', async () => {
      await setupCase();
      submit();
      let req = httpMock.expectOne((r) => r.url.includes('/case-form-response'));
      expect(whereOf(req)).toEqual({ caseFormId: 'f-1', case: { closedAt: null } });
      req.flush([]);

      page.addFilter('case:closedAt');
      submit();
      req = httpMock.expectOne((r) => r.url.includes('/case-form-response'));
      expect(whereOf(req)).toEqual({ caseFormId: 'f-1', case: {} });
      req.flush([]);
    });

    it('sends the question filters and shows the results as cards', async () => {
      await setupCase();
      page.addFilter('question:q-text');
      page.setValue('question:q-text', 'kita');
      page.addFilter('question:q-select');
      harness.detectChanges();
      submit();

      const req = httpMock.expectOne((r) => r.url.includes('/case-form-response'));
      expect(whereOf(req).AND).toEqual([
        { answers: { some: { questionId: 'q-text', answerText: { contains: 'kita', mode: 'insensitive' } } } },
      ]);
      req.flush([
        response('r-2', kase('c-2', { name: 'Schmidt' }, ['other'])),
        response('r-1', kase('c-1', { name: 'Albers' })),
      ]);
      harness.detectChanges();

      expect(page.resultCount()).toBe(2);
      expect(page.caseResults().map((h) => h.response.id)).toEqual(['r-1', 'r-2']);
      expect(page.caseResults()[0].answers[0].parts[0][0]).toEqual({ text: 'Kita', match: true });
      const cards = harness.routeNativeElement!.querySelectorAll('app-case-form-response-brief');
      expect(cards.length).toBe(2);
      expect(page.canEditCase(page.caseResults()[1].response.case)).toBeFalse();
      expect(text()).toContain('2 Treffer');
    });

    it('filters the address in the browser', async () => {
      await setupCase();
      page.addFilter('case:address');
      page.setValue('case:address', 'berlin');
      submit();
      httpMock.expectOne((r) => r.url.includes('/case-form-response')).flush([
        response('r-1', kase('c-1', { name: 'A', adress: { street: 'Weg', number: '1', plz: '10115', city: 'Berlin' } })),
        response('r-2', kase('c-2', { name: 'B', adress: { street: 'Weg', number: '1', plz: '20095', city: 'Hamburg' } })),
      ]);
      expect(page.caseResults().map((h) => h.response.id)).toEqual(['r-1']);
    });

    it('shows the results page by page', async () => {
      await setupCase();
      submit();
      const many = Array.from({ length: RESULT_PAGE_SIZE + 5 }, (_, i) =>
        response(`r-${i}`, kase(`c-${i}`, { name: `F${i}` })),
      );
      httpMock.expectOne((r) => r.url.includes('/case-form-response')).flush(many);
      harness.detectChanges();

      expect(harness.routeNativeElement!.querySelectorAll('app-case-form-response-brief').length).toBe(
        RESULT_PAGE_SIZE,
      );
      expect(text()).toContain('Weitere anzeigen (5 übrig)');

      page.showMore();
      harness.detectChanges();
      expect(harness.routeNativeElement!.querySelectorAll('app-case-form-response-brief').length).toBe(
        RESULT_PAGE_SIZE + 5,
      );
    });

    it('says so when nothing was found or loading failed', async () => {
      await setupCase();
      submit();
      httpMock.expectOne((r) => r.url.includes('/case-form-response')).flush([]);
      harness.detectChanges();
      expect(text()).toContain('Keine Einträge gefunden');

      submit();
      httpMock
        .expectOne((r) => r.url.includes('/case-form-response'))
        .flush('boom', { status: 500, statusText: 'Server Error' });
      harness.detectChanges();
      expect(page.searchFailed()).toBeTrue();
      expect(text()).toContain('konnten nicht geladen werden');
    });
  });

  describe('general form', () => {
    it('has no case filters and searches the general responses', async () => {
      await setup('/form-search/general/g-1');
      httpMock
        .expectOne(`${environment.apiUrl}/general-form/definitions/i/g-1`)
        .flush({ id: 'g-1', name: 'Zufriedenheit', questions: [textQ] });
      harness.detectChanges();

      expect((page as any).addableGroups().map((g: any) => g.label)).toEqual(['Fragen']);
      expect(text()).not.toContain('Abgeschlossene Fälle');

      submit();
      const req = httpMock.expectOne((r) => r.url.includes('/general-form/responses'));
      expect(whereOf(req)).toEqual({ generalFormId: 'g-1' });
      req.flush([
        {
          id: 'gr-1',
          generalFormId: 'g-1',
          createdBy: { id: 'me', firstName: 'Kim', lastName: 'Test' },
          answers: [{ questionId: 'q-text', question: textQ, answerText: 'Gut', answerSelectId: [] }],
        },
      ]);
      harness.detectChanges();

      expect(page.generalResults().length).toBe(1);
      expect(page.canEditGeneral(page.generalResults()[0].response)).toBeTrue();
      expect(text()).toContain('Zufriedenheit');
      expect(text()).toContain('Erstellt von Kim Test');
    });
  });

  describe('contact documentation', () => {
    function doc(id: string, date: string): any {
      return {
        id,
        caseId: 'c-1',
        case: kase('c-1', { name: 'Müller' }),
        date: new Date(date),
        beratungsThemenEltern: [],
        beratungsThemenKinder: [],
        beratungsThemenAllgemein: [],
        zusammenfassung: 'Termin',
        dokumentation: null,
      };
    }

    it('searches the own documentation for users, newest first', async () => {
      await setup('/form-search/contact-documentation');
      harness.detectChanges();
      expect(text()).toContain('Fallkontaktdokumentation');

      page.addFilter('contact:artDerBetreuung');
      page.setValue('contact:artDerBetreuung', 1);
      submit();
      const req = httpMock.expectOne((r) => r.url.includes('/case/documentation/my'));
      expect(whereOf(req)).toEqual({ case: { closedAt: null }, artDerBetreuung: { equals: 1 } });
      req.flush([doc('d-old', '2026-01-01'), doc('d-new', '2026-06-01')]);
      harness.detectChanges();

      expect(page.contactResults().map((r) => r.doc.id)).toEqual(['d-new', 'd-old']);
      expect(harness.routeNativeElement!.querySelectorAll('app-contact-brief').length).toBe(2);
    });

    it('searches all visible documentation for coordinators', async () => {
      await setup('/form-search/contact-documentation', Role.OrgCoordinator);
      submit();
      httpMock.expectOne((r) => r.url.includes('/case/documentation/all')).flush([]);
      expect(page.searched()).toBeTrue();
    });
  });
});
