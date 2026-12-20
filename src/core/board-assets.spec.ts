import {
  fileLabels,
  moveArrowGeometry,
  rankLabels,
  squareCenter,
  upcomingMoves,
} from './board-assets';

/** Distance between two points, in board units. */
function gap(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('drawn line geometry', () => {
  it('draws the solid style as an arrow from the square center into a head', () => {
    const arrow = moveArrowGeometry('e2', 'e4');
    expect(arrow.shaftFrom).toEqual(squareCenter('e2'));
    expect(arrow.head).toHaveLength(3);
    // The head's tip sits on the square it points at.
    expect(arrow.head[0]).toEqual(squareCenter('e4'));
    // The shaft stops short of the tip, so a round cap can't poke through it.
    expect(gap(arrow.shaftTo, squareCenter('e4'))).toBeGreaterThan(0.2);
    expect(arrow.outline).toEqual([]);
  });

  it('draws the hollow style as one closed outline pointing to both square centers', () => {
    const arrow = moveArrowGeometry('g1', 'f3', 'hollow');
    // No filled head: the whole shape is the outline, with a head at each end.
    expect(arrow.head).toEqual([]);
    expect(arrow.outline).toHaveLength(10);
    // Both tips reach their square's center, less half the outline's stroke.
    const [endTip, , , , , startTip] = arrow.outline;
    expect(gap(endTip, squareCenter('f3'))).toBeCloseTo(arrow.strokeWidth / 2);
    expect(gap(startTip, squareCenter('g1'))).toBeCloseTo(arrow.strokeWidth / 2);
    // Even between neighboring squares, the two heads leave some shaft between them.
    const short = moveArrowGeometry('e4', 'e5', 'hollow');
    expect(gap(short.shaftFrom, squareCenter('e4'))).toBeLessThan(
      gap(short.shaftTo, squareCenter('e4')),
    );
    // A thin outline, much thinner than the solid arrow's shaft.
    expect(arrow.strokeWidth).toBeLessThan(moveArrowGeometry('g1', 'f3').strokeWidth / 2);
  });
});

describe('board coordinates', () => {
  it('reads the files and ranks from the viewer side of the board', () => {
    // White sees a–h left to right and 8–1 top to bottom; Black sees both reversed.
    expect(fileLabels('white').join('')).toBe('abcdefgh');
    expect(rankLabels('white').join('')).toBe('87654321');
    expect(fileLabels('black').join('')).toBe('hgfedcba');
    expect(rankLabels('black').join('')).toBe('12345678');
  });

  it('keeps the labels a fresh array, so reversing one cannot leak', () => {
    const first = fileLabels('black').join('');
    expect(fileLabels('black').join('')).toBe(first);
    expect(fileLabels('white').join('')).toBe('abcdefgh');
  });
});

describe('upcomingMoves', () => {
  const line = [
    { from: null, to: null },
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'g1', to: 'f3' },
  ];

  it('gives the next two moves, then one, then none at the last move', () => {
    expect(upcomingMoves(line, 0)).toEqual([
      { from: 'e2', to: 'e4' },
      { from: 'e7', to: 'e5' },
    ]);
    expect(upcomingMoves(line, 2)).toEqual([{ from: 'g1', to: 'f3' }]);
    expect(upcomingMoves(line, 3)).toEqual([]);
  });
});

