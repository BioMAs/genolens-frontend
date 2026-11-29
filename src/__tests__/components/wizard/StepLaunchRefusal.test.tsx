/**
 * Un refus de lancement se lit dans l'assistant aussi, quelle que soit la forme de son `detail` :
 * une chaîne, un objet portant `message` (le 403 `license_expired`), une liste de `msg` (un 422 de
 * FastAPI). Rendre l'objet ou la liste tel quel faisait tomber l'écran (« Objects are not valid as
 * a React child »).
 */
import { fireEvent, render, screen } from '@testing-library/react';

import StepLaunch from '@/components/wizard/steps/StepLaunch';
import { DEFAULT_DESEQ2_PARAMS } from '@/components/wizard/steps/StepAnalysisSettings';

jest.mock('@/utils/api', () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock('@/hooks/useAnalyses', () => ({
  useCreateAnalysis: jest.fn(),
  useAnalysis: jest.fn(() => ({ data: undefined })),
}));
jest.mock('@/hooks/useProjectData', () => ({
  useProjectDatasets: jest.fn(() => ({ data: [] })),
}));
jest.mock('@/components/analyses/AnalysisQuotaNotice', () => ({
  __esModule: true,
  default: () => null,
  useAnalysisQuotaBlocked: () => false,
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const { useCreateAnalysis } = require('@/hooks/useAnalyses');
/* eslint-enable @typescript-eslint/no-require-imports */

beforeEach(() => jest.clearAllMocks());

describe('StepLaunch — launch refusals of any shape (R99)', () => {
  it.each([
    ['a string detail', { response: { data: { detail: 'No analysis left this month.' } } }, 'No analysis left this month.'],
    [
      'a 403 whose detail is an object',
      {
        response: {
          status: 403,
          data: { detail: { error: 'license_expired', expires_at: null, message: 'Your license has expired.' } },
        },
      },
      'Your license has expired.',
    ],
    [
      'a 422 whose detail is a list',
      {
        response: {
          status: 422,
          data: { detail: [{ msg: 'Field required' }, { msg: 'Input should be a valid dictionary' }] },
        },
      },
      'Field required; Input should be a valid dictionary',
    ],
    ['no response at all', new Error('Network Error'), 'Failed to launch analysis. Please try again.'],
  ])('shows %s as text, without crashing', async (_label, refusal, text) => {
    useCreateAnalysis.mockReturnValue({
      mutateAsync: jest.fn().mockRejectedValue(refusal),
      isPending: false,
    });
    render(
      <StepLaunch
        projectId="p1"
        analysisName="KO vs WT"
        dataType="transcriptomics"
        matrixDatasetId="matrix-ds"
        samplesDatasetId="samples-ds"
        contrastsDatasetId="contrast-ds"
        conditionColumn="condition"
        deseq2Params={DEFAULT_DESEQ2_PARAMS}
        analysisId={null}
        onLaunched={jest.fn()}
        onComplete={jest.fn()}
        onBack={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /launch analysis/i }));

    expect(await screen.findByText('Launch failed')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
