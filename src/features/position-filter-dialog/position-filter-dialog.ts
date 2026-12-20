import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { pieceAssetPath } from '../../core/board-assets';
import { FILES, pieceName, placements } from '../../core/board-position';
import { BoardOrientation, PieceCode } from '../../core/chess-models';
import {
  describePattern,
  EMPTY_MARK,
  PatternMark,
  PositionPattern,
} from '../../core/position-pattern';
import { PgnPositionDialog } from './pgn-position-dialog';

/** What the dialog opens with: the pattern in force, and the side to view from. */
export interface PositionFilterDialogData {
  readonly pattern: PositionPattern;
  readonly orientation: BoardOrientation;
  /**
   * `filter` (the default) builds a search pattern, X squares and all;
   * `setup` sets up a board to keep, with pieces only.
   */
  readonly mode?: 'filter' | 'setup';
}

interface PaletteSide {
  readonly label: string;
  readonly pieces: readonly PatternMark[];
}

interface BoardSquare {
  readonly square: string;
  readonly light: boolean;
  readonly piece: PatternMark | null;
  readonly label: string;
  /** Rank number to print, on the left file only; empty elsewhere. */
  readonly rankLabel: string;
  /** File letter to print, on the bottom rank only; empty elsewhere. */
  readonly fileLabel: string;
}

/** A press on a piece that may become a drag: where it came from, and whether it has moved yet. */
interface PendingDrag {
  readonly piece: PatternMark;
  /** The square it was picked up from; null for a piece taken from the palette. */
  readonly source: string | null;
  readonly startX: number;
  readonly startY: number;
  moved: boolean;
}

/** How far a press must travel before it counts as a drag rather than a tap. */
const DRAG_THRESHOLD = 5;

/** The letters that place a piece while typing, as White's FEN letter. */
const TYPED_PIECES: Readonly<Record<string, PieceCode>> = {
  p: 'P',
  r: 'R',
  n: 'N',
  b: 'B',
  q: 'Q',
  k: 'K',
};

/** How each arrow key moves the targeted square on the board as seen: [rows, columns]. */
const ARROW_STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/**
 * Builds a position pattern on an empty board: drag pieces from the palette
 * onto squares, or — by keyboard or tap — select a piece and then a square.
 * Closes with the pattern on Apply, and with nothing on Cancel.
 */
@Component({
  selector: 'app-position-filter-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatRadioModule, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Letters pick pieces wherever focus is in the dialog, not only on the board.
  host: { '(keydown)': 'onKeydown($event)' },
  templateUrl: './position-filter-dialog.html',
  styleUrl: './position-filter-dialog.scss',
})
export class PositionFilterDialog {
  private readonly data = inject<PositionFilterDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<PositionFilterDialog, PositionPattern>);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = inject(MatDialog);

  /** Setting up a board to keep, rather than building a filter. */
  protected readonly setup = this.data.mode === 'setup';

  protected readonly palette: readonly PaletteSide[] = [
    { label: 'White pieces', pieces: ['K', 'Q', 'R', 'B', 'N', 'P'] },
    { label: 'Black pieces', pieces: ['k', 'q', 'r', 'b', 'n', 'p'] },
    // Dropped like a piece, an X asks for the square to be empty. A board that
    // is set up has no use for one.
    ...(this.setup ? [] : [{ label: 'Empty square', pieces: [EMPTY_MARK] } satisfies PaletteSide]),
  ];

  protected readonly pattern = signal<PositionPattern>({ ...this.data.pattern });
  /** The palette piece the next selected square receives; null when none is picked. */
  protected readonly selected = signal<PatternMark | null>(null);
  /** The piece following the pointer while a drag is under way. */
  protected readonly ghost = signal<{ piece: PatternMark; x: number; y: number } | null>(null);

  private drag: PendingDrag | null = null;

  /** The side a typed piece belongs to; letters are read without regard to case. */
  protected readonly typingColor = signal<'white' | 'black'>('white');
  /**
   * The square last selected on the board, which Delete empties and the arrow
   * keys move from; null when none is.
   */
  protected readonly target = signal<string | null>(null);

  protected readonly summary = computed(
    () =>
      describePattern(this.pattern()) ||
      (this.setup ? 'No pieces placed.' : 'No pieces placed. Apply to show every line.'),
  );

  protected readonly squares = computed<BoardSquare[]>(() => {
    const pattern = this.pattern();
    const black = this.data.orientation === 'black';
    const ranks = black ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const files = black ? [...FILES].reverse() : [...FILES];
    return ranks.flatMap((rank, row) =>
      files.map((file, col) => {
        const square = `${file}${rank}`;
        const piece = pattern[square] ?? null;
        return {
          square,
          // a1 is dark: a light square's file index and rank sum to an even number.
          light: (FILES.indexOf(file) + rank) % 2 === 0,
          piece,
          label:
            (piece
              ? `${square}, ${this.name(piece).toLowerCase()}`
              : `${square}, ${this.setup ? 'empty' : 'not in the filter'}`) +
            (square === this.target() ? ', selected' : ''),
          rankLabel: col === 0 ? String(rank) : '',
          fileLabel: row === 7 ? file : '',
        };
      }),
    );
  });

  protected isEmptyMark(mark: PatternMark): boolean {
    return mark === EMPTY_MARK;
  }

  /** A piece's image; the X for an empty square is drawn, not an image. */
  protected asset(piece: PatternMark): string {
    return piece === EMPTY_MARK ? '' : pieceAssetPath(piece);
  }

  protected name(piece: PatternMark): string {
    const name = piece === EMPTY_MARK ? 'must be empty' : pieceName(piece);
    return `${name[0].toUpperCase()}${name.slice(1)}`;
  }

  /** Picks a palette piece for the next square, or puts it back when picked already. */
  protected choose(piece: PatternMark): void {
    this.selected.update((current) => (current === piece ? null : piece));
  }

  /** Switches the color typed pieces take, and the picked piece along with it. */
  protected setTypingColor(color: 'white' | 'black'): void {
    this.typingColor.set(color);
    const picked = this.selected();
    if (picked && picked !== EMPTY_MARK) {
      this.selected.set(
        (color === 'white' ? picked.toUpperCase() : picked.toLowerCase()) as PieceCode,
      );
    }
  }

  /**
   * A selected square takes the picked piece, or gives it back when it already
   * holds it. With no piece picked, it is emptied. Either way it becomes the
   * square Delete empties and the arrow keys move from.
   */
  protected activate(square: string): void {
    this.target.set(square);
    // Not every browser focuses a button on click; typed keys follow focus.
    this.host.nativeElement.querySelector<HTMLElement>(`[data-square="${square}"]`)?.focus();
    const piece = this.selected();
    const current = this.pattern()[square];
    this.place(square, piece && piece !== current ? piece : null);
  }

  /** Keyboard presses arrive as clicks with no pointer detail; pointer taps are handled on release. */
  protected onPaletteClick(event: MouseEvent, piece: PatternMark): void {
    if (event.detail === 0) {
      this.choose(piece);
    }
  }

  protected onSquareClick(event: MouseEvent, square: string): void {
    if (event.detail === 0) {
      this.activate(square);
    }
  }

  protected onPointerDown(
    event: PointerEvent,
    piece: PatternMark | null,
    source: string | null,
  ): void {
    if (event.button !== 0) {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    // Keep receiving the drag wherever the pointer goes.
    target.setPointerCapture?.(event.pointerId);
    // An empty square can't be dragged, but a tap on it still selects it.
    this.drag = piece
      ? { piece, source, startX: event.clientX, startY: event.clientY, moved: false }
      : null;
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD
    ) {
      return;
    }
    drag.moved = true;
    this.ghost.set({ piece: drag.piece, x: event.clientX, y: event.clientY });
  }

  /** A press on a square that never moved is a tap, and selects the square. */
  protected onSquarePointerUp(event: PointerEvent, square: string): void {
    if (event.button === 0 && !this.endDrag(event)) {
      this.activate(square);
    }
  }

  /** A press on a palette piece that never moved is a tap, and picks the piece. */
  protected onPalettePointerUp(event: PointerEvent, piece: PatternMark): void {
    if (event.button === 0 && !this.endDrag(event)) {
      this.choose(piece);
    }
  }

  /**
   * Ends a press, dropping a dragged piece on the square under the pointer —
   * off the board, a piece taken from a square is removed. Returns false when
   * the press never became a drag.
   */
  private endDrag(event: PointerEvent): boolean {
    const drag = this.drag;
    this.drag = null;
    if (!drag?.moved) {
      return false;
    }
    this.ghost.set(null);
    const square = this.squareAt(event.clientX, event.clientY);
    this.pattern.update((pattern) => {
      const next = { ...pattern };
      if (drag.source) {
        delete next[drag.source];
      }
      if (square) {
        next[square] = drag.piece;
      }
      return next;
    });
    return true;
  }

  /**
   * A piece's letter (either case) picks that piece, in the chosen color, as if
   * from the palette; X picks the empty-square mark. Only the next square
   * selected takes it: the square already selected keeps what it has.
   * Delete or Backspace empties the selected square, and, while a square has focus,
   * the arrow keys move it (elsewhere they're left to the radio buttons).
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const square = this.target();
    const key = event.key.toLowerCase();
    const step = ARROW_STEPS[event.key];
    if (key in TYPED_PIECES || (key === 'x' && !this.setup)) {
      const piece = TYPED_PIECES[key];
      const mark: PatternMark = !piece
        ? EMPTY_MARK
        : this.typingColor() === 'white'
          ? piece
          : (piece.toLowerCase() as PieceCode);
      event.preventDefault();
      this.selected.set(mark);
    } else if (square && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      this.place(square, null);
    } else if (
      square &&
      step &&
      event.target instanceof HTMLElement &&
      event.target.closest('[data-square]')
    ) {
      event.preventDefault();
      this.moveTarget(square, step);
    }
  }

  /** Moves the target one square in the direction seen on screen, and focus with it. */
  private moveTarget(square: string, [rows, cols]: readonly [number, number]): void {
    const squares = this.squares();
    const index = squares.findIndex((s) => s.square === square);
    const row = Math.floor(index / 8) + rows;
    const col = (index % 8) + cols;
    if (index < 0 || row < 0 || row > 7 || col < 0 || col > 7) {
      return;
    }
    const next = squares[row * 8 + col].square;
    this.target.set(next);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
  }

  protected onPointerCancel(): void {
    this.drag = null;
    this.ghost.set(null);
  }

  protected clear(): void {
    this.pattern.set({});
    this.selected.set(null);
    this.target.set(null);
  }

  protected apply(): void {
    this.dialogRef.close(this.pattern());
  }

  /**
   * Asks for a PGN, and on Apply puts the position after its last move on the
   * board in place of what's there. Cancel leaves the board as it was.
   */
  protected fromPgn(): void {
    this.dialog
      .open<PgnPositionDialog, undefined, string>(PgnPositionDialog, {
        width: '36rem',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((fen) => {
        if (fen) {
          this.pattern.set(Object.fromEntries(placements(fen)) as PositionPattern);
          this.target.set(null);
        }
      });
  }

  private place(square: string, piece: PatternMark | null): void {
    this.pattern.update((pattern) => {
      const next = { ...pattern };
      if (piece) {
        next[square] = piece;
      } else {
        delete next[square];
      }
      return next;
    });
  }

  private squareAt(x: number, y: number): string | null {
    const element = this.document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-square]');
    return element?.dataset['square'] ?? null;
  }
}
