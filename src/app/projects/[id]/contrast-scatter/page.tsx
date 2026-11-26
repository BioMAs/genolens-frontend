import { redirect } from 'next/navigation';
import { legacyProjectRedirect } from '@/lib/navigation/legacyProjectRoutes';

/**
 * Le nuage de contrastes est une des deux vues de la page « Comparer ». La
 * cible vient de la table des anciennes routes.
 */
export default async function ContrastScatterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(legacyProjectRedirect(`/projects/${id}/contrast-scatter`) ?? `/projects/${id}`);
}
