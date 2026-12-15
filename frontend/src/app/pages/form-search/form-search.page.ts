import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map, Observable, of, Subscription, switchMap } from 'rxjs';
import {
  FullCase,
  FullCaseForm,
  FullContactDocumentation,
  FullGeneralForm,
  FullGeneralFormResponse,
} from '../../../../../shared/types';
import { Role } from '../../../../../shared/generated/prisma/enums';
import { MeService } from 'src/app/services/me.service';
import { CaseFormService } from 'src/app/services/case-form.service';
import { GeneralFormService } from 'src/app/services/general-form.service';
import { ContactDocumentationService } from 'src/app/services/contact-documentation.service';
import {
  ActiveFilter,
  answerFiltersWhere,
  applyClientFilters,
  buildCaseWhere,
  buildContactWhere,
  caseFilterDefs,
  contactDocFilterHit,
  contactFilterDefs,
  FilterDef,
  FilterValue,
  isComplete,
  questionFilterDefs,
  responseLines,
} from 'src/app/util/formSearch';
import {
  CaseFormResponseSearchHit,
  GeneralFormResponseHit,
} from 'src/app/util/caseFormSearch';
import { ContactDocSearchHit } from 'src/app/util/contactDocSearch';
import { SearchFilterInput } from 'src/app/components/search-filter-input/search-filter-input.component';
import { CaseFormResponseBrief } from 'src/app/components/case-form-response-brief/case-form-response-brief.component';
import { ContactBrief } from 'src/app/components/contact-brief/contact-brief.component';

/** What the page searches: the responses of a case form or general form, or contact docs. */
export type FormSearchKind = 'case' | 'general' | 'contact';

interface ContactResult {
  doc: FullContactDocumentation;
  hit?: ContactDocSearchHit;
}

interface FilterGroup {
  label: string;
  defs: FilterDef[];
}

/** Number of results shown at first and added by "Weitere anzeigen". */
export const RESULT_PAGE_SIZE = 25;

/**
 * Filter search over the entries of one form (or the contact documentation): the user adds case
 * and question filters, searches, and gets the matching entries as preview cards. What the user
 * may see is left to the backend, as in the table view.
 */
@Component({
  standalone: true,
  imports: [RouterLink, SearchFilterInput, CaseFormResponseBrief, ContactBrief],
  templateUrl: './form-search.page.html',
  styleUrl: './form-search.page.scss',
})
export class FormSearchPage {
  private route = inject(ActivatedRoute);
  private meService = inject(MeService);
  private caseFormService = inject(CaseFormService);
  private generalFormService = inject(GeneralFormService);
  private documentationService = inject(ContactDocumentationService);
  private destroyRef = inject(DestroyRef);

  readonly kind: FormSearchKind = this.route.snapshot.data['kind'] ?? 'case';
  private readonly formId = this.route.snapshot.paramMap.get('formId');

  protected me = toSignal(this.meService.getMe());
  /** Controller and OrgController only ever get anonymized cases, without family data. */
  protected anon = computed(() => {
    const role = this.me()?.role;
    return role === Role.Controller || role === Role.OrgController;
  });

  protected form = toSignal<FullCaseForm | FullGeneralForm | undefined>(this.loadForm());

  protected title = computed(() =>
    this.kind === 'contact' ? 'Fallkontaktdokumentation' : (this.form()?.name ?? ''),
  );

  protected kicker = {
    case: 'Familienformular',
    general: 'Allgemeines Formular',
    contact: 'Fallkontakte',
  }[this.kind];

  protected tableLink: string[] =
    this.kind === 'contact'
      ? ['/contact-documentation-table']
      : [this.kind === 'case' ? '/all-caseform-data' : '/all-form-data', this.formId ?? ''];

  /** Whether case filters exist here - not for general forms, which belong to no case. */
  protected hasCaseFilters = this.kind !== 'general';

  protected availableDefs = computed<FilterDef[]>(() => {
    const anon = this.anon();
    switch (this.kind) {
      case 'case':
        return [...caseFilterDefs(anon), ...questionFilterDefs(this.form()?.questions ?? [])];
      case 'general':
        return questionFilterDefs(this.form()?.questions ?? []);
      case 'contact':
        return [...caseFilterDefs(anon), ...contactFilterDefs(anon)];
    }
  });

  filters = signal<ActiveFilter[]>([]);

  /** The filters that can still be added, grouped for the "Filter hinzufügen" menu. */
  protected addableGroups = computed<FilterGroup[]>(() => {
    const added = new Set(this.filters().map((f) => f.def.key));
    const open = this.availableDefs().filter((d) => !added.has(d.key));
    return [
      { label: 'Fall', defs: open.filter((d) => d.group === 'case') },
      { label: 'Fragen', defs: open.filter((d) => d.group !== 'case') },
    ].filter((g) => g.defs.length > 0);
  });

  protected hasClosedAtFilter = computed(() =>
    this.filters().some((f) => f.def.group === 'case' && f.def.field === 'closedAt'),
  );

  searching = signal(false);
  searchFailed = signal(false);
  /** Whether a search was done, so an empty result list means "nothing found". */
  searched = signal(false);

  caseResults = signal<CaseFormResponseSearchHit[]>([]);
  generalResults = signal<GeneralFormResponseHit[]>([]);
  contactResults = signal<ContactResult[]>([]);

  resultCount = computed(
    () =>
      this.caseResults().length + this.generalResults().length + this.contactResults().length,
  );
  visibleCount = signal(RESULT_PAGE_SIZE);
  protected visibleCaseResults = computed(() => this.caseResults().slice(0, this.visibleCount()));
  protected visibleGeneralResults = computed(() =>
    this.generalResults().slice(0, this.visibleCount()),
  );
  protected visibleContactResults = computed(() =>
    this.contactResults().slice(0, this.visibleCount()),
  );

  private searchSubscription?: Subscription;

  addFilter(key: string) {
    const def = this.availableDefs().find((d) => d.key === key);
    if (!def || this.filters().some((f) => f.def.key === key)) return;
    this.filters.update((filters) => [...filters, { def }]);
  }

  /** Adds the filter picked in the "Filter hinzufügen" menu and resets the menu. */
  onAddFilter(event: Event) {
    const select = event.target as HTMLSelectElement;
    if (select.value) this.addFilter(select.value);
    select.value = '';
  }

  removeFilter(key: string) {
    this.filters.update((filters) => filters.filter((f) => f.def.key !== key));
  }

  setValue(key: string, value: FilterValue | undefined) {
    this.filters.update((filters) =>
      filters.map((f) => (f.def.key === key ? { ...f, value } : f)),
    );
  }

  clearFilters() {
    this.filters.set([]);
  }

  isIncomplete(filter: ActiveFilter): boolean {
    return !isComplete(filter);
  }

  search(event?: Event) {
    event?.preventDefault();
    const filters = this.filters();
    this.searchSubscription?.unsubscribe();
    this.searching.set(true);
    this.searchFailed.set(false);

    const done = () => {
      this.visibleCount.set(RESULT_PAGE_SIZE);
      this.searched.set(true);
      this.searching.set(false);
    };
    const failed = () => {
      this.setResults([], [], []);
      this.searchFailed.set(true);
      this.searched.set(false);
      this.searching.set(false);
    };

    let results$: Observable<() => void>;
    switch (this.kind) {
      case 'case':
        results$ = this.caseFormService
          .getCaseFormResponsesForForm(this.formId!, {
            case: buildCaseWhere(filters),
            ...answerFiltersWhere(filters),
          })
          .pipe(
            map((responses) => {
              const hits = applyClientFilters(responses, filters, (r) => r.case)
                .sort((a, b) => familyName(a.case).localeCompare(familyName(b.case), 'de'))
                .map((response) => ({ response, answers: responseLines(response.answers, filters) }));
              return () => this.setResults(hits, [], []);
            }),
          );
        break;
      case 'general':
        results$ = this.generalFormService
          .getResponsesForDefinition(this.formId!, answerFiltersWhere(filters))
          .pipe(
            map((responses) => {
              const hits = responses.map((response) => ({
                response,
                answers: responseLines(response.answers, filters),
              }));
              return () => this.setResults([], hits, []);
            }),
          );
        break;
      case 'contact':
        results$ = this.meService.getMe().pipe(
          switchMap((me) => {
            const where = buildContactWhere(filters);
            // same scope as the contact documentation table
            return me.role === Role.User
              ? this.documentationService.getMyDocumentations(where)
              : this.documentationService.getDocumentations(where);
          }),
          map((docs) => {
            const results = applyClientFilters(docs, filters, (d) => d.case)
              .sort((a, b) => time(b.date) - time(a.date))
              .map((doc) => ({ doc, hit: contactDocFilterHit(doc, filters) }));
            return () => this.setResults([], [], results);
          }),
        );
        break;
    }

    this.searchSubscription = results$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (apply) => {
          apply();
          done();
        },
        error: failed,
      });
  }

  showMore() {
    this.visibleCount.update((n) => n + RESULT_PAGE_SIZE);
  }

  /** Admin, or one of the case's responsible users - as the backend's canEditCase. */
  canEditCase(c: FullCase | null | undefined): boolean {
    const user = this.me();
    if (!user) return false;
    if (user.role === Role.Admin) return true;
    return !!c?.responsibleUsers?.some((ru) => ru.id === user.id);
  }

  /** Admin, or the response's creator - as the backend's canEditGeneralFormResponse. */
  canEditGeneral(response: FullGeneralFormResponse): boolean {
    const user = this.me();
    if (!user) return false;
    if (user.role === Role.Admin) return true;
    return response.createdBy?.id === user.id;
  }

  private setResults(
    caseResults: CaseFormResponseSearchHit[],
    generalResults: GeneralFormResponseHit[],
    contactResults: ContactResult[],
  ) {
    this.caseResults.set(caseResults);
    this.generalResults.set(generalResults);
    this.contactResults.set(contactResults);
  }

  private loadForm(): Observable<FullCaseForm | FullGeneralForm | undefined> {
    switch (this.kind) {
      case 'case':
        return this.caseFormService.getCaseForm(this.formId!);
      case 'general':
        return this.generalFormService.getDefinition(this.formId!);
      case 'contact':
        return of(undefined);
    }
  }
}

function familyName(c: FullCase | null | undefined): string {
  return c?.family?.name ?? '';
}

function time(date: Date | string | null | undefined): number {
  return date ? new Date(date).getTime() : Number.NEGATIVE_INFINITY;
}
