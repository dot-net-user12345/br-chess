import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PgnGridContent, PgnGridFileNode } from '../../core/workspace-models';
import { WorkspaceStore } from '../../core/workspace-store';
import { LineBoardDialog } from '../../features/board-dialog/line-board-dialog';
import { ImageAttachments } from '../../shared/image-attachments';
import { SavedMoves } from './saved-moves';

describe('SavedMoves', () => {
  function setup() {
    const files = signal<PgnGridFileNode[]>([
      {
        id: 'Italian',
        name: 'Italian',
        kind: 'file',
        fileType: 'pgn-grid',
        parentId: null,
        content: {
          entries: [
            { id: 'a', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4', captions: { 3: 'Develop' } },
          ],
        },
      } as unknown as PgnGridFileNode,
    ]);
    const saveFile = vi.fn(async () => undefined);
    const openLine = vi.fn();
    TestBed.configureTestingModule({
      imports: [SavedMoves],
      providers: [
        provideNoopAnimations(),
        { provide: ImageAttachments, useValue: { ensureSignedIn: async () => true } },
        { provide: LineBoardDialog, useValue: { open: openLine } },
        {
          provide: WorkspaceStore,
          useValue: {
            pgnGridFiles: files,
            pathOf: (id: string) => id,
            node: (id: string) => files().find((f) => f.id === id) ?? null,
            updatePgnGridContent: (id: string, content: PgnGridContent) =>
              files.update((list) => list.map((f) => (f.id === id ? { ...f, content } : f))),
            saveFile,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SavedMoves);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const add = async (pgn: string) => {
      const input = element.querySelector('input') as HTMLInputElement;
      input.value = pgn;
      input.dispatchEvent(new Event('input'));
      (element.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const tiles = () => [...element.querySelectorAll('.saved__tile')] as HTMLElement[];
    const entry = () => files()[0].content.entries[0];
    return { fixture, element, add, tiles, entry, saveFile, openLine };
  }

  it('adds the board after the last move, marked on its line and saved', async () => {
    const { add, tiles, entry, saveFile, element } = setup();
    expect(tiles()).toHaveLength(0);
    await add('1. e4 e5 2. Nf3');
    expect(tiles()).toHaveLength(1);
    expect(tiles()[0].textContent).toContain('2. Nf3');
    expect(Object.keys(entry().savedMoves ?? {})).toEqual(['3']);
    expect(saveFile).toHaveBeenCalledWith('Italian');
    expect((element.querySelector('input') as HTMLInputElement).value).toBe('');
  });

  it('says why a PGN cannot be added', async () => {
    const { add, tiles, element } = setup();
    await add('1. d4');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'None of your lines plays those moves.',
    );
    await add('1. e4');
    await add('1. e4');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('already on this page');
    expect(tiles()).toHaveLength(1);
  });

  it('opens a board in the large view, and removes it from this page only', async () => {
    const { add, tiles, entry, openLine, fixture } = setup();
    await add('1. e4 e5 2. Nf3');
    (tiles()[0].querySelector('.saved__button') as HTMLButtonElement).click();
    expect(openLine).toHaveBeenCalledWith(expect.objectContaining({ entryId: 'a' }), 3, 'white');

    (tiles()[0].querySelector('.saved__remove') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tiles()).toHaveLength(0);
    expect(entry().savedMoves).toBeUndefined();
    expect(entry().captions).toEqual({ 3: 'Develop' });
    expect(entry().pgn).toBe('1. e4 e5 2. Nf3 Nc6 3. Bc4');
  });
});
