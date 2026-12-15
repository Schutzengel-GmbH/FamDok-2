import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { FullCaseForm, FullGeneralForm } from '../../../../../shared/types';
import { GeneralFormService } from 'src/app/services/general-form.service';
import { map, zip } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { CaseFormService } from 'src/app/services/case-form.service';
import { MeService } from 'src/app/services/me.service';
import { Role } from '../../../../../shared/generated/prisma/enums';
import { EntrySearchComponent } from 'src/app/components/entry-search/entry-search.component';

type FormType = 'caseForm' | 'generalForm';

export type DataViewNavItem = {
  navId: string;
  name: string;
  type: FormType;
};

@Component({
  templateUrl: './data-view.page.html',
  styleUrl: './data-view.page.scss',
  standalone: true,
  imports: [FormsModule, EntrySearchComponent],
})
export class DataViewPage {
  private caseFormService = inject(CaseFormService);
  private generalFormsService = inject(GeneralFormService);
  private router = inject(Router);
  private meService = inject(MeService);

  /** Roles that fill in forms themselves, and so get the search over their own entries. */
  private static readonly ENTRY_ROLES: Role[] = [
    Role.User,
    Role.Admin,
    Role.OrgCoordinator,
    Role.SubOrgCoordinator,
  ];

  readonly showEntrySearch = toSignal(
    this.meService
      .getMe()
      .pipe(map((me) => DataViewPage.ENTRY_ROLES.includes(me.role))),
    { initialValue: false },
  );

  /**
   * Controller and OrgController only get anonymized data, for which the preview cards of the
   * search have little to show - for them a card opens the table; the search stays reachable
   * from the card's extra button.
   */
  readonly tableIsDefault = toSignal(
    this.meService
      .getMe()
      .pipe(
        map((me) => me.role === Role.Controller || me.role === Role.OrgController),
      ),
    { initialValue: false },
  );

  readonly caseForms = signal<FullCaseForm[]>([]);
  readonly generalForms = signal<FullGeneralForm[]>([]);
  readonly filter = signal<string>('');

  private readonly staticForms: DataViewNavItem[] = [
    {
      name: 'Fallkontaktdokumentation',
      navId: 'CONTACT_DOCUMENTATION',
      type: 'caseForm',
    },
  ];

  readonly filteredForms = computed<DataViewNavItem[]>(() => {
    const term = this.normalize(this.filter());

    const dynamicCaseForms = this.caseForms().map((form) => ({
      navId: form.id,
      name: form.name,
      type: 'caseForm' as FormType,
    }));

    const dynamicGeneralForms = this.generalForms().map((form) => ({
      navId: form.id,
      name: form.name,
      type: 'generalForm' as FormType,
    }));

    const allForms = [
      ...dynamicGeneralForms,
      ...dynamicCaseForms,
      ...this.staticForms,
    ];

    if (!term) {
      return allForms.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }

    return allForms
      .filter((form) => this.normalize(form.name).includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  });

  constructor() {
    // The backend already restricts which forms a given role may see (org scope,
    // containsPersonalData for Controller/OrgController) - no need to duplicate that here.
    zip(
      this.generalFormsService.getDefinitions(),
      this.caseFormService.getCaseForms(),
    ).subscribe(([generalForms, caseForms]) => {
      this.caseForms.set(caseForms);
      this.generalForms.set(generalForms);
    });
  }

  clearFilter(): void {
    this.filter.set('');
  }

  /** What clicking a card does: the search, or the table for anonymized roles. */
  openDefault(form: DataViewNavItem): void {
    if (this.tableIsDefault()) this.openTable(form);
    else this.openSearch(form);
  }

  /** Opens the filter search over the entries of `form`. */
  openSearch(form: DataViewNavItem): void {
    if (form.navId === 'CONTACT_DOCUMENTATION') {
      this.router.navigate(['form-search', 'contact-documentation']);
      return;
    }
    this.router.navigate([
      'form-search',
      form.type === 'caseForm' ? 'case' : 'general',
      form.navId,
    ]);
  }

  /** Opens the table with all answers to `form`. */
  openTable(form: DataViewNavItem): void {
    if (form.navId === 'CONTACT_DOCUMENTATION') {
      this.router.navigate(['contact-documentation-table']);
      return;
    }
    this.router.navigate([
      form.type === 'caseForm' ? 'all-caseform-data' : 'all-form-data',
      form.navId,
    ]);
  }

  private normalize(value: string): string {
    return (value ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
