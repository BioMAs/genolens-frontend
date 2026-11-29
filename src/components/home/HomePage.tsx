'use client';

/**
 * L'accueil : reprendre la dernière lecture, les études, les calculs en cours, les dernières notes.
 *
 * Il remplace le tableau de bord (huit blocs), la liste des projets et la liste des comparaisons de
 * toutes les études. L'hélice et les gestes rapides n'y sont plus : « New analysis » est dans la
 * barre du haut, et les comparaisons se cherchent par ⌘K.
 *
 *   - **Le pouls du compte** (`HomePulse`), en tête : une phrase sur le mois et quatre chiffres
 *     animés, les analyses qui restent d'abord. Il lit les quotas et les statistiques déjà demandées
 *     pour la liste : aucune requête de plus.
 *   - **La carte de reprise** (`ResumeCard`) relit la dernière lecture dans le stockage : aucune
 *     demande.
 *   - **Les études** : la recherche et la liste de l'ancienne page Projets (même filtre côté
 *     serveur, avec 300 ms de délai), triée sur la dernière mise à jour. Le bouton « New Project »
 *     n'y est plus : « New analysis », dans la barre, crée l'étude.
 *   - **L'état de chaque étude et Computing now** viennent de deux sources (`studyState`) : les
 *     statistiques que le tableau de bord demandait déjà (`useUserDashboardStats` : une demande par
 *     étude de la liste), qui ne comptent que les jeux « en cours », et les analyses de l'étude, qui
 *     comblent le trou : une analyse en file ou en cours ne crée aucun jeu. Les analyses ne se
 *     chargent que pour les lignes affichées, à l'approche de l'écran (`useNearViewport`, comme la
 *     table de l'étude) : jamais un éventail de demandes sur 100 études. Elles se lisent sur la
 *     liste COMPLÈTE : une recherche ne vide pas « Computing now ».
 *   - **Elle se tient à jour** : le client de l'application ne redemande rien à la montée ni au
 *     retour de fenêtre, si bien que revenir à l'accueil montrait les chiffres d'avant. Les requêtes
 *     de l'accueil se redemandent donc à la montée (quand elles ont vieilli), et, tant qu'une étude
 *     calcule, ses statistiques et la liste se relancent toutes les 15 s ; les analyses d'une ligne
 *     font de même d'elles-mêmes. Rien ne tourne quand rien ne calcule.
 *   - **Supprimer une étude** : l'ancienne liste des projets en offrait le geste (la corbeille d'une
 *     carte), et aucune autre page ne l'offre — sans lui, on ne libérerait plus une place du forfait.
 *     La table reprend la même confirmation (`DeleteProjectModal`, qui demande le nom).
 *   - **Latest notes** réutilise le fil d'activité du tableau de bord (les cinq études les plus
 *     récentes, six lignes).
 *
 * Un compte sans étude n'a qu'un état vide et un bouton vers `/new`.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { Search, Trash2 } from 'lucide-react';
import DeleteProjectModal from '@/components/DeleteProjectModal';
import { PageHeader } from '@/components/ui/page-header';
import { Button, buttonClasses } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import ActivityFeed from '@/components/home/ActivityFeed';
import { formatRelative } from '@/components/home/format';
import { useNearViewport } from '@/components/study/useNearViewport';
import { useAnalyses } from '@/hooks/useAnalyses';
import { useAutoTour } from '@/hooks/useAutoTour';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProjects, type ProjectFilters } from '@/hooks/useProjects';
import { useUserDashboardStats } from '@/hooks/useUserDashboardStats';
import { useWorkspaceActivity } from '@/hooks/useWorkspaceActivity';
import type { Project, SelfServiceAnalysis } from '@/types';
import type { ProjectDashboardStats } from '@/types/project-stats';
import HomePulse from './HomePulse';
import ResumeCard from './ResumeCard';
import { isActiveAnalysis, studyState } from './studyState';
import { useActiveAnalyses } from './useActiveAnalyses';

/** Les études, de la plus récemment mise à jour à la plus ancienne : la page d'avant en montrait 100. */
const LIST: ProjectFilters = { page_size: 100, sort_by: 'updated_at', sort_order: 'desc' };

const EMPTY: Project[] = [];

/** Le pas de relance tant qu'une étude calcule : les statistiques, la liste et les analyses d'une ligne. */
export const HOME_POLL_MS = 15_000;

/**
 * Ce que l'accueil redemande à la montée, quand cela a vieilli : le client de l'application ne le fait
 * pas (`refetchOnMount: false`), et revenir ici montrait sinon l'état d'il y a cinq minutes.
 */
const ON_MOUNT = { refetchOnMount: true } as const;

/** Les analyses d'une ligne : redemandées à la montée, et toutes les 15 s tant que l'une est active. */
const ROW_ANALYSES = { ...ON_MOUNT, pollMs: HOME_POLL_MS } as const;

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
  const all = useProjects(LIST, true, ON_MOUNT);
  const everyStudy = all.data?.items ?? EMPTY;
  const found = useProjects({ ...LIST, search }, search !== '', ON_MOUNT);
  const shown = search ? found : all;
  const rows = shown.data?.items ?? EMPTY;

  // Les statistiques de la liste complète, et de ce que la recherche ramène en plus (au-delà des 100
  // premières études, rare) : une demande par étude, comme le tableau de bord, jamais deux.
  const counted = useMemo(() => {
    const ids = new Set(everyStudy.map((p) => p.id));
    return [...everyStudy, ...rows.filter((p) => !ids.has(p.id))];
  }, [everyStudy, rows]);
  const { statsMap, isLoading: statsLoading } = useUserDashboardStats(counted, ON_MOUNT);
  const activity = useWorkspaceActivity(everyStudy, 6, ON_MOUNT);

  // Les analyses en file ou en cours, par étude, que les lignes affichées ont chargées.
  const activeByStudy = useActiveAnalyses();
  const computing = everyStudy.filter(
    (p) => studyState(statsMap[p.id], activeByStudy.get(p.id) ?? 0)?.kind === 'computing'
  );
  usePollWhileComputing(computing.map((p) => p.id));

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
        <div className="mt-8">
          <HomePulse statsMap={statsMap} statsLoading={statsLoading} />
        </div>
        <div
          data-tour="home-studies"
          className="mt-12 rounded-card border border-dashed border-line px-6 py-12 text-center"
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

      <div className="mt-8">
        <HomePulse statsMap={statsMap} statsLoading={statsLoading} />
      </div>

      <div className="mt-12 grid grid-cols-1 items-start gap-x-8 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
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
                activeByStudy={activeByStudy}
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
            activeByStudy={activeByStudy}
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

/**
 * Tant qu'une étude calcule, redemande à intervalle régulier ce qui dit où elle en est : ses
 * statistiques (les jeux en cours, les comparaisons qui arrivent) et la liste des études. S'arrête dès
 * que plus rien ne calcule. Les analyses d'une ligne se relancent d'elles-mêmes (`ROW_ANALYSES`).
 *
 * Une clé en chaîne plutôt que le tableau : l'effet ne repart que si l'ensemble change.
 */
function usePollWhileComputing(studyIds: readonly string[]) {
  const queryClient = useQueryClient();
  const key = studyIds.join(',');
  useEffect(() => {
    if (key === '') return;
    const ids = key.split(',');
    const timer = setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      for (const id of ids) {
        void queryClient.invalidateQueries({ queryKey: ['project-dashboard-stats', id] });
      }
    }, HOME_POLL_MS);
    return () => clearInterval(timer);
  }, [key, queryClient]);
}

/**
 * Quand l'analyse d'une étude cesse d'être active, ses jeux viennent d'être créés : les statistiques
 * (comparaisons, jeux en cours) se redemandent une fois. Sans cela, la relance de l'étude s'arrête avec
 * l'analyse, et la table garderait le compte d'avant les résultats.
 */
function useRefreshStatsWhenAnalysesFinish(projectId: string, analyses: readonly SelfServiceAnalysis[] | undefined) {
  const queryClient = useQueryClient();
  const wasActive = useRef(false);
  const active = analyses?.some((a) => isActiveAnalysis(a.status)) ?? false;
  useEffect(() => {
    if (wasActive.current && !active) {
      void queryClient.invalidateQueries({ queryKey: ['project-dashboard-stats', projectId] });
    }
    wasActive.current = active;
  }, [active, projectId, queryClient]);
}

function StudiesTable({
  rows,
  statsMap,
  activeByStudy,
  statsLoading,
  loading,
  onDelete,
}: {
  rows: Project[];
  statsMap: Record<string, ProjectDashboardStats>;
  activeByStudy: ReadonlyMap<string, number>;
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
            : rows.map((study) => (
                <StudyRow
                  key={study.id}
                  study={study}
                  stats={statsMap[study.id]}
                  activeAnalyses={activeByStudy.get(study.id) ?? 0}
                  statsLoading={statsLoading}
                  onDelete={onDelete}
                />
              ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Une ligne de la table. Elle charge les analyses de son étude quand elle approche de l'écran (celles
 * qu'on voit à l'arrivée, aussitôt ; toutes les lignes quand le navigateur n'a pas d'observateur) :
 * c'est ce qui dit « Computing » d'une étude dont l'analyse tourne sans avoir créé de jeu. Le résultat
 * passe par le cache (`useActiveAnalyses`), où le tableau et « Computing now » le relisent.
 */
function StudyRow({
  study,
  stats,
  activeAnalyses,
  statsLoading,
  onDelete,
}: {
  study: Project;
  stats: ProjectDashboardStats | undefined;
  activeAnalyses: number;
  statsLoading: boolean;
  onDelete: (study: Project) => void;
}) {
  const row = useRef<HTMLTableRowElement>(null);
  const near = useNearViewport(row);
  const { data } = useAnalyses(study.id, near, ROW_ANALYSES);
  useRefreshStatsWhenAnalysesFinish(study.id, data?.items);
  const state = studyState(stats, activeAnalyses);

  return (
    <tr ref={row} className="border-b border-line last:border-b-0">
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
        ) : state.kind === 'none' ? (
          <span className="text-muted">No results yet</span>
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
}

function ComputingNow({
  studies,
  statsMap,
  activeByStudy,
  loading,
}: {
  studies: Project[];
  statsMap: Record<string, ProjectDashboardStats>;
  activeByStudy: ReadonlyMap<string, number>;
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
            const datasets = statsMap[study.id]?.datasets_processing ?? 0;
            const runs = activeByStudy.get(study.id) ?? 0;
            // Ce qui est en cours : des analyses (ce que l'utilisateur a lancé) et/ou des jeux (leur ingestion).
            const progress = [
              runs > 0 ? `${runs} ${runs === 1 ? 'analysis' : 'analyses'} in progress` : null,
              datasets > 0 ? `${datasets} ${datasets === 1 ? 'dataset' : 'datasets'} in progress` : null,
            ].filter((part): part is string => part !== null);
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
                <p className="mt-1 pl-4 text-caption text-ai">{progress.join(' · ')}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
