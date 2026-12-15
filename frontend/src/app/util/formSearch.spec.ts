import { ContactDocumentationOptions } from '../../../../shared/sharedGlobals';
import { TextSegment } from './contactDocSearch';
import {
  ActiveFilter,
  answerFiltersWhere,
  applyClientFilters,
  buildAnswerFilters,
  buildCaseWhere,
  buildContactWhere,
  caseFilterDefs,
  contactDocFilterHit,
  contactFilterDefs,
  dateWhere,
  FilterDef,
  isComplete,
  matchesAddress,
  numberWhere,
  questionFilterDefs,
  responseLines,
} from './formSearch';

function render(segments: TextSegment[]): string {
  return segments.map((s) => (s.match ? `[${s.text}]` : s.text)).join('');
}

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

function q(overrides: Record<string, unknown> = {}): any {
  return { id: 'q-text', type: 'Text', text: 'Anlass', order: 0, selectOptions: [], ...overrides };
}

const textQ = q();
const areaQ = q({ id: 'q-area', type: 'Textarea', text: 'Verlauf', order: 1 });
const selectQ = q({
  id: 'q-select',
  type: 'Select',
  text: 'Bedarf',
  order: 2,
  selectOptions: [
    { id: 0, text: 'Wohnen' },
    { id: 1, text: 'Finanzen' },
  ],
});
const intQ = q({ id: 'q-int', type: 'Integer', text: 'Kinder', order: 3 });
const floatQ = q({ id: 'q-float', type: 'Float', text: 'Gewicht', order: 4 });
const dateQ = q({ id: 'q-date', type: 'Date', text: 'Geburt', order: 5 });

const [textDef, areaDef, selectDef, intDef, floatDef, dateDef] = questionFilterDefs([
  dateQ,
  floatQ,
  intQ,
  selectQ,
  areaQ,
  textQ,
]);

const caseDefs = Object.fromEntries(
  caseFilterDefs().map((d) => [d.group === 'case' ? d.field : d.key, d]),
) as Record<string, FilterDef>;

const contactDefs = Object.fromEntries(
  contactFilterDefs().map((d) => [d.group === 'contact' ? d.field : d.key, d]),
) as Record<string, FilterDef>;

const f = (def: FilterDef, value?: ActiveFilter['value']): ActiveFilter => ({ def, value });

function answer(question: any, overrides: Record<string, unknown> = {}): any {
  return {
    questionId: question.id,
    question,
    answerText: null,
    answerSelectId: [],
    answerInt: null,
    answerNum: null,
    answerDate: null,
    ...overrides,
  };
}

describe('formSearch', () => {
  describe('filter definitions', () => {
    it('lists questions in form order with their input type', () => {
      expect([textDef, areaDef, selectDef, intDef, floatDef, dateDef].map((d) => d.input)).toEqual([
        'text',
        'text',
        'select',
        'number',
        'number',
        'date',
      ]);
      expect(selectDef.options).toEqual(selectQ.selectOptions);
    });

    it('leaves the personal case and contact filters out for anonymized roles', () => {
      expect(caseFilterDefs(true).map((d) => d.label)).toEqual(['Fallbeginn', 'Fallabschluss']);
      expect(contactFilterDefs(true).map((d) => d.label)).not.toContain('Zusammenfassung');
      expect(contactFilterDefs(true).map((d) => d.label)).not.toContain('Dokumentation');
      expect(contactFilterDefs().map((d) => d.label)).toContain('Dokumentation');
    });

    it('gives every filter a unique key', () => {
      const keys = [...caseFilterDefs(), ...contactFilterDefs(), ...questionFilterDefs([textQ, selectQ])].map(
        (d) => d.key,
      );
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  describe('isComplete', () => {
    it('needs a non-blank text, a chosen option, and every value of a range', () => {
      expect(isComplete(f(textDef))).toBeFalse();
      expect(isComplete(f(textDef, '  '))).toBeFalse();
      expect(isComplete(f(textDef, 'Kita'))).toBeTrue();
      expect(isComplete(f(selectDef, 0))).toBeTrue();
      expect(isComplete(f(intDef, { filter: 'gt', value: NaN }))).toBeFalse();
      expect(isComplete(f(intDef, { filter: 'range', value: [1] as any }))).toBeFalse();
      expect(isComplete(f(intDef, { filter: 'range', value: [1, 3] }))).toBeTrue();
      expect(isComplete(f(dateDef, { filter: 'range', value: [day(2026, 1, 1), undefined] as any }))).toBeFalse();
      expect(isComplete(f(dateDef, { filter: 'lt', value: day(2026, 1, 1) }))).toBeTrue();
    });
  });

  describe('dateWhere', () => {
    const d = day(2026, 10, 3);
    it('treats dates as whole days', () => {
      expect(dateWhere({ filter: 'equals', value: d })).toEqual({ gte: d, lt: day(2026, 10, 4) });
      expect(dateWhere({ filter: 'gt', value: d })).toEqual({ gte: day(2026, 10, 4) });
      expect(dateWhere({ filter: 'gte', value: d })).toEqual({ gte: d });
      expect(dateWhere({ filter: 'lt', value: d })).toEqual({ lt: d });
      expect(dateWhere({ filter: 'lte', value: d })).toEqual({ lt: day(2026, 10, 4) });
    });

    it('includes both ends of a range, in any order', () => {
      expect(dateWhere({ filter: 'range', value: [day(2026, 10, 9), day(2026, 10, 3)] })).toEqual({
        gte: day(2026, 10, 3),
        lt: day(2026, 10, 10),
      });
    });

    it('ignores the time of day of the picked date', () => {
      expect(dateWhere({ filter: 'equals', value: new Date(2026, 9, 3, 15, 30) })).toEqual({
        gte: d,
        lt: day(2026, 10, 4),
      });
    });
  });

  it('numberWhere passes operators through and orders ranges', () => {
    expect(numberWhere({ filter: 'gte', value: 2 })).toEqual({ gte: 2 });
    expect(numberWhere({ filter: 'range', value: [9, 3] })).toEqual({ gte: 3, lte: 9 });
  });

  describe('buildCaseWhere', () => {
    it('only searches open cases without a Fallabschluss filter', () => {
      expect(buildCaseWhere([])).toEqual({ closedAt: null });
    });

    it('includes all closed cases for an empty Fallabschluss filter', () => {
      expect(buildCaseWhere([f(caseDefs['closedAt'])])).toEqual({});
    });

    it('filters by the Fallabschluss date when one is set', () => {
      const d = day(2026, 3, 1);
      expect(buildCaseWhere([f(caseDefs['closedAt'], { filter: 'gte', value: d })])).toEqual({
        closedAt: { gte: d },
      });
    });

    it('filters by family name and Fallbeginn, but not by address', () => {
      const d = day(2025, 1, 1);
      expect(
        buildCaseWhere([
          f(caseDefs['familyName'], ' Müll '),
          f(caseDefs['startedAt'], { filter: 'lt', value: d }),
          f(caseDefs['address'], 'Berlin'),
        ]),
      ).toEqual({
        family: { name: { contains: 'Müll', mode: 'insensitive' } },
        startedAt: { lt: d },
        closedAt: null,
      });
    });

    it('ignores incomplete filters', () => {
      expect(buildCaseWhere([f(caseDefs['familyName'], '')])).toEqual({ closedAt: null });
    });
  });

  describe('buildAnswerFilters', () => {
    it('builds one answer filter per complete question filter', () => {
      const d = day(2026, 5, 1);
      expect(
        buildAnswerFilters([
          f(textDef, 'kita'),
          f(selectDef, 1),
          f(intDef, { filter: 'gt', value: 2 }),
          f(floatDef, { filter: 'lte', value: 3.5 }),
          f(dateDef, { filter: 'gte', value: d }),
          f(areaDef),
          f(caseDefs['familyName'], 'Müller'),
        ]),
      ).toEqual([
        { questionId: 'q-text', answerText: { contains: 'kita', mode: 'insensitive' } },
        { questionId: 'q-select', answerSelectId: { has: 1 } },
        { questionId: 'q-int', answerInt: { gt: 2 } },
        { questionId: 'q-float', answerNum: { lte: 3.5 } },
        { questionId: 'q-date', answerDate: { gte: d } },
      ]);
    });

    it('wraps each one in its own answers.some clause', () => {
      expect(answerFiltersWhere([])).toEqual({});
      expect(answerFiltersWhere([f(selectDef, 1)])).toEqual({
        AND: [{ answers: { some: { questionId: 'q-select', answerSelectId: { has: 1 } } } }],
      });
    });
  });

  it('buildContactWhere maps the contact fields and adds the case filter', () => {
    const d = day(2026, 2, 1);
    expect(
      buildContactWhere([
        f(contactDefs['date'], { filter: 'gt', value: d }),
        f(contactDefs['duration'], { filter: 'range', value: [30, 60] }),
        f(contactDefs['artDerBetreuung'], 1),
        f(contactDefs['beratungsThemenKinder'], 4),
        f(contactDefs['zusammenfassung'], 'Kita'),
        f(contactDefs['dokumentation'], 'Amt'),
      ]),
    ).toEqual({
      case: { closedAt: null },
      date: { gte: day(2026, 2, 2) },
      duration: { gte: 30, lte: 60 },
      artDerBetreuung: { equals: 1 },
      beratungsThemenKinder: { has: 4 },
      zusammenfassung: { contains: 'Kita', mode: 'insensitive' },
      dokumentation: { contains: 'Amt', mode: 'insensitive' },
    });
  });

  describe('address', () => {
    const c = {
      family: { adress: { street: 'Hauptstraße', number: '5a', plz: '10115', city: 'Berlin' } },
    };

    it('needs every word somewhere in the address', () => {
      expect(matchesAddress(c, 'hauptstr 5 BERLIN')).toBeTrue();
      expect(matchesAddress(c, '10115')).toBeTrue();
      expect(matchesAddress(c, 'hauptstr hamburg')).toBeFalse();
      expect(matchesAddress({ family: { adress: null } }, 'berlin')).toBeFalse();
      expect(matchesAddress(c, '  ')).toBeTrue();
    });

    it('is applied in the browser only when an address filter is set', () => {
      const items = [{ case: c }, { case: { family: null } }];
      expect(applyClientFilters(items, [], (i) => i.case).length).toBe(2);
      expect(
        applyClientFilters(items, [f(caseDefs['address'], 'berlin')], (i) => i.case as any),
      ).toEqual([items[0]]);
    });
  });

  describe('responseLines', () => {
    const answers = [
      answer(selectQ, { answerSelectId: [0, 1] }),
      answer(textQ, { answerText: 'Kitaplatz gesucht' }),
      answer(intQ, { answerInt: 3 }),
      answer(areaQ, { answerText: 'x '.repeat(200) }),
      answer(dateQ, { answerDate: null }),
    ];

    it('previews the first answered questions without question filters', () => {
      const lines = responseLines(answers, [f(caseDefs['familyName'], 'Müller')], 3);
      expect(lines.map((l) => l.questionId)).toEqual(['q-text', 'q-area', 'q-select']);
      expect(render(lines[1].parts[0]).endsWith(' …')).toBeTrue();
      expect(lines.flatMap((l) => l.parts.flat()).some((s) => s.match)).toBeFalse();
    });

    it('shows the filtered answers with what met the filter marked', () => {
      const lines = responseLines(answers, [
        f(intDef, { filter: 'gt', value: 2 }),
        f(selectDef, 1),
        f(textDef, 'kita'),
      ]);
      expect(lines.map((l) => l.questionId)).toEqual(['q-text', 'q-select', 'q-int']);
      expect(render(lines[0].parts[0])).toBe('[Kita]platz gesucht');
      expect(lines[1].parts.map(render)).toEqual(['Wohnen', '[Finanzen]']);
      expect(lines[1].isSelect).toBeTrue();
      expect(lines[2].parts.map(render)).toEqual(['[3]']);
    });

    it('skips filtered questions the response has no answer to', () => {
      expect(responseLines([answer(textQ, { answerText: 'Kita' })], [f(dateDef, { filter: 'lt', value: day(2026, 1, 1) })])).toEqual([]);
    });
  });

  describe('contactDocFilterHit', () => {
    const themen = ContactDocumentationOptions['beratungsThemenAllgemein'];
    const doc: any = {
      id: 'd-1',
      artDerBetreuung: 1,
      beratungsThemenEltern: [],
      beratungsThemenKinder: [],
      beratungsThemenAllgemein: [themen[0].id, themen[1].id],
      zusammenfassung: 'Termin beim Jugendamt',
      dokumentation: 'Das Jugendamt hat angerufen.',
    };

    it('is undefined without filters the card can show', () => {
      expect(contactDocFilterHit(doc, [f(contactDefs['date'], { filter: 'lt', value: day(2027, 1, 1) })])).toBeUndefined();
    });

    it('marks the chosen topic among all topics of that field', () => {
      const hit = contactDocFilterHit(doc, [f(contactDefs['beratungsThemenAllgemein'], themen[1].id)])!;
      expect(hit.topics.length).toBe(1);
      expect(hit.topics[0].topics.map(render)).toEqual([themen[0].text, `[${themen[1].text}]`]);
    });

    it('marks the type of contact and the filtered words', () => {
      const hit = contactDocFilterHit(doc, [
        f(contactDefs['artDerBetreuung'], 1),
        f(contactDefs['zusammenfassung'], 'jugendamt'),
        f(contactDefs['dokumentation'], 'angerufen'),
      ])!;
      expect(render(hit.artDerBetreuung!)).toBe('[Telefonat]');
      expect(render(hit.zusammenfassung!)).toBe('Termin beim [Jugendamt]');
      expect(hit.dokumentation.map(render)).toEqual(['Das Jugendamt hat [angerufen].']);
    });
  });
});
