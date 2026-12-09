import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FullCaseFormResponse } from '../../../../../shared/types';
import { CaseFormResponseSearchHit } from 'src/app/util/caseFormSearch';
import { familyNamePipe } from 'src/app/util/tableTransformPipes';
import { HighlightedText } from '../highlighted-text/highlighted-text.component';

/**
 * Preview card of a case form response that matched a keyword search: form, family and person in
 * the head, followed by every answer that contains the keyword.
 */
@Component({
  selector: 'app-case-form-response-brief',
  standalone: true,
  imports: [RouterLink, HighlightedText],
  templateUrl: './case-form-response-brief.component.html',
  styleUrl: './case-form-response-brief.component.scss',
})
export class CaseFormResponseBrief {
  hit = input.required<CaseFormResponseSearchHit>();
  /** Opens the response read-only instead of in the editor. */
  readOnly = input(false);

  protected familyNamePipe = familyNamePipe;

  protected response = computed<FullCaseFormResponse>(() => this.hit().response);

  /** Name of the child or caregiver a personal form was filled in for, if any. */
  protected personName = computed(() => {
    const person = this.response().child ?? this.response().caregiver;
    if (!person) return '';
    return [person.name, person.lastName].filter(Boolean).join(' ');
  });

  /** Route to the response; `null` when its form definition was deleted. */
  protected link = computed(() => {
    const formId = this.response().caseFormId;
    return formId ? ['/responses', formId] : null;
  });

  protected queryParams = computed(() =>
    this.readOnly()
      ? { id: this.response().id, readonly: true }
      : { id: this.response().id },
  );
}
