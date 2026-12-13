import { fileLabels, moveArrowGeometry, rankLabels, squareCenter } from './board-assets';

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

  it('draws the hollow style as one closed outline from the square center to a point', () => {
    const arrow = moveArrowGeometry('g1', 'f3', 'hollow');
    // No filled head: the whole shape is the outline.
    expect(arrow.head).toEqual([]);
    expect(arrow.outline).toHaveLength(7);
    // The tail straddles the start square's center...
    const [tailA, , , tip, , , tailB] = arrow.outline;
    const start = squareCenter('g1');
    expect(gap({ x: (tailA.x + tailB.x) / 2, y: (tailA.y + tailB.y) / 2 }, start)).toBeCloseTo(0);
    // ...and the tip reaches the end square's center, less half its own stroke.
    expect(gap(tip, squareCenter('f3'))).toBeCloseTo(arrow.strokeWidth / 2);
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
