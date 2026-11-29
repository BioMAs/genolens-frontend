'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import Breadcrumb from '@/components/Breadcrumb';
import { useBreadcrumbOverride } from '@/contexts/BreadcrumbContext';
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
 * Deux largeurs, UN composant, donc UN fil par ecran :
 *
 *   - A partir de 60rem, la piste entiere (`Breadcrumb`), dans une enveloppe
 *     `min-w-0` : la piste se raccourcit (la derniere miette tronque) au lieu de
 *     pousser la barre sur deux lignes.
 *   - Sous 60rem la barre n'a pas la place de la marque, de la recherche, de
 *     « New analysis » ET d'une piste : elle se retire, et ne laisse pas un
 *     telephone sans issue. Une lecture ouverte depuis un lien partage n'a pas
 *     d'historique, et rien d'autre sur la page ne remonte a l'etude. Le PARENT de
 *     la piste (l'avant-derniere miette) reste, seul, en lien compact
 *     « ← parent » : l'etude depuis une lecture ou la page Comparer, « Projects »
 *     depuis une etude. Une piste d'une seule miette n'a pas de parent : rien de
 *     plus. Un parent sans adresse n'est pas un lien : rien non plus.
 *
 * Le lien est une fleche seule sous 40rem (la barre n'a pas la place d'un libelle
 * a cote de la recherche), et fleche + libelle des 40rem. Son nom accessible,
 * « Back to <parent> », est un texte `sr-only` toujours present : `display:none`
 * sur le libelle visible ne le retire donc pas. Ce n'est pas une navigation : un
 * second repere « Breadcrumb » serait annonce deux fois.
 */
export default function PageBreadcrumb() {
  const pathname = usePathname();
  const override = useBreadcrumbOverride();
  const crumbs = override ?? resolveBreadcrumb(pathname);

  // Pas de ligne vide : une page qui declare une piste vide n'a pas de fil.
  if (crumbs.length === 0) return null;

  const parent = crumbs.length >= 2 ? crumbs[crumbs.length - 2] : undefined;

  return (
    <>
      {parent?.href && (
        <Link
          href={parent.href}
          title={`Back to ${parent.label}`}
          // 36px de bouton, 44px de cible (le pseudo-element), comme l'aide et
          // « New analysis ». Un nom de projet peut etre long : le lien est plafonne
          // (11rem) et peut se raccourcir, le libelle tronque, la fleche reste.
          className="relative inline-flex h-9 w-9 min-w-9 items-center justify-center gap-1 rounded-control text-body-sm text-secondary transition-colors after:absolute after:-inset-1 hover:bg-surface-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none sm:w-auto sm:max-w-[11rem] sm:justify-start sm:px-2 min-[60rem]:hidden"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
          {/* Le nom accessible est toujours la, hors ecran ; le libelle visible
              (des 40rem) est cache aux lecteurs d'ecran pour ne pas le doubler. Un
              `sr-only` qui se retire (`not-sr-only`) remettrait `white-space:
              normal` et `overflow: visible` : le libelle ne tronquerait plus, et
              un nom long passerait sur plusieurs lignes dans une barre de 64px. */}
          <span className="sr-only">Back to {parent.label}</span>
          <span aria-hidden className="hidden min-w-0 truncate sm:block">
            {parent.label}
          </span>
        </Link>
      )}
      <div className="hidden min-w-0 min-[60rem]:block">
        <Breadcrumb crumbs={crumbs} />
      </div>
    </>
  );
}
