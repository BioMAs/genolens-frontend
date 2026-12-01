'use client';

/**
 * Le plan d'une étude, lu dans la feuille d'échantillons de son analyse : les groupes, leurs
 * réplicats, leurs lots.
 *
 * La même requête que `useSampleConditionMap` (`POST /datasets/{id}/query`, 5 000 lignes) et les
 * mêmes colonnes (la colonne de condition de l'analyse, puis `column_mapping`, puis les replis
 * habituels), mais une autre forme de donnée : le lot n'est pas dans la carte échantillon →
 * condition. Le volet « Samples and design » ne la demande qu'une fois ouvert.
 *
 * Dans un plan à plusieurs facteurs (`sampleCells`, les cellules que le serveur a notées par
 * échantillon), les groupes sont les cellules : la feuille n'a pas de colonne de condition. Elle
 * reste lue, pour l'ordre des groupes et leurs lots, mais sa lecture manquée ne les prive de rien.
 *
 * Le lot est la colonne `batch` (celle que l'assistant d'import propose, et que le pipeline R
 * prend pour son plan `~ batch + condition`), ou celle que `column_mapping.batch` nomme. Sans
 * elle, `hasBatch` est faux et les groupes n'ont pas de lots.
 */

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  conditionColumnOf,
  conditionOfRow,
  sampleColumnOf,
  sampleOf,
  type SampleConditionOptions,
} from '@/hooks/useSampleConditionMap';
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
export function buildSampleDesign(
  rows: Row[],
  mapping: Record<string, string>,
  options: SampleConditionOptions = {}
): SampleDesign {
  const { conditionColumn, sampleCells } = options;
  const sampleCol = sampleColumnOf(mapping);
  const chosen = conditionColumnOf(rows[0], mapping, conditionColumn);
  const batchCol = batchColumn(rows[0], mapping);

  const groups = new Map<string, { samples: number; batches: string[] }>();
  const groupOf = (condition: string) => {
    const group = groups.get(condition) ?? { samples: 0, batches: [] };
    groups.set(condition, group);
    return group;
  };

  const seen = new Set<string>();
  for (const row of rows) {
    const sample = sampleOf(row, sampleCol);
    if (sample == null) continue;
    // Dans un plan à plusieurs facteurs, l'échantillon sans cellule a été écarté de l'analyse.
    const condition = sampleCells ? sampleCells[String(sample)] : conditionOfRow(row, chosen);
    if (condition == null) continue;
    seen.add(String(sample));
    const group = groupOf(String(condition));
    group.samples += 1;
    const batch = batchCol ? row[batchCol] : undefined;
    if (batch != null && batch !== '' && !group.batches.includes(String(batch))) {
      group.batches.push(String(batch));
    }
  }
  // Les cellules d'échantillons que la feuille n'a pas fait paraître (feuille illisible, ou
  // échantillon que la feuille ne nomme pas sous la même colonne) comptent quand même.
  if (sampleCells) {
    for (const [sample, cell] of Object.entries(sampleCells)) {
      if (!seen.has(sample)) groupOf(cell).samples += 1;
    }
  }

  return {
    groups: [...groups].map(([condition, { samples, batches }]) => ({ condition, samples, batches })),
    hasBatch: batchCol !== null,
  };
}

export function useSampleDesign(
  samplesDataset: Dataset | undefined,
  options: SampleConditionOptions = {}
): { data: SampleDesign | undefined; isLoading: boolean; isError: boolean } {
  const { conditionColumn = null, sampleCells = null } = options;
  const datasetId = samplesDataset?.id;
  const mapping = samplesDataset?.column_mapping;
  // Les lignes, pas le plan : deux analyses d'une même feuille ont chacune le leur (colonne,
  // cellules), et la feuille ne se lit qu'une fois.
  const rowsQuery = useQuery({
    queryKey: ['sample-design-rows', datasetId],
    enabled: !!datasetId,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<Row[]> => {
      const response = await api.post(`/datasets/${datasetId}/query`, { limit: 5000 });
      return Array.isArray(response.data?.data) ? response.data.data : [];
    },
  });

  const rows = rowsQuery.data;
  // Les cellules se passent de la feuille : sans elle (aucune, ou illisible), elles se suffisent.
  const withoutSheet = !!sampleCells && (!datasetId || rowsQuery.isError);
  const data = useMemo(
    () =>
      rows || withoutSheet
        ? buildSampleDesign(rows ?? [], mapping ?? {}, { conditionColumn, sampleCells })
        : undefined,
    [rows, withoutSheet, mapping, conditionColumn, sampleCells]
  );

  return { data, isLoading: rowsQuery.isLoading, isError: rowsQuery.isError && !sampleCells };
}
