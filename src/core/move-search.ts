import { BoardOrientation, GamePosition, PgnParseResult } from './chess-models';
import { matchesPattern, PositionPattern } from './position-pattern';
import { NodeId, PgnEntry, PgnGridFileNode } from './workspace-models';

/** One half-move of a line: the ply it reaches and how it is written. */
export interface SearchMove {
  readonly ply: number;
  readonly san: string;
}

/** One line of one pgn-grid file, parsed, that a search looks through. */
export interface SearchLine {
  readonly fileId: NodeId;
  readonly entryId: string;
  /** `Openings/London › Line 3` — the file's path and the line's label. */
  readonly title: string;
  /** Side the line's file is viewed from. */
  readonly orientation: BoardOrientation;
  readonly positions: readonly GamePosition[];
  readonly moves: readonly SearchMove[];
  readonly entry: PgnEntry;
}

/**
 * Every line of `files` that parses and has at least one move, by file path
 * then line order.
 */
export function searchLines(
  files: readonly PgnGridFileNode[],
  pathOf: (id: NodeId) => string,
  parsePgn: (pgn: string) => PgnParseResult,
): SearchLine[] {
  return files
    .map((file) => ({ file, path: pathOf(file.id) }))
    .sort((a, b) => a.path.localeCompare(b.path))
    .flatMap(({ file, path }) =>
      file.content.entries.flatMap((entry, index) => {
        const result = parsePgn(entry.pgn);
        if (!result.valid || result.positions.length < 2) {
          return [];
        }
        return [
          {
            fileId: file.id,
            entryId: entry.id,
            title: lineTitle(path, entry, index),
            orientation: file.content.orientation ?? 'white',
            positions: result.positions,
            moves: result.positions.flatMap((p) => (p.san ? [{ ply: p.ply, san: p.san }] : [])),
            entry,
          },
        ];
      }),
    );
}

/** `Openings/London › Line 3` — a line's file path and its label, or its number when unlabeled. */
export function lineTitle(path: string, entry: PgnEntry, index: number): string {
  return `${path} › ${entry.label || `Line ${index + 1}`}`;
}

/**
 * The board a line reaches after opening with `sans`, when it does; none
 * otherwise.
 */
export function pgnMatches(line: SearchLine, sans: readonly string[]): GamePosition[] {
  // Positions run from the starting board, so move i is position i + 1.
  return sans.length > 0 && sans.every((san, i) => line.positions[i + 1]?.san === san)
    ? [line.positions[sans.length]]
    : [];
}

/**
 * The line's moves where the pattern's pieces come into place — the first of
 * each run of matching moves, so a position held for many moves shows once
 * rather than at every move.
 */
export function patternMatches(line: SearchLine, pattern: PositionPattern): GamePosition[] {
  return firstOfRuns(line, (fen) => matchesPattern(fen, pattern));
}

/**
 * The line's moves whose board is the FEN's board — piece placement only, so
 * side to move, castling and counters don't have to agree. The first of each
 * run, as for a pattern.
 */
export function fenMatches(line: SearchLine, fen: string): GamePosition[] {
  const board = boardPart(fen);
  return board ? firstOfRuns(line, (other) => boardPart(other) === board) : [];
}

/** The piece-placement field of a FEN, e.g. `rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR`. */
export function boardPart(fen: string): string {
  return fen.trim().split(/\s+/, 1)[0] ?? '';
}

/** `5. Qd2` for White, `5… O-O` for Black — how the app captions a move. */
export function moveLabel(position: GamePosition): string {
  if (position.san === null) {
    return 'Start';
  }
  return position.color === 'white'
    ? `${position.moveNumber}. ${position.san}`
    : `${position.moveNumber}… ${position.san}`;
}

function firstOfRuns(line: SearchLine, matches: (fen: string) => boolean): GamePosition[] {
  const found: GamePosition[] = [];
  let previous = false;
  for (const position of line.positions) {
    const match = position.ply > 0 && matches(position.fen);
    if (match && !previous) {
      found.push(position);
    }
    previous = match;
  }
  return found;
}

/** A piece as a move's letter: `P` for a pawn, though SAN leaves a pawn's letter out. */
export type MovePiece = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

/**
 * One move to find. By notation, its SAN, and optionally which move of the
 * game it must be (`5. Qd2` is White's fifth; `5… O-O` Black's). By squares,
 * the piece that moves and where from and to, each left out for any.
 */
export type MoveQuery =
  | { readonly kind: 'san'; readonly san: string; readonly ply: number | null }
  | {
      readonly kind: 'squares';
      readonly piece: MovePiece | null;
      readonly from: string | null;
      readonly to: string | null;
    };

const SAN = /^(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?)$/;
const SQUARE = /^[a-h][1-8]$/;
const MOVE_NUMBER = /^(\d+)\s*(\.\.\.|…|\.)\s*/;

/**
 * Reads typed notation such as `Nf3`, `exd5+`, `0-0`, `e8Q`, `1. e4` or
 * `5... O-O`; null when it isn't one move. Checks and `!`/`?` marks are
 * ignored, on either side.
 */
export function parseMoveNotation(text: string): MoveQuery | null {
  let rest = text.trim();
  let ply: number | null = null;
  const number = MOVE_NUMBER.exec(rest);
  if (number) {
    const moveNumber = Number(number[1]);
    if (moveNumber < 1) {
      return null;
    }
    ply = number[2] === '.' ? moveNumber * 2 - 1 : moveNumber * 2;
    rest = rest.slice(number[0].length);
  }
  const san = normalizeSan(rest);
  return SAN.test(san) ? { kind: 'san', san, ply } : null;
}

/** A piece's letter, either case; null when it isn't one. */
export function parsePieceLetter(text: string): MovePiece | null {
  const letter = text.trim().toUpperCase();
  return /^[KQRBNP]$/.test(letter) ? (letter as MovePiece) : null;
}

/** A square such as `e4`, either case; null when it isn't one. */
export function parseSquare(text: string): string | null {
  const square = text.trim().toLowerCase();
  return SQUARE.test(square) ? square : null;
}

/** The piece that makes a move, from its SAN: the king when castling, a pawn when unlettered. */
export function movePiece(san: string): MovePiece {
  if (san.startsWith('O-O')) {
    return 'K';
  }
  const letter = san[0];
  return letter === 'K' || letter === 'Q' || letter === 'R' || letter === 'B' || letter === 'N'
    ? letter
    : 'P';
}

/** Every move of the line that is the query's move — each time it is played. */
export function moveMatches(line: SearchLine, query: MoveQuery): GamePosition[] {
  return line.positions.filter((position) => {
    if (position.san === null) {
      return false;
    }
    if (query.kind === 'san') {
      return (
        normalizeSan(position.san) === query.san && (query.ply === null || position.ply === query.ply)
      );
    }
    return (
      (query.piece === null || movePiece(position.san) === query.piece) &&
      (query.from === null || position.from === query.from) &&
      (query.to === null || position.to === query.to)
    );
  });
}

/** The query as one string, e.g. `san:3:Nf3` or `squares:N:g1:-`, to key a saved order by. */
export function moveQueryKey(query: MoveQuery): string {
  return query.kind === 'san'
    ? `san:${query.ply ?? '-'}:${query.san}`
    : `squares:${query.piece ?? '-'}:${query.from ?? '-'}:${query.to ?? '-'}`;
}

/** SAN without check marks or `!`/`?`, with zeros castling as O's and `=` before a promotion. */
function normalizeSan(san: string): string {
  return san
    .trim()
    .replace(/[+#!?]+$/, '')
    .replace(/^0-0(-0)?$/, (castle) => castle.replace(/0/g, 'O'))
    .replace(/^([a-h](?:x[a-h])?[18])([QRBN])$/, '$1=$2');
}
