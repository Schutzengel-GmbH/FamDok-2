import type {
  AnswerWhere,
  CaseWhere,
  ContactDocumentationWhere,
} from '../../../../shared/api';
import { FullContactDocumentation } from '../../../../shared/types';
import { QuestionModel as Question } from '../../../../shared/generated/prisma/models';
import { QuestionType } from '../../../../shared/generated/prisma/enums';
import { ContactDocumentationOptions } from '../../../../shared/sharedGlobals';
import { getAnswerValue } from '../../../../shared/utils/answerValue';
import { DateFieldFilter, NumFieldFilter } from './filterUtils';
import {
  AnswerHit,
  AnswerWithQuestion,
  selectedOptions,
} from './caseFormSearch';
import {
  artDerBetreuungText,
  ContactDocSearchHit,
  excerpts,
  findMatches,
  highlight,
  TextSegment,
  TOPIC_FIELDS,
  TopicHit,
} from './contactDocSearch';

/*
 * Filters of the form search page. A filter is either a case filter (family name, address, start
 * or end of the case) or a question filter: a question of the form, or a field of the contact
 * documentation. The page keeps the added filters as {@link ActiveFilter}s and turns them into
 * the API's where-filters with the builders below.
 */

/** How the value of a filter is entered. */
export type FilterInputType = 'text' | 'select' | 'number' | 'date';

export type CaseFilterField = 'familyName' | 'address' | 'startedAt' | 'closedAt';

export type ContactFilterField =
  | 'date'
  | 'duration'
  | 'artDerBetreuung'
  | 'beratungsThemenEltern'
  | 'beratungsThemenKinder'
  | 'beratungsThemenAllgemein'
  | 'zusammenfassung'
  | 'dokumentation';

interface FilterDefBase {
  /** Unique among the filters of a page; each filter can be added once. */
  key: string;
  label: string;
  input: FilterInputType;
  /** The choices of a select filter. */
  options?: PrismaJson.SelectOption[];
}

export type FilterDef =
  | (FilterDefBase & { group: 'case'; field: CaseFilterField })
  | (FilterDefBase & { group: 'question'; question: Question })
  | (FilterDefBase & { group: 'contact'; field: ContactFilterField });

/** Text for text filters, the option id for select filters. */
export type FilterValue = string | number | NumFieldFilter | DateFieldFilter;

export interface ActiveFilter {
  def: FilterDef;
  value?: FilterValue;
}

/** The input a question is filtered with. */
export function inputTypeOf(question: Question): FilterInputType {
  switch (question.type) {
    case QuestionType.Select:
      return 'select';
    case QuestionType.Integer:
    case QuestionType.Float:
      return 'number';
    case QuestionType.Date:
      return 'date';
    default:
      return 'text';
  }
}

/**
 * The case filters. Family name and address are personal data that anonymized roles never get,
 * so they are left out for them.
 */
export function caseFilterDefs(anon = false): FilterDef[] {
  const defs: FilterDef[] = [
    { key: 'case:familyName', group: 'case', field: 'familyName', label: 'Familienname', input: 'text' },
    { key: 'case:address', group: 'case', field: 'address', label: 'Adresse', input: 'text' },
    { key: 'case:startedAt', group: 'case', field: 'startedAt', label: 'Fallbeginn', input: 'date' },
    { key: 'case:closedAt', group: 'case', field: 'closedAt', label: 'Fallabschluss', input: 'date' },
  ];
  return anon
    ? defs.filter((d) => d.group === 'case' && d.field !== 'familyName' && d.field !== 'address')
    : defs;
}

/** One filter per question of a form, in the form's order. */
export function questionFilterDefs(questions: Question[]): FilterDef[] {
  return [...questions]
    .sort((a, b) => a.order - b.order)
    .map((question) => ({
      key: `question:${question.id}`,
      group: 'question' as const,
      question,
      label: question.text,
      input: inputTypeOf(question),
      options: question.type === QuestionType.Select ? question.selectOptions : undefined,
    }));
}

/**
 * The fields of the contact documentation as question filters. Summary and documentation text
 * are never sent to anonymized roles, so they are left out for them.
 */
export function contactFilterDefs(anon = false): FilterDef[] {
  const defs: FilterDef[] = [
    { key: 'contact:date', group: 'contact', field: 'date', label: 'Datum', input: 'date' },
    { key: 'contact:duration', group: 'contact', field: 'duration', label: 'Dauer (Minuten)', input: 'number' },
    {
      key: 'contact:artDerBetreuung',
      group: 'contact',
      field: 'artDerBetreuung',
      label: 'Art der Betreuung',
      input: 'select',
      options: ContactDocumentationOptions['artDerBetreuung'],
    },
    ...TOPIC_FIELDS.map(
      ({ key, label }): FilterDef => ({
        key: `contact:${key}`,
        group: 'contact',
        field: key,
        label,
        input: 'select',
        options: ContactDocumentationOptions[key],
      }),
    ),
  ];
  if (!anon)
    defs.push(
      { key: 'contact:zusammenfassung', group: 'contact', field: 'zusammenfassung', label: 'Zusammenfassung', input: 'text' },
      { key: 'contact:dokumentation', group: 'contact', field: 'dokumentation', label: 'Dokumentation', input: 'text' },
    );
  return defs;
}

function isDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && !Number.isNaN(value);
}

/** Whether a filter has a value to filter by; filters without one are left out of the search. */
export function isComplete(filter: ActiveFilter): boolean {
  const value = filter.value;
  if (value === undefined || value === null) return false;
  switch (filter.def.input) {
    case 'text':
      return typeof value === 'string' && value.trim().length > 0;
    case 'select':
      return isNumber(value);
    case 'number': {
      const f = value as NumFieldFilter;
      return f.filter === 'range'
        ? Array.isArray(f.value) && f.value.length === 2 && f.value.every(isNumber)
        : isNumber(f.value);
    }
    case 'date': {
      const f = value as DateFieldFilter;
      return f.filter === 'range'
        ? Array.isArray(f.value) && f.value.length === 2 && f.value.every(isDate)
        : isDate(f.value);
    }
  }
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function nextDay(date: Date): Date {
  const start = startOfDay(date);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
}

/**
 * A date filter as a range of whole days, so that "am 03.10." also finds entries saved at some
 * time on that day: equals → that day, gt → after that day, lte → up to and including that day.
 */
export function dateWhere(filter: DateFieldFilter): { gte?: Date; lt?: Date } {
  if (filter.filter === 'range') {
    const [a, b] = filter.value as Date[];
    const [from, to] = a <= b ? [a, b] : [b, a];
    return { gte: startOfDay(from), lt: nextDay(to) };
  }
  const date = filter.value as Date;
  switch (filter.filter) {
    case 'equals':
      return { gte: startOfDay(date), lt: nextDay(date) };
    case 'gt':
      return { gte: nextDay(date) };
    case 'gte':
      return { gte: startOfDay(date) };
    case 'lt':
      return { lt: startOfDay(date) };
    case 'lte':
      return { lt: nextDay(date) };
  }
}

/** A number filter as a Prisma number filter; a range includes both ends. */
export function numberWhere(filter: NumFieldFilter): Record<string, number> {
  if (filter.filter === 'range') {
    const [a, b] = filter.value as number[];
    return { gte: Math.min(a, b), lte: Math.max(a, b) };
  }
  return { [filter.filter]: filter.value as number };
}

function textWhere(value: string) {
  return { contains: value.trim(), mode: 'insensitive' as const };
}

function completeFilters(filters: ActiveFilter[]): ActiveFilter[] {
  return filters.filter(isComplete);
}

function caseFilter(filters: ActiveFilter[], field: CaseFilterField): ActiveFilter | undefined {
  return filters.find((f) => f.def.group === 'case' && f.def.field === field);
}

/**
 * The case part of the search. Closed cases are only included when a "Fallabschluss" filter was
 * added: with a date it finds the cases closed then, without one it lifts the restriction. Without
 * that filter only open cases are searched.
 */
export function buildCaseWhere(filters: ActiveFilter[]): CaseWhere {
  const where: CaseWhere = {};
  const complete = completeFilters(filters);

  const name = caseFilter(complete, 'familyName');
  if (name) where.family = { name: textWhere(name.value as string) };

  const startedAt = caseFilter(complete, 'startedAt');
  if (startedAt) where.startedAt = dateWhere(startedAt.value as DateFieldFilter);

  const closedAt = caseFilter(filters, 'closedAt');
  if (!closedAt) where.closedAt = null;
  else if (isComplete(closedAt)) where.closedAt = dateWhere(closedAt.value as DateFieldFilter);

  return where;
}

/** One answer filter per complete question filter; each must be met by some answer. */
export function buildAnswerFilters(filters: ActiveFilter[]): AnswerWhere[] {
  return completeFilters(filters).flatMap((f): AnswerWhere[] => {
    if (f.def.group !== 'question') return [];
    const question = f.def.question;
    const base = { questionId: question.id };
    switch (question.type) {
      case QuestionType.Text:
      case QuestionType.Textarea:
        return [{ ...base, answerText: textWhere(f.value as string) }];
      case QuestionType.Select:
        return [{ ...base, answerSelectId: { has: f.value as number } }];
      case QuestionType.Integer:
        return [{ ...base, answerInt: numberWhere(f.value as NumFieldFilter) }];
      case QuestionType.Float:
        return [{ ...base, answerNum: numberWhere(f.value as NumFieldFilter) }];
      case QuestionType.Date:
        return [{ ...base, answerDate: dateWhere(f.value as DateFieldFilter) }];
      default:
        return [];
    }
  });
}

/** The answer filters in the shape the response lists expect them. */
export function answerFiltersWhere(
  filters: ActiveFilter[],
): { AND?: { answers: { some: AnswerWhere } }[] } {
  const answers = buildAnswerFilters(filters);
  return answers.length ? { AND: answers.map((some) => ({ answers: { some } })) } : {};
}

/** The where-filter for contact documentations, including the case filters. */
export function buildContactWhere(filters: ActiveFilter[]): ContactDocumentationWhere {
  const where: ContactDocumentationWhere = { case: buildCaseWhere(filters) };
  for (const f of completeFilters(filters)) {
    if (f.def.group !== 'contact') continue;
    switch (f.def.field) {
      case 'date':
        where.date = dateWhere(f.value as DateFieldFilter);
        break;
      case 'duration':
        where.duration = numberWhere(f.value as NumFieldFilter);
        break;
      case 'artDerBetreuung':
        where.artDerBetreuung = { equals: f.value as number };
        break;
      case 'beratungsThemenEltern':
      case 'beratungsThemenKinder':
      case 'beratungsThemenAllgemein':
        where[f.def.field] = { has: f.value as number };
        break;
      case 'zusammenfassung':
      case 'dokumentation':
        where[f.def.field] = textWhere(f.value as string);
        break;
    }
  }
  return where;
}

interface AddressCase {
  family?: { adress?: PrismaJson.Address | null } | null;
}

/**
 * Whether every word of `term` occurs (case-insensitively) somewhere in the family's address -
 * street, house number, postcode or city - so "hauptstr 5 berlin" finds "Hauptstraße 5, 10115
 * Berlin". The address is encrypted in encrypted organisations, so this always runs here.
 */
export function matchesAddress(c: AddressCase | null | undefined, term: string): boolean {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const a = c?.family?.adress;
  if (!a) return false;
  const haystack = [a.street, a.number, a.plz, a.city]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}

/** Applies the filters that can only run in the browser (the address) to `items`. */
export function applyClientFilters<T>(
  items: T[],
  filters: ActiveFilter[],
  caseOf: (item: T) => AddressCase | null | undefined,
): T[] {
  const address = caseFilter(completeFilters(filters), 'address');
  if (!address) return items;
  const term = address.value as string;
  return items.filter((item) => matchesAddress(caseOf(item), term));
}

/** Characters of a long text shown when an answer is only previewed. */
const PREVIEW_LENGTH = 160;

function plain(text: string): TextSegment[] {
  return [{ text, match: false }];
}

function preview(text: string): TextSegment[] {
  if (text.length <= PREVIEW_LENGTH) return plain(text);
  const cut = text.lastIndexOf(' ', PREVIEW_LENGTH);
  return plain(text.slice(0, cut > 0 ? cut : PREVIEW_LENGTH) + ' …');
}

/** The answer of `question`, shown with the part that met `filter` marked. */
function filteredLine(
  answer: AnswerWithQuestion,
  question: Question,
  filter: ActiveFilter,
): AnswerHit | null {
  const base = { questionId: question.id, label: question.text };
  switch (question.type) {
    case QuestionType.Text:
      return { ...base, parts: [highlight(answer.answerText ?? '', filter.value as string)], isSelect: false };
    case QuestionType.Textarea: {
      const parts = excerpts(answer.answerText ?? '', filter.value as string);
      return parts.length ? { ...base, parts, isSelect: false } : null;
    }
    case QuestionType.Select:
      return {
        ...base,
        parts: selectedOptions(answer, question).map((o) => [
          { text: o.text, match: o.id === filter.value },
        ]),
        isSelect: true,
      };
    default: {
      const value = getAnswerValue(answer, question);
      if (value === null || value === '') return null;
      return { ...base, parts: [[{ text: String(value), match: true }]], isSelect: false };
    }
  }
}

/** A plain preview of an answer, or `null` if it is empty. */
function previewLine(answer: AnswerWithQuestion, question: Question): AnswerHit | null {
  const base = { questionId: question.id, label: question.text };
  if (question.type === QuestionType.Select) {
    const options = selectedOptions(answer, question);
    return options.length
      ? { ...base, parts: options.map((o) => plain(o.text)), isSelect: true }
      : null;
  }
  const value = getAnswerValue(answer, question);
  if (value === null || value === undefined || String(value).trim() === '') return null;
  return { ...base, parts: [preview(String(value))], isSelect: false };
}

/**
 * The answer lines shown on a result card: the answers to the filtered questions, with what met
 * the filter marked, in the form's order. Without question filters the first `previewCount`
 * answered questions are previewed instead.
 */
export function responseLines(
  answers: AnswerWithQuestion[],
  filters: ActiveFilter[],
  previewCount = 3,
): AnswerHit[] {
  const sorted = [...answers]
    .filter((a) => !!a.question)
    .sort((a, b) => a.question!.order - b.question!.order);
  const questionFilters = completeFilters(filters).filter((f) => f.def.group === 'question');

  if (questionFilters.length === 0)
    return sorted
      .map((a) => previewLine(a, a.question!))
      .filter((line): line is AnswerHit => line !== null)
      .slice(0, previewCount);

  return sorted
    .map((a) => {
      const filter = questionFilters.find(
        (f) => f.def.group === 'question' && f.def.question.id === a.questionId,
      );
      return filter ? filteredLine(a, a.question!, filter) : null;
    })
    .filter((line): line is AnswerHit => line !== null);
}

/**
 * What the contact card shows for the filters: the type of contact and the topics that were
 * filtered by, with the chosen option marked, and the summary and documentation text with the
 * filtered words marked. `undefined` when no such filter is set, so the card shows its plain
 * summary.
 */
export function contactDocFilterHit(
  doc: FullContactDocumentation,
  filters: ActiveFilter[],
): ContactDocSearchHit | undefined {
  const contact = completeFilters(filters).filter((f) => f.def.group === 'contact');
  const value = (field: ContactFilterField) =>
    contact.find((f) => f.def.group === 'contact' && f.def.field === field)?.value;

  const hit: ContactDocSearchHit = { doc, topics: [], dokumentation: [] };
  let shown = false;

  if (value('artDerBetreuung') !== undefined) {
    const art = artDerBetreuungText(doc);
    if (art) hit.artDerBetreuung = [{ text: art, match: true }];
  }

  for (const { key, label } of TOPIC_FIELDS) {
    const chosen = value(key);
    if (chosen === undefined) continue;
    const options = ContactDocumentationOptions[key] ?? [];
    const topics = (doc[key] ?? [])
      .map((id) => ({ id, text: options.find((o) => o.id === id)?.text }))
      .filter((t): t is { id: number; text: string } => !!t.text)
      .map((t) => [{ text: t.text, match: t.id === chosen }]);
    hit.topics.push({ label, topics } satisfies TopicHit);
    shown = true;
  }

  const summaryTerm = value('zusammenfassung') as string | undefined;
  if (summaryTerm) {
    const summary = doc.zusammenfassung ?? '';
    if (findMatches(summary, summaryTerm).length > 0)
      hit.zusammenfassung = highlight(summary, summaryTerm);
    shown = true;
  }

  const docTerm = value('dokumentation') as string | undefined;
  if (docTerm) {
    hit.dokumentation = excerpts(doc.dokumentation ?? '', docTerm);
    shown = true;
  }

  return shown || hit.artDerBetreuung ? hit : undefined;
}
