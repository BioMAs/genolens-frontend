'use client';

import type { AppUser } from '@/utils/auth/types';
import { TourProvider } from '@/contexts/TourContext';
import AppShell from '@/components/AppShell';
import LicenseExpiredBanner from '@/components/LicenseExpiredBanner';
import SubscriptionExpiredBanner from '@/components/SubscriptionExpiredBanner';
import DemoAccountBanner from '@/components/DemoAccountBanner';
import { BreadcrumbProvider } from '@/contexts/BreadcrumbContext';
import CommandPalette from '@/components/command/CommandPalette';

/**
 * Client-side frame of the authenticated UI: the tour, the breadcrumb, the
 * command palette and the AppShell around the page.
 */
export default function AppFrame({
  user,
  userRole,
  children,
}: {
  user: AppUser;
  userRole: string | null;
  children: React.ReactNode;
}) {
  return (
    <TourProvider>
      {/* Le fil d'Ariane vit ici, au-dessus d'AppShell : celle-ci est un
          composant serveur, donc un nom charge cote page ne peut pas redescendre
          jusqu'a la TopNav par des props. */}
      <BreadcrumbProvider>
        {/* Montee UNE fois, au-dessus de la coquille : le raccourci global vit
            avec elle. */}
        <CommandPalette />
        <AppShell
          user={user}
          userRole={userRole}
          banners={
            <>
              <LicenseExpiredBanner />
              <SubscriptionExpiredBanner />
              <DemoAccountBanner />
            </>
          }
        >
          {children}
        </AppShell>
      </BreadcrumbProvider>
    </TourProvider>
  );
}
