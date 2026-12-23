import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('../pages/home/home').then((m) => m.Home),
    // Always set: the router binds a missing route-data key as `undefined`, overriding the input default.
    data: { tree: 'lines' },
    title: 'Home',
  },
  {
    path: 'diagrams',
    loadComponent: () => import('../pages/home/home').then((m) => m.Home),
    data: { tree: 'diagrams' },
    title: 'Board diagrams',
  },
  {
    path: 'notes',
    loadComponent: () => import('../pages/home/home').then((m) => m.Home),
    data: { tree: 'notes' },
    title: 'Multi step notes',
  },
  {
    path: 'positions',
    loadComponent: () =>
      import('../pages/position-search/position-search').then((m) => m.PositionSearch),
    title: 'Position search',
  },
  {
    path: 'saved',
    loadComponent: () => import('../pages/saved-moves/saved-moves').then((m) => m.SavedMoves),
    title: 'Saved moves',
  },
  {
    path: 'privacy',
    loadComponent: () => import('../pages/privacy/privacy').then((m) => m.PrivacyPolicy),
    title: 'Privacy Policy',
  },
  { path: '**', redirectTo: '' },
];
