'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';
import type { AppUser } from '@/utils/auth/types';
import CommandPaletteTrigger from '@/components/command/CommandPaletteTrigger';
import MobileNavToggle from '@/components/MobileNavToggle';
import QuotaDisplay from '@/components/QuotaDisplay';
import UserMenu from '@/components/sidebar/UserMenu';
import DrawerNav from '@/components/shell/DrawerNav';
import HelpMenu from '@/components/shell/HelpMenu';
import PageBreadcrumb from '@/components/shell/PageBreadcrumb';
import { buttonClasses } from '@/components/ui/button';
import { cn } from '@/lib/cn';

interface TopNavProps {
  /** Le menu du compte en a besoin : AppShell, composant serveur, le lui passe. */
  user: AppUser;
  /** Role renvoye par le serveur : le menu du compte n'offre « Admin » qu'a un admin. */
  userRole?: string | null;
}

/** Defilement de la fenetre au-dela duquel le filet se renforce. */
const SCROLL_THRESHOLD = 4;

/**
 * La barre du haut : la marque, le fil d'Ariane, la recherche ⌘K, « New analysis »,
 * puis l'aide, le quota IA et le compte.
 *
 * Elle n'a plus de destinations. Home / Projects / Tools disparaissent : la
 * marque mene a l'accueil, les etudes sont sur l'accueil, et les outils passent
 * dans la palette ⌘K (groupe « Tools »). Ce que la barre dit n'est plus « ou
 * aller » mais « ou je suis » (le fil d'Ariane) et « que faire » (chercher,
 * lancer une analyse) ; le fil est celui de la page courante et remplace celui
 * qu'`AppShell` posait en tete du contenu — il n'y en a pas un second.
 *
 * Elle remplace la sidebar de gauche. Surface blanche, un filet dessous, 64px
 * (`--topbar-height`) : elle sert de repere a chaque ecran et ne doit pas peser
 * plus que la page. Elle est COLLEE en haut (`sticky`) et c'est le document qui
 * defile dessous ; le contenu qui se colle a son tour — la carte de selection, un
 * onglet — se cale sur `--sticky-top`, qui vaut cette hauteur.
 *
 * Le contenu est centre dans 1360px (gouttieres de 16px puis 40px), la mesure de
 * la maquette. La barre tient sur UNE ligne a toutes les largeurs, hauteur fixe :
 * c'est la condition pour que `--sticky-top` dise vrai. Sous 60rem le fil
 * d'Ariane et l'aide quittent la barre (le fil ne laisse que le lien « ← parent »,
 * l'aide passe dans le tiroir de `MobileNavToggle`) et « New analysis » ne garde
 * que son icone ; la marque, la recherche, « New analysis » et le compte restent.
 * Le solde IA passe dans le tiroir sous 40rem.
 *
 * « New analysis » est l'action primaire de la barre : l'aplat prune des boutons
 * pleins (`buttonClasses`), 36px comme les autres controles. UN seul lien de ce
 * nom dans toute la coquille — le tiroir, qui est dans le DOM a toutes les
 * largeurs, ne le repete pas. Son libelle est `sr-only` (et non `hidden`) sous
 * 60rem : `display:none` lui retirerait son nom accessible.
 *
 * Le filet est present au repos et se renforce une fois la page defilee, pour
 * separer la barre de ce qui glisse dessous.
 *
 * L'image de marque est genolensLoupe.png, transparente. Jamais logo.png, dont
 * le fond blanc opaque dessinerait un carre sur cette surface — et sur
 * n'importe quelle autre en theme sombre.
 *
 * Ancres de visite : `search` (l'enveloppe de la pastille ⌘K) et `help-button`
 * (le menu d'aide, dans `HelpMenu`).
 *
 * Empilement : z-40, au-dessus du contenu et de ses bandeaux collés (z-30), sous
 * les dialogues (z-[10000]) et la palette de commandes (z-[10003]). Les menus (aide, compte,
 * tiroir) sont poses DANS la barre, donc dans son contexte d'empilement.
 */
export default function TopNav({ user, userRole = null }: TopNavProps) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);

  // C'est le document qui defile, pas un conteneur : la fenetre est l'ecouteur.
  // On lit aussi la position au montage — un retour arriere restaure la page a
  // mi-hauteur avant que la barre n'existe, et aucun evenement ne suivra.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > SCROLL_THRESHOLD);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        // La hauteur est portee par la barre, bordure comprise (border-box) :
        // posee sur la ligne interieure, la barre ferait 65px et le contenu
        // colle sous elle (`--sticky-top`) mordrait d'un pixel sous son filet.
        'sticky top-0 z-40 h-[var(--topbar-height)] border-b bg-surface transition-colors motion-reduce:transition-none',
        scrolled ? 'border-strong' : 'border-subtle',
      )}
    >
      <div className="mx-auto flex h-full w-full max-w-[1360px] items-center gap-2 px-4 sm:gap-4 min-[60rem]:gap-6 md:px-10">
        <MobileNavToggle>
          <DrawerNav />
        </MobileNavToggle>

        <Link
          href="/dashboard"
          aria-label="GenoLens home"
          className="flex shrink-0 items-center gap-2 rounded-control text-primary"
        >
          <Image
            src="/genolensLoupe.png"
            alt=""
            width={30}
            height={30}
            priority
            className="h-[30px] w-[30px] shrink-0"
          />
          {/* Sous 30rem la loupe seule : le nom ne tient pas a cote de la recherche. */}
          <span className="hidden text-title min-[30rem]:inline">GenoLens</span>
        </Link>

        {/* Le fil d'Ariane de la page, entre la marque et la recherche. Il se retire
            sous 60rem (la barre n'a pas la place de la marque, de la recherche, de
            « New analysis » ET d'une piste) et laisse alors le seul lien « ← parent »
            — c'est `PageBreadcrumb` qui tient les deux largeurs. */}
        <PageBreadcrumb />

        {/* `ml-auto` repousse la recherche (et ce qui la suit) a droite ; elle
            grossit jusqu'a 460px, puis c'est l'espace libre qui s'allonge. Sa base
            (260px) est plus etroite qu'avant la piste : entre 60rem et 70rem, c'est
            elle qui cede d'abord et la derniere miette garde sa place ; elle ne
            descend pas sous 10rem a partir de 60rem. L'ancre est sur l'enveloppe,
            pas sur le bouton : la visite pointe la pastille entiere. */}
        <div
          data-tour="search"
          className="ml-auto flex min-w-0 max-w-[460px] flex-[1_1_260px] min-[60rem]:min-w-40"
        >
          <CommandPaletteTrigger />
        </div>

        <Link
          href="/new"
          data-tour="new-analysis"
          aria-current={pathname === '/new' ? 'page' : undefined}
          // Icone seule sous 60rem (36px), icone et libelle au-dela. Le pseudo-element
          // porte la zone de clic a 44px sans grossir le bouton, comme l'aide.
          className={buttonClasses({
            className:
              'relative w-9 shrink-0 px-0 after:absolute after:-inset-1 min-[60rem]:w-auto min-[60rem]:px-4',
          })}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden />
          <span className="sr-only min-[60rem]:not-sr-only">New analysis</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <HelpMenu className="hidden min-[60rem]:block" />
          <div className="hidden sm:block">
            <QuotaDisplay />
          </div>
          <UserMenu user={user} userRole={userRole} />
        </div>
      </div>
    </header>
  );
}
