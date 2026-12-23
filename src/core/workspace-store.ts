import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth-service';
import { BoardImageService } from './board-image-service';
import { ChessService } from './chess-service';
import { comparisonIndex, divergentPlies } from './move-comparison';
import { WorkspaceRepository } from './workspace-repository';
import {
  BoardDiagramContent,
  BoardDiagramFileNode,
  FileNode,
  FileType,
  FILE_TYPE_TREES,
  FolderNode,
  isFile,
  isFolder,
  MultiStepNotesContent,
  MultiStepNotesFileNode,
  NodeId,
  PgnEntry,
  PgnGridContent,
  PgnGridFileNode,
  treeOf,
  WorkspaceNode,
  WorkspaceTree,
} from './workspace-models';

export interface StatusMessage {
  readonly type: 'success' | 'error' | 'info';
  readonly text: string;
}

/** One line, identified for a duplicate-line message. */
export interface DuplicateLineRef {
  readonly fileName: string;
  /** 1-based position of the line within its file. */
  readonly lineNumber: number;
  /** Display label: the line's custom label, or `Line N` when unset. */
  readonly label: string;
}

/** Two lines, in the file being saved and elsewhere, that share the same PGN. */
export interface DuplicateLinePair {
  /** The line in the file being saved. */
  readonly line: DuplicateLineRef;
  /** The identical line — in another file, or another line of the same file. */
  readonly match: DuplicateLineRef;
}

/** The board of a new diagram: empty, ready to be set up. */
export const EMPTY_BOARD_FEN = '8/8/8/8/8/8/8/8';

/** Name each new file of a type starts with, before the user renames it. */
const NEW_FILE_NAMES: Readonly<Record<FileType, string>> = {
  'pgn-grid': 'New Comparison',
  'board-diagram': 'New diagram',
  'multi-step-notes': 'New notes',
};

/** No node selected, in any tree. */
const NO_SELECTION: Readonly<Record<WorkspaceTree, NodeId | null>> = {
  lines: null,
  diagrams: null,
  notes: null,
};

/** Safety stop when walking a node's ancestors, guarding against a parent cycle. */
const MAX_TREE_DEPTH = 100;

function sortNodes(nodes: WorkspaceNode[]): WorkspaceNode[] {
  return [...nodes].sort((a, b) => {
    // Folders before files, then alphabetical by name.
    if (a.kind !== b.kind) {
      return a.kind === 'folder' ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * In-memory source of truth for the folder/file tree, backed by
 * {@link WorkspaceRepository} for per-node Firestore persistence. Structural
 * changes (create/rename/delete) sync automatically; file content is saved
 * explicitly via {@link saveFile}.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly repo = inject(WorkspaceRepository);
  private readonly chess = inject(ChessService);
  private readonly boardImages = inject(BoardImageService);
  private readonly auth = inject(AuthService);

  private readonly nodes = signal<Record<NodeId, WorkspaceNode>>({});
  /** The selected node of each tree, so each page keeps its own selection. */
  private readonly selectedIds =
    signal<Readonly<Record<WorkspaceTree, NodeId | null>>>(NO_SELECTION);
  private readonly expandedIds = signal<ReadonlySet<NodeId>>(new Set());

  /** The uid whose workspace is currently loaded; guards against re-loading. */
  private loadedUid: string | null | undefined = undefined;

  constructor() {
    // The workspace follows the signed-in user: load their nodes when they sign
    // in (or when a session is restored on startup) and clear them on sign-out,
    // so one user's data never leaks into another's session.
    effect(() => {
      const uid = this.auth.user()?.uid ?? null;
      if (uid === this.loadedUid) {
        return;
      }
      this.loadedUid = uid;
      if (uid) {
        void this.loadForUser(uid);
      } else {
        this.clearWorkspace();
      }
    });
  }

  /** Id of the node currently being dragged in the explorer, if any. */
  readonly draggingId = signal<NodeId | null>(null);

  readonly status = signal<StatusMessage | null>(null);
  readonly configured = this.repo.isConfigured;

  /** The node selected in `tree`, or null. */
  selectedIn(tree: WorkspaceTree): WorkspaceNode | null {
    const id = this.selectedIds()[tree];
    return id ? (this.nodes()[id] ?? null) : null;
  }

  /** The top-level folders and files of `tree`, sorted for display. */
  rootsOf(tree: WorkspaceTree): WorkspaceNode[] {
    return this.childrenOf(null, tree);
  }

  /** Every pgn-grid file in the workspace, in no particular order. */
  readonly pgnGridFiles = computed<PgnGridFileNode[]>(() => this.filesOfType('pgn-grid'));

  /** Every board diagram in the workspace, in no particular order. */
  readonly boardDiagrams = computed<BoardDiagramFileNode[]>(() =>
    this.filesOfType('board-diagram'),
  );

  /** Every multi step notes file in the workspace, in no particular order. */
  readonly multiStepNotes = computed<MultiStepNotesFileNode[]>(() =>
    this.filesOfType('multi-step-notes'),
  );

  private filesOfType<T extends FileType>(fileType: T): Extract<FileNode, { fileType: T }>[] {
    return Object.values(this.nodes()).filter(
      (node): node is Extract<FileNode, { fileType: T }> =>
        isFile(node) && node.fileType === fileType,
    );
  }

  /**
   * Reactive list of a folder's direct children, sorted for display. At the
   * root, only those of `tree`; a folder's children are all of its own tree.
   */
  childrenOf(parentId: NodeId | null, tree: WorkspaceTree = 'lines'): WorkspaceNode[] {
    return sortNodes(
      Object.values(this.nodes()).filter(
        (node) => node.parentId === parentId && treeOf(node) === tree,
      ),
    );
  }

  node(id: NodeId): WorkspaceNode | null {
    return this.nodes()[id] ?? null;
  }

  /**
   * Where a node sits in the tree, as the names from the root down to and
   * including it — e.g. `Openings / White / London System`. Empty when the node
   * is gone.
   */
  pathOf(id: NodeId): string {
    const record = this.nodes();
    const names: string[] = [];
    let current: WorkspaceNode | undefined = record[id];
    // Bounded in case a malformed parent chain ever loops back on itself.
    for (let depth = 0; current && depth < MAX_TREE_DEPTH; depth++) {
      names.unshift(current.name);
      current = current.parentId ? record[current.parentId] : undefined;
    }
    return names.join(' / ');
  }

  /** Selects a node and expands every folder above it, so the tree shows it. */
  reveal(id: NodeId): void {
    const record = this.nodes();
    if (!record[id]) {
      return;
    }
    const ancestors: NodeId[] = [];
    let parentId = record[id].parentId;
    for (let depth = 0; parentId !== null && depth < MAX_TREE_DEPTH; depth++) {
      ancestors.push(parentId);
      parentId = record[parentId]?.parentId ?? null;
    }
    if (ancestors.length > 0) {
      this.expandedIds.update((set) => new Set([...set, ...ancestors]));
    }
    this.select(id);
  }

  isSelected(id: NodeId): boolean {
    const node = this.nodes()[id];
    return !!node && this.selectedIds()[treeOf(node)] === id;
  }

  isExpanded(id: NodeId): boolean {
    return this.expandedIds().has(id);
  }

  /**
   * Loads the signed-in user's persisted nodes. Any local-only nodes created
   * before signing in (ownerId still empty) are claimed by the user and synced,
   * so scratch work isn't lost when they sign in.
   */
  private async loadForUser(uid: string): Promise<void> {
    if (!this.repo.isConfigured) {
      return;
    }
    try {
      const orphans = Object.values(this.nodes()).filter((node) => !node.ownerId);
      const loaded = await this.repo.loadForUser(uid);
      const record: Record<NodeId, WorkspaceNode> = {};
      for (const node of loaded) {
        record[node.id] = node;
      }
      for (const orphan of orphans) {
        const claimed = { ...orphan, ownerId: uid };
        record[claimed.id] = claimed;
        void this.persist(claimed);
      }
      this.nodes.set(record);
    } catch (err) {
      this.status.set({
        type: 'error',
        text: this.describe(err, 'Could not load your workspace.'),
      });
    }
  }

  /** Drops all in-memory workspace state; used when the user signs out. */
  private clearWorkspace(): void {
    this.nodes.set({});
    this.selectedIds.set(NO_SELECTION);
    this.expandedIds.set(new Set());
  }

  /** Selects a node within its own tree, leaving the other trees' selections alone. */
  select(id: NodeId): void {
    const node = this.nodes()[id];
    if (node) {
      this.selectedIds.update((ids) => ({ ...ids, [treeOf(node)]: id }));
    }
  }

  toggleExpanded(id: NodeId): void {
    this.expandedIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  /** The folder new nodes of `tree` should be created in, based on its selection. */
  targetParentId(tree: WorkspaceTree = 'lines'): NodeId | null {
    const selected = this.selectedIn(tree);
    if (!selected) {
      return null;
    }
    return isFolder(selected) ? selected.id : selected.parentId;
  }

  createFolder(parentId: NodeId | null, tree: WorkspaceTree = 'lines'): FolderNode {
    const now = this.now();
    const folder: FolderNode = {
      id: this.id(),
      kind: 'folder',
      name: this.uniqueName(parentId, 'New folder', tree),
      parentId,
      ownerId: this.ownerId(),
      createdAt: now,
      updatedAt: now,
      // Left out for the lines tree, so its folders keep their old shape.
      ...(tree === 'lines' ? {} : { tree }),
    };
    this.put(folder);
    this.expand(parentId);
    this.select(folder.id);
    void this.persist(folder);
    return folder;
  }

  createFile(parentId: NodeId | null, fileType: FileType = 'pgn-grid'): WorkspaceNode {
    const now = this.now();
    const base = {
      id: this.id(),
      kind: 'file' as const,
      name: this.uniqueName(parentId, NEW_FILE_NAMES[fileType], FILE_TYPE_TREES[fileType]),
      parentId,
      ownerId: this.ownerId(),
      createdAt: now,
      updatedAt: now,
    };
    const file: FileNode =
      fileType === 'board-diagram'
        ? { ...base, fileType, content: { fen: EMPTY_BOARD_FEN } }
        : fileType === 'multi-step-notes'
          ? { ...base, fileType, content: { notes: [{ id: this.id() }] } }
          : { ...base, fileType, content: { entries: [{ id: this.id(), pgn: '' }] } };
    this.put(file);
    this.expand(parentId);
    this.select(file.id);
    void this.persist(file);
    return file;
  }

  rename(id: NodeId, name: string): void {
    const node = this.nodes()[id];
    const trimmed = name.trim();
    if (!node || trimmed.length === 0 || trimmed === node.name) {
      return;
    }
    const updated = { ...node, name: trimmed, updatedAt: this.now() };
    this.put(updated);
    void this.persist(updated);
  }

  /** Deletes a node and all of its descendants. */
  deleteNode(id: NodeId): void {
    const ids = this.collectSubtree(id);
    this.nodes.update((record) => {
      const next = { ...record };
      for (const nodeId of ids) {
        delete next[nodeId];
      }
      return next;
    });
    this.selectedIds.update((selected) => {
      const next = { ...selected };
      for (const tree of Object.keys(next) as WorkspaceTree[]) {
        if (ids.includes(next[tree] ?? '')) {
          next[tree] = null;
        }
      }
      return next;
    });
    for (const nodeId of ids) {
      void this.persistDelete(nodeId);
    }
  }

  startDrag(id: NodeId): void {
    this.draggingId.set(id);
  }

  endDrag(): void {
    this.draggingId.set(null);
  }

  /**
   * Whether the node currently being dragged can be dropped under `targetId`
   * (a folder id, or null for the root). False when nothing is being dragged,
   * the target is where it already lives, or the drop would nest a folder inside
   * itself or one of its descendants.
   */
  canDrop(targetId: NodeId | null): boolean {
    const dragId = this.draggingId();
    if (dragId === null) {
      return false;
    }
    const node = this.nodes()[dragId];
    if (!node || targetId === node.parentId) {
      return false;
    }
    if (targetId !== null) {
      const target = this.nodes()[targetId];
      if (
        !target ||
        !isFolder(target) ||
        treeOf(target) !== treeOf(node) ||
        this.collectSubtree(dragId).includes(targetId)
      ) {
        return false;
      }
    }
    return true;
  }

  /** Moves a node under a new parent folder, or to the root when `newParentId` is null. */
  moveNode(id: NodeId, newParentId: NodeId | null): void {
    const node = this.nodes()[id];
    if (!node || !this.isValidMove(id, newParentId)) {
      return;
    }
    const updated: WorkspaceNode = {
      ...node,
      name: this.uniqueName(newParentId, node.name, treeOf(node)),
      parentId: newParentId,
      updatedAt: this.now(),
    };
    this.put(updated);
    this.expand(newParentId);
    void this.persist(updated);
  }

  /** Structural validity of moving `id` under `newParentId`, independent of drag state. */
  private isValidMove(id: NodeId, newParentId: NodeId | null): boolean {
    const node = this.nodes()[id];
    if (!node || newParentId === node.parentId) {
      return false;
    }
    if (newParentId !== null) {
      const target = this.nodes()[newParentId];
      if (
        !target ||
        !isFolder(target) ||
        treeOf(target) !== treeOf(node) ||
        this.collectSubtree(id).includes(newParentId)
      ) {
        return false;
      }
    }
    return true;
  }

  /** Replaces a pgn-grid file's content locally. Persist with {@link saveFile}. */
  updatePgnGridContent(id: NodeId, content: PgnGridContent): void {
    const node = this.nodes()[id];
    if (!node || !isFile(node) || node.fileType !== 'pgn-grid') {
      return;
    }
    this.put({ ...node, content, updatedAt: this.now() });
  }

  /** Replaces a board diagram's content locally. Persist with {@link saveFile}. */
  updateBoardDiagram(id: NodeId, content: BoardDiagramContent): void {
    const node = this.nodes()[id];
    if (node && isFile(node) && node.fileType === 'board-diagram') {
      this.put({ ...node, content, updatedAt: this.now() });
    }
  }

  /** Replaces a multi step notes file's content locally. Persist with {@link saveFile}. */
  updateMultiStepNotes(id: NodeId, content: MultiStepNotesContent): void {
    const node = this.nodes()[id];
    if (node && isFile(node) && node.fileType === 'multi-step-notes') {
      this.put({ ...node, content, updatedAt: this.now() });
    }
  }

  /**
   * For the given pgn-grid file, finds every pair of identical lines involving
   * one of its lines — the matching line being in a different pgn-grid file or
   * another line of the same file. Empty PGNs are ignored, and matching is by
   * move sequence so cosmetic formatting differences (spacing, move-number style)
   * still collide. Each unordered pair is returned once.
   */
  duplicateLinePairs(fileId: NodeId): DuplicateLinePair[] {
    const file = this.nodes()[fileId];
    if (!file || !isFile(file) || file.fileType !== 'pgn-grid') {
      return [];
    }
    // Precompute each pgn-grid file's per-line comparison keys once.
    const keyedFiles = this.pgnGridFiles().map((node) => ({
      node,
      keys: node.content.entries.map((entry) => this.pgnKey(entry.pgn)),
    }));

    const pairs: DuplicateLinePair[] = [];
    const seenInFilePairs = new Set<string>();
    file.content.entries.forEach((entry, index) => {
      const key = this.pgnKey(entry.pgn);
      if (key.length === 0) {
        return;
      }
      const line = this.lineRef(file, entry, index);
      for (const { node, keys } of keyedFiles) {
        keys.forEach((otherKey, otherIndex) => {
          if (otherKey !== key || (node.id === fileId && otherIndex === index)) {
            return;
          }
          // A same-file match is mirrored (n↔m); record each such pair only once.
          if (node.id === fileId) {
            const pairKey = `${Math.min(index, otherIndex)}-${Math.max(index, otherIndex)}`;
            if (seenInFilePairs.has(pairKey)) {
              return;
            }
            seenInFilePairs.add(pairKey);
          }
          pairs.push({
            line,
            match: this.lineRef(node, node.content.entries[otherIndex], otherIndex),
          });
        });
      }
    });
    return pairs;
  }

  /** Builds a {@link DuplicateLineRef} for a line at `index` within `file`. */
  private lineRef(file: PgnGridFileNode, entry: PgnEntry, index: number): DuplicateLineRef {
    return {
      fileName: file.name,
      lineNumber: index + 1,
      label: entry.label?.trim() || `Line ${index + 1}`,
    };
  }

  /**
   * Canonical key for duplicate detection: the move sequence when the PGN parses,
   * so cosmetic differences (spacing, move-number formatting) still collide;
   * otherwise the whitespace-normalized text. An empty PGN yields ''.
   */
  private pgnKey(pgn: string): string {
    const trimmed = pgn.trim();
    if (trimmed.length === 0) {
      return '';
    }
    const result = this.chess.parsePgn(pgn);
    if (!result.valid) {
      return trimmed.replace(/\s+/g, ' ');
    }
    return result.positions
      .map((position) => position.san)
      .filter((san): san is string => san !== null)
      .join(' ');
  }

  /** Dismisses the current status message. */
  clearStatus(): void {
    this.status.set(null);
  }

  /** Explicitly persists a file document to Firestore. */
  async saveFile(id: NodeId): Promise<void> {
    const node = this.nodes()[id];
    if (!node) {
      return;
    }
    if (!this.repo.isConfigured) {
      this.status.set({
        type: 'info',
        text: 'Firebase is not configured — changes are kept locally only. Add credentials in src/environment/environment.ts to save.',
      });
      return;
    }
    const uid = this.auth.user()?.uid;
    if (!uid) {
      this.status.set({ type: 'error', text: 'Sign in to save your work.' });
      return;
    }
    try {
      this.status.set({ type: 'info', text: `Rendering boards and saving “${node.name}”…` });
      // Stamp ownership so a file created before signing in becomes the user's.
      const rendered = { ...(await this.withRenderedBoards(node)), ownerId: uid };
      await this.repo.saveNode(rendered);
      // Keep the local copy in sync with the persisted image URLs and owner —
      // unless it was edited while the boards rendered (e.g. a second caption
      // saved in quick succession). Then keep those edits and take only the
      // owner; the next save renders fresh URLs for them.
      const current = this.nodes()[id];
      if (current === node) {
        this.put(rendered);
      } else if (current) {
        this.put({ ...current, ownerId: uid });
      }
      this.status.set({ type: 'success', text: `Saved “${rendered.name}”.` });
    } catch (err) {
      this.status.set({ type: 'error', text: this.describe(err, 'Saving the file failed.') });
    }
  }

  /**
   * Returns a copy of the node with each pgn-grid entry's board positions
   * rendered to Storage and their URLs attached. Non-file nodes and non-grid
   * files pass through unchanged; invalid/empty entries have any stale image
   * URLs dropped.
   */
  private async withRenderedBoards(node: WorkspaceNode): Promise<WorkspaceNode> {
    if (!isFile(node) || node.fileType !== 'pgn-grid') {
      return node;
    }
    // Parse every entry up front so each can be compared against its neighbor.
    const source = node.content.entries;
    const orientation = node.content.orientation ?? 'white';
    const parsed = source.map((entry) => this.chess.parsePgn(entry.pgn));
    const entries = await Promise.all(
      source.map(async (entry, index): Promise<PgnEntry> => {
        const result = parsed[index];
        if (!result.valid) {
          // Drop any stale board URLs; keep everything the user authored.
          return {
            id: entry.id,
            pgn: entry.pgn,
            ...(entry.label !== undefined ? { label: entry.label } : {}),
            ...(entry.captions !== undefined ? { captions: entry.captions } : {}),
            ...(entry.focusPlies !== undefined ? { focusPlies: entry.focusPlies } : {}),
            ...(entry.moveImages !== undefined ? { moveImages: entry.moveImages } : {}),
            ...(entry.drawings !== undefined ? { drawings: entry.drawings } : {}),
            ...(entry.middleGamePlan !== undefined ? { middleGamePlan: entry.middleGamePlan } : {}),
            ...(entry.savedMoves !== undefined ? { savedMoves: entry.savedMoves } : {}),
          };
        }
        const reference = parsed[comparisonIndex(index, parsed.length)];
        const highlighted = reference?.valid
          ? divergentPlies(result.positions, reference.positions)
          : new Set<number>();
        const boardImageUrls = await this.boardImages.urlsForPositions(
          result.positions,
          highlighted,
          orientation,
          entry.drawings,
        );
        return { ...entry, boardImageUrls };
      }),
    );
    // Preserve the file's orientation alongside the freshly rendered entries.
    return { ...node, content: { ...node.content, entries } };
  }

  private put(node: WorkspaceNode): void {
    this.nodes.update((record) => ({ ...record, [node.id]: node }));
  }

  private expand(parentId: NodeId | null): void {
    if (parentId) {
      this.expandedIds.update((set) => new Set(set).add(parentId));
    }
  }

  private collectSubtree(rootId: NodeId): NodeId[] {
    const record = this.nodes();
    const result: NodeId[] = [];
    const stack: NodeId[] = [rootId];
    while (stack.length > 0) {
      const current = stack.pop() as NodeId;
      if (!record[current]) {
        continue;
      }
      result.push(current);
      for (const node of Object.values(record)) {
        if (node.parentId === current) {
          stack.push(node.id);
        }
      }
    }
    return result;
  }

  private uniqueName(parentId: NodeId | null, base: string, tree: WorkspaceTree): string {
    const siblings = new Set(this.childrenOf(parentId, tree).map((node) => node.name));
    if (!siblings.has(base)) {
      return base;
    }
    let index = 2;
    while (siblings.has(`${base} ${index}`)) {
      index++;
    }
    return `${base} ${index}`;
  }

  /** Current user's uid, or '' when signed out (local-only nodes). */
  private ownerId(): string {
    return this.auth.user()?.uid ?? '';
  }

  private async persist(node: WorkspaceNode): Promise<void> {
    // Persistence requires a signed-in user; while signed out, changes stay
    // local and are synced once the user signs in (their nodes get claimed).
    const uid = this.auth.user()?.uid;
    if (!uid) {
      return;
    }
    // Ensure the document is written under the current user, satisfying the
    // ownership rules even for a node created moments before signing in.
    const owned = node.ownerId === uid ? node : { ...node, ownerId: uid };
    if (owned !== node) {
      this.put(owned);
    }
    try {
      await this.repo.saveNode(owned);
    } catch (err) {
      this.status.set({ type: 'error', text: this.describe(err, 'Could not sync a change.') });
    }
  }

  private async persistDelete(id: NodeId): Promise<void> {
    if (!this.auth.user()) {
      return;
    }
    try {
      await this.repo.deleteNode(id);
    } catch (err) {
      this.status.set({
        type: 'error',
        text: this.describe(err, 'Could not delete a node remotely.'),
      });
    }
  }

  private describe(err: unknown, fallback: string): string {
    return err instanceof Error ? `${fallback} ${err.message}` : fallback;
  }

  private id(): NodeId {
    return crypto.randomUUID();
  }

  private now(): string {
    return new Date().toISOString();
  }
}
