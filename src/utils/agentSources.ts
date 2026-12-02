import type { AgentToolCall } from '@/utils/agentStream';

/**
 * Wording of the reading-page question agent: the line shown while it queries
 * one of its tools (`describeStep`), the short name of a source listed under
 * its answer (`describeSource`), and the language guess sent with the question
 * (`detectLanguage`).
 *
 * The arguments of a tool call come from the model, so every field is treated
 * as possibly missing or of the wrong type: a label is built from what can be
 * read as a short string, a finite number or a known direction, and drops the
 * rest rather than print `undefined` or `[object Object]`. Names that come from
 * the model are flattened to one line and cut short, since a label sits on a
 * single line of a chat bubble.
 */

const ELLIPSIS = '…';
const MAX_NAME_LENGTH = 40;

type Direction = 'up' | 'down';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A name the model gave, on one line and at most `MAX_NAME_LENGTH` characters; undefined when empty. */
function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const flat = value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  if (flat === '') return undefined;
  return flat.length > MAX_NAME_LENGTH ? `${flat.slice(0, MAX_NAME_LENGTH - 1)}${ELLIPSIS}` : flat;
}

/** A finite number, from a number or a numeric string; undefined otherwise. */
function cleanNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Three significant digits, no trailing zeros: 0.0500 reads 0.05. */
const formatNumber = (value: number): string => String(Number(value.toPrecision(3)));

/** `UP` or `DOWN` in any case; `ALL`, a missing value or anything else is no direction. */
function cleanDirection(value: unknown): Direction | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.trim().toLowerCase();
  return lower === 'up' || lower === 'down' ? lower : undefined;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Ends a sentence on a single ellipsis, whatever the text already ends with. */
const withEllipsis = (text: string): string => `${text.replace(/[….\s]+$/, '')}${ELLIPSIS}`;

const parenthesized = (qualifiers: string[]): string =>
  qualifiers.length > 0 ? ` (${qualifiers.join(', ')})` : '';

/** `padj <= x` and `|log2FC| >= y`, for the thresholds the agent asked for. */
function degThresholds(args: Record<string, unknown>): string[] {
  const qualifiers: string[] = [];
  const padj = cleanNumber(args.padj_max);
  if (padj !== undefined && padj >= 0) qualifiers.push(`padj ≤ ${formatNumber(padj)}`);
  const logfc = cleanNumber(args.logfc_min);
  if (logfc !== undefined) qualifiers.push(`|log2FC| ≥ ${formatNumber(Math.abs(logfc))}`);
  return qualifiers;
}

/** The direction and the category of an enrichment lookup. */
function pathwayQualifiers(args: Record<string, unknown>): string[] {
  const qualifiers: string[] = [];
  const direction = cleanDirection(args.regulation);
  if (direction) qualifiers.push(`${direction}-regulated`);
  const category = cleanName(args.category);
  if (category) qualifiers.push(category);
  return qualifiers;
}

function degSubject(args: Record<string, unknown>): string {
  const direction = cleanDirection(args.regulation);
  return direction ? `${direction}-regulated genes` : 'differentially expressed genes';
}

function readCall(call: AgentToolCall): { tool: string | undefined; args: Record<string, unknown> } {
  if (!isRecord(call)) return { tool: undefined, args: {} };
  return { tool: cleanName(call.tool), args: isRecord(call.args) ? call.args : {} };
}

const FRENCH_ACCENTS = /[àâçéèêëîïôùûüÿœæ]/;
const FRENCH_WORDS = new Set([
  'le',
  'la',
  'les',
  'des',
  'du',
  'de',
  'est',
  'sont',
  'quel',
  'quels',
  'quelle',
  'quelles',
  'dans',
  'pour',
  'avec',
  'une',
  'entre',
  'cette',
  'qui',
  'que',
  'qu',
  'comment',
  'pourquoi',
  'elle',
  'elles',
  'nous',
  'vous',
  'ont',
  'mais',
  'aux',
]);

/**
 * Language of a question, `fr` or `en`, for the backend's own fixed sentences
 * (the agent answers in the question's language whatever is sent). The app has
 * no i18n, so this is a guess: a French accent, or at least two different
 * French function words, makes it French; everything else, a bare gene symbol
 * included, is English.
 */
export function detectLanguage(question: string): 'fr' | 'en' {
  if (typeof question !== 'string') return 'en';
  const text = question.toLowerCase();
  if (FRENCH_ACCENTS.test(text)) return 'fr';

  // Split on anything that is not a letter or a digit, so a gene symbol such
  // as IL6 or SUR1 stays one token and is not read as a French word.
  const found = new Set<string>();
  for (const token of text.split(/[^a-z0-9_]+/)) {
    if (FRENCH_WORDS.has(token)) found.add(token);
  }
  return found.size >= 2 ? 'fr' : 'en';
}

/** What the agent is doing right now: present tense, one short line, ending on an ellipsis. */
export function describeStep(call: AgentToolCall): string {
  const { tool, args } = readCall(call);

  switch (tool) {
    case 'get_dataset_summary':
      return withEllipsis('Reading the dataset summary');
    case 'list_deg_genes':
      return withEllipsis(`Listing ${degSubject(args)}${parenthesized(degThresholds(args))}`);
    case 'get_enrichment_pathways':
      return withEllipsis(`Reading the enriched pathways${parenthesized(pathwayQualifiers(args))}`);
    case 'list_project_comparisons':
      return withEllipsis('Listing the comparisons of the project');
    case 'find_gene': {
      const gene = cleanName(args.gene);
      return withEllipsis(`Looking up ${gene ?? 'a gene'} across the project`);
    }
    case 'compare_comparisons': {
      const other = cleanName(args.other_comparison);
      return withEllipsis(`Comparing with ${other ?? 'another comparison'}`);
    }
    default:
      return withEllipsis(tool ? `Running ${tool}` : 'Querying the data');
  }
}

/** Short name of what an answer drew on, for the "Sources" list under it. */
export function describeSource(call: AgentToolCall): string {
  const { tool, args } = readCall(call);

  switch (tool) {
    case 'get_dataset_summary':
      return 'Dataset summary';
    case 'list_deg_genes':
      return `${capitalize(degSubject(args))}${parenthesized(degThresholds(args))}`;
    case 'get_enrichment_pathways':
      return `Enriched pathways${parenthesized(pathwayQualifiers(args))}`;
    case 'list_project_comparisons':
      return 'Project comparisons';
    case 'find_gene': {
      const gene = cleanName(args.gene);
      return gene ? `Gene ${gene}` : 'Gene lookup';
    }
    case 'compare_comparisons': {
      const other = cleanName(args.other_comparison);
      return other ? `Comparison with ${other}` : 'Cross-comparison';
    }
    default:
      return tool ?? 'Data query';
  }
}
