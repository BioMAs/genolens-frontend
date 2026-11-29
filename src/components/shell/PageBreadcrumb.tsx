'use client';

import { usePathname } from 'next/navigation';
import Breadcrumb from '@/components/Breadcrumb';
import { useBreadcrumbOverride } from '@/contexts/BreadcrumbContext';
import { cn } from '@/lib/cn';
import { resolveBreadcrumb } from '@/lib/navigation/breadcrumbs';

/**
 * Le fil d'Ariane de la page courante, monte dans la barre du haut (`TopNav`),
 * entre la marque et la recherche.
 *
 * Il etait la premiere ligne de `main`, au-dessus du titre, a la mesure de la page.
 * La barre n'a plus de destinations a porter (ni Home, ni Projects, ni Tools) :
 * c'est le fil, et lui seul, qui dit ou l'on est et comment remonter — vers
 * « Projects » depuis une etude, vers « Tools » depuis un outil. Il remplace le
 * precedent au lieu de s'y ajouter : `AppShell` ne le monte plus, et aucune page
 * n'en dessine un second (`PageHeader` ne fait que declarer ses miettes).
 *
 * Client parce qu'il lit l'URL et le contexte de surcharge (`PageHeader` y
 * depose le vrai nom de l'objet) ; sans surcharge, `resolveBreadcrumb(pathname)`
 * donne toujours une piste correcte.
 *
 * L'enveloppe est la seule chose a decider de la place : `min-w-0` pour que la
 * piste puisse se raccourcir (la derniere miette tronque, voir `Breadcrumb`) au
 * lieu de pousser la barre sur deux lignes. Le CALLER dit a partir de quelle
 * largeur elle s'affiche (`className`) : la barre ne l'a pas sous 60rem.
 */
export default function PageBreadcrumb({ className }: { className?: string }) {
  const pathname = usePathname();
  const override = useBreadcrumbOverride();
  const crumbs = override ?? resolveBreadcrumb(pathname);

  // Pas de ligne vide : une page qui declare une piste vide n'a pas de fil.
  if (crumbs.length === 0) return null;

  return (
    <div className={cn('min-w-0', className)}>
      <Breadcrumb crumbs={crumbs} />
    </div>
  );
}
