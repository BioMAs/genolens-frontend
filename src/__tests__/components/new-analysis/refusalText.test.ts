import { refusalText } from '@/components/new-analysis/refusalText';

/**
 * Le texte d'un refus de l'API, quelle que soit la forme de `response.data.detail` : une chaîne,
 * une liste d'erreurs de validation (`msg`), un objet portant `message`, ou rien d'exploitable
 * (la phrase de repli).
 */
const refusal = (detail: unknown) => ({ response: { data: { detail } } });

describe('refusalText', () => {
  it('keeps a string detail', () => {
    expect(refusalText(refusal('No analysis left this month.'), 'Fallback.')).toBe(
      'No analysis left this month.'
    );
  });

  it('joins the msg of a list of validation errors', () => {
    expect(refusalText(refusal([{ msg: 'Field required' }, { msg: 'Too long' }]), 'Fallback.')).toBe(
      'Field required; Too long'
    );
  });

  it('reads the message of an object detail', () => {
    expect(
      refusalText(refusal({ error: 'license_expired', message: 'Your license has expired.' }), 'Fallback.')
    ).toBe('Your license has expired.');
  });

  it.each([
    ['no response', new Error('Network Error')],
    ['an empty string', refusal('')],
    ['an object without message', refusal({ error: 'license_expired' })],
    ['a list without msg', refusal([{ loc: ['body'] }])],
    ['a number', refusal(42)],
    ['nothing', undefined],
  ])('falls back on %s', (_label, err) => {
    expect(refusalText(err, 'Fallback.')).toBe('Fallback.');
  });
});
