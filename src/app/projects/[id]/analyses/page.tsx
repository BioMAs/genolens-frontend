import { redirect } from 'next/navigation';
import { legacyProjectRedirect } from '@/lib/navigation/legacyProjectRoutes';

/**
 * La liste des analyses n'a plus d'ecran : les analyses d'une etude se lisent
 * sur la page de l'etude. La cible vient de la table des anciennes routes.
 */
export default async function AnalysesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(legacyProjectRedirect(`/projects/${id}/analyses`) ?? `/projects/${id}`);
}
