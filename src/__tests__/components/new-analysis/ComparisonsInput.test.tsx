/**
 * Les comparaisons de la nouvelle analyse, en mode « fichier de contrastes » : la carte d'envoi
 * (`DatasetUploadCard`) lit l'en-tête du fichier et prévient, sans bloquer, quand le pipeline ne
 * pourra pas le lire. Le contrôle lui-même est dans `lib/contrastHeader.test.ts` ; ce fichier
 * garde qu'il est branché sur la carte, et qu'il se tait pour le format que le constructeur écrit.
 *
 * Et le troisième mode, « Several factors » : le constructeur de plans (sans le module, le bloc
 * verrouillé, et rien tant que le profil n'est pas arrivé), et un changement de mode qui retire le
 * plan signalé sans que la page oublie ce que les autres modes avaient produit.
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

// Le constructeur de plans : un témoin qui dit qu'il est monté, avec quoi, et qui sait émettre.
jest.mock('@/components/new-analysis/design/DesignBuilder', () => ({
  __esModule: true,
  default: (props: {
    matrixDatasetId: string | null;
    samplesDatasetId: string | null;
    onChange: (spec: unknown) => void;
    onCheckingChange?: (checking: boolean) => void;
    onUseBuilder?: () => void;
  }) => (
    <div data-testid="design-builder" data-matrix={props.matrixDatasetId} data-samples={props.samplesDatasetId}>
      <button type="button" onClick={() => props.onChange({ version: 1, factors: [], contrasts: [] })}>
        emit design
      </button>
      <button type="button" onClick={() => props.onCheckingChange?.(true)}>
        emit checking
      </button>
      <button type="button" onClick={() => props.onUseBuilder?.()}>
        use build
      </button>
    </div>
  ),
}));

// Le bloc verrouillé demande l'accès par le réseau : ce fichier ne regarde que ce qu'il affiche.
jest.mock('@/hooks/useModuleAccessRequest', () => ({
  useModuleAccessRequest: () => ({
    request: jest.fn(),
    reset: jest.fn(),
    pending: null,
    notice: null,
    requested: [],
  }),
}));

const mockedPost = api.post as jest.Mock;

interface InputOverrides {
  canUseDesign?: boolean;
  designAccessLoaded?: boolean;
  samplesReady?: boolean;
  contrastsDatasetId?: string | null;
}

function renderInput(overrides: InputOverrides = {}) {
  const callbacks = {
    onUploaded: jest.fn(),
    onBuilt: jest.fn(),
    onDesign: jest.fn(),
    onDesignChecking: jest.fn(),
    onModeChange: jest.fn(),
  };
  const utils = render(
    <ComparisonsInput
      projectId="p1"
      matrixDatasetId="m1"
      samplesDatasetId="s1"
      samplesReady={overrides.samplesReady ?? false}
      contrastsDatasetId={overrides.contrastsDatasetId ?? null}
      contrastsDataset={undefined}
      canUseDesign={overrides.canUseDesign ?? true}
      designAccessLoaded={overrides.designAccessLoaded ?? true}
      {...callbacks}
    />,
  );
  return { ...callbacks, ...utils };
}

describe('ComparisonsInput — contrast header check', () => {
  beforeEach(() => {
    mockedPost.mockReset();
    mockedPost.mockResolvedValue({ data: { dataset_id: 'c1', message: 'ok', status: 'PENDING' } });
  });

  async function uploadContrast(name: string, content: string) {
    renderInput();
    fireEvent.click(screen.getByRole('button', { name: 'Upload a file' }));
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

describe('ComparisonsInput — the three modes', () => {
  beforeEach(() => mockedPost.mockReset());

  const mode = (name: string) => screen.getByRole('button', { name });

  it('offers Build, Upload a file and Several factors, starting on Build', () => {
    renderInput();
    expect(screen.getByText('contrast builder')).toBeInTheDocument();
    expect(mode('Build')).toHaveAttribute('aria-pressed', 'true');
    expect(mode('Upload a file')).toHaveAttribute('aria-pressed', 'false');
    expect(mode('Several factors')).toHaveAttribute('aria-pressed', 'false');
  });

  it('mounts the design builder on the sheet and the counts, and tells the page about the mode', () => {
    const { onModeChange } = renderInput({ samplesReady: true });
    fireEvent.click(mode('Several factors'));

    const builder = screen.getByTestId('design-builder');
    expect(builder).toHaveAttribute('data-matrix', 'm1');
    expect(builder).toHaveAttribute('data-samples', 's1');
    expect(screen.queryByText('contrast builder')).not.toBeInTheDocument();
    expect(onModeChange).toHaveBeenCalledWith('design');
  });

  // A sheet that is still being read cannot be checked: the builder gets no sheet yet.
  it('gives the design builder no sheet until the sheet is ready', () => {
    renderInput({ samplesReady: false });
    fireEvent.click(mode('Several factors'));
    expect(screen.getByTestId('design-builder')).not.toHaveAttribute('data-samples');
  });

  it('locked without science module', () => {
    const { onDesign } = renderInput({ canUseDesign: false });
    fireEvent.click(mode('Several factors'));

    expect(screen.getByRole('heading', { name: 'Multi-factor designs' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask for access' })).toBeInTheDocument();
    // Never mounted: nothing is read, nothing is asked of the server.
    expect(screen.queryByTestId('design-builder')).not.toBeInTheDocument();
    expect(mockedPost).not.toHaveBeenCalled();
    expect(onDesign).not.toHaveBeenCalled();
  });

  // The profile that says whether the module is there may still be on its way: no lock to show yet.
  it('shows no lock, and mounts nothing, until the plan is known', () => {
    renderInput({ canUseDesign: false, designAccessLoaded: false });
    fireEvent.click(mode('Several factors'));

    expect(screen.queryByRole('heading', { name: 'Multi-factor designs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask for access' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('design-builder')).not.toBeInTheDocument();
    expect(screen.getByText('Checking your plan…')).toBeInTheDocument();
  });

  it('mounts the builder as soon as the plan is known and has the module', () => {
    const { rerender, onDesign, onDesignChecking, onModeChange, onBuilt, onUploaded } = renderInput({
      canUseDesign: false,
      designAccessLoaded: false,
    });
    fireEvent.click(mode('Several factors'));
    rerender(
      <ComparisonsInput
        projectId="p1"
        matrixDatasetId="m1"
        samplesDatasetId="s1"
        samplesReady
        contrastsDatasetId={null}
        contrastsDataset={undefined}
        canUseDesign
        designAccessLoaded
        onUploaded={onUploaded}
        onBuilt={onBuilt}
        onDesign={onDesign}
        onDesignChecking={onDesignChecking}
        onModeChange={onModeChange}
      />,
    );
    expect(screen.getByTestId('design-builder')).toBeInTheDocument();
    expect(screen.queryByText('Checking your plan…')).not.toBeInTheDocument();
  });

  it('hands the builder\'s checking flag to the page, and withdraws it when the mode goes', () => {
    const { onDesignChecking } = renderInput();
    fireEvent.click(mode('Several factors'));
    fireEvent.click(screen.getByRole('button', { name: 'emit checking' }));
    expect(onDesignChecking).toHaveBeenLastCalledWith(true);

    fireEvent.click(mode('Build'));
    expect(onDesignChecking).toHaveBeenLastCalledWith(false);
  });

  it('switches to Build when the builder says one factor needs no design', () => {
    const { onDesign, onModeChange } = renderInput();
    fireEvent.click(mode('Several factors'));
    fireEvent.click(screen.getByRole('button', { name: 'use build' }));

    expect(onModeChange).toHaveBeenLastCalledWith('builder');
    expect(onDesign).toHaveBeenLastCalledWith(null);
    expect(mode('Build')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('contrast builder')).toBeInTheDocument();
    expect(screen.queryByTestId('design-builder')).not.toBeInTheDocument();
  });

  it('does not lock the single-factor modes', () => {
    renderInput({ canUseDesign: false });
    expect(screen.getByText('contrast builder')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Multi-factor designs' })).not.toBeInTheDocument();
  });

  it('switching mode clears the other', () => {
    const { onDesign, onModeChange } = renderInput();

    fireEvent.click(mode('Several factors'));
    fireEvent.click(screen.getByRole('button', { name: 'emit design' }));
    expect(onDesign).toHaveBeenLastCalledWith({ version: 1, factors: [], contrasts: [] });

    // Back to Build: the design the builder reported is withdrawn, and the page is told.
    fireEvent.click(mode('Build'));
    expect(onDesign).toHaveBeenLastCalledWith(null);
    expect(onModeChange).toHaveBeenLastCalledWith('builder');
    expect(screen.getByText('contrast builder')).toBeInTheDocument();
    expect(screen.queryByTestId('design-builder')).not.toBeInTheDocument();

    // And to the upload card: nothing of a design is left to withdraw a second time.
    onDesign.mockClear();
    fireEvent.click(mode('Upload a file'));
    expect(onDesign).not.toHaveBeenCalled();
    expect(onModeChange).toHaveBeenLastCalledWith('upload');
  });

  it('withdraws the design when leaving Several factors for the upload card too', () => {
    const { onDesign } = renderInput();
    fireEvent.click(mode('Several factors'));
    fireEvent.click(mode('Upload a file'));
    expect(onDesign).toHaveBeenLastCalledWith(null);
  });

  it('says nothing when the active mode is clicked again', () => {
    const { onDesign, onModeChange } = renderInput();
    fireEvent.click(mode('Build'));
    expect(onModeChange).not.toHaveBeenCalled();
    expect(onDesign).not.toHaveBeenCalled();
  });

  // The mode stays reachable once comparisons exist: that is how a user reaches the design mode
  // after the default builder has produced a contrast file.
  it('keeps the modes available once a contrast file exists', () => {
    renderInput({ contrastsDatasetId: 'c1' });
    expect(mode('Several factors')).toBeInTheDocument();
  });
});
