import { GamePosition } from './chess-models';
import { SearchLine } from './move-search';

/** One move on the Saved moves page: the line it is played in, and its board. */
export interface SavedMove {
  /** `fileId:entryId:ply`, unique on the page. */
  readonly key: string;
  readonly line: SearchLine;
  readonly position: GamePosition;
  /** When it was added, which orders the page. */
  readonly addedAt: number;
}

/**
 * Every move the lines mark as saved, oldest first. A mark left past the end
 * of a line whose PGN has since been shortened is skipped.
 */
export function savedMoves(lines: readonly SearchLine[]): SavedMove[] {
  return lines
    .flatMap((line) =>
      Object.entries(line.entry.savedMoves ?? {}).flatMap(([ply, addedAt]) => {
        const position = line.positions[Number(ply)];
        return position && position.ply > 0
          ? [{ key: `${line.fileId}:${line.entryId}:${position.ply}`, line, position, addedAt }]
          : [];
      }),
    )
    .sort((a, b) => a.addedAt - b.addedAt);
}

/**
 * The line whose move `sans` names: one that opens with those moves. A line
 * that ends there comes before one that goes on, and otherwise the lines'
 * order (by file path, then line order) decides. Null when no line plays them.
 */
export function lineForMoves(
  lines: readonly SearchLine[],
  sans: readonly string[],
): SearchLine | null {
  const opening = lines.filter(
    (line) => sans.length > 0 && sans.every((san, i) => line.positions[i + 1]?.san === san),
  );
  return opening.find((line) => line.positions.length === sans.length + 1) ?? opening[0] ?? null;
}

/** The line's saved moves with `ply` added, or taken out; absent once none are left. */
export function withSavedMove(
  saved: Readonly<Record<number, number>> | undefined,
  ply: number,
  addedAt: number | null,
): Readonly<Record<number, number>> | undefined {
  const next: Record<number, number> = { ...saved };
  if (addedAt === null) {
    delete next[ply];
  } else {
    next[ply] = addedAt;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
