import { redirect } from 'next/navigation';
import { legacyProjectRedirect, type LegacyQuery } from '@/lib/navigation/legacyProjectRoutes';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';

/**
 * L'assistant en six écrans a laissé place à la nouvelle analyse sur une page, `/new`. Cette
 * adresse ne sert plus qu'aux anciens liens et favoris : elle y renvoie, l'étude pré-choisie et
 * un `?rerun=` reçu transmis. La cible vient de la table des anciennes routes.
 */
export default async function SetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<LegacyQuery>;
}) {
  const { id } = await params;
  const query = await searchParams;
  redirect(legacyProjectRedirect(`/projects/${id}/setup`, query) ?? newAnalysisHref(id));
}
