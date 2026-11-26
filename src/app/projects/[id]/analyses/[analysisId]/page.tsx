import { redirect } from 'next/navigation';
import { legacyProjectRedirect } from '@/lib/navigation/legacyProjectRoutes';

/**
 * Une analyse n'a plus de page propre : ses comparaisons se lisent sur la page
 * de l'etude. La cible vient de la table des anciennes routes.
 */
export default async function AnalysisResultsPage({
  params,
}: {
  params: Promise<{ id: string; analysisId: string }>;
}) {
  const { id, analysisId } = await params;
  redirect(legacyProjectRedirect(`/projects/${id}/analyses/${analysisId}`) ?? `/projects/${id}`);
}
