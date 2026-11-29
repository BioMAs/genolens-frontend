import NewAnalysisPage from '@/components/new-analysis/NewAnalysisPage';
import type { SearchParamsRecord } from '@/components/study/studyRoutes';

/**
 * La nouvelle analyse, sur une page. `?project=` pré-choisit l'étude (les anciennes adresses
 * `/projects/{id}/setup` et `/analyses/new` y renvoient avec elle). `?rerun=` arrive des liens
 * « Re-run with new parameters » mais n'est pas lu : l'assistant ne le lisait pas non plus.
 */
export default async function NewRoute({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { project } = await searchParams;
  const first = Array.isArray(project) ? project[0] : project;
  return <NewAnalysisPage projectId={first ? first : undefined} />;
}
