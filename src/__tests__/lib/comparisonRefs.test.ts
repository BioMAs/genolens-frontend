/**
 * Les comparaisons d'une étude, une entrée chacune, avec un libellé unique. Le pipeline nomme chaque
 * jeu DEG d'après sa comparaison : quand deux analyses portent le même nom, le nom du jeu n'ajoute
 * rien, et c'est le nom de l'analyse qui les distingue.
 */
import { buildComparisonRefs } from '@/lib/comparisonRefs';
import { DatasetStatus, DatasetType, type Dataset } from '@/types';

/** Un jeu DEG « de pipeline » : une comparaison, et le jeu porte son nom. */
function pipelineDeg(id: string, comparisonName: string, analysisId?: string): Dataset {
  return {
    id,
    project_id: 'p1',
    name: comparisonName,
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    dataset_metadata: { comparison_name: comparisonName, ...(analysisId ? { analysis_id: analysisId } : {}) },
  } as Dataset;
}

const names: Record<string, string> = { 'deg-a': 'First run', 'deg-b': 'Second run' };
const analysisNameOf = (datasetId: string) => names[datasetId];

describe('buildComparisonRefs', () => {
  it('labels a repeated comparison name with the name of its analysis', () => {
    const refs = buildComparisonRefs(
      [pipelineDeg('deg-a', 'KO_vs_WT', 'a1'), pipelineDeg('deg-b', 'KO_vs_WT', 'a2')],
      analysisNameOf
    );

    expect(refs.map((r) => r.label)).toEqual(['First run: KO_vs_WT', 'Second run: KO_vs_WT']);
    expect(refs.map((r) => r.key)).toEqual(['deg-a::KO_vs_WT', 'deg-b::KO_vs_WT']);
  });

  it('keeps the plain name of a comparison that appears once', () => {
    const refs = buildComparisonRefs(
      [
        pipelineDeg('deg-a', 'KO_vs_WT', 'a1'),
        pipelineDeg('deg-b', 'KO_vs_WT', 'a2'),
        pipelineDeg('deg-a', 'HET_vs_WT', 'a1'),
      ],
      analysisNameOf
    );

    expect(refs.map((r) => r.label)).toEqual(['First run: KO_vs_WT', 'Second run: KO_vs_WT', 'HET_vs_WT']);
  });

  it('numbers the repeats when the datasets have no analysis name to give', () => {
    // Le jeu porte le nom de la comparaison : sans nom d'analyse, rien ne les distingue.
    const refs = buildComparisonRefs([pipelineDeg('deg-a', 'KO_vs_WT'), pipelineDeg('deg-b', 'KO_vs_WT')]);

    expect(refs.map((r) => r.label)).toEqual(['KO_vs_WT', 'KO_vs_WT (2)']);
  });

  it('falls back to the dataset name for a dataset outside any analysis', () => {
    const upload = { ...pipelineDeg('deg-up', 'KO_vs_WT'), name: 'Uploaded DEG' } as Dataset;
    const refs = buildComparisonRefs([pipelineDeg('deg-a', 'KO_vs_WT', 'a1'), upload], analysisNameOf);

    expect(refs.map((r) => r.label)).toEqual(['First run: KO_vs_WT', 'Uploaded DEG: KO_vs_WT']);
  });

  it('numbers two analyses that give the same name', () => {
    const refs = buildComparisonRefs(
      [pipelineDeg('deg-a', 'KO_vs_WT', 'a1'), pipelineDeg('deg-b', 'KO_vs_WT', 'a2')],
      () => 'deleted analysis'
    );

    expect(refs.map((r) => r.label)).toEqual([
      'deleted analysis: KO_vs_WT',
      'deleted analysis: KO_vs_WT (2)',
    ]);
  });
});
