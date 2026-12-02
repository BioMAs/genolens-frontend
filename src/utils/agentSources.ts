import type { AgentToolCall } from '@/utils/agentStream';

/**
 * Wording of the reading-page question agent: the line shown while it queries
 * one of its tools (`describeStep`), the short name of a source listed under
 * its answer (`describeSource`), and the language guess sent with the question
 * (`detectLanguage`).
 *
 * The arguments of a tool call come from the model, so every field is treated
 * as possibly missing, of the wrong type or out of the range the backend
 * accepts: a label is built from what can be read as a short string, a number in
 * range or a known direction, and drops the rest rather than print `undefined`
 * or `[object Object]`. The ranges and the direction rules mirror the backend's
 * tool parameters (`app/services/chat_tools/tools.py`). Names that come from the
 * model are flattened to one line and cut short, since a label sits on a single
 * line of a chat bubble.
 *
 * A threshold is shown only in the step line, as the model stated it and
 * without a comparison sign: the backend reads `padj` strictly and `log2FC`
 * strictly when the model states it but inclusively when the analysis floor
 * applies, and it clamps a threshold looser than the stored data. A source is
 * therefore named without thresholds, which it cannot state truthfully.
 */

const ELLIPSIS = '…';
const MAX_NAME_LENGTH = 40;

// Zero-width, bidirectional and Arabic-letter-mark controls: invisible, and able to reorder the text around them.
const INVISIBLE = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]+/g;
// C0 and C1 controls, and any whitespace.
const CONTROL_OR_SPACE = /[\u0000-\u001f\u007f-\u009f\s]+/g;

type Direction = 'up' | 'down';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A name the model gave: invisible controls dropped, line breaks and runs of
 * spaces made one space, at most `maxLength` characters (counted in code
 * points, so an emoji is never cut in two). Undefined when nothing visible is left.
 */
function cleanName(value: unknown, maxLength: number = MAX_NAME_LENGTH): string | undefined {
  if (typeof value !== 'string') return undefined;
  const flat = value.replace(INVISIBLE, '').replace(CONTROL_OR_SPACE, ' ').trim();
  if (flat === '') return undefined;
  const chars = Array.from(flat);
  return chars.length > maxLength
    ? `${chars.slice(0, maxLength - 1).join('')}${ELLIPSIS}`
    : flat;
}

// A decimal number as a person writes it, with an optional exponent: not '0x10', not 'Infinity'.
const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** A finite number, from a number or a decimal string; undefined otherwise. */
function cleanNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && DECIMAL.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Three significant digits, no trailing zeros: 0.0500 reads 0.05. */
const formatNumber = (value: number): string => String(Number(value.toPrecision(3)));

/**
 * The direction of a gene list: `UP` or `DOWN` in any case and spacing, as the
 * backend reads it. `ALL` and anything else is refused there, so it is no direction here.
 */
function geneDirection(value: unknown): Direction | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.trim().toLowerCase();
  return lower === 'up' || lower === 'down' ? lower : undefined;
}

/**
 * The direction of a pathway lookup: the backend upper-cases the value and
 * compares it as it is, so a padded value matches nothing and is not shown.
 * `ALL` is every direction, so it is no qualifier.
 */
function pathwayDirection(value: unknown): Direction | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.toLowerCase();
  return lower === 'up' || lower === 'down' ? lower : undefined;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Ends a sentence on a single ellipsis, whatever the text already ends with. */
const withEllipsis = (text: string): string => `${text.replace(/[….\s]+$/, '')}${ELLIPSIS}`;

const parenthesized = (qualifiers: string[]): string =>
  qualifiers.length > 0 ? ` (${qualifiers.join(', ')})` : '';

/**
 * The thresholds the model stated, without a comparison sign. Out of range
 * values are dropped, as the backend refuses them: `0 < padj_max <= 1` and `logfc_min >= 0`.
 */
function degThresholds(args: Record<string, unknown>): string[] {
  const qualifiers: string[] = [];
  const padj = cleanNumber(args.padj_max);
  if (padj !== undefined && padj > 0 && padj <= 1) qualifiers.push(`padj ${formatNumber(padj)}`);
  const logfc = cleanNumber(args.logfc_min);
  if (logfc !== undefined && logfc >= 0) qualifiers.push(`|log2FC| ${formatNumber(logfc)}`);
  return qualifiers;
}

/** The direction and the category of an enrichment lookup. */
function pathwayQualifiers(args: Record<string, unknown>, maxLength?: number): string[] {
  const qualifiers: string[] = [];
  const direction = pathwayDirection(args.regulation);
  if (direction) qualifiers.push(`${direction}-regulated`);
  const category = cleanName(args.category, maxLength);
  if (category) qualifiers.push(category);
  return qualifiers;
}

function degSubject(args: Record<string, unknown>): string {
  const direction = geneDirection(args.regulation);
  return direction ? `${direction}-regulated genes` : 'differentially expressed genes';
}

function readCall(
  call: AgentToolCall,
  maxLength?: number,
): { tool: string | undefined; args: Record<string, unknown> } {
  if (!isRecord(call)) return { tool: undefined, args: {} };
  return { tool: cleanName(call.tool, maxLength), args: isRecord(call.args) ? call.args : {} };
}

const FRENCH_ACCENTS = /[àâçéèêëîïôùûüÿœæ]/;
// Function words that are not also an English word or a gene or domain symbol
// (`de`, `est`, `pour`, `comment`, `il`, `par`, `sur`, `ces` are, and stay out).
const FRENCH_WORDS = new Set([
  'le',
  'la',
  'les',
  'des',
  'du',
  'sont',
  'quel',
  'quels',
  'quelle',
  'quelles',
  'dans',
  'avec',
  'une',
  'entre',
  'cette',
  'qui',
  'que',
  'qu',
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
 * included, is English. A word written in capitals (DE, EST, DES, LES) is a
 * symbol or an acronym, not a function word.
 */
export function detectLanguage(question: string): 'fr' | 'en' {
  if (typeof question !== 'string') return 'en';
  // An accent typed as a letter and a combining mark counts as that accent.
  const text = question.normalize('NFC');
  if (FRENCH_ACCENTS.test(text.toLowerCase())) return 'fr';

  // Split on anything that is not a letter or a digit, so a gene symbol such
  // as IL6 or SUR1 stays one token and is not read as a French word.
  const found = new Set<string>();
  for (const token of text.split(/[^A-Za-z0-9_]+/)) {
    if (token.length >= 2 && token === token.toUpperCase()) continue;
    const word = token.toLowerCase();
    if (FRENCH_WORDS.has(word)) found.add(word);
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

/**
 * Short name of what an answer drew on, for the "Sources" list under it. It
 * carries no threshold: see the note at the top of the file. With `fullNames`,
 * the names it quotes are not cut short (they are still flattened to one line).
 */
export function describeSource(
  call: AgentToolCall,
  { fullNames = false }: { fullNames?: boolean } = {},
): string {
  // Full names are for a tooltip, where a long name can be read whole.
  const maxLength = fullNames ? Infinity : MAX_NAME_LENGTH;
  const { tool, args } = readCall(call, maxLength);

  switch (tool) {
    case 'get_dataset_summary':
      return 'Dataset summary';
    case 'list_deg_genes':
      return capitalize(degSubject(args));
    case 'get_enrichment_pathways':
      return `Enriched pathways${parenthesized(pathwayQualifiers(args, maxLength))}`;
    case 'list_project_comparisons':
      return 'Project comparisons';
    case 'find_gene': {
      const gene = cleanName(args.gene, maxLength);
      return gene ? `Gene ${gene}` : 'Gene lookup';
    }
    case 'compare_comparisons': {
      const other = cleanName(args.other_comparison, maxLength);
      return other ? `Comparison with ${other}` : 'Cross-comparison';
    }
    default:
      return tool ?? 'Data query';
  }
}
