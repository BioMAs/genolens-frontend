/**
 * La dernière lecture : ce que la lecture retient et que l'accueil reprend.
 *
 * Une seule entrée du `localStorage`, écrasée à chaque lecture. Elle porte de quoi retrouver la
 * comparaison (l'étude, son nom, l'analyse quand elle est lue dans une analyse), les noms à
 * afficher, et le texte des réponses 1 et 4 une fois qu'elles sont **finales** : la carte de
 * reprise les montre sans rien redemander au serveur.
 *
 * Pur et sans React, comme `answers.ts` : le stockage est une frontière (une entrée d'une ancienne
 * version, éditée à la main, ou illisible), et chaque branche se teste sans rendu. Rien ici ne lève :
 * une lecture qui ne s'écrit pas, ou une entrée qui ne se relit pas, laisse l'accueil sans carte.
 */

import { COUNTS_LOAD_FAILED, type Answer, type AnswerKey } from './answers';
import { LAST_READING_KEY } from './lastReadingKey';
import { readingHref } from './readingRoutes';

export { LAST_READING_KEY };

/** Les textes des réponses 1 (combien de gènes changent) et 4 (ce que cela veut dire). */
export interface LastReadingAnswers {
  counts?: string;
  meaning?: string;
}

export interface LastReading {
  projectId: string;
  /** Le nom de la comparaison, tel que le serveur le donne (non encodé). */
  comparisonName: string;
  /** Présent quand la comparaison est lue dans une analyse : le lien de reprise y ramène. */
  analysisId?: string;
  studyName?: string;
  answers?: LastReadingAnswers;
  /** ISO 8601. */
  at?: string;
}

/**
 * Les réponses 1 et 4 qui valent d'être retenues, ou `undefined` s'il n'y en a aucune.
 *
 * Une réponse en attente (`pending`) ne dit rien encore ; la phrase qui annonce l'échec du comptage
 * n'est pas une réponse ; et une lecture que le modèle n'a pas écrite (hors forfait, pas encore
 * rédigée) n'a rien à montrer sur une carte : seule la lecture écrite (`by: 'model'`) passe.
 */
export function finalAnswers(answers: Record<AnswerKey, Answer>): LastReadingAnswers | undefined {
  const { counts, meaning } = answers;
  const kept: LastReadingAnswers = {};
  if (counts.by === 'data' && counts.text !== COUNTS_LOAD_FAILED) kept.counts = counts.text;
  if (meaning.by === 'model') kept.meaning = meaning.text;
  return kept.counts || kept.meaning ? kept : undefined;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** Un horodatage lisible, ou rien : une date illisible ne doit pas écrire « Invalid Date » sur la carte. */
const isTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(new Date(value).getTime());

/**
 * Lit une entrée brute. `null` quand elle ne permet pas de retrouver une comparaison (pas d'objet,
 * pas d'étude, pas de nom) ; sinon l'entrée, amputée des champs facultatifs dont le type n'est pas
 * le bon : mieux vaut une carte avec les noms seuls qu'aucune carte.
 */
export function parseLastReading(raw: string | null): LastReading | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const entry = value as Record<string, unknown>;
  if (!isText(entry.projectId) || !isText(entry.comparisonName)) return null;

  const result: LastReading = { projectId: entry.projectId, comparisonName: entry.comparisonName };
  if (isText(entry.analysisId)) result.analysisId = entry.analysisId;
  if (isText(entry.studyName)) result.studyName = entry.studyName;

  const stored = entry.answers;
  if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
    const { counts, meaning } = stored as Record<string, unknown>;
    const answers: LastReadingAnswers = {};
    if (isText(counts)) answers.counts = counts;
    if (isText(meaning)) answers.meaning = meaning;
    if (answers.counts || answers.meaning) result.answers = answers;
  }
  if (isTimestamp(entry.at)) result.at = entry.at;
  return result;
}

/**
 * Où la reprise ramène : la lecture dans son analyse quand l'entrée en nomme une (le chemin que la
 * table de l'étude prend pour un jeu d'analyse), sinon la lecture de l'étude. Le nom est encodé :
 * « KO/WT #2 » ne doit ni couper le chemin ni ouvrir un fragment.
 */
export function lastReadingHref({ projectId, comparisonName, analysisId }: LastReading): string {
  return analysisId
    ? `/projects/${projectId}/analyses/${encodeURIComponent(analysisId)}/comparisons/${encodeURIComponent(comparisonName)}`
    : readingHref(projectId, comparisonName);
}

/** L'entrée brute du stockage, ou `null` : un stockage bloqué (navigation privée, réglages) ne lève pas. */
export function readLastReadingRaw(): string | null {
  try {
    return window.localStorage.getItem(LAST_READING_KEY);
  } catch {
    return null;
  }
}

export function readLastReading(): LastReading | null {
  return parseLastReading(readLastReadingRaw());
}

export function writeLastReading(entry: LastReading): void {
  try {
    window.localStorage.setItem(LAST_READING_KEY, JSON.stringify(entry));
  } catch {
    // Rien à faire : l'accueil ne proposera simplement pas de reprendre cette lecture.
  }
}
