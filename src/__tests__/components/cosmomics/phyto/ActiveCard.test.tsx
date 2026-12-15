/**
 * The card of a close active: a click on a listed reference asks the API for its card (structure,
 * known effects, targets, plants) and shows it in a dialog.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/utils/api';
import ClosestActives from '@/components/cosmomics/phyto/ClosestActives';
import {
  NOT_IN_GRAPH_TEXT,
  NO_CLAIMS_TEXT,
  NO_SUPPORTED_CLAIM_TEXT,
  ingredientText,
  isDoi,
  rankText,
} from '@/components/cosmomics/phyto/ActiveCard';
import type { PhytoActiveCard, PhytoPayload } from '@/types/phyto';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

const get = api.get as jest.Mock;
const RESULT = '/datasets/d/comparisons/c/phyto-addon/results/r1';

const rank = (reference: string, cls: string, score: number) => ({
  reference,
  class: cls,
  source: 'LINCS',
  species: 'human',
  score,
  q: 1e-12,
  n_genes_driving: 30,
  omicskin_active: true,
});

const positioning = {
  n_references: 100,
  top_natural_actives_mimic: [rank('QUERCETIN', 'OmicSkin natural active', 0.3)],
  top_natural_actives_reverse: [],
  top_mimics: [rank('Lipopolysaccharide', 'Biological stimulus', 0.4)],
  top_reversers: [],
  review_flag: null,
} as unknown as PhytoPayload['section_positioning'];

const CARD: PhytoActiveCard = {
  reference: { ...rank('QUERCETIN', 'OmicSkin natural active', 0.3), genes: ['HMOX1', 'NQO1'], n_genes: 2 },
  compound: {
    name: 'QUERCETIN',
    pubchem_cid: 5280343,
    chembl_ids: ['CHEMBL50'],
    inchikey: 'REFJWTPEDVJJIY-UHFFFAOYSA-N',
    chemical_class: 'Flavonols',
    chemical_superclass: 'Flavonoids',
    occurrence_flag: null,
    skin_categories: ['Antioxidant'],
    activities: [{ category: 'Anti-inflammatory', activities: ['COX-2-Inhibitor'] }],
    targets: [{ gene: 'CYP1B1', pchembl: 7.64, n_publications: 5 }],
    plants: [{ plant: 'Mangifera indica', family: 'Anacardiaceae', traditional_skin_uses: 'Burn', sources: 'LOTUS', doi: ['10.1/x'] }],
    n_plants: 1934,
    cosing: [],
    structure_url: '/datasets/d/comparisons/c/phyto-addon/structures/5280343.png',
  },
  claims: [
    { claim: 'Barrier-support', score: 0.045, rank: 0.96, ingredient_score: 0.039, ingredient_rank: 0.95, supports: true },
    { claim: 'Anti-redness', score: -0.03, rank: 0.04, ingredient_score: 0.02, ingredient_rank: 0.6, supports: false },
  ],
};

beforeEach(() => get.mockReset());

function renderList(resultUrl?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ClosestActives positioning={positioning} label="Active_vs_Control" resultUrl={resultUrl} />
    </QueryClientProvider>,
  );
}

it('opens the card of an active: structure, known effects, targets and plants', async () => {
  get.mockImplementation((url: string) => {
    if (url === `${RESULT}/actives`) return Promise.resolve({ data: CARD });
    if (url === CARD.compound!.structure_url) return Promise.resolve({ data: new Blob(['png'], { type: 'image/png' }) });
    return Promise.reject(new Error(url));
  });
  renderList(RESULT);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Quercetin' }));
  const dialog = await screen.findByRole('dialog', { name: 'Quercetin' });
  await within(dialog).findByText('Known effects');
  expect(get).toHaveBeenCalledWith(`${RESULT}/actives`, { params: { reference: 'QUERCETIN' } });
  expect(within(dialog).getByText('COX-2-Inhibitor')).toBeInTheDocument();
  expect(within(dialog).getByText('CYP1B1')).toBeInTheDocument();
  expect(within(dialog).getByText('Mangifera indica')).toBeInTheDocument();
  expect(within(dialog).getByText(/And 1,933 other plants/)).toBeInTheDocument();
  expect(within(dialog).getByText('HMOX1 NQO1')).toBeInTheDocument();
  const supports = within(dialog).getByRole('list', { name: 'Supports' });
  expect(within(supports).getByText('Barrier-support')).toBeInTheDocument();
  expect(within(supports).getByText(/Top 4% of references · your ingredient supports it too/)).toBeInTheDocument();
  const against = within(dialog).getByRole('list', { name: 'Works against' });
  expect(within(against).getByText('Anti-redness')).toBeInTheDocument();
  expect(within(against).getByText(/Bottom 4% of references · your ingredient does the opposite/)).toBeInTheDocument();
  expect(within(supports).queryByText('Anti-redness')).toBeNull();
  await waitFor(() => expect(within(dialog).getByAltText('2D structure of QUERCETIN')).toHaveAttribute('src', expect.stringMatching(/^data:image\/png;base64,/)));
});

it('says when a reference is not a compound of the referential', async () => {
  get.mockResolvedValue({ data: { ...CARD, compound: null } });
  renderList(RESULT);
  await userEvent.setup().click(screen.getByRole('button', { name: /Lipopolysaccharide/ }));
  expect(await screen.findByText(NOT_IN_GRAPH_TEXT)).toBeInTheDocument();
});

it('lists without cards when no result is given', () => {
  renderList(undefined);
  expect(screen.queryByRole('button', { name: 'Quercetin' })).not.toBeInTheDocument();
  expect(screen.getByText('Quercetin')).toBeInTheDocument();
});

it('links DOIs only, not book references', () => {
  expect(isDoi('10.1021/JF00024A011')).toBe(true);
  expect(isDoi('Duke, 1992 *')).toBe(false);
  expect(isDoi('Pizzorno, J.E. and Murray, M.T. 1985.')).toBe(false);
});

it('says when the claims of a reference were not computed', async () => {
  get.mockResolvedValue({ data: { ...CARD, claims: [] } });
  renderList(RESULT);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Quercetin' }));
  expect(await screen.findByText(NO_CLAIMS_TEXT)).toBeInTheDocument();
});

it('puts a claim score in words against the reference signatures', () => {
  expect(rankText(0.995)).toBe('Top 1% of references');
  expect(rankText(0.93)).toBe('Top 7% of references');
  expect(rankText(0.5)).toBe('Mid-range among references');
  expect(rankText(0.02)).toBe('Bottom 2% of references');
  expect(rankText(null)).toBeNull();
});

it('compares the claim with the tested ingredient', () => {
  const base = { claim: 'Firming', score: 0.04, rank: 0.9, ingredient_rank: null };
  expect(ingredientText({ ...base, ingredient_score: 0.02, supports: true })).toMatch(/supports it too/);
  expect(ingredientText({ ...base, ingredient_score: -0.02, supports: true })).toMatch(/does the opposite/);
  expect(ingredientText({ ...base, ingredient_score: null, supports: true })).toBeNull();
});

it('says when a side of the claims is empty', async () => {
  get.mockResolvedValue({ data: { ...CARD, claims: [CARD.claims[1]] } });
  renderList(RESULT);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Quercetin' }));
  expect(await screen.findByText(NO_SUPPORTED_CLAIM_TEXT)).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Works against' })).toBeInTheDocument();
});
