import { describe, expect, it } from 'vitest';
import { ChessService } from './chess-service';
import {
  boardPart,
  fenMatches,
  moveLabel,
  moveMatches,
  movePiece,
  parseMoveNotation,
  parsePieceLetter,
  parseSquare,
  patternMatches,
  pgnMatches,
  searchLines,
} from './move-search';
import { PgnGridFileNode } from './workspace-models';

const chess = new ChessService();

function file(id: string, pgns: string[]): PgnGridFileNode {
  return {
    id,
    name: id,
    kind: 'file',
    fileType: 'pgn-grid',
    parentId: null,
    ownerId: '',
    createdAt: '',
    updatedAt: '',
    content: { entries: pgns.map((pgn, i) => ({ id: `${id}-${i}`, pgn })) },
  };
}

const lines = searchLines(
  [file('London', ['1. d4 Nf6 2. Bf4 g6 3. e3 Bg7', 'not a pgn']), file('Italian', ['1. e4 e5'])],
  (id) => `Openings/${id}`,
  (pgn) => chess.parsePgn(pgn),
);

describe('searchLines', () => {
  it('keeps the lines that parse, by path, titled with their path and number', () => {
    expect(lines.map((line) => line.title)).toEqual([
      'Openings/Italian › Line 1',
      'Openings/London › Line 1',
    ]);
    expect(lines[1].orientation).toBe('white');
  });
});

describe('pgnMatches', () => {
  it('finds the board after the moves a line opens with', () => {
    const london = lines[1];
    expect(pgnMatches(london, ['d4', 'Nf6', 'Bf4']).map(moveLabel)).toEqual(['2. Bf4']);
    expect(pgnMatches(london, ['e4'])).toEqual([]);
  });
});

describe('patternMatches', () => {
  it('finds where the pieces first come into place', () => {
    expect(patternMatches(lines[1], { f4: 'B', g7: 'b' }).map(moveLabel)).toEqual(['3… Bg7']);
  });
});

describe('fenMatches', () => {
  it('matches on the board alone, ignoring side to move and counters', () => {
    const afterE4 = chess.parsePgn('1. e4').positions[1].fen;
    const board = boardPart(afterE4);
    expect(fenMatches(lines[0], `${board} w - - 0 99`).map(moveLabel)).toEqual(['1. e4']);
    expect(fenMatches(lines[0], board).map((p) => p.ply)).toEqual([1]);
    expect(fenMatches(lines[0], '')).toEqual([]);
  });
});

describe('move filter', () => {
  const [line] = searchLines(
    [file('Mix', ['1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Nxe4 5. Re1 Nd6 6. Nxe5+ Be7'])],
    (id) => id,
    (pgn) => chess.parsePgn(pgn),
  );
  const plies = (text: string) => {
    const query = parseMoveNotation(text);
    return query ? moveMatches(line, query).map((p) => p.ply) : null;
  };

  it('reads one move of notation, with or without its number', () => {
    expect(parseMoveNotation('Nf3')).toEqual({ kind: 'san', san: 'Nf3', ply: null });
    expect(parseMoveNotation(' 2. Nf3 ')).toEqual({ kind: 'san', san: 'Nf3', ply: 3 });
    expect(parseMoveNotation('2... Nc6')).toEqual({ kind: 'san', san: 'Nc6', ply: 4 });
    expect(parseMoveNotation('2…Nc6')).toEqual({ kind: 'san', san: 'Nc6', ply: 4 });
    expect(parseMoveNotation('0-0')?.kind).toBe('san');
    expect(parseMoveNotation('e8Q')).toEqual({ kind: 'san', san: 'e8=Q', ply: null });
    expect(parseMoveNotation('Nf3 Nc6')).toBeNull();
    expect(parseMoveNotation('Nz9')).toBeNull();
    expect(parseMoveNotation('0. e4')).toBeNull();
  });

  it('finds each time the notation is played, ignoring check marks', () => {
    expect(plies('Nf3')).toEqual([3]);
    expect(plies('O-O')).toEqual([7]);
    expect(plies('0-0')).toEqual([7]);
    expect(plies('Nxe5')).toEqual([11]);
    expect(plies('Nxe5+!')).toEqual([11]);
    expect(plies('3. Nf3')).toEqual([]);
    expect(plies('2... Nc6')).toEqual([4]);
  });

  it('finds the moves of a piece, from and to squares, any left out', () => {
    const find = (piece: string, from: string, to: string) =>
      moveMatches(line, {
        kind: 'squares',
        piece: piece ? parsePieceLetter(piece) : null,
        from: from ? parseSquare(from) : null,
        to: to ? parseSquare(to) : null,
      }).map((p) => p.ply);
    expect(find('N', 'g1', 'f3')).toEqual([3]);
    expect(find('n', '', '')).toEqual([3, 4, 6, 8, 10, 11]);
    expect(find('', '', 'e4')).toEqual([1, 8]);
    expect(find('P', '', '')).toEqual([1, 2]);
    expect(find('K', 'e1', 'g1')).toEqual([7]);
    expect(find('B', 'E1', '')).toEqual([]);
  });

  it('reads piece letters and squares in either case, and nothing else', () => {
    expect(parsePieceLetter('q')).toBe('Q');
    expect(parsePieceLetter('x')).toBeNull();
    expect(parseSquare('E4')).toBe('e4');
    expect(parseSquare('i9')).toBeNull();
    expect(movePiece('O-O-O')).toBe('K');
    expect(movePiece('exd5')).toBe('P');
    expect(movePiece('Bb5')).toBe('B');
  });
});
