import { ChangeDetectionStrategy, Component, computed, effect, model, untracked } from '@angular/core';
import { map } from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import {
  MoveQuery,
  parseMoveNotation,
  parsePieceLetter,
  parseSquare,
} from '../../core/move-search';

/** What is typed into the filter, read: nothing yet, a move to find, or what is wrong. */
type Reading =
  | { readonly query: MoveQuery }
  | { readonly errors: { notation?: string; piece?: string; from?: string; to?: string } }
  | null;

/**
 * The move filter's controls: one move, named by its notation (`Nf3`,
 * `5… O-O`) or by the letter of its piece, its start square and its end
 * square, any of the three left blank for any.
 */
@Component({
  selector: 'app-move-filter',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'move-filter', role: 'group', 'aria-label': 'Move filter' },
  template: `
    <form [formGroup]="form" class="move-filter__form" (keydown.escape)="clear()">
      <mat-button-toggle-group
        formControlName="mode"
        aria-label="Filter by move, named by"
        hideSingleSelectionIndicator
      >
        <mat-button-toggle value="notation">Notation</mat-button-toggle>
        <mat-button-toggle value="squares">Squares</mat-button-toggle>
      </mat-button-toggle-group>
      @if (mode() === 'notation') {
        <mat-form-field class="move-filter__notation" appearance="outline" subscriptSizing="dynamic">
          <mat-label>Filter by move</mat-label>
          <input
            matInput
            formControlName="notation"
            autocomplete="off"
            spellcheck="false"
            aria-describedby="move-filter-notation-hint"
            [attr.aria-invalid]="!!errors().notation"
          />
          <span id="move-filter-notation-hint" class="move-filter__hidden">
            Notation of one move, such as Nf3, exd5 or O-O; put its number first, as in 5. Qd2 or
            5... O-O, for only that move of the game.
          </span>
          @if (errors().notation; as error) {
            <mat-hint class="move-filter__error">{{ error }}</mat-hint>
          }
        </mat-form-field>
      } @else {
        <mat-form-field class="move-filter__piece" appearance="outline" subscriptSizing="dynamic">
          <mat-label>Piece</mat-label>
          <input
            matInput
            formControlName="piece"
            maxlength="1"
            autocomplete="off"
            spellcheck="false"
            aria-describedby="move-filter-piece-hint"
            [attr.aria-invalid]="!!errors().piece"
          />
          <span id="move-filter-piece-hint" class="move-filter__hidden">
            K, Q, R, B, N or P; blank for any piece.
          </span>
          @if (errors().piece; as error) {
            <mat-hint class="move-filter__error">{{ error }}</mat-hint>
          }
        </mat-form-field>
        <mat-form-field class="move-filter__square" appearance="outline" subscriptSizing="dynamic">
          <mat-label>From</mat-label>
          <input
            matInput
            formControlName="from"
            maxlength="2"
            autocomplete="off"
            spellcheck="false"
            aria-describedby="move-filter-square-hint"
            [attr.aria-invalid]="!!errors().from"
          />
          @if (errors().from; as error) {
            <mat-hint class="move-filter__error">{{ error }}</mat-hint>
          }
        </mat-form-field>
        <mat-form-field class="move-filter__square" appearance="outline" subscriptSizing="dynamic">
          <mat-label>To</mat-label>
          <input
            matInput
            formControlName="to"
            maxlength="2"
            autocomplete="off"
            spellcheck="false"
            aria-describedby="move-filter-square-hint"
            [attr.aria-invalid]="!!errors().to"
          />
          @if (errors().to; as error) {
            <mat-hint class="move-filter__error">{{ error }}</mat-hint>
          }
        </mat-form-field>
        <span id="move-filter-square-hint" class="move-filter__hidden">
          A square such as e4; blank for any square.
        </span>
      }
      <button matButton type="button" (click)="clear()" [disabled]="reading() === null">
        <mat-icon>close</mat-icon>
        Clear
      </button>
    </form>
  `,
  styles: `
    @use '@angular/material' as mat;

    :host {
      display: block;
      min-width: 0;
    }

    .move-filter__form {
      @include mat.form-field-density(-4);
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 0.5rem;
    }

    .move-filter__notation {
      flex: 0 1 12rem;
      min-width: 9rem;
    }

    .move-filter__piece {
      width: 5rem;
    }

    .move-filter__square {
      width: 5.5rem;
    }

    .move-filter__error {
      color: var(--mat-sys-error);
    }

    /* Read by screen readers as each field's description; out of sight. */
    .move-filter__hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class MoveFilter {
  /** The move to find; null while the filter is off or what's typed isn't a move yet. */
  readonly query = model<MoveQuery | null>(null);

  protected readonly form = new FormGroup({
    mode: new FormControl<'notation' | 'squares'>('notation', { nonNullable: true }),
    notation: new FormControl('', { nonNullable: true }),
    piece: new FormControl('', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
  });

  private readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  protected readonly mode = computed(() => this.value().mode);

  /** What's typed for the chosen way of naming the move, read. */
  protected readonly reading = computed(() => readForm(this.value()));

  protected readonly errors = computed(() => {
    const reading = this.reading();
    return reading && 'errors' in reading ? reading.errors : {};
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const reading = readForm(this.form.getRawValue());
      this.query.set(reading && 'query' in reading ? reading.query : null);
    });
    // Another filter put in force cleared this one: empty the fields to match.
    effect(() => {
      if (this.query() === null) {
        const reading = untracked(this.reading);
        if (reading && 'query' in reading) {
          untracked(() => this.clearFields());
        }
      }
    });
  }

  protected clear(): void {
    this.clearFields();
  }

  private clearFields(): void {
    this.form.patchValue({ notation: '', piece: '', from: '', to: '' });
  }
}

/** Reads the fields of the form's mode: nothing typed, a move, or what is wrong with it. */
function readForm(value: {
  mode: 'notation' | 'squares';
  notation: string;
  piece: string;
  from: string;
  to: string;
}): Reading {
  if (value.mode === 'notation') {
    const text = value.notation.trim();
    if (text.length === 0) {
      return null;
    }
    const query = parseMoveNotation(text);
    return query ? { query } : { errors: { notation: 'Not one move in notation.' } };
  }
  const [pieceText, fromText, toText] = [value.piece, value.from, value.to].map((t) => t.trim());
  if (!pieceText && !fromText && !toText) {
    return null;
  }
  const piece = pieceText ? parsePieceLetter(pieceText) : null;
  const from = fromText ? parseSquare(fromText) : null;
  const to = toText ? parseSquare(toText) : null;
  const errors = {
    ...(pieceText && !piece ? { piece: 'K, Q, R, B, N or P.' } : {}),
    ...(fromText && !from ? { from: 'Not a square.' } : {}),
    ...(toText && !to ? { to: 'Not a square.' } : {}),
  };
  return Object.keys(errors).length > 0
    ? { errors }
    : { query: { kind: 'squares', piece, from, to } };
}
