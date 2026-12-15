import {
  Component,
  effect,
  Input,
  linkedSignal,
  model,
  OnInit,
} from '@angular/core';
import {
  NgbDateParserFormatter,
  NgbDatepickerModule,
  NgbDateStruct,
} from '@ng-bootstrap/ng-bootstrap';
import { FormsModule } from '@angular/forms';
import { NgbDateDeParserFormatter } from 'src/app/util/NgbDatePickerFormatter';
import {
  AnswerModel as Answer,
  QuestionModel as Question,
} from '../../../../../../shared/generated/prisma/models';

@Component({
  selector: 'app-date-question',
  templateUrl: './date-question.component.html',
  standalone: true,
  imports: [FormsModule, NgbDatepickerModule],
  providers: [
    { provide: NgbDateParserFormatter, useClass: NgbDateDeParserFormatter },
  ],
})
export class DateQuestionComponent implements OnInit {
  @Input({ required: true }) question!: Question;

  answer = model<Partial<Answer>>();
  // Wert des Eingabefelds: ein gültiges Datum oder (während des Tippens bzw.
  // bei ungültiger Eingabe) der rohe Text. Der rohe Text wird beibehalten,
  // damit das Feld beim Tippen nicht geleert wird.
  model = linkedSignal<
    Date | null | undefined,
    NgbDateStruct | string | null
  >({
    source: () => this.answer()?.answerDate,
    computation: (date, previous) => {
      if (date) return this.toNgbDateStruct(date);
      if (typeof previous?.value === 'string') return previous.value;
      return null;
    },
  });

  answerValid!: boolean;
  reason = '';

  constructor() {
    effect(() => this.validate());
  }

  ngOnInit() {
    this.validate();
  }

  validate() {
    if (typeof this.model() === 'string') {
      this.reason = 'Bitte ein gültiges Datum im Format TT.MM.JJJJ eingeben.';
      this.answerValid = false;
      return;
    }
    if (this.question.required && !this.answer()?.answerDate) {
      this.reason = 'Die Frage ist nicht optional.';
      this.answerValid = false;
      return;
    }
    this.reason = '';
    this.answerValid = true;
  }

  // Wird sowohl bei Auswahl im Kalender als auch beim Tippen aufgerufen.
  // Der Datepicker liefert ein NgbDateStruct für gültige Eingaben, null für
  // ein leeres Feld und sonst den rohen Text.
  onModelChange(value: NgbDateStruct | string | null) {
    this.model.set(value);

    const answerDate =
      value && typeof value === 'object'
        ? new Date(value.year, value.month - 1, value.day)
        : null;

    this.answer.update((a) => ({
      ...a,
      questionId: this.question.id,
      answerDate,
    }));
    this.validate();
  }

  toNgbDateStruct(date: Date | undefined | null) {
    if (!date) date = new Date();
    else date = new Date(date);
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
    };
  }
}
