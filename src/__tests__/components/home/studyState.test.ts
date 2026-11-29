/**
 * L'état d'une étude sur l'accueil, d'après deux sources : les statistiques de l'étude (jeux en cours,
 * prêts, en échec, comparaisons) et ses analyses en file ou en cours.
 *
 * Les statistiques ne comptent que les jeux au statut `PROCESSING` : une analyse GenoLens ne crée aucun
 * jeu tant qu'elle tourne, et un échec sans jeu ne laisse rien à compter. Les analyses comblent ce trou ;
 * et une étude sans comparaison ne se lit jamais « Ready ».
 */
import { studyState } from '@/components/home/studyState';
import type { ProjectDashboardStats } from '@/types/project-stats';

const stats = (overrides: Partial<ProjectDashboardStats> = {}): ProjectDashboardStats => ({
  project_id: 'p1',
  project_name: 'Skin Study',
  total_datasets: 3,
  datasets_ready: 3,
  datasets_processing: 0,
  datasets_failed: 0,
  dataset_breakdown: { matrix: 1, deg: 2, enrichment: 0, metadata: 0, other: 0 },
  total_comparisons: 2,
  total_deg_genes: 0,
  total_enrichment_pathways: 0,
  total_bookmarks: 0,
  total_gene_lists: 0,
  total_comments: 0,
  total_members: 1,
  total_activity_events: 0,
  activity_last_7_days: { datasets_uploaded: 0, bookmarks_created: 0, comments_added: 0, analyses_run: 0 },
  last_activity_at: null,
  ...overrides,
});

describe('studyState', () => {
  it('says nothing while the statistics are missing and nothing is known to run', () => {
    expect(studyState(undefined, 0)).toBeUndefined();
  });

  it('reads Computing from a running or queued analysis, even before the statistics arrive', () => {
    expect(studyState(undefined, 1)).toEqual({ kind: 'computing' });
    expect(studyState(stats({ total_comparisons: 0, total_datasets: 0, datasets_ready: 0 }), 2)).toEqual({
      kind: 'computing',
    });
  });

  it('reads Computing from a dataset in progress', () => {
    expect(studyState(stats({ datasets_processing: 1 }), 0)).toEqual({ kind: 'computing' });
  });

  it('keeps Computing over results and over failures: the rest is not finished', () => {
    expect(studyState(stats({ total_comparisons: 4 }), 1)).toEqual({ kind: 'computing' });
    expect(studyState(stats({ datasets_failed: 1, total_comparisons: 0 }), 1)).toEqual({ kind: 'computing' });
  });

  it('reads Failed for failed datasets and no result', () => {
    expect(studyState(stats({ datasets_failed: 1, total_comparisons: 0 }), 0)).toEqual({ kind: 'failed' });
  });

  it('reads No results yet, never Ready, for a study with no comparison and nothing failed', () => {
    // Zéro jeu, ou seulement des jeux en attente (PENDING) : rien à lire encore.
    expect(studyState(stats({ total_datasets: 0, datasets_ready: 0, total_comparisons: 0 }), 0)).toEqual({
      kind: 'none',
    });
    expect(studyState(stats({ total_datasets: 2, datasets_ready: 0, total_comparisons: 0 }), 0)).toEqual({
      kind: 'none',
    });
  });

  it('reads Ready for a study with results, with the failures it also has', () => {
    expect(studyState(stats(), 0)).toEqual({ kind: 'ready', failed: 0 });
    expect(studyState(stats({ datasets_failed: 2, total_comparisons: 4 }), 0)).toEqual({
      kind: 'ready',
      failed: 2,
    });
  });
});
