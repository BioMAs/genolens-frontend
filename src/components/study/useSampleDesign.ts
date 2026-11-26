'use client';

/**
 * Le plan d'une étude, lu dans sa feuille d'échantillons : les groupes, leurs réplicats, leurs lots.
 *
 * La même requête que `useSampleConditionMap` (`POST /datasets/{id}/query`, 5 000 lignes) et les
 * mêmes colonnes (`column_mapping`, puis les replis habituels), mais une autre forme de donnée,
 * donc une autre clé : le lot n'est pas dans la carte échantillon → condition. Le volet « Samples
 * and design » ne la demande qu'une fois ouvert.
 *
 * Le lot est la colonne `batch` (celle que l'assistant d'import propose, et que le pipeline R
 * prend pour son plan `~ batch + condition`), ou celle que `column_mapping.batch` nomme. Sans
 * elle, `hasBatch` est faux et les groupes n'ont pas de lots.
 */

import { useQuery } from '@tanstack/react-query';
import api from '@/utils/api';
import type { Dataset } from '@/types';

type Row = Record<string, unknown>;

export interface SampleGroup {
  condition: string;
  samples: number;
  /** Les lots de ce groupe, dans l'ordre de la feuille. */
  batches: string[];
}

export interface SampleDesign {
  /** Dans l'ordre où la feuille les fait paraître. */
  groups: SampleGroup[];
  hasBatch: boolean;
}

/** La colonne de lot d'une ligne : celle du `column_mapping`, sinon une colonne `batch`, sans casse. */
function batchColumn(row: Row | undefined, mapping: Record<string, string>): string | null {
  if (mapping.batch) return mapping.batch;
  if (!row) return null;
  return Object.keys(row).find((key) => key.toLowerCase() === 'batch') ?? null;
}

/** Pure, pour que le regroupement se teste sans requête. */
export function buildSampleDesign(rows: Row[], mapping: Record<string, string>): SampleDesign {
  const sampleCol = mapping.sample_id || mapping.sample || 'sample_id';
  const conditionCol = mapping.condition || 'condition';
  const batchCol = batchColumn(rows[0], mapping);

  const groups = new Map<string, { samples: number; batches: string[] }>();
  for (const row of rows) {
    const sample = row[sampleCol] ?? row.sample ?? row['ini.sample.name'];
    const condition = row[conditionCol] ?? row.condition;
    if (sample == null || condition == null) continue;
    const group = groups.get(String(condition)) ?? { samples: 0, batches: [] };
    group.samples += 1;
    const batch = batchCol ? row[batchCol] : undefined;
    if (batch != null && batch !== '' && !group.batches.includes(String(batch))) {
      group.batches.push(String(batch));
    }
    groups.set(String(condition), group);
  }

  return {
    groups: [...groups].map(([condition, { samples, batches }]) => ({ condition, samples, batches })),
    hasBatch: batchCol !== null,
  };
}

export function useSampleDesign(samplesDataset: Dataset | undefined) {
  const datasetId = samplesDataset?.id;
  return useQuery({
    queryKey: ['sample-design', datasetId],
    enabled: !!datasetId,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<SampleDesign> => {
      const response = await api.post(`/datasets/${datasetId}/query`, { limit: 5000 });
      const rows: Row[] = Array.isArray(response.data?.data) ? response.data.data : [];
      return buildSampleDesign(rows, samplesDataset?.column_mapping ?? {});
    },
  });
}
