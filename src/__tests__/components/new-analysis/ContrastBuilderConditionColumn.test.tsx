/**
 * La colonne de condition choisie dans le constructeur de comparaisons doit être rendue à la page.
 *
 * Le ContrastBuilder laisse choisir n'importe quelle colonne de la feuille
 * d'échantillons, mais ce choix n'était jamais envoyé : le pipeline R
 * reprenait sa propre liste d'alias (condition / group / treatment /
 * genotype). Une colonne `genotype_detail` faisait échouer l'analyse, et une
 * feuille qui avait aussi une colonne `condition` était comparée sur la
 * mauvaise colonne. Le choix part maintenant dans `params.condition_column` ;
 * ce fichier garde la moitié qui le rend (`onBuilt`), `launchParams.test.ts` celle qui l'envoie.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import ContrastBuilder from '@/components/new-analysis/ContrastBuilder';

jest.mock('@/hooks/useDatasets', () => ({ useDatasetQuery: jest.fn() }));
jest.mock('@/utils/api', () => ({ __esModule: true, default: { post: jest.fn() } }));

/* eslint-disable @typescript-eslint/no-require-imports */
const { useDatasetQuery } = require('@/hooks/useDatasets');
const api = require('@/utils/api').default;
/* eslint-enable @typescript-eslint/no-require-imports */

beforeEach(() => jest.clearAllMocks());

/** Ouvre le Select dont le déclencheur affiche `triggerText`, puis choisit `option`. */
function choose(triggerText: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${triggerText}`) }));
  fireEvent.click(screen.getByText(option, { selector: 'div' }));
}

// ── ContrastBuilder ──────────────────────────────────────────────────────────

describe('ContrastBuilder', () => {
  // Une colonne alias (`condition`) existe, mais les comparaisons portent sur
  // `genotype_detail` : exactement le cas que R résolvait mal.
  const sheet = {
    columns: ['sample_id', 'condition', 'genotype_detail'],
    data: [
      { sample_id: 'S1', condition: 'day1', genotype_detail: 'KO' },
      { sample_id: 'S2', condition: 'day2', genotype_detail: 'KO' },
      { sample_id: 'S3', condition: 'day1', genotype_detail: 'WT' },
      { sample_id: 'S4', condition: 'day2', genotype_detail: 'WT' },
    ],
  };

  it('hands the chosen grouping column to the page with the contrast file', async () => {
    useDatasetQuery.mockReturnValue({ data: sheet, isLoading: false, isError: false });
    api.post.mockResolvedValue({ data: { dataset_id: 'contrast-ds' } });
    const onBuilt = jest.fn();

    render(
      <ContrastBuilder projectId="p1" samplesDatasetId="samples-ds" samplesReady onBuilt={onBuilt} />
    );

    // Auto-détection sur l'alias, que l'utilisateur remplace.
    choose('condition', 'genotype_detail');
    choose('Test…', 'KO');
    choose('Reference…', 'WT');
    fireEvent.click(screen.getByRole('button', { name: /use these comparisons/i }));

    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('contrast-ds', 'genotype_detail'));
  });

  it('reports the auto-detected column when the user keeps it', async () => {
    useDatasetQuery.mockReturnValue({
      data: {
        columns: ['sample_id', 'groupe'],
        data: [
          { sample_id: 'S1', groupe: 'KO' },
          { sample_id: 'S2', groupe: 'WT' },
        ],
      },
      isLoading: false,
      isError: false,
    });
    api.post.mockResolvedValue({ data: { dataset_id: 'contrast-ds' } });
    const onBuilt = jest.fn();

    render(
      <ContrastBuilder projectId="p1" samplesDatasetId="samples-ds" samplesReady onBuilt={onBuilt} />
    );

    choose('Test…', 'KO');
    choose('Reference…', 'WT');
    fireEvent.click(screen.getByRole('button', { name: /use these comparisons/i }));

    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('contrast-ds', 'groupe'));
  });
});
