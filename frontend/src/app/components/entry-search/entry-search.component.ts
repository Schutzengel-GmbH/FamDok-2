import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { forkJoin, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import {
  FullCase,
  FullCaseFormResponse,
  FullContactDocumentation,
} from '../../../../../shared/types';
import { Role } from '../../../../../shared/generated/prisma/enums';
import { MeService } from 'src/app/services/me.service';
import { CaseFormService } from 'src/app/services/case-form.service';
import { ContactDocumentationService } from 'src/app/services/contact-documentation.service';
import {
  CaseFormResponseSearchHit,
  searchCaseFormResponses,
} from 'src/app/util/caseFormSearch';
import {
  ContactDocSearchHit,
  MIN_SEARCH_LENGTH,
  searchContactDocumentations,
} from 'src/app/util/contactDocSearch';
import { ContactBrief } from '../contact-brief/contact-brief.component';
import { CaseFormResponseBrief } from '../case-form-response-brief/case-form-response-brief.component';

/** Everything the current user entered that the keyword search runs over. */
interface MyEntries {
  responses: FullCaseFormResponse[];
  docs: FullContactDocumentation[];
}

/**
 * Keyword search over all case form responses and contact documentations the current user
 * created. Entries are loaded once on the first search and then searched in the browser: in
 * encrypted organisations the texts can only be read after decryption.
 */
@Component({
  selector: 'app-entry-search',
  standalone: true,
  imports: [ContactBrief, CaseFormResponseBrief],
  templateUrl: './entry-search.component.html',
  styleUrl: './entry-search.component.scss',
})
export class EntrySearchComponent {
  private meService = inject(MeService);
  private caseFormService = inject(CaseFormService);
  private documentationService = inject(ContactDocumentationService);
  private destroyRef = inject(DestroyRef);

  readonly minSearchLength = MIN_SEARCH_LENGTH;

  private me = toSignal(this.meService.getMe());

  /** What is currently typed into the search field; nothing is searched while typing. */
  searchInput = signal('');
  canSearch = computed(
    () => this.searchInput().trim().length >= MIN_SEARCH_LENGTH,
  );
  /** The keyword the shown results belong to; `null` until a search was sent. */
  searchedTerm = signal<string | null>(null);
  caseFormHits = signal<CaseFormResponseSearchHit[]>([]);
  contactHits = signal<ContactDocSearchHit[]>([]);
  hitCount = computed(
    () => this.caseFormHits().length + this.contactHits().length,
  );
  searching = signal(false);
  searchFailed = signal(false);

  private entries?: MyEntries;
  private searchSubscription?: Subscription;

  onSearchInput(event: Event) {
    this.searchInput.set((event.target as HTMLInputElement).value);
  }

  search(event?: Event) {
    event?.preventDefault();
    if (!this.canSearch()) return;
    const term = this.searchInput().trim();
    this.searchSubscription?.unsubscribe();
    this.searching.set(true);
    this.searchFailed.set(false);
    this.searchSubscription = this.loadEntries()
      .pipe(
        map(({ responses, docs }) => ({
          caseForms: searchCaseFormResponses(responses, term),
          contacts: searchContactDocumentations(docs, term),
        })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ caseForms, contacts }) => {
          this.caseFormHits.set(caseForms);
          this.contactHits.set(contacts);
          this.searchedTerm.set(term);
          this.searching.set(false);
        },
        error: () => {
          this.caseFormHits.set([]);
          this.contactHits.set([]);
          this.searchedTerm.set(null);
          this.searchFailed.set(true);
          this.searching.set(false);
        },
      });
  }

  /** Empties the search field and drops the results. */
  clear() {
    this.searchSubscription?.unsubscribe();
    this.searchInput.set('');
    this.searchedTerm.set(null);
    this.caseFormHits.set([]);
    this.contactHits.set([]);
    this.searching.set(false);
    this.searchFailed.set(false);
  }

  /**
   * Whether the current user may still edit entries of `c` - matches the backend: Admin, or one of
   * the case's responsible users. Entries of other cases open read-only.
   */
  canEdit(c: FullCase | null | undefined): boolean {
    const user = this.me();
    if (!user) return false;
    if (user.role === Role.Admin) return true;
    return !!c?.responsibleUsers?.some((ru) => ru.id === user.id);
  }

  /** The user's own entries, loaded on the first search and kept while the page is open. */
  private loadEntries(): Observable<MyEntries> {
    if (this.entries) return of(this.entries);
    return this.meService.getMe().pipe(
      switchMap((me) =>
        forkJoin({
          responses: this.caseFormService.getCaseFormResponses({ userId: me.id }),
          docs: this.documentationService.getMyDocumentations(),
        }),
      ),
      tap((entries) => (this.entries = entries)),
    );
  }
}
