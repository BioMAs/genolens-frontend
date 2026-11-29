/**
 * The pathway cross-filter, in its three tiers.
 *
 * This is what makes merging the screens *useful* rather than merely compact. Clicking an
 * enriched term does not navigate: the network re-seeds from its genes and the signature panel
 * pre-fills with them, both a scroll away on the same screen. Without the merge, that would
 * have to be a navigation, and the connection would be invisible.
 *
 * Tier 1 is that in-place focus. Tier 2 is the one explicit crossing — "show these in
 * Explore" — which the user asks for. Tier 3 is passive: a selection made in Explore becomes
 * legible in the enrichment table without anyone going anywhere.
 */
import { act, renderHook } from '@testing-library/react';
import React from 'react';
import {
  ComparisonSelectionProvider,
  useComparisonActions,
  useFocusedTerm,
  useSelection,
} from '@/contexts/ComparisonSelectionContext';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ComparisonSelectionProvider>{children}</ComparisonSelectionProvider>
);

const TERM = { id: 'GO:0006915', name: 'Apoptotic process', genes: ['TP53', 'MDM2', 'BAX'] };

const useBoth = () => ({
  term: useFocusedTerm(),
  selection: useSelection(),
  actions: useComparisonActions(),
});

describe('tier 1 — focusing a pathway', () => {
  it('records the term and its genes, which is what the siblings react to', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm(TERM));

    expect(result.current.term).toEqual(TERM);
  });

  // The point of tier 1: focusing does not select. The network and the signature read the
  // term; Explore's selection is untouched until the user asks for it.
  it('leaves the gene selection alone', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.selectGenes(['BRCA1'], 'volcano'));
    act(() => result.current.actions.focusTerm(TERM));

    expect(result.current.selection.genes).toEqual(['BRCA1']);
  });

  it('replaces one focus with the next', () => {
    const { result } = renderHook(useBoth, { wrapper });
    const other = { id: 'GO:0007049', name: 'Cell cycle', genes: ['CCNB1'] };

    act(() => result.current.actions.focusTerm(TERM));
    act(() => result.current.actions.focusTerm(other));

    expect(result.current.term).toEqual(other);
  });

  it('clears on null', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm(TERM));
    act(() => result.current.actions.focusTerm(null));

    expect(result.current.term).toBeNull();
  });

  // R40 : la voie porte le padj de la ligne d'où elle vient. Deux lignes du même identifiant (tous
  // les DEG, hausse seule) n'ont ni le même padj ni les mêmes gènes : la seconde remplace la
  // première, sinon la fiche garderait les chiffres de l'ancienne ligne.
  it('replaces the term when the same id comes back with another adjusted p or other genes', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm({ ...TERM, padj: 0.001 }));
    act(() => result.current.actions.focusTerm({ ...TERM, padj: 0.03 }));
    expect(result.current.term?.padj).toBe(0.03);

    act(() => result.current.actions.focusTerm({ ...TERM, padj: 0.03, genes: ['A'] }));
    expect(result.current.term?.genes).toEqual(['A']);
  });

  it('tells two terms without an identifier apart by their name', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm({ ...TERM, id: '', name: 'One' }));
    act(() => result.current.actions.focusTerm({ ...TERM, id: '', name: 'Two' }));
    expect(result.current.term?.name).toBe('Two');
  });

  it('preserves identity when the same term is focused again', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm(TERM));
    const before = result.current.term;

    act(() => result.current.actions.focusTerm({ ...TERM }));
    expect(result.current.term).toBe(before);
  });
});

describe('tier 2 — crossing to Explore', () => {
  it('turns the pathway into a labelled selection and drops the focus', () => {
    const { result } = renderHook(useBoth, { wrapper });

    act(() => result.current.actions.focusTerm(TERM));
    // What ComparisonDetail's handler does
    act(() => {
      result.current.actions.selectGenes(TERM.genes, 'pathway', TERM.name);
      result.current.actions.focusTerm(null);
    });

    expect(result.current.selection).toMatchObject({
      genes: TERM.genes,
      source: 'pathway',
      label: TERM.name,
      // A set is its own subject; no gene is arbitrarily promoted.
      focusedGene: null,
    });
    expect(result.current.term).toBeNull();
  });
});
