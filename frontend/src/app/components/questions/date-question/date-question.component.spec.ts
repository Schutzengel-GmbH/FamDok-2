import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DateQuestionComponent } from './date-question.component';
import { buildQuestion } from 'src/app/testing/fixtures';

describe('DateQuestionComponent', () => {
  let component: DateQuestionComponent;
  let fixture: ComponentFixture<DateQuestionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DateQuestionComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DateQuestionComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.componentRef.setInput('question', buildQuestion());
    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  it('is invalid when required and unanswered', () => {
    fixture.componentRef.setInput('question', buildQuestion({ required: true }));
    fixture.detectChanges();

    expect(component.answerValid).toBeFalse();
    expect(component.reason).toContain('nicht optional');
  });

  it('becomes valid and updates the answer when a date is selected', () => {
    const question = buildQuestion({ required: true });
    fixture.componentRef.setInput('question', question);
    fixture.detectChanges();

    component.onModelChange({ year: 2026, month: 3, day: 15 });

    expect(component.answerValid).toBeTrue();
    expect(component.answer()?.answerDate).toEqual(new Date(2026, 2, 15));
    expect(component.answer()?.questionId).toBe(question.id);
  });

  it('keeps partially typed text, clears the date and marks it invalid', () => {
    fixture.componentRef.setInput('question', buildQuestion({ required: false }));
    fixture.componentRef.setInput('answer', { answerDate: new Date(2026, 2, 15) });
    fixture.detectChanges();

    component.onModelChange('15.03.');

    expect(component.model()).toBe('15.03.');
    expect(component.answer()?.answerDate).toBeNull();
    expect(component.answerValid).toBeFalse();
  });

  it('clears the answer date when the input is emptied', () => {
    fixture.componentRef.setInput('question', buildQuestion({ required: true }));
    fixture.componentRef.setInput('answer', { answerDate: new Date(2026, 2, 15) });
    fixture.detectChanges();

    component.onModelChange(null);

    expect(component.answer()?.answerDate).toBeNull();
    expect(component.answerValid).toBeFalse();
    expect(component.reason).toContain('nicht optional');
  });

  it('takes over a date typed into the input character by character', async () => {
    fixture.componentRef.setInput('question', buildQuestion({ required: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');

    for (let i = 1; i <= '15.03.2026'.length; i++) {
      input.value = '15.03.2026'.slice(0, i);
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      await fixture.whenStable();
      if (i < '15.03.2026'.length) {
        expect(input.value).toBe('15.03.2026'.slice(0, i));
        expect(component.answer()?.answerDate).toBeNull();
      }
    }

    expect(component.answer()?.answerDate).toEqual(new Date(2026, 2, 15));
    expect(component.answerValid).toBeTrue();
    expect(input.value).toBe('15.03.2026');
  });

  it('is valid when not required and unanswered', () => {
    fixture.componentRef.setInput('question', buildQuestion({ required: false }));
    fixture.detectChanges();

    expect(component.answerValid).toBeTrue();
    expect(component.reason).toBe('');
  });

  it('seeds the model from an existing answer date', () => {
    fixture.componentRef.setInput('question', buildQuestion());
    fixture.componentRef.setInput('answer', { answerDate: new Date(2026, 2, 15) });
    fixture.detectChanges();

    expect(component.model()).toEqual({ year: 2026, month: 3, day: 15 });
  });

  it('toNgbDateStruct falls back to today when given no date', () => {
    fixture.componentRef.setInput('question', buildQuestion());
    fixture.detectChanges();
    const today = new Date();

    const struct = component.toNgbDateStruct(undefined);

    expect(struct).toEqual({
      year: today.getFullYear(),
      month: today.getMonth() + 1,
      day: today.getDate(),
    });
  });
});
