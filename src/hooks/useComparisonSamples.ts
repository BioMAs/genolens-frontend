'use client';

/**
 * The samples that belong to one comparison, and their conditions.
 *
 * `ComparisonDetail` used to fetch the sample-metadata dataset itself, in an effect, with
 * `limit: 500` — while `useSampleConditionMap` fetched the *same* dataset with `limit: 5000`
 * under its own key. Two fetches of one table, disagreeing on how much of it to read. This
 * builds on the hook instead: one query, one key, and the comparison's samples derived from it.
 *
 * The analysis' own record of the contrast comes first: every new DEG dataset carries
 * `dataset_metadata.contrast` (`contrastOf`), with the two sample lists and the two side labels.
 * A multi-factor contrast cannot be read from its name (`expo_vs_ctrl_at_T6` is not `A_vs_B`), and
 * the sheet may have no `condition` column to match against.
 *
 * Without it, or when it does not fit the sheet, the selection rule is kept verbatim from the
 * effect this replaces, because it encodes a real fallback: a comparison is *usually* named
 * `ConditionA_vs_ConditionB`, but not always, and a name that does not split has to be matched
 * loosely or the heatmap and the signature panel silently lose their samples.
 */

import { useMemo } from 'react';
import { sampleCellsOf, samplesDatasetOf } from '@/components/study/analysisQuality';
import {
  Dataset,
  DatasetStatus,
  DatasetType,
  type ContrastMeta,
  type SelfServiceAnalysis,
} from '@/types';
import { useSampleConditionMap, type SampleConditionOptions } from './useSampleConditionMap';

export interface ComparisonSamples {
  /** Samples on either side of this comparison, in metadata order. */
  sampleIds: string[];
  /** `sample -> condition`, narrowed to those samples. */
  conditionMap: Record<string, string>;
  /** The two condition names, when the comparison name yields them. */
  conditions: { left: string; right: string } | null;
}

const EMPTY: ComparisonSamples = { sampleIds: [], conditionMap: {}, conditions: null };

/**
 * The comparison as its contrast metadata states it: the test samples, then the reference ones,
 * each under its side label. `null` when the metadata cannot be used here, and the name is read.
 *
 * It cannot be used when it lists no sample, or when the sheet is known and knows none of them (a
 * contrast computed on another sheet: its sample IDs mean nothing here). A sheet that is not
 * there yet, or that came back empty (a multi-factor sheet names its factors, not a `condition`),
 * cannot vouch for or against it, and the metadata stands.
 */
function samplesOfContrast(
  allConditions: Record<string, string> | undefined,
  contrast: ContrastMeta
): ComparisonSamples | null {
  const listed = [...contrast.test_samples, ...contrast.reference_samples];
  if (listed.length === 0) return null;

  if (allConditions && Object.keys(allConditions).length > 0) {
    const known = listed.some((sample) => Object.hasOwn(allConditions, sample));
    if (!known) return null;
  }

  const conditionMap: Record<string, string> = {};
  for (const sample of contrast.test_samples) conditionMap[sample] = contrast.test_label;
  for (const sample of contrast.reference_samples) conditionMap[sample] = contrast.reference_label;
  return {
    sampleIds: listed,
    conditionMap,
    conditions: { left: contrast.test_label, right: contrast.reference_label },
  };
}

/**
 * Narrow a whole-dataset `sample -> condition` map to one comparison, or take the comparison's
 * samples from its contrast metadata when there is one.
 *
 * Pure, so the fallback below can be tested without a fetch.
 */
export function selectComparisonSamples(
  allConditions: Record<string, string> | undefined,
  comparisonName: string,
  contrast?: ContrastMeta | null
): ComparisonSamples {
  const fromContrast = contrast ? samplesOfContrast(allConditions, contrast) : null;
  if (fromContrast) return fromContrast;

  if (!allConditions) return EMPTY;

  const decoded = decodeURIComponent(comparisonName);
  const parts = decoded.split('_vs_');
  const entries = Object.entries(allConditions);

  // The common shape: two named conditions, matched exactly.
  if (parts.length === 2) {
    const [left, right] = parts;
    const kept = entries.filter(([, condition]) => condition === left || condition === right);
    return {
      sampleIds: kept.map(([sample]) => sample),
      conditionMap: Object.fromEntries(kept),
      conditions: { left, right },
    };
  }

  // Anything else: keep a sample whose condition appears in the name at all. Loose on purpose —
  // dropping to zero samples would silently empty the heatmap and the signature panel.
  const kept = entries.filter(([, condition]) => condition && decoded.includes(condition));
  return {
    sampleIds: kept.map(([sample]) => sample),
    conditionMap: Object.fromEntries(kept),
    conditions: null,
  };
}

/** The sample-metadata dataset of a project, if it has a usable one. */
export function findMetadataDataset(datasets: Dataset[] | undefined): Dataset | undefined {
  return datasets?.find(
    (d) => d.type === DatasetType.METADATA_SAMPLE && d.status === DatasetStatus.READY
  );
}

/** Where to read the conditions of a set of samples: the sheet, and how to read it. */
export interface SampleGrouping {
  samplesDataset: Dataset | undefined;
  options: SampleConditionOptions;
}

/**
 * The sheet an analysis' samples are grouped from, and the column (or, in a multi-factor analysis,
 * the cells) that groups them: the sheet the analysis ran on, its `params.condition_column`, and
 * `sample_cells` from its VST matrix when it has a `design_spec`.
 *
 * Without an analysis, or when its sheet is not in `datasets` (no `samples_dataset_id`, or a sheet
 * the study no longer holds), it is the old rule: the first ready sample sheet of the study, and
 * the mapped `condition` column.
 */
export function sampleGroupingOf(
  analysis: SelfServiceAnalysis | undefined,
  datasets: Dataset[] | undefined
): SampleGrouping {
  const own = analysis && datasets ? samplesDatasetOf(analysis, datasets) : undefined;
  if (!analysis || !datasets || !own) {
    return { samplesDataset: findMetadataDataset(datasets), options: {} };
  }
  return {
    samplesDataset: own,
    options: {
      conditionColumn: analysis.params?.condition_column ?? null,
      sampleCells: sampleCellsOf(analysis, datasets),
    },
  };
}

/** The analysis a comparison comes from, when the caller knows it, for `useComparisonSamples`. */
export interface ComparisonAnalysis {
  analysis?: SelfServiceAnalysis;
  /**
   * The analysis is named (by its DEG dataset) but its record is still on its way: nothing is read
   * yet, rather than the wrong sheet now and the right one a moment later.
   */
  pending?: boolean;
}

/**
 * `contrast` is `contrastOf(degDataset)`: the caller keeps its identity stable, since it is a
 * dependency of the selection below.
 *
 * `source.analysis` is the analysis the comparison comes from, when the caller knows it: its sheet
 * and its column (`sampleGroupingOf`) give the conditions, instead of the study's first sheet.
 */
export function useComparisonSamples(
  datasets: Dataset[] | undefined,
  comparisonName: string,
  contrast?: ContrastMeta | null,
  source: ComparisonAnalysis = {}
) {
  const { analysis, pending = false } = source;
  const grouping = useMemo(() => sampleGroupingOf(analysis, datasets), [analysis, datasets]);
  const query = useSampleConditionMap(pending ? undefined : grouping.samplesDataset, grouping.options);

  const data = useMemo(
    () => selectComparisonSamples(query.data, comparisonName, contrast),
    [query.data, comparisonName, contrast]
  );

  return { ...query, data };
}
