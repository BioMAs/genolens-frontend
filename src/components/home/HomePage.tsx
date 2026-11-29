'use client';

/**
 * L'accueil : reprendre la dernière lecture, les études, les calculs en cours, les dernières notes.
 *
 * Il remplace le tableau de bord (huit blocs), la liste des projets et la liste des comparaisons de
 * toutes les études. Les chiffres du compte, les jauges du forfait, l'hélice et les gestes rapides
 * n'y sont plus : le forfait est dans la barre du haut, « New analysis » aussi, et les comparaisons
 * se cherchent par ⌘K.
 *
 *   - **La carte de reprise** (`ResumeCard`) relit la dernière lecture dans le stockage : aucune
 *     demande.
 *   - **Les études** : la recherche et la liste de l'ancienne page Projets (même filtre côté
 *     serveur, avec 300 ms de délai), triée sur la dernière mise à jour. Le bouton « New Project »
 *     n'y est plus : « New analysis », dans la barre, crée l'étude.
 *   - **Computing now** et l'état de chaque étude (`Computing` ou `Ready`) viennent des statistiques
 *     que le tableau de bord demandait déjà (`useUserDashboardStats` : une demande par étude de
 *     la liste), jamais d'une demande de plus par étude. Elles se lisent sur la liste COMPLÈTE : une
 *     recherche ne vide pas « Computing now ».
 *   - **Supprimer une étude** : l'ancienne liste des projets en offrait le geste (la corbeille d'une
 *     carte), et aucune autre page ne l'offre — sans lui, on ne libérerait plus une place du forfait.
 *     La table reprend la même confirmation (`DeleteProjectModal`, qui demande le nom).
 *   - **Latest notes** réutilise le fil d'activité du tableau de bord (les cinq études les plus
 *     récentes, six lignes).
 *
 * Un compte sans étude n'a qu'un état vide et un bouton vers `/new`.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Trash2 } from 'lucide-react';
import DeleteProjectModal from '@/components/DeleteProjectModal';
import { PageHeader } from '@/components/ui/page-header';
import { Button, buttonClasses } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import ActivityFeed from '@/components/dashboard/ActivityFeed';
import { formatRelative } from '@/components/dashboard/format';
import { useAutoTour } from '@/hooks/useAutoTour';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProjects, type ProjectFilters } from '@/hooks/useProjects';
import { useUserDashboardStats } from '@/hooks/useUserDashboardStats';
import { useWorkspaceActivity } from '@/hooks/useWorkspaceActivity';
import type { Project } from '@/types';
import type { ProjectDashboardStats } from '@/types/project-stats';
import ResumeCard from './ResumeCard';

/** Les études, de la plus récemment mise à jour à la plus ancienne : la page d'avant en montrait 100. */
const LIST: ProjectFilters = { page_size: 100, sort_by: 'updated_at', sort_order: 'desc' };

const EMPTY: Project[] = [];

/** Une étude calcule tant qu'un de ses jeux est en cours ; `undefined` tant que ses statistiques manquent. */
const isComputing = (stats: ProjectDashboardStats | undefined) =>
  stats ? stats.datasets_processing > 0 : undefined;

/** Ce que dit la colonne « State », d'après les statistiques déjà demandées (aucune requête de plus). */
type StudyState =
  | { kind: 'computing' }
  | { kind: 'failed' }
  | { kind: 'ready'; failed: number };

/**
 * L'état d'une étude : `Computing` tant qu'un jeu est en cours (il l'emporte : le reste n'est pas
 * fini) ; sinon `Failed` quand des jeux ont échoué et qu'aucune comparaison n'existe, `Ready` avec
 * le nombre d'échecs quand il y a des résultats ET des échecs, et `Ready` seul sans échec. Jamais un
 * « Ready » qui cache un échec. `undefined` tant que les statistiques manquent.
 */
function studyState(stats: ProjectDashboardStats | undefined): StudyState | undefined {
  if (!stats) return undefined;
  if (stats.datasets_processing > 0) return { kind: 'computing' };
  if (stats.datasets_failed > 0 && stats.total_comparisons === 0) return { kind: 'failed' };
  return { kind: 'ready', failed: stats.datasets_failed };
}

export default function HomePage() {
  useAutoTour('dashboard');
  const { user } = useCurrentUser();

  // Débattue, pour que taper ne lance pas une demande par touche.
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const [toDelete, setToDelete] = useState<Project | null>(null);
  // Effacer ne se debat pas : on ne fait pas attendre 300 ms une liste complete.
  const clearSearch = () => {
    setSearchInput('');
    setSearch('');
  };

  // La liste complète nourrit « Computing now » et les notes ; la liste filtrée, seulement le tableau.
  // Sans recherche c'est la même demande (même clé), faite une seule fois.
  const all = useProjects(LIST);
  const everyStudy = all.data?.items ?? EMPTY;
  const found = useProjects({ ...LIST, search }, search !== '');
  const shown = search ? found : all;
  const rows = shown.data?.items ?? EMPTY;

  // Les statistiques de la liste complète, et de ce que la recherche ramène en plus (au-delà des 100
  // premières études, rare) : une demande par étude, comme le tableau de bord, jamais deux.
  const counted = useMemo(() => {
    const ids = new Set(everyStudy.map((p) => p.id));
    return [...everyStudy, ...rows.filter((p) => !ids.has(p.id))];
  }, [everyStudy, rows]);
  const { statsMap, isLoading: statsLoading } = useUserDashboardStats(counted);
  const activity = useWorkspaceActivity(everyStudy);

  const computing = everyStudy.filter((p) => isComputing(statsMap[p.id]));

  // Les études du compte, pour que la carte de reprise ne montre qu'une étude qu'on peut encore ouvrir.
  // Au-delà de la page (plus de 100 études) la liste ne permet pas de juger : `null`, la carte reste.
  const total = all.data?.total ?? everyStudy.length;
  const listed = useMemo(
    () => (total > everyStudy.length ? null : new Set(everyStudy.map((p) => p.id))),
    [total, everyStudy]
  );

  if (all.isLoading) {
    return (
      <div className="page-container">
        <PageHeader title="Your studies" />
        <div data-tour="home-studies" aria-busy="true" className="mt-8 space-y-3">
          <span className="sr-only">Loading studies…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-9 rounded-card" />
          ))}
        </div>
      </div>
    );
  }

  if (all.isError) {
    return (
      <div className="page-container">
        <PageHeader title="Your studies" />
        <div
          data-tour="home-studies"
          role="alert"
          className="mt-8 rounded-card border border-line bg-surface px-6 py-8 text-center"
        >
          <h2 className="text-title text-primary">Your studies did not load</h2>
          <p className="mt-1 text-body-sm text-secondary">Nothing is lost: your data is stored.</p>
          <Button className="mt-4" size="sm" onClick={() => void all.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (everyStudy.length === 0) {
    return (
      <div className="page-container">
        <PageHeader title="Your studies" />
        <div
          data-tour="home-studies"
          className="mt-8 rounded-card border border-dashed border-line px-6 py-12 text-center"
        >
          <h2 className="text-title text-primary">No study yet</h2>
          <p className="mx-auto mt-1 max-w-[46ch] text-body-sm text-secondary">
            A study holds one count table, its samples and every comparison you draw from it.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/new" className={buttonClasses()}>
              Start with your count table
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <PageHeader title="Your studies" />

      <div className="mt-8 grid grid-cols-1 items-start gap-x-8 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0 space-y-12">
          <ResumeCard studyIds={listed} />

          <section data-tour="home-studies" aria-labelledby="home-studies-title" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="home-studies-title" className="text-title text-primary">
                Studies
              </h2>
              <div className="relative w-full min-w-[200px] sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search studies…"
                  aria-label="Search studies"
                  className="h-9 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-body-sm text-primary transition-colors focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                />
              </div>
            </div>

            {shown.isError ? (
              // La recherche a echoue : ni « aucun resultat » (faux), ni la liste d'avant.
              <div role="alert" className="rounded-card border border-line bg-surface px-6 py-8 text-center">
                <h3 className="text-body font-semibold text-primary">The studies did not load</h3>
                <Button className="mt-4" size="sm" onClick={() => void shown.refetch()}>
                  Try again
                </Button>
              </div>
            ) : search && !shown.isLoading && rows.length === 0 ? (
              <div className="rounded-card border border-dashed border-line px-6 py-10 text-center">
                <h3 className="text-body font-semibold text-primary">No matching studies</h3>
                <p className="mt-1 text-body-sm text-secondary">{`Nothing matches “${search}”.`}</p>
                <Button className="mt-4" size="sm" variant="outline" onClick={clearSearch}>
                  Clear search
                </Button>
              </div>
            ) : (
              <StudiesTable
                rows={rows}
                statsMap={statsMap}
                statsLoading={statsLoading}
                loading={shown.isLoading}
                onDelete={setToDelete}
              />
            )}

            {!search && total > everyStudy.length && (
              <p className="text-caption text-muted">
                {`The ${everyStudy.length} most recently updated of ${total} studies. Search to find the others.`}
              </p>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-12" aria-label="Activity">
          <ComputingNow
            studies={computing}
            statsMap={statsMap}
            loading={statsLoading && computing.length === 0}
          />
          <ActivityFeed
            title="Latest notes"
            items={activity.items}
            loading={activity.isLoading}
            currentUserId={user?.id}
          />
        </aside>
      </div>

      <DeleteProjectModal project={toDelete} onClose={() => setToDelete(null)} />
    </div>
  );
}

function StudiesTable({
  rows,
  statsMap,
  statsLoading,
  loading,
  onDelete,
}: {
  rows: Project[];
  statsMap: Record<string, ProjectDashboardStats>;
  statsLoading: boolean;
  loading: boolean;
  onDelete: (study: Project) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface" aria-busy={loading || undefined}>
      <table className="w-full border-collapse text-body-sm">
        <caption className="sr-only">Studies, most recently updated first</caption>
        <thead>
          <tr className="border-b border-line text-left text-caption font-medium text-muted">
            <th scope="col" className="px-3 py-2">
              Study
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Comparisons
            </th>
            <th scope="col" className="px-3 py-2">
              State
            </th>
            <th scope="col" className="hidden px-3 py-2 sm:table-cell">
              Updated
            </th>
            <th scope="col" className="w-10 px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {loading
            ? [0, 1, 2].map((i) => (
                <tr key={i} className="border-b border-line last:border-b-0">
                  <td colSpan={5} className="px-3 py-3">
                    <div className="skeleton h-4 w-2/3" />
                  </td>
                </tr>
              ))
            : rows.map((study) => {
                const stats = statsMap[study.id];
                const state = studyState(stats);
                return (
                  <tr key={study.id} className="border-b border-line last:border-b-0">
                    <td className="max-w-0 px-3 py-2">
                      <Link
                        href={`/projects/${study.id}`}
                        className="block truncate font-medium text-primary hover:text-accent-ink hover:underline"
                      >
                        {study.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-secondary">
                      {stats ? stats.total_comparisons : statsLoading ? '…' : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {state === undefined ? null : state.kind === 'computing' ? (
                        <span className="inline-flex items-center gap-2 text-ai">
                          <Dot variant="processing" size={7} />
                          Computing
                        </span>
                      ) : state.kind === 'failed' ? (
                        <span className="inline-flex items-center gap-2 text-danger-ink">
                          <Dot variant="failed" size={7} />
                          Failed
                        </span>
                      ) : state.failed > 0 ? (
                        <span className="text-secondary">{`Ready · ${state.failed} failed`}</span>
                      ) : (
                        <span className="text-secondary">Ready</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-secondary sm:table-cell">
                      <time dateTime={study.updated_at}>{formatRelative(study.updated_at)}</time>
                    </td>
                    <td className="px-3 py-1 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${study.name}`}
                        title="Delete study"
                        onClick={() => onDelete(study)}
                        // 36 px de bouton, `after:-inset-1` porte la zone de clic à 44 px (comme la barre) ;
                        // la ligne fait 44 px (`py-1`) pour que deux zones voisines ne se recouvrent pas.
                        className="relative inline-flex h-9 w-9 items-center justify-center rounded-control text-muted transition-colors after:absolute after:-inset-1 hover:bg-danger-soft hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}

function ComputingNow({
  studies,
  statsMap,
  loading,
}: {
  studies: Project[];
  statsMap: Record<string, ProjectDashboardStats>;
  loading: boolean;
}) {
  return (
    <section aria-labelledby="home-computing-title">
      <h2 id="home-computing-title" className="mb-3 text-title text-primary">
        Computing now
      </h2>
      {loading ? (
        <div className="skeleton h-9 rounded-card" aria-hidden />
      ) : studies.length === 0 ? (
        <p className="text-caption text-secondary">Nothing is computing.</p>
      ) : (
        <ul className="space-y-2">
          {studies.map((study) => {
            const count = statsMap[study.id]?.datasets_processing ?? 0;
            return (
              <li key={study.id} className="min-w-0">
                <div className="flex items-center gap-2">
                  <Dot variant="processing" size={7} />
                  <Link
                    href={`/projects/${study.id}`}
                    className="block min-w-0 truncate text-body-sm font-medium text-primary hover:text-accent-ink hover:underline"
                  >
                    {study.name}
                  </Link>
                </div>
                <p className="mt-1 pl-4 text-caption text-ai">{`${count} ${count === 1 ? 'dataset' : 'datasets'} in progress`}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
