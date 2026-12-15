import {
  FullCaseFormResponse,
  FullGeneralFormResponse,
} from '../../../../shared/types';
import {
  AnswerModel as Answer,
  QuestionModel as Question,
} from '../../../../shared/generated/prisma/models';
import { excerpts, findMatches, highlight, TextSegment } from './contactDocSearch';

/** One answered question of a case form response that contains the keyword. */
export interface AnswerHit {
  questionId: string;
  /** The question text, shown as label in front of the answer. */
  label: string;
  /**
   * The answer, split into highlighted segments: one entry per selected option for select
   * questions, one excerpt per hit for long texts, the whole text otherwise.
   */
  parts: TextSegment[][];
  /** Whether `parts` are options of a select question (shown comma-separated). */
  isSelect: boolean;
}

/** Where a keyword was found in (or which answers to preview of) one case form response. */
export interface CaseFormResponseSearchHit {
  response: FullCaseFormResponse;
  answers: AnswerHit[];
}

/** The answers to preview of one general form response. */
export interface GeneralFormResponseHit {
  response: FullGeneralFormResponse;
  answers: AnswerHit[];
}

export type AnswerWithQuestion = Answer & { question?: Question | null };

/** An option selected in a select answer, with the text to show for it. */
export interface SelectedOption {
  id: number;
  text: string;
}

/**
 * The options selected in a select answer. An open option ("Sonstiges: …") is shown with its
 * free text, so both can be found. Options that no longer exist are skipped.
 */
export function selectedOptions(answer: Answer, question: Question): SelectedOption[] {
  return (answer.answerSelectId ?? [])
    .map((id) => question.selectOptions?.find((o) => o.id === id))
    .filter((o): o is NonNullable<typeof o> => !!o)
    .map((o) => ({
      id: o.id,
      text:
        o.isOpen && answer.answerText ? `${o.text}: ${answer.answerText}` : o.text,
    }));
}

/** Texts of the options selected in a select answer, see {@link selectedOptions}. */
export function selectedOptionTexts(answer: Answer, question: Question): string[] {
  return selectedOptions(answer, question).map((o) => o.text);
}

function answerHit(answer: AnswerWithQuestion, term: string): AnswerHit | null {
  const question = answer.question;
  if (!question) return null;
  const base = { questionId: question.id, label: question.text };

  switch (question.type) {
    case 'Text': {
      const text = answer.answerText ?? '';
      if (findMatches(text, term).length === 0) return null;
      return { ...base, parts: [highlight(text, term)], isSelect: false };
    }
    case 'Textarea': {
      const parts = excerpts(answer.answerText ?? '', term);
      if (parts.length === 0) return null;
      return { ...base, parts, isSelect: false };
    }
    case 'Select': {
      const options = selectedOptionTexts(answer, question);
      if (!options.some((o) => findMatches(o, term).length > 0)) return null;
      return {
        ...base,
        parts: options.map((o) => highlight(o, term)),
        isSelect: true,
      };
    }
    default:
      return null;
  }
}

/**
 * Where `term` occurs (case-insensitively) in the text and select answers of `response`, in the
 * order of the form's questions, or `null` if it occurs nowhere.
 */
export function searchCaseFormResponse(
  response: FullCaseFormResponse,
  term: string,
): CaseFormResponseSearchHit | null {
  if (!term.trim()) return null;
  const answers = [...((response.answers ?? []) as AnswerWithQuestion[])]
    .sort((a, b) => (a.question?.order ?? 0) - (b.question?.order ?? 0))
    .map((a) => answerHit(a, term))
    .filter((hit): hit is AnswerHit => hit !== null);
  return answers.length > 0 ? { response, answers } : null;
}

/** Sort key of a hit: form name, then family name. */
function sortKey(hit: CaseFormResponseSearchHit): [string, string] {
  return [
    hit.response.caseForm?.name ?? '',
    hit.response.case?.family?.name ?? '',
  ];
}

/** Searches all `responses` for `term`; the hits are sorted by form name, then family name. */
export function searchCaseFormResponses(
  responses: FullCaseFormResponse[],
  term: string,
): CaseFormResponseSearchHit[] {
  return responses
    .map((r) => searchCaseFormResponse(r, term))
    .filter((hit): hit is CaseFormResponseSearchHit => hit !== null)
    .sort((a, b) => {
      const [formA, familyA] = sortKey(a);
      const [formB, familyB] = sortKey(b);
      return (
        formA.localeCompare(formB, 'de') || familyA.localeCompare(familyB, 'de')
      );
    });
}
