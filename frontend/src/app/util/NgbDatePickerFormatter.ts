import { Injectable } from '@angular/core';
import {
  NgbDateParserFormatter,
  NgbDateStruct,
} from '@ng-bootstrap/ng-bootstrap';

@Injectable()
export class NgbDateDeParserFormatter extends NgbDateParserFormatter {
  // Wird vom Datepicker bei jeder Eingabe aufgerufen, also auch mit halb
  // getippten Werten wie "1", "10.1" oder "10.11.20". Für alles, was (noch)
  // kein vollständiges Datum TT.MM.JJJJ ist, wird null zurückgegeben; der
  // Datepicker markiert die Eingabe dann als ungültig. Ob es den Tag gibt
  // (z. B. 31.02.), prüft der Datepicker selbst.
  override parse(value: string): NgbDateStruct | null {
    const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value?.trim() ?? '');
    if (!match) return null;

    return {
      day: parseInt(match[1], 10),
      month: parseInt(match[2], 10),
      year: parseInt(match[3], 10),
    };
  }
  override format(date: NgbDateStruct | null): string {
    if (!date) return '';
    const { year, month, day } = date;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(day)}.${pad(month)}.${year}`;
  }
}
