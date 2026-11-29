/**
 * La carte de reprise : relit `gl-last-reading`, sans rien demander au serveur.
 *
 * L'entrée est une frontière : une ancienne version n'a pas de réponses, une main peut l'avoir
 * abîmée, et le stockage peut refuser la lecture. Dans tous ces cas la carte se tait ou se réduit
 * aux noms ; elle ne lève jamais.
 */
import { render, screen, within } from '@testing-library/react';
import ResumeCard from '@/components/home/ResumeCard';
import { LAST_READING_KEY } from '@/components/reading/lastReading';
import api from '@/utils/api';

jest.mock('@/utils/api');

const store = (value: unknown) =>
  window.localStorage.setItem(LAST_READING_KEY, typeof value === 'string' ? value : JSON.stringify(value));

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
});

describe('ResumeCard', () => {
  it('shows nothing without a last reading', () => {
    const { container } = render(<ResumeCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it('links to the reading, names the comparison and its study, and shows the stored answers', () => {
    store({
      projectId: 'p1',
      comparisonName: 'KO_vs_WT',
      studyName: 'Skin Study',
      answers: { counts: '12 up and 3 down, of 20,000 genes tested', meaning: 'The barrier is reinforced.' },
      at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    });
    render(<ResumeCard />);

    const card = screen.getByRole('link', { name: /KO vs WT/ });
    expect(card).toHaveAttribute('href', '/projects/p1/comparisons/KO_vs_WT');
    expect(within(card).getByRole('heading', { name: 'KO vs WT' })).toBeInTheDocument();
    expect(within(card).getByText(/Skin Study/)).toBeInTheDocument();
    expect(within(card).getByText('2h ago')).toBeInTheDocument();
    expect(within(card).getByText('12 up and 3 down, of 20,000 genes tested')).toBeInTheDocument();
    expect(within(card).getByText('The barrier is reinforced.')).toBeInTheDocument();
  });

  it('goes through the analysis when the reading was opened in one', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT', analysisId: 'a 1' });
    render(<ResumeCard />);
    expect(screen.getByRole('link', { name: /KO vs WT/ })).toHaveAttribute(
      'href',
      '/projects/p1/analyses/a%201/comparisons/KO_vs_WT'
    );
  });

  it('encodes a comparison name that would cut the path', () => {
    store({ projectId: 'p1', comparisonName: 'KO/WT #2' });
    render(<ResumeCard />);
    expect(screen.getByRole('link', { name: /KO\/WT #2/ })).toHaveAttribute(
      'href',
      '/projects/p1/comparisons/KO%2FWT%20%232'
    );
  });

  it('shows the names only when the entry carries no answers', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT', studyName: 'Skin Study' });
    render(<ResumeCard />);
    const card = screen.getByRole('link', { name: /KO vs WT/ });
    expect(within(card).getByText(/Skin Study/)).toBeInTheDocument();
    // Ni phrase vide, ni chiffres inventés.
    expect(card.querySelectorAll('p')).toHaveLength(1);
  });

  it('shows one answer when only one was final', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT', answers: { counts: '12 up and 3 down' } });
    render(<ResumeCard />);
    expect(screen.getByText('12 up and 3 down')).toBeInTheDocument();
    expect(screen.queryByText(/not written/i)).not.toBeInTheDocument();
  });

  it('shows the names without a study when the entry has none (an older reading)', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT', at: '2026-11-24T10:00:00.000Z' });
    render(<ResumeCard />);
    expect(screen.getByRole('link', { name: /KO vs WT/ })).toBeInTheDocument();
  });

  it.each([
    ['text that is not JSON', '{not json'],
    ['JSON that is not an object', '"KO_vs_WT"'],
    ['an entry with no comparison', { projectId: 'p1' }],
    ['an entry with no project', { comparisonName: 'KO_vs_WT' }],
    ['an array', [1, 2, 3]],
    ['null', 'null'],
  ])('shows no card, and does not throw, for %s', (_label, value) => {
    store(value);
    const { container } = render(<ResumeCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows no card, and does not throw, when the storage cannot be read', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT' });
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      const { container } = render(<ResumeCard />);
      expect(container).toBeEmptyDOMElement();
    } finally {
      getItem.mockRestore();
    }
  });

  it('shows nothing for a study the list does not hold, and the card when it does or cannot tell', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT' });
    const { container, rerender } = render(<ResumeCard studyIds={new Set(['p2'])} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ResumeCard studyIds={new Set(['p1', 'p2'])} />);
    expect(screen.getByRole('link', { name: /KO vs WT/ })).toBeInTheDocument();

    rerender(<ResumeCard studyIds={null} />);
    expect(screen.getByRole('link', { name: /KO vs WT/ })).toBeInTheDocument();
  });

  it('makes no request', () => {
    store({ projectId: 'p1', comparisonName: 'KO_vs_WT', answers: { counts: '12 up and 3 down' } });
    render(<ResumeCard />);
    expect(api.get).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });
});
