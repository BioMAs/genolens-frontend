'use client';

import { ArrowDown, ArrowUp, Sigma } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useCountUp } from '@/hooks/useCountUp';
import type { SignificanceSummary } from '@/utils/volcano';
import { formatCount } from './answers';

interface GlanceCountsProps {
  /** `null` tant que le nuage du volcano n'est pas calculé. */
  summary: SignificanceSummary | null;
  /** Le nuage n'a pas pu être lu : la phrase de la réponse 1 remplace « Counting genes… ». */
  failed?: boolean;
  /** Gènes testés ; `null` quand on ne le sait pas. Jamais `summary.total`, que le serveur ne définit pas ainsi partout. */
  tested: number | null;
}

/** La couleur dit le sens, la flèche et le mot le disent aussi : jamais la couleur seule. */
const TONE = {
  up: { Icon: ArrowUp, label: 'genes up', number: 'text-up', caption: 'text-up-strong' },
  down: { Icon: ArrowDown, label: 'genes down', number: 'text-down', caption: 'text-down-strong' },
  tested: { Icon: Sigma, label: 'genes tested', number: 'text-primary', caption: 'text-secondary' },
} as const satisfies Record<string, { Icon: LucideIcon; label: string; number: string; caption: string }>;

/**
 * Un grand chiffre qui monte jusqu'à sa valeur (`useCountUp`), comme ceux du pouls de l'accueil : le
 * chiffre qui défile est caché aux lecteurs d'écran, qui lisent la valeur finale, en texte masqué.
 */
function Count({ kind, value }: { kind: keyof typeof TONE; value: number }) {
  const { Icon, label, number, caption } = TONE[kind];
  const shown = useCountUp(value) ?? value;
  return (
    <div className="min-w-0">
      {/* Un grand chiffre : l'un des trois usages que la spec réserve à `font-display`. */}
      <p className={cn('font-display text-display tabular-nums', number)}>
        <span aria-hidden>{formatCount(shown)}</span>
        <span className="sr-only">{formatCount(value)}</span>
      </p>
      <p className={cn('flex items-center gap-1 text-body-sm font-medium', caption)}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {label}
      </p>
    </div>
  );
}

/**
 * Les trois chiffres du coup d'œil : gènes qui montent, gènes qui baissent, gènes testés.
 *
 * Tout arrive de la page, qui calcule `summary` et `tested` une seule fois pour la réponse 1 de la
 * colonne vertébrale et pour ces chiffres : les deux ne peuvent pas se contredire. Sans `summary`,
 * pas de zéros : trois emplacements qui pulsent tant qu'on compte, rien si la lecture a échoué — la
 * réponse 1, juste dessous, dit l'un et l'autre en toutes lettres, une seule fois dans la carte.
 * Sans `tested`, le troisième chiffre disparaît plutôt que de prendre un chiffre voisin.
 */
export default function GlanceCounts({ summary, failed = false, tested }: GlanceCountsProps) {
  if (!summary) {
    if (failed) return null;
    return (
      <div aria-hidden data-testid="glance-counts-pending" className="grid grid-cols-3 gap-4">
        {[0, 1, 2].map((index) => (
          <div key={index} className="space-y-2 py-1">
            <div className="h-7 w-20 animate-pulse rounded-control bg-surface-2" />
            <div className="h-3 w-16 animate-pulse rounded-pill bg-surface-2" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-4">
      <Count kind="up" value={summary.up} />
      <Count kind="down" value={summary.down} />
      {tested !== null && <Count kind="tested" value={tested} />}
    </div>
  );
}
