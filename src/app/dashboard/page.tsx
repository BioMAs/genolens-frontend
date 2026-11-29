import { getSessionUser } from '@/utils/auth/server';
import { redirect } from 'next/navigation';
import HomePage from '@/components/home/HomePage';

/** L'accueil : la dernière lecture, les études, les calculs en cours, les dernières notes. */
export default async function DashboardPage() {
  if (!(await getSessionUser())) {
    redirect('/');
  }

  return <HomePage />;
}
