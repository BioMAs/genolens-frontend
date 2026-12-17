'use client';

/**
 * Le pouls du compte, en tête de l'accueil : ce qui a été fait, ce qu'il reste à faire.
 *
 * Une phrase d'abord, qui dit en clair où en est le mois (« You have 7 analyses left this month »),
 * puis quatre chiffres qui montent jusqu'à leur valeur et des jauges qui se remplissent :
 *
 *   - **Analyses this month** : le RESTE en grand (la seule chose qu'on cherche), l'utilisé et la
 *     date de remise à zéro dessous. L'unité est l'analyse, jamais le contraste.
 *   - **AI readings** : les lectures IA qui restent, ou « Unlimited », ou « Not included ».
 *   - **Studies** : les études possédées contre le plafond du forfait (`project_count`, pas la liste,
 *     qui compte aussi les études partagées).
 *   - **Comparisons ready** : les comparaisons des études de la liste, et les analyses lancées ces
 *     sept derniers jours.
 *
 * Tout vient de `useQuotas` (seule autorité sur les quotas) et des statistiques que l'accueil
 * demande déjà pour chaque étude : aucune requête de plus. Les nombres de gènes ne sont pas
 * additionnés ici : le serveur les compte selon plusieurs règles, et un total d'accueil
 * contredirait la page de lecture.
 *
 * Le mouvement se tait quand l'utilisateur en demande moins, et quand l'onglet est caché
 * (`prefersMotion`) : chiffres et jauges arrivent alors directement à leur valeur.
 */
import Link from 'next/link';
import { useEffect, useState, type ComponentType } from 'react';
import { FlaskConical, FolderOpen, GitCompare, Sparkles } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { quotaTone, useQuotas, type QuotaState, type QuotaTone } from '@/hooks/useQuotas';
import { useUserProfile } from '@/hooks/useUserProfile';
import type { ProjectDashboardStats } from '@/types/project-stats';
import { UPGRADE_HREF } from '@/utils/plan';
import { prefersMotion, useCountUp } from '@/hooks/useCountUp';

/** Même code couleur que `QuotaMeters` : la couleur suit ce qui reste, pas ce qui est consommé. */
const TONE_COLOR: Record<QuotaTone, string> = {
  ok: 'var(--sl-teal)',
  low: 'var(--dc-amber)',
  exhausted: 'var(--sl-red)',
};

const PLACEHOLDER = '—';

/** Une teinte douce par case, pour qu'on les reconnaisse d'un coup d'œil sans lire le libellé. */
const CELL_ICON: Record<string, { Icon: ComponentType<{ className?: string }>; tint: string }> = {
  analyses: { Icon: FlaskConical, tint: 'bg-lagoon-soft text-lagoon-ink' },
  ai: { Icon: Sparkles, tint: 'bg-ai-soft text-ai' },
  studies: { Icon: FolderOpen, tint: 'bg-accent-soft text-accent-ink' },
  comparisons: { Icon: GitCompare, tint: 'bg-info-soft text-info-ink' },
};

interface PulseCell {
  key: 'analyses' | 'ai' | 'studies' | 'comparisons';
  label: string;
  /** Le chiffre qui monte ; `null` tant qu'on ne le sait pas. */
  value: number | null;
  /** Un mot à la place du chiffre (« Unlimited », « Not included »). */
  word?: string;
  /** Après le chiffre : « left », « of 5 »… */
  unit?: string;
  /** Part remplie de la jauge, 0..1 ; pas de jauge sans plafond. */
  fill?: number;
  tone?: QuotaTone;
  note: string;
}

interface HomePulseProps {
  /** Les statistiques par étude que l'accueil a déjà demandées. */
  statsMap: Record<string, ProjectDashboardStats>;
  statsLoading: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function formatDay(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

export default function HomePulse({ statsMap, statsLoading }: HomePulseProps) {
  const q = useQuotas();
  const { data: profile } = useUserProfile();
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  const stats = Object.values(statsMap);
  const comparisons = stats.reduce((sum, s) => sum + (s.total_comparisons ?? 0), 0);
  const runThisWeek = stats.reduce((sum, s) => sum + (s.activity_last_7_days?.analyses_run ?? 0), 0);
  const statsKnown = !statsLoading || stats.length > 0;

  const { analyses, projects, ai } = q;
  const resetsOn = formatDay(q.resetsOn);

  const cells: PulseCell[] = [
    analyses.unlimited || analyses.max === null
      ? {
          key: 'analyses',
          label: 'Analyses this month',
          value: q.hasProfile ? analyses.used : null,
          unit: 'run',
          note: 'No monthly cap on your plan',
        }
      : {
          key: 'analyses',
          label: 'Analyses this month',
          value: q.hasProfile ? analyses.remaining : null,
          unit: 'left',
          fill: analyses.max > 0 ? analyses.used / analyses.max : 1,
          tone: q.tone,
          note: q.isDemo
            ? `${analyses.used} of ${analyses.max} used in your demo`
            : `${analyses.used} of ${analyses.max} used, back on ${resetsOn}`,
        },
    ai.unlimited
      ? { key: 'ai', label: 'AI readings', value: null, word: 'Unlimited', note: 'Ask as often as you need' }
      : ai.max !== undefined && ai.credits !== null
        ? {
            key: 'ai',
            label: 'AI readings',
            value: q.hasProfile ? ai.credits : null,
            unit: 'left',
            fill: ai.max > 0 ? (ai.max - ai.credits) / ai.max : 1,
            tone: quotaTone(ai.credits, ai.max),
            note: `${ai.max - ai.credits} of ${ai.max} used`,
          }
        : {
            key: 'ai',
            label: 'AI readings',
            value: null,
            word: q.hasProfile ? 'Not included' : undefined,
            note: q.hasProfile ? 'Available on higher plans' : '',
          },
    projects.unlimited || projects.max === null
      ? {
          key: 'studies',
          label: 'Studies',
          value: q.hasProfile ? projects.used : null,
          note: 'No cap on studies',
        }
      : {
          key: 'studies',
          label: 'Studies',
          value: q.hasProfile ? projects.used : null,
          unit: `of ${projects.max}`,
          fill: projects.max > 0 ? projects.used / projects.max : 1,
          tone: quotaTone(projects.remaining, projects.max),
          note:
            (projects.remaining ?? 0) > 0
              ? `${plural(projects.remaining ?? 0, 'more study', 'more studies')} you can create`
              : 'Every study slot is used',
        },
    {
      key: 'comparisons',
      label: 'Comparisons ready',
      value: statsKnown ? comparisons : null,
      note: statsKnown
        ? runThisWeek > 0
          ? `${plural(runThisWeek, 'analysis', 'analyses')} run in the last 7 days`
          : 'No analysis run in the last 7 days'
        : '',
    },
  ];

  return (
    <section
      data-tour="home-pulse"
      aria-label="Your month at a glance"
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <p className="text-body text-primary">
          <span className="font-semibold">{firstName ? `Welcome back, ${firstName}.` : 'Welcome back.'}</span>{' '}
          <span className="text-secondary">{headline(q, resetsOn)}</span>
        </p>
        {q.hasProfile && q.tone === 'exhausted' && !analyses.unlimited && (
          <Link href={UPGRADE_HREF} className={buttonClasses({ variant: 'outline', size: 'sm' })}>
            See plans
          </Link>
        )}
      </div>
      {/* Les filets sont les bordures droite et basse de chaque case ; la grille déborde d'un pixel
          à droite et en bas, et la section (`overflow-hidden`) coupe ceux du bord. Pas de fond gris
          entre les cases : il transparaîtrait pendant leur fondu d'entrée. */}
      <dl data-enter className="-mb-px -mr-px grid grid-cols-2 border-t border-line lg:grid-cols-4">
        {cells.map((cell) => (
          <PulseItem key={cell.key} cell={cell} />
        ))}
      </dl>
    </section>
  );
}

/** La phrase du mois : ce qu'il reste, dit comme on le dirait. */
function headline(q: QuotaState, resetsOn: string): string {
  if (!q.hasProfile) return '';
  const { analyses } = q;
  if (analyses.unlimited || analyses.max === null || analyses.remaining === null) {
    return `${plural(analyses.used, 'analysis', 'analyses')} run this month, and no cap on your plan.`;
  }
  if (analyses.remaining <= 0) {
    return q.isDemo
      ? 'You have used every analysis of your demo.'
      : `You have used all ${analyses.max} analyses this month. They come back on ${resetsOn}.`;
  }
  if (q.tone === 'low') {
    const left = plural(analyses.remaining, 'analysis', 'analyses');
    return q.isDemo ? `Only ${left} left in your demo.` : `Only ${left} left until ${resetsOn}.`;
  }
  return `You have ${plural(analyses.remaining, 'analysis', 'analyses')} left this month.`;
}

function PulseItem({ cell }: { cell: PulseCell }) {
  const shown = useCountUp(cell.value);
  const color = cell.tone ? TONE_COLOR[cell.tone] : undefined;
  const { Icon, tint } = CELL_ICON[cell.key];
  return (
    <div className="min-w-0 border-b border-r border-line px-5 py-4">
      <dt className="flex items-center gap-2 text-caption text-secondary">
        <span aria-hidden className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-pill', tint)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        {cell.label}
      </dt>
      <dd className="mt-2">
        <span className="flex items-baseline gap-2">
          {cell.word ? (
            <span className="font-display text-heading text-primary">{cell.word}</span>
          ) : (
            <>
              <span
                aria-hidden
                className="font-display text-display tabular-nums text-primary"
                style={cell.tone && cell.tone !== 'ok' ? { color } : undefined}
              >
                {shown === null ? PLACEHOLDER : shown.toLocaleString('en-GB')}
              </span>
              <span className="sr-only">{cell.value === null ? 'Loading' : cell.value.toLocaleString('en-GB')}</span>
              {cell.unit && cell.value !== null && <span className="text-body-sm text-secondary">{cell.unit}</span>}
            </>
          )}
        </span>
        {cell.fill !== undefined && cell.value !== null && <PulseBar fill={cell.fill} color={color} />}
        {cell.note && <span className="mt-2 block text-caption text-muted">{cell.note}</span>}
      </dd>
    </div>
  );
}

/**
 * Une jauge qui se remplit en glissant (`transform`, jamais `width`) : peinte vide au premier
 * rendu, elle prend sa valeur après la première peinture, et la transition fait le reste. Sans
 * mouvement (préférence, onglet caché), elle est pleine tout de suite.
 */
function PulseBar({ fill, color }: { fill: number; color?: string }) {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!prefersMotion()) {
      const frame = requestAnimationFrame(() => setGrown(true));
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const ratio = Math.max(0, Math.min(1, fill));
  return (
    <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-sm" style={{ background: 'var(--n-100)' }}>
      <span
        className={cn(
          'block h-full origin-left rounded-sm transition-transform duration-[900ms] ease-out',
          'motion-reduce:transition-none',
        )}
        style={{ transform: `scaleX(${grown ? ratio : 0})`, background: color ?? TONE_COLOR.ok }}
      />
    </span>
  );
}
