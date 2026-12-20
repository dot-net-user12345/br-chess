import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ChessService } from '../../core/chess-service';

/**
 * Asks for a PGN and closes with the FEN of the position after its last move.
 * Cancel closes with nothing. It opens blank every time: nothing typed is kept.
 */
@Component({
  selector: 'app-pgn-position-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Start from a PGN</h2>
    <form (submit)="$event.preventDefault(); apply()">
      <mat-dialog-content>
        <p id="pgn-position-help" class="pgn-position__help">
          The board is set to the position after the PGN's last move.
        </p>
        <mat-form-field class="pgn-position__field">
          <mat-label>PGN</mat-label>
          <textarea
            matInput
            cdkFocusInitial
            rows="8"
            [formControl]="pgnControl"
            aria-describedby="pgn-position-help"
            [attr.aria-invalid]="error() ? true : null"
            (input)="error.set(null)"
          ></textarea>
          @if (error(); as error) {
            <mat-hint class="pgn-position__error" role="alert">{{ error }}</mat-hint>
          }
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>Cancel</button>
        <button matButton="filled" type="submit">Apply</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .pgn-position__help {
      margin: 0 0 1rem;
      color: var(--mat-sys-on-surface-variant);
    }

    .pgn-position__field {
      width: 100%;
    }

    .pgn-position__error {
      color: var(--mat-sys-error);
    }
  `,
})
export class PgnPositionDialog {
  private readonly chess = inject(ChessService);
  private readonly dialogRef = inject(MatDialogRef<PgnPositionDialog, string>);

  protected readonly pgnControl = new FormControl('', { nonNullable: true });
  /** Why the PGN couldn't be read; null until Apply finds a problem. */
  protected readonly error = signal<string | null>(null);

  /** Closes with the last position's FEN, or says what's wrong with the PGN. */
  protected apply(): void {
    const text = this.pgnControl.value;
    if (text.trim().length === 0) {
      this.error.set('Enter a PGN.');
      return;
    }
    const result = this.chess.parsePgn(text);
    const last = result.positions.at(-1);
    if (!result.valid || !last) {
      this.error.set(result.error ?? 'This PGN could not be read.');
      return;
    }
    this.dialogRef.close(last.fen);
  }
}
