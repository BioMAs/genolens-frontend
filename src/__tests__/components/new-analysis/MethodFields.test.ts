import { speciesFromOrganism } from '@/components/new-analysis/MethodFields';

/**
 * L'espèce d'une série GEO, ramenée aux valeurs proposées (nom scientifique ou nom courant, sans
 * tenir compte de la casse). Un organisme qui ne correspond à aucune ne change rien : `null`.
 */
describe('speciesFromOrganism', () => {
  it.each([
    ['Homo sapiens', 'human'],
    ['Mus musculus', 'mouse'],
    ['mouse', 'mouse'],
    ['Rattus norvegicus', 'rat'],
    ['Danio rerio', 'zebrafish'],
    ['Sus scrofa', 'pig'],
    ['MUS MUSCULUS', 'mouse'],
  ])('%s -> %s', (organism, species) => {
    expect(speciesFromOrganism(organism)).toBe(species);
  });

  it.each(['Drosophila melanogaster', 'Homo sapiens; Mus musculus', '', undefined])(
    '%j -> null',
    (organism) => {
      expect(speciesFromOrganism(organism)).toBeNull();
    }
  );
});
