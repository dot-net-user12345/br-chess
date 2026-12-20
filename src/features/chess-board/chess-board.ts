import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { ChessService } from '../../core/chess-service';
import { NextMovePreference } from '../../core/next-move-preference';
import { BoardOrientation, PieceCode } from '../../core/chess-models';
import {
  arrowLabelBadge,
  BoardMove,
  DIVERGENT_MOVE_COLOR,
  fileLabels,
  flipPoint,
  moveArrowGeometry,
  MOVE_ARROW_COLOR,
  NEXT_MOVE_COLORS,
  NEXT_MOVE_STEM_DASH,
  NEXT_MOVE_STEM_WIDTH,
  pieceAssetPath,
  PIECE_OUTLINE_DASH,
  PIECE_OUTLINE_SIZE,
  PIECE_OUTLINE_STROKE,
  PIECE_OUTLINES,
  Point,
  rankLabels,
  squareCrossGeometry,
} from '../../core/board-assets';
import {
  arrowColor as drawnArrowColor,
  arrowLabel as drawnArrowLabel,
  arrowStyle as drawnArrowStyle,
  ArrowStyle,
  BoardDrawing,
  DEFAULT_ARROW_STYLE,
  DEFAULT_DRAWING_COLOR,
  DEFAULT_SQUARE_MARK,
  DRAWING_COLORS,
  DrawingColor,
  EMPTY_DRAWING,
  gridIndex,
  outlinePiece,
  squareAt,
  squareColor,
  squareMark,
  SquareMark,
  toggleArrow,
  toggleSquare,
} from '../../core/board-drawing';

interface RenderedSquare {
  readonly light: boolean;
  readonly piece: PieceCode | null;
  readonly asset: string | null;
  readonly label: string;
  /** Rank number to print, on the left file only; empty elsewhere. */
  readonly rankLabel: string;
  /** File letter to print, on the bottom rank only; empty elsewhere. */
  readonly fileLabel: string;
}

interface RenderedArrow {
  readonly shaftFrom: { readonly x: number; readonly y: number };
  readonly shaftTo: { readonly x: number; readonly y: number };
  /** The filled head's corners; '' for a hollow arrow. */
  readonly headPoints: string;
  readonly strokeWidth: number;
  /** A hollow arrow's whole outline, stroked and unfilled; '' for a solid arrow. */
  readonly outlinePoints: string;
}

/** A user-drawn arrow, ready to render in its own color. */
interface DrawnArrow extends RenderedArrow {
  readonly color: string;
  /** The number on the shaft, drawn in a disc of the arrow's color; null for none. */
  readonly badge: {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
    readonly fontSize: number;
    readonly text: string;
    readonly textColor: string;
  } | null;
}

/** A piece's dashed outline over a square, ready to render. */
interface RenderedOutline {
  /** Places and scales the 45-unit outline onto its square of the 8×8 board. */
  readonly transform: string;
  readonly paths: readonly string[];
  readonly color: string;
}

/** An X over a square, ready to render: two strokes in the square's color. */
interface RenderedCross {
  readonly lines: readonly {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  }[];
  readonly strokeWidth: number;
  readonly color: string;
}

/**
 * Another move of the line placed on the board: a small tag at the top of its
 * square that draws the move's arrow while hovered.
 */
export interface BoardMoveTag {
  readonly ply: number;
  /** How the move is written on its tag, e.g. `5. Qd2`. */
  readonly label: string;
  /** The square the tag sits on. */
  readonly square: string;
  readonly from: string;
  readonly to: string;
  /** Whether the move comes before or after this board's position. */
  readonly when: 'past' | 'future';
}

/** Past moves are tagged baby blue, future moves light green; dark text reads on both. */
export const MOVE_TAG_COLORS: Readonly<
  Record<BoardMoveTag['when'], { readonly tag: string; readonly arrow: string }>
> = {
  past: { tag: '#89cff0', arrow: 'rgba(80, 175, 230, 0.9)' },
  future: { tag: '#98e698', arrow: 'rgba(76, 190, 90, 0.9)' },
};

/** The tags sharing one square, stacked from its top edge. */
interface RenderedTagGroup {
  readonly left: string;
  readonly top: string;
  readonly tags: readonly (BoardMoveTag & { readonly background: string })[];
}

const PIECE_NAMES: Record<string, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

/**
 * Renders a single chess position (from a FEN) as an 8x8 grid of piece images,
 * labeled with its rank and file coordinates, with an optional move arrow from
 * the `from` square to the `to` square, dashed arrows with hollow heads for the
 * line's next moves (the next one green, the one after it teal), and
 * any user drawing (marked squares and lines) laid over it. When `drawable`,
 * right-clicking a square marks it — tinted or crossed with an X — and
 * right-dragging draws an arrow between two squares, either solid or a
 * hollow outline.
 */
@Component({
  selector: 'app-chess-board',
  imports: [NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'chess-board',
    '[class.chess-board--divergent]': 'highlighted()',
    '[class.chess-board--drawable]': 'drawable()',
    '[style.--board-highlight-color]': 'highlighted() ? highlightHue() : null',
    '[attr.aria-label]': 'ariaLabel()',
    role: 'img',
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerUp($event)',
    '(pointercancel)': 'dragFrom.set(null)',
    '(contextmenu)': 'onContextMenu($event)',
  },
  template: `
    @for (square of squares(); track $index) {
      <span
        class="square"
        [class.light]="square.light"
        [class.dark]="!square.light"
        [class.square--destination]="$index === destinationIndex()"
        [class.square--marked]="markedFills().has($index)"
        [style.--square-fill]="markedFills().get($index)"
        aria-hidden="true"
      >
        @if (square.rankLabel) {
          <span class="square__coord square__coord--rank">{{ square.rankLabel }}</span>
        }
        @if (square.fileLabel) {
          <span class="square__coord square__coord--file">{{ square.fileLabel }}</span>
        }
        @if (square.asset) {
          <img [ngSrc]="square.asset" width="45" height="45" [alt]="square.label" />
        }
      </span>
    }
    @if (
      arrow() ||
      nextArrows().length > 0 ||
      drawnArrows().length > 0 ||
      crosses().length > 0 ||
      outlines().length > 0 ||
      tagArrow()
    ) {
      <svg class="chess-board__arrow" viewBox="0 0 8 8" aria-hidden="true">
        @for (cross of crosses(); track $index) {
          @for (stroke of cross.lines; track $index) {
            <line
              [attr.x1]="stroke.x1"
              [attr.y1]="stroke.y1"
              [attr.x2]="stroke.x2"
              [attr.y2]="stroke.y2"
              [attr.stroke]="cross.color"
              [attr.stroke-width]="cross.strokeWidth"
              stroke-linecap="round"
            />
          }
        }
        @for (outline of outlines(); track $index) {
          <g
            [attr.transform]="outline.transform"
            fill="none"
            [attr.stroke]="outline.color"
            [attr.stroke-width]="outlineStroke"
            [attr.stroke-dasharray]="outlineDash"
            stroke-linecap="butt"
            stroke-linejoin="round"
          >
            @for (path of outline.paths; track $index) {
              <path [attr.d]="path" />
            }
          </g>
        }
        @if (arrow(); as arrow) {
          <line
            [attr.x1]="arrow.shaftFrom.x"
            [attr.y1]="arrow.shaftFrom.y"
            [attr.x2]="arrow.shaftTo.x"
            [attr.y2]="arrow.shaftTo.y"
            [attr.stroke]="arrowColor()"
            [attr.stroke-width]="arrow.strokeWidth"
            stroke-linecap="round"
          />
          <polygon [attr.points]="arrow.headPoints" [attr.fill]="arrowColor()" />
        }
        <!-- The line's next moves: a 3px dashed stem at any board size, and a hollow head. -->
        @for (next of nextArrows(); track $index) {
          <line
            class="chess-board__next-move"
            [attr.x1]="next.shaftFrom.x"
            [attr.y1]="next.shaftFrom.y"
            [attr.x2]="next.shaftTo.x"
            [attr.y2]="next.shaftTo.y"
            [attr.stroke]="next.color"
            [attr.stroke-width]="nextMoveStemWidth"
            [attr.stroke-dasharray]="nextMoveStemDash"
            vector-effect="non-scaling-stroke"
            stroke-linecap="butt"
          />
          <polygon
            class="chess-board__next-move-head"
            [attr.points]="next.headPoints"
            fill="none"
            [attr.stroke]="next.color"
            [attr.stroke-width]="nextMoveStemWidth"
            vector-effect="non-scaling-stroke"
            stroke-linejoin="round"
          />
        }
        @for (drawn of drawnArrows(); track $index) {
          @if (drawn.outlinePoints) {
            <!-- A hollow arrow: its outline in the arrow's color, left unfilled. -->
            <polygon
              [attr.points]="drawn.outlinePoints"
              fill="none"
              [attr.stroke]="drawn.color"
              [attr.stroke-width]="drawn.strokeWidth"
              stroke-linejoin="round"
            />
          } @else {
            <line
              [attr.x1]="drawn.shaftFrom.x"
              [attr.y1]="drawn.shaftFrom.y"
              [attr.x2]="drawn.shaftTo.x"
              [attr.y2]="drawn.shaftTo.y"
              [attr.stroke]="drawn.color"
              [attr.stroke-width]="drawn.strokeWidth"
              stroke-linecap="round"
            />
            <polygon [attr.points]="drawn.headPoints" [attr.fill]="drawn.color" />
          }
          @if (drawn.badge; as badge) {
            <circle [attr.cx]="badge.cx" [attr.cy]="badge.cy" [attr.r]="badge.r" [attr.fill]="drawn.color" />
            <text
              [attr.x]="badge.cx"
              [attr.y]="badge.cy"
              [attr.font-size]="badge.fontSize"
              [attr.fill]="badge.textColor"
              text-anchor="middle"
              dominant-baseline="central"
              font-weight="700"
              font-family="system-ui, sans-serif"
            >
              {{ badge.text }}
            </text>
          }
        }
        @if (tagArrow(); as shown) {
          <line
            [attr.x1]="shown.shaftFrom.x"
            [attr.y1]="shown.shaftFrom.y"
            [attr.x2]="shown.shaftTo.x"
            [attr.y2]="shown.shaftTo.y"
            [attr.stroke]="shown.color"
            [attr.stroke-width]="shown.strokeWidth"
            stroke-linecap="round"
          />
          <polygon [attr.points]="shown.headPoints" [attr.fill]="shown.color" />
        }
      </svg>
    }
    @if (tagGroups().length > 0) {
      <!-- Hover only; the opener lists the same moves where they can be reached by keyboard. -->
      <div class="chess-board__tags" aria-hidden="true">
        @for (group of tagGroups(); track group.left + group.top) {
          <div class="chess-board__tag-group" [style.left]="group.left" [style.top]="group.top">
            @for (tag of group.tags; track tag.ply) {
              <span
                class="chess-board__tag"
                [class.chess-board__tag--active]="tag.ply === shownTagPly()"
                [style.background]="tag.background"
                (pointerenter)="hoveredTag.set(tag.ply)"
                (pointerleave)="hoveredTag.set(null)"
              >
                {{ tag.label }}
              </span>
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: './chess-board.scss',
})
export class ChessBoard {
  private readonly chess = inject(ChessService);
  private readonly nextMovePreference = inject(NextMovePreference);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly fen = input.required<string>();
  readonly caption = input<string>('');
  /** Move origin square (e.g. `e2`); pair with `to` to draw the move arrow. */
  readonly from = input<string | null>(null);
  /** Move destination square (e.g. `e4`); pair with `from` to draw the move arrow. */
  readonly to = input<string | null>(null);
  /** When true, draws the move in the highlight color with a matching outline. */
  readonly highlighted = input<boolean>(false);
  /** Overrides the highlight color; defaults to the divergent purple. */
  readonly highlightColor = input<string | null>(null);
  /** Side to view the board from; `black` rotates the whole board 180°. */
  readonly orientation = input<BoardOrientation>('white');
  /** The user's colored squares and arrows for this position. */
  readonly drawing = input<BoardDrawing | null>(null);
  /** Lets the user draw with the right mouse button: click a square, drag an arrow. */
  readonly drawable = input<boolean>(false);
  /** The color new squares and arrows are drawn in. */
  readonly drawColor = input<DrawingColor>(DEFAULT_DRAWING_COLOR);
  /** The shaft style new arrows are drawn with. */
  readonly drawArrowStyle = input<ArrowStyle>(DEFAULT_ARROW_STYLE);
  /** The number new solid arrows carry on their shaft; '' for none. */
  readonly drawArrowLabel = input<string>('');
  /** The mark a right-clicked square is given: a fill or an X. */
  readonly drawSquareMark = input<SquareMark>(DEFAULT_SQUARE_MARK);

  /**
   * The line's next moves after this position, drawn as dashed arrows, the
   * next one green and the one after it teal: up to
   * two, fewer near the end of the line. None while the app-wide toggle in
   * the header has them turned off. Not part of the drawing, so they
   * can't be edited here.
   */
  readonly nextMoves = input<readonly BoardMove[]>([]);

  /** Other moves of the line placed on this board, each a tag at the top of its square. */
  readonly moveTags = input<readonly BoardMoveTag[]>([]);
  /** A tag whose arrow to show as if hovered, e.g. while its entry in a list has focus. */
  readonly activeMoveTag = input<number | null>(null);

  /** Emits the whole updated drawing after each right-click or right-drag. */
  readonly drawingChange = output<BoardDrawing>();

  /** Square a right-drag started on; null when no drag is under way. */
  protected readonly dragFrom = signal<string | null>(null);
  /** Square the pointer is over during a right-drag, for the preview arrow. */
  private readonly dragOver = signal<string | null>(null);

  /** The placed move tag under the pointer, by ply. */
  protected readonly hoveredTag = signal<number | null>(null);

  /** The placed move whose arrow is shown: the one hovered, else the one the opener points at. */
  protected readonly shownTagPly = computed(() => this.hoveredTag() ?? this.activeMoveTag());

  /** The tags grouped by square and placed over the grid as the viewer sees it. */
  protected readonly tagGroups = computed<RenderedTagGroup[]>(() => {
    const groups = new Map<number, RenderedTagGroup>();
    for (const tag of this.moveTags()) {
      const index = gridIndex(tag.square, this.orientation());
      if (index === null) {
        continue;
      }
      const group = groups.get(index) ?? {
        left: `${(index % 8) * 12.5}%`,
        top: `${Math.floor(index / 8) * 12.5}%`,
        tags: [],
      };
      groups.set(index, {
        ...group,
        tags: [...group.tags, { ...tag, background: MOVE_TAG_COLORS[tag.when].tag }],
      });
    }
    return [...groups.values()];
  });

  /** The arrow of the placed move being shown, in its tag's color. */
  protected readonly tagArrow = computed(() => {
    const ply = this.shownTagPly();
    const tag = ply === null ? undefined : this.moveTags().find((t) => t.ply === ply);
    return tag
      ? { ...this.renderArrow(tag.from, tag.to), color: MOVE_TAG_COLORS[tag.when].arrow }
      : null;
  });

  /** Resolved highlight color: the override when set, else the divergent purple. */
  protected readonly highlightHue = computed(() => this.highlightColor() ?? DIVERGENT_MOVE_COLOR);

  protected readonly arrowColor = computed(() =>
    this.highlighted() ? this.highlightHue() : MOVE_ARROW_COLOR,
  );

  /**
   * Grid index of the move's destination square, but only when highlighted — so
   * a differing move's landing square gets an inner glow. Null otherwise.
   */
  protected readonly destinationIndex = computed<number | null>(() => {
    const to = this.to();
    return to && this.highlighted() ? gridIndex(to, this.orientation()) : null;
  });

  /** The fill of each square the user tinted, by grid index. X-marked squares aren't tinted. */
  protected readonly markedFills = computed(() => {
    const fills = new Map<number, string>();
    const drawing = this.drawing();
    for (const square of drawing?.squares ?? []) {
      const index = gridIndex(square, this.orientation());
      if (drawing && index !== null && squareMark(drawing, square) === 'fill') {
        fills.set(index, DRAWING_COLORS[squareColor(drawing, square)].fill);
      }
    }
    return fills;
  });

  /** The X over each square the user marked with one, drawn over the pieces. */
  protected readonly crosses = computed<RenderedCross[]>(() => {
    const drawing = this.drawing();
    const crosses: RenderedCross[] = [];
    for (const square of drawing?.squares ?? []) {
      if (!drawing || squareMark(drawing, square) !== 'cross') {
        continue;
      }
      const geometry = squareCrossGeometry(square);
      // From black's side the board is rotated 180°, so mirror every point.
      const orient = (point: Point) => (this.orientation() === 'black' ? flipPoint(point) : point);
      crosses.push({
        lines: geometry.lines.map(([a, b]) => {
          const from = orient(a);
          const to = orient(b);
          return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
        }),
        strokeWidth: geometry.strokeWidth,
        color: DRAWING_COLORS[squareColor(drawing, square)].arrow,
      });
    }
    return crosses;
  });

  protected readonly outlineStroke = PIECE_OUTLINE_STROKE;
  protected readonly outlineDash = PIECE_OUTLINE_DASH.join(' ');

  /**
   * The dashed piece outline on each square the user marked with one. Upright
   * from either side: it is placed on the square as the viewer sees it, never
   * rotated with the board.
   */
  protected readonly outlines = computed<RenderedOutline[]>(() => {
    const drawing = this.drawing();
    const outlines: RenderedOutline[] = [];
    for (const square of drawing?.squares ?? []) {
      const piece = drawing ? outlinePiece(squareMark(drawing, square)) : null;
      const index = gridIndex(square, this.orientation());
      if (!drawing || !piece || index === null) {
        continue;
      }
      outlines.push({
        transform: `translate(${index % 8} ${Math.floor(index / 8)}) scale(${1 / PIECE_OUTLINE_SIZE})`,
        paths: PIECE_OUTLINES[piece],
        color: DRAWING_COLORS[squareColor(drawing, square)].arrow,
      });
    }
    return outlines;
  });

  protected readonly ariaLabel = computed(() => {
    const base = this.caption() || 'Chess position';
    const label = this.highlighted() ? `${base} (differs from compared line)` : base;
    const next = this.shownNextMoves().map((move) => `${move.from} to ${move.to}`);
    return next.length > 0
      ? `${label}; next ${next.length === 1 ? 'move' : 'moves'} ${next.join(', then ')}`
      : label;
  });

  protected readonly nextMoveStemWidth = NEXT_MOVE_STEM_WIDTH;
  protected readonly nextMoveStemDash = NEXT_MOVE_STEM_DASH.join(' ');

  /** The next moves to draw: none while they're turned off app-wide. */
  private readonly shownNextMoves = computed(() =>
    this.nextMovePreference.shown() ? this.nextMoves() : [],
  );

  /** Each next move's arrow, colored by how far ahead it is. */
  protected readonly nextArrows = computed(() =>
    this.shownNextMoves().map((move, i) => ({
      ...this.renderArrow(move.from, move.to),
      color: NEXT_MOVE_COLORS[Math.min(i, NEXT_MOVE_COLORS.length - 1)],
    })),
  );

  protected readonly arrow = computed<RenderedArrow | null>(() => {
    const from = this.from();
    const to = this.to();
    return from && to ? this.renderArrow(from, to) : null;
  });

  /** The user's arrows, plus a preview of the one being dragged. */
  protected readonly drawnArrows = computed<DrawnArrow[]>(() => {
    const drawn = (
      from: string,
      to: string,
      style: ArrowStyle,
      color: DrawingColor,
      label: string,
    ): DrawnArrow => {
      const arrow = this.renderArrow(from, to, style);
      const text = style === 'solid' ? label : '';
      const badge = text ? arrowLabelBadge(arrow.shaftFrom, arrow.shaftTo, text) : null;
      return {
        ...arrow,
        color: DRAWING_COLORS[color].arrow,
        badge: badge && {
          cx: badge.center.x,
          cy: badge.center.y,
          r: badge.radius,
          fontSize: badge.fontSize,
          text,
          textColor: DRAWING_COLORS[color].text,
        },
      };
    };
    const arrows = (this.drawing()?.arrows ?? []).map((a) =>
      drawn(a.from, a.to, drawnArrowStyle(a), drawnArrowColor(a), drawnArrowLabel(a)),
    );
    const from = this.dragFrom();
    const over = this.dragOver();
    if (from && over && from !== over) {
      arrows.push(
        drawn(from, over, this.drawArrowStyle(), this.drawColor(), this.drawArrowLabel()),
      );
    }
    return arrows;
  });

  protected readonly squares = computed<RenderedSquare[]>(() => {
    const rows = this.chess.fenToSquares(this.fen());
    const orientation = this.orientation();
    const files = fileLabels(orientation);
    const ranks = rankLabels(orientation);
    const result: Omit<RenderedSquare, 'rankLabel' | 'fileLabel'>[] = [];
    rows.forEach((rank, rankIndex) => {
      rank.forEach((piece, fileIndex) => {
        result.push({
          light: (rankIndex + fileIndex) % 2 === 0,
          piece,
          asset: piece ? pieceAssetPath(piece) : null,
          label: piece ? this.describe(piece) : '',
        });
      });
    });
    // Black views the board rotated 180°: reversing the rank-8-first, file-a-first
    // grid yields rank-1-first, file-h-first, and each square keeps its own color.
    const oriented = orientation === 'black' ? result.reverse() : result;
    // Coordinates go on the board's near edges as the viewer sees them: numbers
    // down the left file, letters along the bottom rank.
    return oriented.map((square, index) => ({
      ...square,
      rankLabel: index % 8 === 0 ? ranks[index / 8] : '',
      fileLabel: index >= 56 ? files[index - 56] : '',
    }));
  });

  protected onPointerDown(event: PointerEvent): void {
    if (!this.drawable() || event.button !== 2) {
      return;
    }
    const square = this.squareUnder(event);
    if (!square) {
      return;
    }
    event.preventDefault();
    // Keep receiving the drag even if the pointer leaves the board.
    this.host.nativeElement.setPointerCapture?.(event.pointerId);
    this.dragFrom.set(square);
    this.dragOver.set(square);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.dragFrom()) {
      this.dragOver.set(this.squareUnder(event));
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    const from = this.dragFrom();
    if (!from || event.button !== 2) {
      return;
    }
    this.dragFrom.set(null);
    this.dragOver.set(null);
    const to = this.squareUnder(event);
    if (!to) {
      return;
    }
    const drawing = this.drawing() ?? EMPTY_DRAWING;
    // Released where it started: a click, which colors the square. Otherwise an arrow.
    this.drawingChange.emit(
      to === from
        ? toggleSquare(drawing, from, this.drawColor(), this.drawSquareMark())
        : toggleArrow(
            drawing,
            from,
            to,
            this.drawColor(),
            this.drawArrowStyle(),
            this.drawArrowLabel(),
          ),
    );
  }

  /** The right mouse button draws on a drawable board, so its menu stays shut. */
  protected onContextMenu(event: MouseEvent): void {
    if (this.drawable()) {
      event.preventDefault();
    }
  }

  private squareUnder(event: PointerEvent): string | null {
    const rect = this.host.nativeElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return null;
    }
    return squareAt(
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
      this.orientation(),
    );
  }

  private renderArrow(from: string, to: string, style?: ArrowStyle): RenderedArrow {
    const geometry = moveArrowGeometry(from, to, style);
    // From black's side the board is rotated 180°, so mirror every arrow point.
    const orient = (point: Point) =>
      this.orientation() === 'black' ? flipPoint(point) : point;
    const points = (list: readonly Point[]) =>
      list.map(orient).map((point) => `${point.x},${point.y}`).join(' ');
    // The viewBox is 8x8, so board units are already the SVG's own units.
    return {
      shaftFrom: orient(geometry.shaftFrom),
      shaftTo: orient(geometry.shaftTo),
      headPoints: points(geometry.head),
      strokeWidth: geometry.strokeWidth,
      outlinePoints: points(geometry.outline),
    };
  }

  private describe(piece: PieceCode): string {
    const color = piece === piece.toUpperCase() ? 'White' : 'Black';
    return `${color} ${PIECE_NAMES[piece.toLowerCase()]}`;
  }
}
