import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { upcomingMoves } from '../../core/board-assets';
import { ChessService } from '../../core/chess-service';
import { moveLabel, SearchLine, searchLines } from '../../core/move-search';
import { lineForMoves, SavedMove, savedMoves, withSavedMove } from '../../core/saved-moves';
import { PgnEntry } from '../../core/workspace-models';
import { WorkspaceStore } from '../../core/workspace-store';
import { LineBoardDialog } from '../../features/board-dialog/line-board-dialog';
import { ChessBoard } from '../../features/chess-board/chess-board';
import { ImageAttachments } from '../../shared/image-attachments';

/**
 * A page of moves picked by PGN. Adding a PGN finds the line in your files
 * that plays it and marks the board after its last move as saved here, on
 * that line, so it is kept with your files. A board opens the large view, as
 * in Position search; removing one only takes it off this page.
 */
@Component({
  selector: 'app-saved-moves',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ChessBoard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './saved-moves.html',
  styleUrl: './saved-moves.scss',
})
export class SavedMoves {
  private readonly store = inject(WorkspaceStore);
  private readonly chess = inject(ChessService);
  private readonly lineDialog = inject(LineBoardDialog);
  private readonly attachments = inject(ImageAttachments);

  protected readonly pgnControl = new FormControl('', { nonNullable: true });
  /** Why the PGN typed couldn't be added; null when there's nothing to say. */
  protected readonly error = signal<string | null>(null);
  /** What the last add or remove did, for screen readers. */
  protected readonly announcement = signal('');

  /** Every valid line of every file, by file path then line order. */
  private readonly lines = computed<SearchLine[]>(() =>
    searchLines(
      this.store.pgnGridFiles(),
      (id) => this.store.pathOf(id),
      (pgn) => this.chess.parsePgn(pgn),
    ),
  );

  /** The page's moves, in the order added, each drawn as in Position search. */
  protected readonly moves = computed(() =>
    savedMoves(this.lines()).map((saved) => {
      const caption = moveLabel(saved.position);
      return {
        saved,
        caption,
        ariaLabel: `${caption}, ${saved.line.title}`,
        next: upcomingMoves(saved.line.positions, saved.position.ply),
        drawing: saved.line.entry.drawings?.[saved.position.ply] ?? null,
      };
    }),
  );

  /** Finds the line that plays the PGN, and saves the board after its last move here. */
  protected async add(): Promise<void> {
    const text = this.pgnControl.value.trim();
    if (text.length === 0) {
      this.error.set('Enter a PGN.');
      return;
    }
    const result = this.chess.parsePgn(text);
    if (!result.valid) {
      this.error.set(result.error ?? 'This PGN could not be read.');
      return;
    }
    const sans = result.positions.flatMap((position) => (position.san ? [position.san] : []));
    const line = lineForMoves(this.lines(), sans);
    if (!line) {
      this.error.set('None of your lines plays those moves.');
      return;
    }
    const ply = sans.length;
    const caption = `${moveLabel(line.positions[ply])}, ${line.title}`;
    if (line.entry.savedMoves?.[ply] !== undefined) {
      this.error.set(`${caption} is already on this page.`);
      return;
    }
    this.error.set(null);
    this.pgnControl.setValue('');
    this.announcement.set(`Added ${caption}.`);
    await this.updateEntry(line, (entry) => setSaved(entry, ply, Date.now()));
  }

  /** Takes the move off this page; the line and everything on it stay as they are. */
  protected async remove(saved: SavedMove, caption: string): Promise<void> {
    this.announcement.set(`Removed ${caption} from this page.`);
    await this.updateEntry(saved.line, (entry) => setSaved(entry, saved.position.ply, null));
  }

  /** Opens the move in the large view, its line's moves beside the board. */
  protected open(saved: SavedMove): void {
    this.lineDialog.open(saved.line, saved.position.ply, saved.line.orientation);
  }

  /** Typing again puts away the last complaint. */
  protected clearError(): void {
    this.error.set(null);
  }

  /** Writes the change to the line's file, and saves the file. */
  private async updateEntry(
    line: SearchLine,
    update: (entry: PgnEntry) => PgnEntry,
  ): Promise<void> {
    const file = this.store.node(line.fileId);
    if (!file || file.kind !== 'file' || file.fileType !== 'pgn-grid') {
      return;
    }
    this.store.updatePgnGridContent(file.id, {
      ...file.content,
      entries: file.content.entries.map((entry) =>
        entry.id === line.entryId ? update(entry) : entry,
      ),
    });
    if (await this.attachments.ensureSignedIn()) {
      await this.store.saveFile(file.id);
    }
  }
}

/** The entry with `ply` marked as saved at `addedAt`, or unmarked for null. */
function setSaved(entry: PgnEntry, ply: number, addedAt: number | null): PgnEntry {
  const { savedMoves: current, ...rest } = entry;
  const next = withSavedMove(current, ply, addedAt);
  return next ? { ...rest, savedMoves: next } : rest;
}
