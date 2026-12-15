import { Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  NgbDateAdapter,
  NgbDateNativeAdapter,
  NgbDateParserFormatter,
  NgbInputDatepicker,
} from '@ng-bootstrap/ng-bootstrap';
import { NgbDateDeParserFormatter } from 'src/app/util/NgbDatePickerFormatter';
import { DateFieldFilter, NumFieldFilter } from 'src/app/util/filterUtils';
import { FilterDef, FilterValue } from 'src/app/util/formSearch';

type Operator = NumFieldFilter['filter'];

/**
 * The value input of one filter on the form search page: a text field, a choice of options, or
 * an operator with one or two numbers or dates.
 */
@Component({
  selector: 'app-search-filter-input',
  standalone: true,
  imports: [FormsModule, NgbInputDatepicker],
  providers: [
    { provide: NgbDateAdapter, useClass: NgbDateNativeAdapter },
    { provide: NgbDateParserFormatter, useClass: NgbDateDeParserFormatter },
  ],
  templateUrl: './search-filter-input.component.html',
  styleUrl: './search-filter-input.component.scss',
})
export class SearchFilterInput {
  def = input.required<FilterDef>();
  value = model<FilterValue | undefined>();

  readonly numberOperators: { value: Operator; label: string }[] = [
    { value: 'equals', label: 'ist gleich' },
    { value: 'gt', label: 'größer als' },
    { value: 'gte', label: 'größer oder gleich' },
    { value: 'lt', label: 'kleiner als' },
    { value: 'lte', label: 'kleiner oder gleich' },
    { value: 'range', label: 'zwischen' },
  ];

  readonly dateOperators: { value: Operator; label: string }[] = [
    { value: 'equals', label: 'am' },
    { value: 'gt', label: 'nach dem' },
    { value: 'gte', label: 'am oder nach dem' },
    { value: 'lt', label: 'vor dem' },
    { value: 'lte', label: 'am oder vor dem' },
    { value: 'range', label: 'zwischen' },
  ];

  protected text = computed(() => {
    const v = this.value();
    return typeof v === 'string' ? v : '';
  });

  protected option = computed(() => {
    const v = this.value();
    return typeof v === 'number' ? v : undefined;
  });

  private range = computed(
    () => this.value() as NumFieldFilter | DateFieldFilter | undefined,
  );

  protected operator = computed<Operator>(() => this.range()?.filter ?? 'equals');
  protected isRange = computed(() => this.operator() === 'range');

  /** The (first) number or date. */
  protected first = computed(() => {
    const v = this.range()?.value;
    return Array.isArray(v) ? v[0] : v;
  });

  /** The upper end of a range. */
  protected second = computed(() => {
    const v = this.range()?.value;
    return Array.isArray(v) ? v[1] : undefined;
  });

  setText(event: Event) {
    this.value.set((event.target as HTMLInputElement).value);
  }

  setOption(id: number | undefined) {
    this.value.set(id);
  }

  setOperator(event: Event) {
    const op = (event.target as HTMLSelectElement).value as Operator;
    const first = this.first();
    const empty = this.def().input === 'number' ? NaN : undefined;
    this.value.set({
      filter: op,
      value: op === 'range' ? [first ?? empty, this.second() ?? empty] : (first ?? empty),
    } as NumFieldFilter | DateFieldFilter);
  }

  setNumber(event: Event, index: 0 | 1) {
    this.setPart((event.target as HTMLInputElement).valueAsNumber, index);
  }

  setDate(date: Date | null | undefined, index: 0 | 1) {
    this.setPart(date ?? undefined, index);
  }

  private setPart(part: number | Date | undefined, index: 0 | 1) {
    const op = this.operator();
    if (op !== 'range') {
      this.value.set({ filter: op, value: part } as NumFieldFilter | DateFieldFilter);
      return;
    }
    const pair = [this.first(), this.second()];
    pair[index] = part;
    this.value.set({ filter: op, value: pair } as NumFieldFilter | DateFieldFilter);
  }
}
