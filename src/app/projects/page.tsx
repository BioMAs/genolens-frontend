import { redirect } from 'next/navigation';

/**
 * La liste des projets est devenue le tableau des études de l'accueil : un signet vers `/projects`
 * y arrive. Aucune garde de session ici, `/dashboard` a la sienne.
 */
export default function ProjectsPage() {
  redirect('/dashboard');
}
