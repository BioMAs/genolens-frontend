/**
 * Les trois fichiers d'une analyse : table de comptes, feuille d'échantillons, contrastes.
 *
 * Sortis de `StepUploadFiles` (`SUB_STEPS`) sans rien changer : le nom et le type envoyés avec
 * chaque fichier (`name`, `dataset_type` de `POST /datasets/upload`) viennent d'ici, pour
 * l'assistant comme pour la nouvelle analyse sur une page.
 */
import { DatasetType } from '@/types';

export type UploadSlotKey = 'matrix' | 'samples' | 'contrasts';

export interface UploadSlot {
  key: UploadSlotKey;
  label: string;
  description: string;
  hint: string;
  type: DatasetType;
  datasetName: string;
}

export const UPLOAD_SLOTS: Record<UploadSlotKey, UploadSlot> = {
  matrix: {
    key: 'matrix',
    label: 'Count Matrix',
    description: 'Gene expression count matrix',
    hint: 'First column gene_id, optional gene_name, then one column of raw counts per sample. Tab-separated (TSV).',
    type: DatasetType.MATRIX,
    datasetName: 'Count Matrix',
  },
  samples: {
    key: 'samples',
    label: 'Sample Metadata',
    description: 'Sample group annotations',
    hint: 'Columns sample_id (the matrix column names) and condition. Tab-separated (TSV).',
    type: DatasetType.METADATA_SAMPLE,
    datasetName: 'Sample Metadata',
  },
  contrasts: {
    key: 'contrasts',
    label: 'Contrast File',
    description: 'Groups to compare (e.g. Treatment vs Control)',
    hint: 'Three columns: comparison, condition1 (test), condition2 (reference). Each row = one comparison. Tab-separated (TSV).',
    type: DatasetType.METADATA_CONTRAST,
    datasetName: 'Contrast File',
  },
};

export const ALLOWED_EXT = ['.csv', '.tsv', '.txt', '.xlsx', '.xls'] as const;
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

// Tab-separated examples, identical to content/docs/preparing-files.md. The contrast
// layout is the one ContrastBuilder writes and run_multimethod_pipeline.R expects.
export const FORMAT_EXAMPLES = {
  matrix: [
    'gene_id\tgene_name\tCtrl_1\tCtrl_2\tCtrl_3\tTreated_1\tTreated_2\tTreated_3',
    'ENSG00000141510\tTP53\t1520\t1432\t1611\t2894\t3010\t2766',
    'ENSG00000012048\tBRCA1\t310\t295\t322\t118\t131\t109',
  ].join('\n'),
  samples: [
    'sample_id\tcondition\tbatch',
    'Ctrl_1\tControl\trun1',
    'Ctrl_2\tControl\trun2',
    'Ctrl_3\tControl\trun1',
    'Treated_1\tTreated\trun2',
    'Treated_2\tTreated\trun1',
    'Treated_3\tTreated\trun2',
  ].join('\n'),
  contrasts: [
    'comparison\tcondition1\tcondition2',
    'Treated_vs_Control\tTreated\tControl',
    'KO_vs_WT\tKO\tWT',
  ].join('\n'),
} as const;
