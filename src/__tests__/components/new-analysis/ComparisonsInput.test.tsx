/**
 * Les comparaisons de la nouvelle analyse, en mode « fichier de contrastes » : la carte d'envoi
 * (`DatasetUploadCard`) lit l'en-tête du fichier et prévient, sans bloquer, quand le pipeline ne
 * pourra pas le lire. Le contrôle lui-même est dans `lib/contrastHeader.test.ts` ; ce fichier
 * garde qu'il est branché sur la carte, et qu'il se tait pour le format que le constructeur écrit.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import ComparisonsInput from '@/components/new-analysis/ComparisonsInput';
import { FORMAT_EXAMPLES } from '@/components/new-analysis/uploadSlots';
import api from '@/utils/api';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

jest.mock('@/components/new-analysis/ContrastBuilder', () => ({
  __esModule: true,
  default: () => <div>contrast builder</div>,
}));

const mockedPost = api.post as jest.Mock;

function renderInput() {
  return render(
    <ComparisonsInput
      projectId="p1"
      samplesDatasetId={null}
      samplesReady={false}
      contrastsDatasetId={null}
      contrastsDataset={undefined}
      onUploaded={jest.fn()}
      onBuilt={jest.fn()}
    />,
  );
}

describe('ComparisonsInput — contrast header check', () => {
  beforeEach(() => {
    mockedPost.mockReset();
    mockedPost.mockResolvedValue({ data: { dataset_id: 'c1', message: 'ok', status: 'PENDING' } });
  });

  async function uploadContrast(name: string, content: string) {
    renderInput();
    fireEvent.click(screen.getByRole('button', { name: 'Upload a contrast file instead' }));
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const contrastInput = inputs[inputs.length - 1];
    fireEvent.change(contrastInput, { target: { files: [new File([content], name)] } });
    await waitFor(() => expect(mockedPost).toHaveBeenCalled());
  }

  it('warns inline when the header has no comparison name column, but still uploads', async () => {
    await uploadContrast('contrasts.csv', 'group1,group2\nTreated,Control\n');
    expect(await screen.findByRole('alert')).toHaveTextContent('comparison name column');
  });

  it('stays silent for the builder layout', async () => {
    await uploadContrast('contrasts.tsv', FORMAT_EXAMPLES.contrasts);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
