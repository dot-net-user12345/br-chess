import { DOCUMENT, Injectable, effect, inject, signal } from '@angular/core';

const STORAGE_KEY = 'br-chess-next-move-arrows';

/**
 * Whether boards show the line's next moves as arrows, everywhere in the app.
 * On until turned off; remembered in this browser.
 */
@Injectable({ providedIn: 'root' })
export class NextMovePreference {
  private readonly storage = storageOf(inject(DOCUMENT));

  readonly shown = signal(this.storage?.getItem(STORAGE_KEY) !== 'off');

  constructor() {
    effect(() => {
      const value = this.shown() ? 'on' : 'off';
      try {
        this.storage?.setItem(STORAGE_KEY, value);
      } catch {
        // Storage can be unavailable (private mode, blocked); the choice then lasts the visit.
      }
    });
  }

  toggle(): void {
    this.shown.update((shown) => !shown);
  }
}

function storageOf(document: Document): Storage | null {
  try {
    return document.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
