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
    version: 1,
    steps: [
      {
        popover: {
          title: 'Welcome to GenoLens 👋',
          description:
            'This quick guide walks you through the essentials. You can replay it anytime.',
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
        element: anchor('dashboard-welcome'),
        popover: {
          title: 'Your activity',
          description:
            'A summary of your recent projects and activity appears here.',
          side: 'bottom',
          align: 'start',
        },
      },
      {
        element: anchor('dashboard-kpis'),
        popover: {
          title: 'Key metrics',
          description: 'Your comparisons, analyses and usage at a glance.',
          side: 'bottom',
          align: 'start',
        },
      },
      {
        element: anchor('dashboard-plan'),
        popover: {
          title: 'Your plan',
          description: 'Track your quotas and subscription from this card.',
          side: 'left',
          align: 'start',
        },
      },
      {
        element: anchor('dashboard-new-project'),
        popover: {
          title: 'Create a project',
          description:
            'Get started: create a project to import your data and run an analysis.',
          side: 'left',
          align: 'end',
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
