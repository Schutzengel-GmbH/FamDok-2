import {
  Component,
  inject,
  input,
  output,
  signal,
  TemplateRef,
} from '@angular/core';
import {
  makeNumberQuestionFilter,
  NumFieldFilter,
} from 'src/app/util/filterUtils';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { FormsModule } from '@angular/forms';
import { NumberFilterInput } from 'src/app/components/filter-inputs/number-filter/number-filter.component';
import { QuestionModel as Question } from '../../../../../../../shared/generated/prisma/models';
import type { AnswerWhere } from '../../../../../../../shared/api';

@Component({
  selector: 'app-num-question-filter',
  standalone: true,
  templateUrl: './num-question-filter.component.html',
  imports: [FormsModule, NumberFilterInput],
})
export class NumQuestionFilter {
  question = input.required<Question>();
  filterChanged = output<AnswerWhere>();

  private modalService = inject(NgbModal);
  filterInput: NumFieldFilter | undefined = undefined;
  active = signal(false);

  apply() {
    this.active.set(true);
    if (!this.filterInput) this.filterChanged.emit({});
    else
      this.filterChanged.emit(
        makeNumberQuestionFilter({
          question: this.question(),
          filter: this.filterInput,
        }),
      );
  }

  cancel() {
    this.active.set(false);
    this.filterInput = undefined;
    this.filterChanged.emit({});
  }

  open(modal: TemplateRef<any>) {
    this.modalService.open(modal).result.then(
      (result) => {
        if (result === 'apply') this.apply();
        else this.cancel();
      },
      () => {
        // dismissed via Escape: leave the filter unchanged
      },
    );
  }
}
