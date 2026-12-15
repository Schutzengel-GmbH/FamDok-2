import { Component, inject } from '@angular/core';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';

@Component({
  selector: 'app-confirm-dialog-container',
  templateUrl: './confirm-dialog-container.component.html',
  standalone: true,
  host: {
    class: 'confirm-modal position-fixed top-0 end-0 p-2',
    style: 'z-index: 9001',
    // Document-level because the dialog has no focused element to receive key events.
    '(document:keydown.escape)': 'onEscape($event)',
  },
})
export class ConfirmDialogContainer {
  protected readonly dialogService = inject(ConfirmDialogService);

  protected onEscape(event: Event) {
    if (this.dialogService.openDialogs().length === 0) return;
    // Escape belongs to the dialog only; keep other Escape handlers from also reacting to it.
    event.stopImmediatePropagation();
    this.dialogService.cancelTopmost();
  }
}
