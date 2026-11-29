import type { DriveStep } from 'driver.js';

export type TourId = 'dashboard' | 'project-overview';

export interface TourDefinition {
  id: TourId;
  version: number;
  steps: DriveStep[];
}

const anchor = (key: string) => `[data-tour="${key}"]`;

export const TOURS: Record<TourId, TourDefinition> = {
  dashboard: {
    id: 'dashboard',
    // Version 2 : l'accueil n'est plus le tableau de bord (chiffres, forfait, « New Project »). La
    // visite est refaite pour lui, et chacun la revoit une fois.
    version: 2,
    steps: [
      {
        popover: {
          title: 'Welcome to GenoLens 👋',
          description:
            'A study holds one count table and every comparison you draw from it. This quick guide shows where things are. You can replay it anytime.',
        },
      },
      {
        // Les outils n'ont plus d'autre entree que la recherche : la visite le dit.
        element: anchor('search'),
        popover: {
          title: 'Search and tools',
          description:
            'Press ⌘K to find a gene, a project or a comparison, and to open the tools: power analysis, the ontology browser and drug discovery.',
          side: 'bottom',
          align: 'end',
        },
      },
      {
        // Dans la barre, a chaque largeur : c'est le seul geste qui cree une etude.
        element: anchor('new-analysis'),
        popover: {
          title: 'New analysis',
          description:
            'Import a count table to start a study. GenoLens computes its comparisons, and you read them in the study.',
          side: 'bottom',
          align: 'end',
        },
      },
      {
        // Posee par chaque etat de la page (en chargement, vide, en liste) : l'etape ne flotte jamais.
        element: anchor('home-studies'),
        popover: {
          title: 'Your studies',
          description:
            'One row per study: its comparisons, whether something is still computing, and when it last changed. Once you have read a comparison, a card above the list takes you straight back to it.',
          side: 'top',
          align: 'start',
        },
      },
      {
        element: anchor('help-button'),
        popover: {
          title: 'Help',
          description:
            'Open this menu to replay the guide for the page you are on, or to read the documentation.',
          side: 'bottom',
          align: 'end',
        },
      },
    ],
  },
  'project-overview': {
    id: 'project-overview',
    version: 1,
    steps: [
      {
        element: anchor('project-overview'),
        popover: {
          title: 'Project overview',
          description:
            'Find your datasets, analyses and project activity here.',
          side: 'top',
          align: 'start',
        },
      },
    ],
  },
};

export function getTour(id: TourId): TourDefinition {
  return TOURS[id];
}

/**
 * Resolve which tour (if any) owns a given route.
 *
 * `/projects/{id}/analyses` n'a plus de visite : la page redirige vers l'etude, et
 * la liste des analyses dont les deux ancres etaient le sujet n'est plus rendue.
 */
export function tourIdForPathname(pathname: string): TourId | null {
  if (pathname === '/dashboard') return 'dashboard';
  if (/^\/projects\/[^/]+\/?$/.test(pathname)) return 'project-overview';
  return null;
}
