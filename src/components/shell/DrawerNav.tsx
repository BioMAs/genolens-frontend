'use client';

import { useId } from 'react';
import Link from 'next/link';
import { BookOpen, Route } from 'lucide-react';
import QuotaDisplay from '@/components/QuotaDisplay';
import { useTour } from '@/contexts/TourContext';
import { cn } from '@/lib/cn';

/**
 * Le contenu du tiroir, sous 60rem : l'aide, et — sous 40rem seulement — le solde
 * de credits IA.
 *
 * Il portait les trois destinations de la barre (Home / Projects / Tools). Elles
 * n'existent plus : la marque mene a l'accueil, les etudes sont sur l'accueil, et
 * les outils sont dans la recherche ⌘K, que la barre garde a toutes les largeurs.
 * Sur un telephone la barre porte donc la marque, ⌘K, « New analysis » et le
 * compte ; ce tiroir ne garde que ce qui n'a pas de place a cote d'eux — la
 * visite et la documentation (le menu d'aide ne tient pas sous 60rem) et le
 * solde IA. Ni « New analysis » ni le fil d'Ariane n'y sont repetes : la barre en
 * porte UN, et un second lien de meme nom serait annonce deux fois.
 *
 * `MobileNavToggle` le rend et le ferme ; ce composant ne connait ni l'etat
 * ouvert/ferme ni le bouton. Il est dans le DOM a toutes les largeurs et c'est le
 * CSS (`.app-drawer`) qui le masque a partir de 60rem, ou la barre reprend l'aide.
 *
 * Le repere s'appelle « Menu » : c'est le seul repere de navigation de la barre
 * avec le fil d'Ariane, et deux reperes de meme nom sont indistinguables au
 * lecteur d'ecran.
 *
 * Le solde IA n'est affiche dans la barre qu'a partir de 40rem — en dessous, il
 * ne tient pas a cote de la recherche sans faire passer la barre sur deux
 * lignes. Il vit donc ici, et seulement ici, tant que la barre ne le montre pas.
 */
export default function DrawerNav() {
  const { restartCurrentTour, currentTourId } = useTour();
  const helpId = useId();

  // Rangee de 44px : le minimum tactile, et ce tiroir n'existe que sur ecran tactile ou etroit.
  const rowClass =
    'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-control px-3 text-left text-body font-medium transition-colors motion-reduce:transition-none';
  const restClass = 'text-secondary hover:bg-surface-2 hover:text-primary';

  return (
    <>
      <nav aria-label="Menu">
        {/* Le groupe est nomme par son intitule visible : un `aria-label` en plus
            le ferait annoncer deux fois. */}
        <div role="group" aria-labelledby={helpId} className="flex flex-col gap-1 p-3">
          <p id={helpId} className="eyebrow px-3 pb-1">
            Help
          </p>
          {currentTourId && (
            <button type="button" onClick={restartCurrentTour} className={cn(rowClass, restClass)}>
              <Route className="h-4 w-4 shrink-0" aria-hidden />
              Take the tour
            </button>
          )}
          <Link href="/docs" className={cn(rowClass, restClass)}>
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden />
            Documentation
          </Link>
        </div>
      </nav>

      <div className="mt-auto border-t border-subtle p-4 sm:hidden">
        <QuotaDisplay />
      </div>
    </>
  );
}
