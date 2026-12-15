import { Component, inject, input, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ExportService } from 'src/app/services/export.service';
import { ContactDocumentationService } from 'src/app/services/contact-documentation.service';
import { ContactDocumentationOptions } from '../../../../../shared/sharedGlobals';
import { FullContactDocumentation } from '../../../../../shared/types';
import {
  caseIdentifierPipe,
  familyNamePipe,
  userPipe,
} from 'src/app/util/tableTransformPipes';
import { ContactDocSearchHit } from 'src/app/util/contactDocSearch';
import { HighlightedText } from '../highlighted-text/highlighted-text.component';

@Component({
  selector: 'app-contact-brief',
  standalone: true,
  imports: [DatePipe, RouterLink, HighlightedText],
  templateUrl: './contact-brief.component.html',
  styleUrl: './contact-brief.component.scss',
})
export class ContactBrief implements OnInit {
  documentationService = inject(ContactDocumentationService);
  /** Builds the PDF in the browser, where the documentation can be decrypted. */
  exportService = inject(ExportService);
  doc = input.required<FullContactDocumentation>();
  hasWarning = input<boolean>(false);
  readOnly = input(false);
  /** When set, the card shows where a keyword search matched instead of the plain summary. */
  searchHit = input<ContactDocSearchHit>();
  /** Shows which family the contact belongs to, for lists outside the family detail view. */
  showFamily = input(false);
  /**
   * For anonymized roles: the case has no family, so it is shown by its identifier and not
   * linked to the family view, which these roles can't open.
   */
  anon = input(false);
  link!: string;

  ngOnInit() {
    this.link = `/contact-documentation/${this.doc().caseId}/${this.doc().id}`;
  }

  userPipe = userPipe;
  familyNamePipe = familyNamePipe;
  caseIdentifierPipe = caseIdentifierPipe;

  artString() {
    if (this.doc().artDerBetreuung == null) return '';
    return ContactDocumentationOptions['artDerBetreuung'].at(
      this.doc().artDerBetreuung!,
    )!.text;
  }

  durationString() {
    if (this.doc().start && this.doc().end)
      return `Von ${this.doc().start?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–${this.doc().end?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} Uhr`;
    else
      return this.doc().duration
        ? 'Dauer: ' + this.doc().duration + ' Minuten'
        : '';
  }
}
