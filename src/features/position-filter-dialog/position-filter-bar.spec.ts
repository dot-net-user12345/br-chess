import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PositionPattern } from '../../core/position-pattern';
import { PositionFilterBar } from './position-filter-bar';

@Component({
  imports: [PositionFilterBar],
  template: `<app-position-filter-bar [(pattern)]="pattern" />`,
})
class Host {
  readonly pattern = signal<PositionPattern>({});
}

describe('PositionFilterBar', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [Host], providers: [provideNoopAnimations()] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, host: fixture.componentInstance, input, type };
  }

  it('applies a typed board FEN, and keeps the last good one while it does not read', () => {
    const { host, input, type } = setup();
    expect(input.value).toBe('');

    type('8/8/8/4p3/8/5N2/4x3/8');
    expect(host.pattern()).toEqual({ e5: 'p', f3: 'N', e2: 'x' });

    type('8/8/8/4p3/8/5N2/4x3');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(host.pattern()).toEqual({ e5: 'p', f3: 'N', e2: 'x' });

    // Escape puts back the filter in force.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input.value).toBe('8/8/8/4p3/8/5N2/4x3/8');

    type('');
    expect(host.pattern()).toEqual({});
  });

  it('shows a pattern set from outside, and writes a whole FEN as its board part on leaving', () => {
    const { fixture, host, input, type } = setup();
    host.pattern.set({ f3: 'N' });
    fixture.detectChanges();
    expect(input.value).toBe('8/8/8/8/8/5N2/8/8');

    type('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    expect(host.pattern()['e4']).toBe('P');
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  });
});
