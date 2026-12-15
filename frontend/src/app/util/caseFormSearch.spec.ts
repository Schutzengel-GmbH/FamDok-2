import {
  searchCaseFormResponse,
  searchCaseFormResponses,
  selectedOptionTexts,
} from './caseFormSearch';
import { TextSegment } from './contactDocSearch';

/** Joins segments back into text, marking hits as [hit]. */
function render(segments: TextSegment[]): string {
  return segments.map((s) => (s.match ? `[${s.text}]` : s.text)).join('');
}

function question(overrides: Record<string, unknown> = {}): any {
  return {
    id: 'q-text',
    type: 'Text',
    text: 'Anlass',
    order: 0,
    selectOptions: [],
    ...overrides,
  };
}

const selectQuestion = question({
  id: 'q-select',
  type: 'Select',
  text: 'Unterstützungsbedarf',
  order: 1,
  selectOptions: [
    { id: 0, text: 'Wohnsituation' },
    { id: 1, text: 'Finanzen' },
    { id: 2, text: 'Sonstiges', isOpen: true },
  ],
});

function answer(q: any, overrides: Record<string, unknown> = {}): any {
  return {
    id: `a-${q.id}`,
    questionId: q.id,
    question: q,
    answerText: null,
    answerSelectId: [],
    answerInt: null,
    answerNum: null,
    answerDate: null,
    ...overrides,
  };
}

function response(answers: any[], overrides: Record<string, unknown> = {}): any {
  return {
    id: 'r-1',
    caseForm: { id: 'f-1', name: 'Aufnahme' },
    case: { id: 'c-1', family: { name: 'Müller' } },
    answers,
    ...overrides,
  };
}

describe('caseFormSearch', () => {
  it('returns null when the keyword is nowhere', () => {
    const r = response([answer(question(), { answerText: 'Geburt' })]);
    expect(searchCaseFormResponse(r, 'kita')).toBeNull();
  });

  it('returns null for an empty keyword', () => {
    const r = response([answer(question(), { answerText: 'Geburt' })]);
    expect(searchCaseFormResponse(r, '  ')).toBeNull();
  });

  it('highlights a whole short text answer, labelled with the question', () => {
    const r = response([answer(question(), { answerText: 'Geburt des Kindes' })]);
    const hit = searchCaseFormResponse(r, 'GEBURT')!;
    expect(hit.answers.length).toBe(1);
    expect(hit.answers[0].label).toBe('Anlass');
    expect(hit.answers[0].isSelect).toBeFalse();
    expect(hit.answers[0].parts.map(render)).toEqual(['[Geburt] des Kindes']);
  });

  it('shows excerpts of long text answers', () => {
    const q = question({ id: 'q-area', type: 'Textarea', text: 'Verlauf' });
    const text = 'a '.repeat(80) + 'Jugendamt' + ' b'.repeat(80);
    const hit = searchCaseFormResponse(response([answer(q, { answerText: text })]), 'jugendamt')!;
    const rendered = render(hit.answers[0].parts[0]);
    expect(rendered).toContain('[Jugendamt]');
    expect(rendered.startsWith('… ')).toBeTrue();
  });

  it('finds select options and lists all selected options of the question', () => {
    const r = response([answer(selectQuestion, { answerSelectId: [0, 1] })]);
    const hit = searchCaseFormResponse(r, 'wohn')!;
    expect(hit.answers[0].isSelect).toBeTrue();
    expect(hit.answers[0].parts.map(render)).toEqual(['[Wohn]situation', 'Finanzen']);
  });

  it('finds the free text of an open option', () => {
    const r = response([
      answer(selectQuestion, { answerSelectId: [2], answerText: 'Schulden' }),
    ]);
    const hit = searchCaseFormResponse(r, 'schulden')!;
    expect(hit.answers[0].parts.map(render)).toEqual(['Sonstiges: [Schulden]']);
  });

  it('ignores free text of a select answer without an open option', () => {
    const r = response([
      answer(selectQuestion, { answerSelectId: [1], answerText: 'Schulden' }),
    ]);
    expect(searchCaseFormResponse(r, 'schulden')).toBeNull();
  });

  it('skips selected options that no longer exist', () => {
    expect(
      selectedOptionTexts(answer(selectQuestion, { answerSelectId: [1, 9] }), selectQuestion),
    ).toEqual(['Finanzen']);
  });

  it('ignores number and date answers', () => {
    const q = question({ id: 'q-int', type: 'Integer', text: 'Anzahl 2024' });
    const r = response([answer(q, { answerInt: 2024, answerText: '2024' })]);
    expect(searchCaseFormResponse(r, '2024')).toBeNull();
  });

  it('orders the answer hits like the questions of the form', () => {
    const r = response([
      answer(selectQuestion, { answerSelectId: [1] }),
      answer(question(), { answerText: 'Finanzielle Sorgen' }),
    ]);
    const hit = searchCaseFormResponse(r, 'finanz')!;
    expect(hit.answers.map((a) => a.questionId)).toEqual(['q-text', 'q-select']);
  });

  it('sorts hits by form name, then family name', () => {
    const a = (text: string) => [answer(question(), { answerText: text })];
    const hits = searchCaseFormResponses(
      [
        response(a('Kita'), { id: 'z', caseForm: { name: 'Zielplanung' } }),
        response(a('Kita'), { id: 'a2', case: { family: { name: 'Schmidt' } } }),
        response(a('Kita'), { id: 'a1', case: { family: { name: 'Albers' } } }),
        response(a('Schule'), { id: 'miss' }),
      ],
      'kita',
    );
    expect(hits.map((h) => h.response.id)).toEqual(['a1', 'a2', 'z']);
  });
});
