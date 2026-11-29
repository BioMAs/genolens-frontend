import ComparePage from '@/components/study/ComparePage';
import { readCompareQuery, type SearchParamsRecord } from '@/components/study/studyRoutes';

/**
 * Comparer : deux comparaisons de l'étude (le nuage de contrastes) ou trois à cinq (le Venn), lues
 * de l'adresse — `?c=<nom>` répété, et `?ds=<jeu>` à côté de chacun.
 */
export default async function CompareRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { id } = await params;
  const { names, datasetIds } = readCompareQuery(await searchParams);
  return <ComparePage projectId={id} names={names} datasetIds={datasetIds} />;
}
