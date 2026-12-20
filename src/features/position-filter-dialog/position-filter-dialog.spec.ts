import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PieceCode } from '../../core/chess-models';
import { PositionPattern } from '../../core/position-pattern';
import { PositionFilterDialog, PositionFilterDialogData } from './position-filter-dialog';

describe('PositionFilterDialog', () => {
  function setup(pattern: PositionPattern = {}) {
    const close = vi.fn();
    const data: PositionFilterDialogData = { pattern, orientation: 'white' };
    TestBed.configureTestingModule({
      imports: [PositionFilterDialog],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(PositionFilterDialog);
    fixture.detectChanges();
    const dialog = fixture.componentInstance as unknown as {
      choose(piece: PieceCode | 'x'): void;
      typingColor: { set(color: 'white' | 'black'): void };
      target(): string | null;
      activate(square: string): void;
      clear(): void;
      apply(): void;
      summary(): string;
    };
    const square = (name: string) =>
      fixture.nativeElement.querySelector(`[data-square="${name}"]`) as HTMLButtonElement;
    return { fixture, dialog, close, square };
  }

  it('opens on an empty board, rank 8 first, with every square labelled', () => {
    const { fixture, square } = setup();
    const squares = fixture.nativeElement.querySelectorAll('[data-square]');
    expect(squares.length).toBe(64);
    expect(squares[0].dataset.square).toBe('a8');
    expect(square('e4').getAttribute('aria-label')).toBe('e4, not in the filter');
  });

  it('places the selected piece on a square, and removes it again', () => {
    const { fixture, dialog, close, square } = setup({ e4: 'P' });
    dialog.choose('N');
    dialog.activate('f3');
    fixture.detectChanges();
    expect(square('f3').getAttribute('aria-label')).toBe('f3, white knight');
    expect(dialog.summary()).toBe('White knight on f3, white pawn on e4');

    // The same piece again empties the square; with nothing picked, a square is cleared.
    dialog.activate('f3');
    dialog.choose('N');
    dialog.activate('e4');
    dialog.apply();
    expect(close).toHaveBeenCalledWith({});
  });

  it('marks a square that must be empty with an X', () => {
    const { fixture, dialog, close, square } = setup();
    dialog.choose('x');
    dialog.activate('e4');
    fixture.detectChanges();
    expect(square('e4').getAttribute('aria-label')).toBe('e4, must be empty');
    expect(square('e4').querySelector('.filter__cross')).not.toBeNull();
    expect(dialog.summary()).toBe('e4 empty');
    dialog.apply();
    expect(close).toHaveBeenCalledWith({ e4: 'x' });
  });

  it('clears the board', () => {
    const { dialog, close } = setup({ e4: 'P', e5: 'p' });
    dialog.clear();
    dialog.apply();
    expect(close).toHaveBeenCalledWith({});
  });

  it('picks pieces by letter, in either case, for the squares selected after', () => {
    const { fixture, dialog, close, square } = setup();
    const type = (key: string) =>
      square(dialog.target() ?? 'a1').dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    // A letter typed while a square is selected leaves that square as it is.
    dialog.activate('e4');
    type('N');
    fixture.detectChanges();
    expect(square('e4').getAttribute('aria-label')).toBe('e4, not in the filter, selected');
    // Squares selected after take the last letter typed.
    dialog.activate('c3');
    expect(dialog.summary()).toBe('White knight on c3');

    // Black's color comes from the choice, not the case; a letter replaces the piece picked.
    dialog.typingColor.set('black');
    type('q');
    dialog.activate('d5');
    // The arrow keys move the selection as the board is seen.
    type('ArrowUp');
    expect(dialog.target()).toBe('d6');
    type('X');
    dialog.activate('c4');
    type('ArrowRight');
    type('k');
    expect(dialog.target()).toBe('d4');
    dialog.activate('d5');
    // Delete empties the selected square.
    type('Delete');
    dialog.apply();
    expect(close).toHaveBeenCalledWith({ c3: 'N', c4: 'x' });
  });
});
