import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import Keycloak from 'keycloak-js';

import { DataViewPage } from './data-view.page';
import { mockKeycloak } from 'src/app/testing/keycloak-mock';
import { buildUser } from 'src/app/testing/fixtures';
import { environment } from 'src/environments/environment';
import { Role } from '../../../../../shared/generated/prisma/enums';

describe('DataViewPage', () => {
  let component: DataViewPage;
  let fixture: ComponentFixture<DataViewPage>;
  let httpMock: HttpTestingController;
  let router: Router;

  const generalForms = [{ id: 'g1', name: 'Zufriedenheit' }];
  const caseForms = [{ id: 'c1', name: 'Aufnahme' }];

  function setup(role: Role = Role.User) {
    TestBed.configureTestingModule({
      imports: [DataViewPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Keycloak, useValue: mockKeycloak() },
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(DataViewPage);
    component = fixture.componentInstance;

    httpMock
      .expectOne((r) => r.url.includes('/general-form/definitions'))
      .flush(generalForms);
    httpMock
      .expectOne((r) => r.url.includes('/case-form-definition'))
      .flush(caseForms);
    httpMock.expectOne(`${environment.apiUrl}/me`).flush(buildUser({ role }));
  }

  afterEach(() => httpMock.verify());

  it('loads general and case forms and combines them with the static contact-documentation entry', () => {
    setup();

    const names = component.filteredForms().map((f) => f.name);
    expect(names).toEqual([
      'Aufnahme',
      'Fallkontaktdokumentation',
      'Zufriedenheit',
    ]);
  });

  it('filters forms case- and accent-insensitively by name', () => {
    setup();

    component.filter.set('zufriedenheit');

    expect(component.filteredForms().map((f) => f.name)).toEqual([
      'Zufriedenheit',
    ]);
  });

  it('clearFilter resets the filter to an empty string', () => {
    setup();
    component.filter.set('aufnahme');

    component.clearFilter();

    expect(component.filter()).toBe('');
  });

  describe('entry search', () => {
    for (const role of [
      Role.User,
      Role.Admin,
      Role.OrgCoordinator,
      Role.SubOrgCoordinator,
    ]) {
      it(`is shown above the form list for ${role}`, () => {
        setup(role);
        fixture.detectChanges();

        expect(component.showEntrySearch()).toBeTrue();
        expect(fixture.nativeElement.querySelector('app-entry-search')).not.toBeNull();
      });
    }

    for (const role of [Role.Controller, Role.OrgController]) {
      it(`is hidden for ${role}, who enters no data`, () => {
        setup(role);
        fixture.detectChanges();

        expect(component.showEntrySearch()).toBeFalse();
        expect(fixture.nativeElement.querySelector('app-entry-search')).toBeNull();
        expect(fixture.nativeElement.querySelector('.data-card')).not.toBeNull();
      });
    }
  });

  describe('navigation', () => {
    const contact = { navId: 'CONTACT_DOCUMENTATION', name: 'Fallkontaktdokumentation', type: 'caseForm' as const };
    const caseForm = { navId: 'c1', name: 'Aufnahme', type: 'caseForm' as const };
    const generalForm = { navId: 'g1', name: 'Zufriedenheit', type: 'generalForm' as const };

    it('opens the search for case forms, general forms and the contact documentation', () => {
      setup();
      spyOn(router, 'navigate');

      component.openSearch(caseForm);
      component.openSearch(generalForm);
      component.openSearch(contact);

      expect(router.navigate).toHaveBeenCalledWith(['form-search', 'case', 'c1']);
      expect(router.navigate).toHaveBeenCalledWith(['form-search', 'general', 'g1']);
      expect(router.navigate).toHaveBeenCalledWith(['form-search', 'contact-documentation']);
    });

    it('opens the table views', () => {
      setup();
      spyOn(router, 'navigate');

      component.openTable(caseForm);
      component.openTable(generalForm);
      component.openTable(contact);

      expect(router.navigate).toHaveBeenCalledWith(['all-caseform-data', 'c1']);
      expect(router.navigate).toHaveBeenCalledWith(['all-form-data', 'g1']);
      expect(router.navigate).toHaveBeenCalledWith(['contact-documentation-table']);
    });

    it('opens the search when the card is clicked and the table from its extra button', () => {
      setup();
      fixture.detectChanges();
      spyOn(router, 'navigate');

      const card = (fixture.nativeElement as HTMLElement).querySelectorAll('.form-card')[0];
      (card.querySelector('.form-card__main') as HTMLButtonElement).click();
      expect(router.navigate).toHaveBeenCalledWith(['form-search', 'case', 'c1']);

      const [, table] = Array.from(card.querySelectorAll<HTMLButtonElement>('.form-card__action'));
      table.click();
      expect(router.navigate).toHaveBeenCalledWith(['all-caseform-data', 'c1']);
    });

    for (const role of [Role.Controller, Role.OrgController]) {
      it(`opens the table when the card is clicked for ${role}`, () => {
        setup(role);
        fixture.detectChanges();
        spyOn(router, 'navigate');

        const card = (fixture.nativeElement as HTMLElement).querySelectorAll('.form-card')[0];
        (card.querySelector('.form-card__main') as HTMLButtonElement).click();
        expect(router.navigate).toHaveBeenCalledWith(['all-caseform-data', 'c1']);

        const [search] = Array.from(card.querySelectorAll<HTMLButtonElement>('.form-card__action'));
        search.click();
        expect(router.navigate).toHaveBeenCalledWith(['form-search', 'case', 'c1']);
      });
    }
  });
});
