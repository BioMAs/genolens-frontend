import type { AppUser } from '@/utils/auth/types';
import TopNav from './shell/TopNav';

interface AppShellProps {
  user: AppUser;
  userRole: string | null;
  /** Bandeaux de compte (licence, abonnement, demo), en tete du contenu. */
  banners?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * AppShell — la coquille authentifiee.
 *
 * Composant SERVEUR : ni hooks ni API client. C'est ce qui oblige le fil
 * d'Ariane a passer par un contexte plutot que par des props — un nom de projet
 * charge cote page ne peut pas redescendre jusqu'a `PageBreadcrumb`, qui est
 * client et que la barre du haut monte.
 *
 *   ┌────────────────────────────────────────────────────┐
 *   │  TopNav (sticky, 64px) — marque, fil d'Ariane,     │
 *   │  recherche ⌘K, New analysis, aide, compte          │
 *   ├────────────────────────────────────────────────────┤
 *   │  main.app-content                                  │
 *   │    {banners}                                       │
 *   │    {children}                                      │
 *   └────────────────────────────────────────────────────┘
 *
 * Le fil d'Ariane etait la premiere ligne de `main` ; il est dans la barre, et la
 * coquille n'en monte plus : un seul fil par ecran.
 *
 * Le DOCUMENT defile, a toutes les largeurs : la barre est collee en haut et le
 * contenu passe dessous. Il n'y a plus de conteneur de defilement interne, donc
 * `--sticky-top` (ou colle un element sous la barre) vaut partout
 * `--topbar-height`.
 *
 * `topBarRightSlot` a ete retire : AppFrame ne l'a jamais passe.
 */
export default function AppShell({ user, userRole, banners, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <TopNav user={user} userRole={userRole} />
      <main className="app-content">
        {banners}
        {children}
      </main>
    </div>
  );
}
