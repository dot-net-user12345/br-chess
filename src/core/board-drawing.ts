import { BoardOrientation } from './chess-models';

/**
 * The colors a user can draw with. Orange is deliberately absent: it's the
 * move arrow's color, so a drawn arrow could be mistaken for the move itself.
 */
export type DrawingColor = 'pink' | 'green' | 'red' | 'blue' | 'yellow' | 'grey';

/** The color a mark has when none is recorded — every mark drawn before colors existed. */
export const DEFAULT_DRAWING_COLOR: DrawingColor = 'pink';

/**
 * Each drawing color's name and its shades, shared by the live board and the
 * exported PNG. `text` is what reads on the arrow color, for an arrow's number.
 */
export const DRAWING_COLORS: Readonly<
  Record<
    DrawingColor,
    { readonly label: string; readonly arrow: string; readonly fill: string; readonly text: string }
  >
> = {
  pink: {
    label: 'Pink',
    arrow: 'rgba(233, 30, 99, 0.85)',
    fill: 'rgba(236, 64, 122, 0.55)',
    text: '#ffffff',
  },
  green: {
    label: 'Green',
    arrow: 'rgba(21, 120, 27, 0.85)',
    fill: 'rgba(56, 142, 60, 0.6)',
    text: '#ffffff',
  },
  red: { label: 'Red', arrow: 'rgba(198, 40, 40, 0.85)', fill: 'rgba(211, 47, 47, 0.55)', text: '#ffffff' },
  blue: {
    label: 'Blue',
    arrow: 'rgba(21, 101, 192, 0.85)',
    fill: 'rgba(30, 136, 229, 0.55)',
    text: '#ffffff',
  },
  // White on yellow would be unreadable, so its number is dark.
  yellow: {
    label: 'Yellow',
    arrow: 'rgba(230, 190, 0, 0.9)',
    fill: 'rgba(253, 216, 53, 0.65)',
    text: '#1f1f1f',
  },
  // Dark enough to stand apart from the dark squares, not just the light ones.
  grey: { label: 'Grey', arrow: 'rgba(66, 66, 66, 0.85)', fill: 'rgba(97, 97, 97, 0.55)', text: '#ffffff' },
};

export const DRAWING_COLOR_ORDER: readonly DrawingColor[] = [
  'pink',
  'green',
  'red',
  'blue',
  'yellow',
  'grey',
];

/**
 * How an arrow between two squares is drawn: `solid` is the filled arrow,
 * `hollow` a colored outline with no fill and a head at each end — a lighter,
 * secondary mark beside a solid arrow, pointing both ways.
 */
export type ArrowStyle = 'solid' | 'hollow';

/**
 * The style lines drawn before hollow arrows existed may carry: a dashed link,
 * now drawn as a hollow arrow.
 */
export type LegacyArrowStyle = 'dashed';

/** The style a line has when none is recorded — every arrow drawn before styles existed. */
export const DEFAULT_ARROW_STYLE: ArrowStyle = 'solid';

/** Each line style's name, for the style picker. */
export const ARROW_STYLES: Readonly<Record<ArrowStyle, { readonly label: string }>> = {
  solid: { label: 'Arrow' },
  hollow: { label: 'Hollow arrow' },
};

export const ARROW_STYLE_ORDER: readonly ArrowStyle[] = ['solid', 'hollow'];

/** A piece whose dashed outline can mark a square, by its White FEN letter. */
export type OutlinePiece = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

/** Each outline piece's name, for the piece picker. */
export const OUTLINE_PIECES: Readonly<Record<OutlinePiece, { readonly label: string }>> = {
  K: { label: 'King' },
  Q: { label: 'Queen' },
  R: { label: 'Rook' },
  B: { label: 'Bishop' },
  N: { label: 'Knight' },
  P: { label: 'Pawn' },
};

export const OUTLINE_PIECE_ORDER: readonly OutlinePiece[] = ['K', 'Q', 'R', 'B', 'N', 'P'];

/** The piece an outline mark is drawn as before one has been picked. */
export const DEFAULT_OUTLINE_PIECE: OutlinePiece = 'N';

/**
 * How a marked square is drawn: `fill` tints the whole square, `cross` lays an
 * X over it, and `outline-N` (and so on for each piece) draws that piece's
 * outline over it, dashed — all in the chosen color.
 */
export type SquareMark = 'fill' | 'cross' | `outline-${OutlinePiece}`;

/** The mark a square has when none is recorded — every square marked before marks existed. */
export const DEFAULT_SQUARE_MARK: SquareMark = 'fill';

/** Each square mark's name. */
export const SQUARE_MARKS: Readonly<Record<SquareMark, { readonly label: string }>> = {
  fill: { label: 'Fill' },
  cross: { label: 'X' },
  'outline-K': { label: 'King outline' },
  'outline-Q': { label: 'Queen outline' },
  'outline-R': { label: 'Rook outline' },
  'outline-B': { label: 'Bishop outline' },
  'outline-N': { label: 'Knight outline' },
  'outline-P': { label: 'Pawn outline' },
};

/**
 * The kinds of mark the mark picker offers; `outline` stands for every piece
 * outline, whose piece is picked separately.
 */
export type SquareMarkKind = 'fill' | 'cross' | 'outline';

export const SQUARE_MARK_KINDS: Readonly<Record<SquareMarkKind, { readonly label: string }>> = {
  fill: { label: 'Fill' },
  cross: { label: 'X' },
  outline: { label: 'Piece outline' },
};

export const SQUARE_MARK_KIND_ORDER: readonly SquareMarkKind[] = ['fill', 'cross', 'outline'];

/** The piece a mark outlines, or null for a fill or an X. */
export function outlinePiece(mark: SquareMark): OutlinePiece | null {
  return mark.startsWith('outline-') ? (mark.slice('outline-'.length) as OutlinePiece) : null;
}

/** The kind of a mark, as the mark picker groups them. */
export function squareMarkKind(mark: SquareMark): SquareMarkKind {
  return outlinePiece(mark) ? 'outline' : (mark as 'fill' | 'cross');
}

/** A user-drawn arrow between two squares, e.g. `{ from: 'e2', to: 'e4' }`. */
export interface BoardArrow {
  readonly from: string;
  readonly to: string;
  /** Absent for the default pink. */
  readonly color?: DrawingColor;
  /** Absent for the default solid arrow; `dashed` on old lines, now hollow. */
  readonly style?: ArrowStyle | LegacyArrowStyle;
  /** A number shown on the shaft, solid arrows only; absent for none. */
  readonly label?: string;
}

/** The most digits an arrow's number can have. */
export const ARROW_LABEL_MAX_LENGTH = 3;

/** Keeps only the digits of what was typed for an arrow's number, at most three. */
export function sanitizeArrowLabel(text: string): string {
  return text.replace(/\D/g, '').slice(0, ARROW_LABEL_MAX_LENGTH);
}

/** The number shown on an arrow; '' for none. */
export function arrowLabel(arrow: BoardArrow): string {
  return arrow.label ?? '';
}

/** What the user has drawn on one move's board: marked squares and arrows. */
export interface BoardDrawing {
  /** Every marked square, whether it's tinted or crossed with an X. */
  readonly squares: readonly string[];
  readonly arrows: readonly BoardArrow[];
  /** Each colored square's color, where it isn't the default pink. */
  readonly squareColors?: Readonly<Record<string, DrawingColor>>;
  /** Each marked square's mark, where it isn't the default fill. */
  readonly squareMarks?: Readonly<Record<string, SquareMark>>;
  /**
   * Other moves of the line placed on this board, by ply, ascending: each shown
   * as a small tag that draws the move's arrow when hovered. Absent for none.
   */
  readonly moves?: readonly number[];
}

export const EMPTY_DRAWING: BoardDrawing = { squares: [], arrows: [] };

export function isEmptyDrawing(drawing: BoardDrawing | null | undefined): boolean {
  return (
    !drawing ||
    (drawing.squares.length === 0 &&
      drawing.arrows.length === 0 &&
      (drawing.moves ?? []).length === 0)
  );
}

/** The moves placed on a drawing's board, by ply. */
export function placedMoves(drawing: BoardDrawing | null | undefined): readonly number[] {
  return drawing?.moves ?? [];
}

/** Places the move at `ply` on the board, or takes it off when it's already there. */
export function togglePlacedMove(drawing: BoardDrawing, ply: number): BoardDrawing {
  const current = placedMoves(drawing);
  const next = current.includes(ply)
    ? current.filter((p) => p !== ply)
    : [...current, ply].sort((a, b) => a - b);
  const { moves: _dropped, ...rest } = drawing;
  return next.length > 0 ? { ...rest, moves: next } : rest;
}

/** One move of a line, for working out where its placed tag sits. */
export interface PlacedMoveSource {
  readonly from: string | null;
  readonly to: string | null;
}

/**
 * The square a placed move's tag sits on, seen from the board at `currentPly`.
 * A future move's tag sits on the square it lands on. A past move's tag follows
 * the piece that made it through the moves since, to where that piece stands
 * now; if it was captured, the tag stays on the square the move landed on.
 * `moves` is keyed by ply. Null when the move isn't known.
 */
export function placedMoveSquare(
  moves: ReadonlyMap<number, PlacedMoveSource>,
  ply: number,
  currentPly: number,
): string | null {
  const landed = moves.get(ply)?.to ?? null;
  if (!landed || ply >= currentPly) {
    return landed;
  }
  let square = landed;
  for (let p = ply + 1; p <= currentPly; p++) {
    const move = moves.get(p);
    if (move?.from === square && move.to) {
      square = move.to;
    } else if (move?.to === square) {
      return landed;
    }
  }
  return square;
}

/** The color a colored square is drawn in. */
export function squareColor(drawing: BoardDrawing, square: string): DrawingColor {
  return drawing.squareColors?.[square] ?? DEFAULT_DRAWING_COLOR;
}

/** The mark a marked square is drawn with. */
export function squareMark(drawing: BoardDrawing, square: string): SquareMark {
  return drawing.squareMarks?.[square] ?? DEFAULT_SQUARE_MARK;
}

/** The color an arrow is drawn in. */
export function arrowColor(arrow: BoardArrow): DrawingColor {
  return arrow.color ?? DEFAULT_DRAWING_COLOR;
}

/** The style an arrow is drawn with; an old dashed link is drawn hollow. */
export function arrowStyle(arrow: BoardArrow): ArrowStyle {
  return arrow.style === 'dashed' ? 'hollow' : (arrow.style ?? DEFAULT_ARROW_STYLE);
}

/**
 * Marks `square` in `color` with `mark`. Clears it when it already carries that
 * exact mark, and re-marks it when it differs in either color or mark.
 */
export function toggleSquare(
  drawing: BoardDrawing,
  square: string,
  color: DrawingColor = DEFAULT_DRAWING_COLOR,
  mark: SquareMark = DEFAULT_SQUARE_MARK,
): BoardDrawing {
  const marked = drawing.squares.includes(square);
  const { [square]: _previousColor, ...otherColors } = drawing.squareColors ?? {};
  const { [square]: _previousMark, ...otherMarks } = drawing.squareMarks ?? {};
  if (marked && squareColor(drawing, square) === color && squareMark(drawing, square) === mark) {
    return withSquareMarks(
      withSquareColors(
        { ...drawing, squares: drawing.squares.filter((s) => s !== square) },
        otherColors,
      ),
      otherMarks,
    );
  }
  // The default color and mark are left out, so a square marked the plain way
  // keeps the spelling it had before either option existed.
  return withSquareMarks(
    withSquareColors(
      { ...drawing, squares: marked ? drawing.squares : [...drawing.squares, square] },
      color === DEFAULT_DRAWING_COLOR ? otherColors : { ...otherColors, [square]: color },
    ),
    mark === DEFAULT_SQUARE_MARK ? otherMarks : { ...otherMarks, [square]: mark },
  );
}

/**
 * Draws the arrow in `color` and `style`, with `label` on a solid shaft.
 * Removes it when that arrow is already drawn exactly that way, and redraws it
 * when it differs in any of them. A hollow arrow points both ways, so one drawn
 * the other way round between the same squares counts as the same arrow.
 */
export function toggleArrow(
  drawing: BoardDrawing,
  from: string,
  to: string,
  color: DrawingColor = DEFAULT_DRAWING_COLOR,
  style: ArrowStyle = DEFAULT_ARROW_STYLE,
  label = '',
): BoardDrawing {
  // Only a solid arrow carries a number; a hollow one has nowhere to put it.
  const number = style === 'solid' ? sanitizeArrowLabel(label) : '';
  const existing =
    drawing.arrows.find((a) => a.from === from && a.to === to) ??
    (style === 'hollow'
      ? drawing.arrows.find((a) => a.from === to && a.to === from && arrowStyle(a) === 'hollow')
      : undefined);
  const others = drawing.arrows.filter((a) => a !== existing);
  if (
    existing &&
    arrowColor(existing) === color &&
    arrowStyle(existing) === style &&
    arrowLabel(existing) === number
  ) {
    return { ...drawing, arrows: others };
  }
  // Default color and style are left out, so an arrow drawn the plain way keeps
  // the spelling it had before either option existed.
  const arrow: BoardArrow = {
    from,
    to,
    ...(color === DEFAULT_DRAWING_COLOR ? {} : { color }),
    ...(style === DEFAULT_ARROW_STYLE ? {} : { style }),
    ...(number ? { label: number } : {}),
  };
  return { ...drawing, arrows: [...others, arrow] };
}

/** Sets the square-color map, leaving the field out entirely when it's empty. */
function withSquareColors(
  drawing: BoardDrawing,
  squareColors: Record<string, DrawingColor>,
): BoardDrawing {
  const { squareColors: _dropped, ...rest } = drawing;
  return Object.keys(squareColors).length > 0 ? { ...rest, squareColors } : rest;
}

/** Sets the square-mark map, leaving the field out entirely when it's empty. */
function withSquareMarks(
  drawing: BoardDrawing,
  squareMarks: Record<string, SquareMark>,
): BoardDrawing {
  const { squareMarks: _dropped, ...rest } = drawing;
  return Object.keys(squareMarks).length > 0 ? { ...rest, squareMarks } : rest;
}

/**
 * A stable signature of a drawing — the same marks in any order give the same
 * key — used to name its rendered image. '' for an empty drawing.
 */
export function drawingKey(drawing: BoardDrawing | null | undefined): string {
  // Placed moves are only shown on the live board, never in a rendered image.
  if (!drawing || (drawing.squares.length === 0 && drawing.arrows.length === 0)) {
    return '';
  }
  // Default-colored marks keep their pre-color spelling, so images already
  // rendered for them are still found.
  const suffix = (color: DrawingColor) => (color === DEFAULT_DRAWING_COLOR ? '' : `:${color}`);
  const styleSuffix = (style: ArrowStyle) => (style === DEFAULT_ARROW_STYLE ? '' : `~${style}`);
  const markSuffix = (mark: SquareMark) => (mark === DEFAULT_SQUARE_MARK ? '' : `~${mark}`);
  const squares = drawing.squares
    .map(
      (square) =>
        `${square}${suffix(squareColor(drawing, square))}${markSuffix(squareMark(drawing, square))}`,
    )
    .sort()
    .join(',');
  const arrows = drawing.arrows
    .map(
      (a) =>
        `${a.from}${a.to}${suffix(arrowColor(a))}${styleSuffix(arrowStyle(a))}` +
        (a.label ? `#${a.label}` : ''),
    )
    .sort()
    .join(',');
  return `${squares}/${arrows}`;
}

/**
 * The square under a point on the board, given as fractions (0–1) of the
 * board's width and height from its top-left corner. Null off the board.
 */
export function squareAt(x: number, y: number, orientation: BoardOrientation): string | null {
  const col = Math.floor(x * 8);
  const row = Math.floor(y * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) {
    return null;
  }
  // White sees file a on the left and rank 8 on top; black sees it rotated 180°.
  const file = orientation === 'black' ? 7 - col : col;
  const rank = orientation === 'black' ? row + 1 : 8 - row;
  return `${String.fromCharCode('a'.charCodeAt(0) + file)}${rank}`;
}

/**
 * Index of `square` in the board's rendered 64-cell grid (row by row from the
 * top-left as the viewer sees it). Null for anything that isn't a square.
 */
export function gridIndex(square: string, orientation: BoardOrientation): number | null {
  const file = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rank = Number(square[1]);
  if (square.length !== 2 || file < 0 || file > 7 || !Number.isInteger(rank) || rank < 1 || rank > 8) {
    return null;
  }
  const whiteIndex = (8 - rank) * 8 + file;
  return orientation === 'black' ? 63 - whiteIndex : whiteIndex;
}
