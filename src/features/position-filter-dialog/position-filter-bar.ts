import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { BoardOrientation } from '../../core/chess-models';
import { fenToPattern, patternToFen, PositionPattern } from '../../core/position-pattern';
import { PositionFilterDialog, PositionFilterDialogData } from './position-filter-dialog';

/**
 * The position filter's controls: a button that opens the board to build the
 * pattern on, the pattern as the board part of a FEN — which can be typed or
 * pasted as well as read — and a Clear button.
 */
@Component({
  selector: 'app-position-filter-bar',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'position-filter-bar', role: 'group', 'aria-label': 'Position filter' },
  template: `
    <button matButton="outlined" type="button" aria-haspopup="dialog" (click)="open()">
      <mat-icon>grid_on</mat-icon>
      Filter by position
    </button>
    <mat-form-field
      class="position-filter-bar__fen"
      appearance="outline"
      subscriptSizing="dynamic"
    >
      <mat-label>Board FEN</mat-label>
      <input
        matInput
        type="text"
        autocomplete="off"
        spellcheck="false"
        [formControl]="fenControl"
        [attr.aria-invalid]="invalid()"
        (keydown.escape)="revert()"
        (blur)="tidy()"
      />
      <!-- A button, so the explanation is reachable by keyboard as well as hover. -->
      <button
        matIconButton
        matSuffix
        type="button"
        class="position-filter-bar__help"
        aria-label="About this FEN"
        matTooltip="Only the board part of a FEN: the pieces to find, rank 8 first, a digit for that many squares left out, and x for a square that must be empty. Type or paste one here, or a whole FEN, whose other fields are ignored. It needn't be a legal position — it can have no kings, or several — since it only lists the squares a move's board must match."
      >
        <mat-icon>help_outline</mat-icon>
      </button>
      @if (invalid()) {
        <mat-hint class="position-filter-bar__error">Not eight ranks of eight squares.</mat-hint>
      }
    </mat-form-field>
    <button matButton type="button" (click)="pattern.set({})" [disabled]="!active()">
      <mat-icon>close</mat-icon>
      Clear
    </button>
  `,
  styles: `
    @use '@angular/material' as mat;

    :host {
      @include mat.form-field-density(-4);
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }

    /* Wide enough for a busy rank or two; the rest scrolls within the field. */
    .position-filter-bar__fen {
      flex: 0 1 20rem;
      min-width: 12rem;

      input {
        font-family: ui-monospace, monospace;
      }
    }

    .position-filter-bar__help {
      color: var(--mat-sys-on-surface-variant);
    }

    .position-filter-bar__error {
      color: var(--mat-sys-error);
    }
  `,
})
export class PositionFilterBar {
  private readonly dialog = inject(MatDialog);

  /** The pieces a board must have in place; empty when the filter is off. */
  readonly pattern = model<PositionPattern>({});
  /** Side the dialog's board is viewed from. */
  readonly orientation = input<BoardOrientation>('white');

  protected readonly active = computed(() => Object.keys(this.pattern()).length > 0);

  /** The pattern's FEN as typed; empty while the filter is off. */
  protected readonly fenControl = new FormControl('', { nonNullable: true });
  private readonly fenText = toSignal(this.fenControl.valueChanges, { initialValue: '' });

  /** Whether what's typed can't be read as a board; the filter then keeps its last pattern. */
  protected readonly invalid = computed(() => {
    const text = this.fenText().trim();
    return text.length > 0 && fenToPattern(text) === null;
  });

  constructor() {
    // Typing a board that reads applies it at once; an empty field turns the filter off.
    this.fenControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((text) => {
      const pattern = text.trim().length === 0 ? {} : fenToPattern(text);
      if (pattern && patternToFen(pattern) !== patternToFen(this.pattern())) {
        this.pattern.set(pattern);
      }
    });
    // A pattern from the board, Clear or the page shows in the field — unless
    // the field already says it, so what's being typed isn't rewritten.
    effect(() => {
      const pattern = this.pattern();
      untracked(() => {
        if (!this.says(pattern)) {
          this.fenControl.setValue(fenOf(pattern));
        }
      });
    });
  }

  /** Escape puts back the FEN of the filter in force. */
  protected revert(): void {
    this.fenControl.setValue(fenOf(this.pattern()));
  }

  /** Leaving a field that reads writes it out as {@link patternToFen} does, e.g. a full FEN's board part only. */
  protected tidy(): void {
    if (!this.invalid()) {
      this.revert();
    }
  }

  /** Whether the field's text reads as the pattern. */
  private says(pattern: PositionPattern): boolean {
    const text = this.fenControl.value.trim();
    const typed = text.length === 0 ? {} : fenToPattern(text);
    return typed !== null && patternToFen(typed) === patternToFen(pattern);
  }

  /** Opens the board to build the pattern on; Apply puts it in force. */
  protected open(): void {
    const data: PositionFilterDialogData = {
      pattern: this.pattern(),
      orientation: this.orientation(),
    };
    this.dialog
      .open<PositionFilterDialog, PositionFilterDialogData, PositionPattern>(PositionFilterDialog, {
        data,
        panelClass: 'position-filter-dialog-panel',
        width: '100vw',
        height: '100dvh',
        maxWidth: '100vw',
        maxHeight: '100dvh',
      })
      .afterClosed()
      .subscribe((pattern) => {
        if (pattern) {
          this.pattern.set(pattern);
        }
      });
  }
}

/** The pattern's FEN for the field; empty for no pattern, so the field reads as unused. */
function fenOf(pattern: PositionPattern): string {
  return Object.keys(pattern).length === 0 ? '' : patternToFen(pattern);
}
