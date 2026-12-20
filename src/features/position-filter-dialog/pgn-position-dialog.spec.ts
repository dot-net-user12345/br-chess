import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { PgnPositionDialog } from './pgn-position-dialog';

describe('PgnPositionDialog', () => {
  function setup() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [PgnPositionDialog],
      providers: [{ provide: MatDialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(PgnPositionDialog);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const textarea = element.querySelector('textarea') as HTMLTextAreaElement;
    const type = (text: string) => {
      textarea.value = text;
      textarea.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const apply = () => {
      (element.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, element, textarea, close, type, apply };
  }

  it('opens blank', () => {
    const { textarea } = setup();
    expect(textarea.value).toBe('');
  });

  it('closes with the position after the last move', () => {
    const { close, type, apply } = setup();
    type('1. e4 e5 2. Nf3');
    apply();
    expect(close).toHaveBeenCalledWith(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    );
  });

  it('says what is wrong instead of closing, and forgets it once typing resumes', () => {
    const { element, textarea, close, type, apply } = setup();
    apply();
    expect(close).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Enter a PGN.');

    type('1. e4 Ke2');
    apply();
    expect(close).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Invalid PGN');
    expect(textarea.getAttribute('aria-invalid')).toBe('true');

    type('1. e4');
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(textarea.hasAttribute('aria-invalid')).toBe(false);
  });
});
