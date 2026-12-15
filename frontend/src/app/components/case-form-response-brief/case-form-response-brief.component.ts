import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FullCaseFormResponse,
  FullGeneralFormResponse,
} from '../../../../../shared/types';
import {
  CaseFormResponseSearchHit,
  GeneralFormResponseHit,
} from 'src/app/util/caseFormSearch';
import {
  caseIdentifierPipe,
  familyNamePipe,
  userPipe,
} from 'src/app/util/tableTransformPipes';
import { HighlightedText } from '../highlighted-text/highlighted-text.component';

/**
 * Preview card of a form response in search results: form, family and person (or, for general
 * forms, who filled it in) in the head, followed by the answers that matched or are previewed.
 */
@Component({
  selector: 'app-case-form-response-brief',
  standalone: true,
  imports: [RouterLink, HighlightedText],
  templateUrl: './case-form-response-brief.component.html',
  styleUrl: './case-form-response-brief.component.scss',
})
export class CaseFormResponseBrief {
  hit = input.required<CaseFormResponseSearchHit | GeneralFormResponseHit>();
  /** Opens the response read-only instead of in the editor. */
  readOnly = input(false);
  /**
   * Name of the form; general form responses don't carry it. Defaults to the case form's name.
   */
  formName = input<string>();
  /**
   * For anonymized roles: the case has no family, so it is shown by its identifier and not
   * linked to the family view, which these roles can't open.
   */
  anon = input(false);

  protected familyNamePipe = familyNamePipe;
  protected caseIdentifierPipe = caseIdentifierPipe;
  protected userPipe = userPipe;

  /** The response of a case form; `null` for a general form response. */
  protected caseResponse = computed<FullCaseFormResponse | null>(() => {
    const response = this.hit().response;
    return 'caseId' in response ? response : null;
  });

  protected generalResponse = computed<FullGeneralFormResponse | null>(() => {
    const response = this.hit().response;
    return 'caseId' in response ? null : response;
  });

  protected title = computed(
    () =>
      this.formName() ?? this.caseResponse()?.caseForm?.name ?? '(Formular gelöscht)',
  );

  /** Name of the child or caregiver a personal form was filled in for, if any. */
  protected personName = computed(() => {
    const response = this.caseResponse();
    const person = response?.child ?? response?.caregiver;
    if (!person) return '';
    return [person.name, person.lastName].filter(Boolean).join(' ');
  });

  /** Route to the response; `null` when its form definition was deleted. */
  protected link = computed(() => {
    const general = this.generalResponse();
    if (general) return ['/general-responses', general.id];
    const formId = this.caseResponse()?.caseFormId;
    return formId ? ['/responses', formId] : null;
  });

  protected queryParams = computed(() => {
    const general = this.generalResponse();
    const params: Record<string, string | boolean> = general
      ? { definitionId: general.generalFormId }
      : { id: this.hit().response.id };
    if (this.readOnly()) params['readonly'] = true;
    return params;
  });
}
