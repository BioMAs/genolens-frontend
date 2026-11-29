import { redirect } from 'next/navigation';

/**
 * La liste des comparaisons de toutes les études n'existe plus : l'accueil reprend la dernière
 * lecture, et ⌘K retrouve une comparaison par son nom. Aucune garde de session ici, `/dashboard`
 * a la sienne.
 */
export default function ComparisonsPage() {
  redirect('/dashboard');
}
