import { ChessService } from './chess-service';
import { searchLines } from './move-search';
import { lineForMoves, savedMoves, withSavedMove } from './saved-moves';
import { PgnEntry, PgnGridFileNode } from './workspace-models';

describe('saved moves', () => {
  const chess = new ChessService();
  function lines(entries: PgnEntry[]) {
    const file = {
      id: 'f',
      name: 'f',
      kind: 'file',
      fileType: 'pgn-grid',
      parentId: null,
      content: { entries },
    } as unknown as PgnGridFileNode;
    return searchLines([file], (id) => id, (pgn) => chess.parsePgn(pgn));
  }

  it('lists the marked moves oldest first, skipping any past the end of the line', () => {
    const found = savedMoves(
      lines([
        { id: 'a', pgn: '1. e4 e5 2. Nf3', savedMoves: { 3: 20, 9: 5 } },
        { id: 'b', pgn: '1. d4 d5', savedMoves: { 1: 10 } },
      ]),
    );
    expect(found.map((m) => m.key)).toEqual(['f:b:1', 'f:a:3']);
    expect(found[1].position.san).toBe('Nf3');
  });

  it('picks a line that ends at the moves before one that goes on', () => {
    const all = lines([
      { id: 'long', pgn: '1. e4 e5 2. Nf3 Nc6' },
      { id: 'exact', pgn: '1. e4 e5 2. Nf3' },
    ]);
    expect(lineForMoves(all, ['e4', 'e5', 'Nf3'])?.entryId).toBe('exact');
    expect(lineForMoves(all, ['e4', 'e5'])?.entryId).toBe('long');
    expect(lineForMoves(all, ['d4'])).toBeNull();
  });

  it('adds and takes out a mark, leaving nothing once none are left', () => {
    const one = withSavedMove(undefined, 3, 100);
    expect(one).toEqual({ 3: 100 });
    expect(withSavedMove(one, 5, 200)).toEqual({ 3: 100, 5: 200 });
    expect(withSavedMove(one, 3, null)).toBeUndefined();
  });
});
