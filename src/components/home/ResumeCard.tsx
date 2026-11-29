'use client';

/**
 * La carte de reprise de l'accueil : la dernière comparaison lue, et ce qu'on en retenait.
 *
 * Elle ne demande **rien** au serveur : elle relit l'entrée que la lecture écrit (`lastReading`) —
 * les noms, et le texte des réponses 1 et 4 quand elles étaient finales. Ces textes sont ceux de la
 * dernière lecture, donc parfois plus anciens que les données ; la carte les donne comme tels, avec
 * l'heure de l'ouverture. Sans réponses elle se réduit aux noms ; sans entrée, ou avec une entrée
 * illisible, elle ne s'affiche pas.
 *
 * **Le stockage se lit par `useSyncExternalStore`** : le serveur et la première image du client
 * peignent « rien », puis le client relit : pas de décalage d'hydratation. L'instantané est la
 * chaîne brute (stable tant que le stockage ne change pas), l'analyse se fait au rendu. Un
 * `storage` d'un autre onglet remet la carte à jour.
 *
 * **L'entrée est par navigateur, pas par compte** : une étude supprimée depuis, ou celle d'un autre
 * compte connecté sur le même navigateur, s'y lirait encore (son nom, deux phrases). `studyIds` est
 * la liste des études du compte que l'accueil a déjà ; une entrée qui n'y figure pas ne s'affiche
 * pas. Sans liste (`null`, la liste est tronquée et ne permet pas de juger) la carte reste.
 */

import { useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { comparisonTitle, formatRelative } from '@/components/dashboard/format';
import {
  LAST_READING_KEY,
  lastReadingHref,
  parseLastReading,
  readLastReadingRaw,
} from '@/components/reading/lastReading';

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LAST_READING_KEY) notify();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export default function ResumeCard({ studyIds }: { studyIds?: ReadonlySet<string> | null }) {
  const raw = useSyncExternalStore(subscribe, readLastReadingRaw, () => null);
  const entry = useMemo(() => parseLastReading(raw), [raw]);
  if (!entry) return null;
  if (studyIds && !studyIds.has(entry.projectId)) return null;

  const { studyName, answers, at } = entry;
  return (
    <Link
      href={lastReadingHref(entry)}
      className="group block rounded-card border border-line bg-surface p-5 transition-colors hover:border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
    >
      <span className="flex items-center justify-between gap-3 text-caption font-medium text-accent-ink">
        Pick up where you left off
        <ArrowRight
          className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
      <h2 className="mt-1 text-heading text-primary [overflow-wrap:anywhere]">{comparisonTitle(entry.comparisonName)}</h2>
      {(studyName || at) && (
        <p className="mt-1 text-body-sm text-secondary">
          {studyName}
          {studyName && at && <span aria-hidden> · </span>}
          {at && <time dateTime={at}>{formatRelative(at)}</time>}
        </p>
      )}
      {answers?.counts && <p className="mt-3 text-body text-primary">{answers.counts}</p>}
      {answers?.meaning && <p className="mt-2 text-body-sm text-ai">{answers.meaning}</p>}
    </Link>
  );
}
