/**
 * La dernière lecture : ce que la lecture écrit et ce que l'accueil relit.
 *
 * Le stockage est une frontière : l'entrée peut venir d'une ancienne version (sans réponses), d'une
 * main qui l'a éditée, ou ne pas se lire du tout. Rien de tout cela ne doit faire tomber l'accueil.
 */
import {
  LAST_READING_KEY,
  finalAnswers,
  parseLastReading,
  readLastReading,
  writeLastReading,
} from '@/components/reading/lastReading';
import { COUNTS_LOAD_FAILED, type Answer, type AnswerKey } from '@/components/reading/answers';

const answers = (overrides: Partial<Record<AnswerKey, Answer>> = {}): Record<AnswerKey, Answer> => ({
  counts: { text: '12 up and 3 down, of 20,000 genes tested', by: 'data' },
  genes: { text: 'IL6 rises most', by: 'data' },
  processes: { text: 'No enrichment file for this comparison', by: 'data' },
  meaning: { text: 'The barrier is reinforced.', by: 'model' },
  applications: { text: 'No skin claim supported', by: 'data' },
  ...overrides,
});

describe('finalAnswers', () => {
  it('keeps the texts of answers 1 and 4 once they are final, and only those', () => {
    expect(finalAnswers(answers())).toEqual({
      counts: '12 up and 3 down, of 20,000 genes tested',
      meaning: 'The barrier is reinforced.',
    });
  });

  it('leaves out an answer that is still pending', () => {
    const pending = answers({
      counts: { text: 'Counting genes…', by: 'pending' },
      meaning: { text: 'Loading the reading…', by: 'pending' },
    });
    expect(finalAnswers(pending)).toBeUndefined();
  });

  it('leaves out the placeholder that says the counts could not be loaded', () => {
    const failed = answers({ counts: { text: COUNTS_LOAD_FAILED, by: 'data' } });
    expect(finalAnswers(failed)).toEqual({ meaning: 'The barrier is reinforced.' });
  });

  it('leaves out a meaning the model did not write (not in the plan, not written yet)', () => {
    expect(
      finalAnswers(answers({ meaning: { text: 'The AI reading is not in your plan', by: 'data' } }))
    ).toEqual({ counts: '12 up and 3 down, of 20,000 genes tested' });
    expect(
      finalAnswers(answers({ meaning: { text: 'Not written yet: open question 4 to write it', by: 'pending' } }))
    ).toEqual({ counts: '12 up and 3 down, of 20,000 genes tested' });
  });
});

describe('parseLastReading', () => {
  const full = {
    projectId: 'p1',
    comparisonName: 'KO_vs_WT',
    analysisId: 'a1',
    studyName: 'Skin Study',
    answers: { counts: '12 up and 3 down', meaning: 'The barrier is reinforced.' },
    at: '2026-11-24T10:00:00.000Z',
  };

  it('reads a complete entry as it was written', () => {
    expect(parseLastReading(JSON.stringify(full))).toEqual(full);
  });

  it('reads an older entry that only names the comparison', () => {
    const old = { projectId: 'p1', comparisonName: 'KO_vs_WT', at: '2026-11-24T10:00:00.000Z' };
    expect(parseLastReading(JSON.stringify(old))).toEqual(old);
  });

  it.each([
    ['nothing stored', null],
    ['an empty string', ''],
    ['text that is not JSON', '{not json'],
    ['JSON that is not an object', '"KO_vs_WT"'],
    ['null', 'null'],
    ['an array', '[1,2]'],
    ['an entry with no project', JSON.stringify({ comparisonName: 'KO_vs_WT' })],
    ['an entry with no comparison', JSON.stringify({ projectId: 'p1' })],
    ['a project that is not a string', JSON.stringify({ projectId: 7, comparisonName: 'KO_vs_WT' })],
    ['an empty comparison name', JSON.stringify({ projectId: 'p1', comparisonName: '' })],
  ])('gives no entry for %s', (_label, raw) => {
    expect(parseLastReading(raw)).toBeNull();
  });

  it('drops the optional fields of the wrong type and keeps the names', () => {
    const entry = parseLastReading(
      JSON.stringify({
        projectId: 'p1',
        comparisonName: 'KO_vs_WT',
        analysisId: 12,
        studyName: { name: 'x' },
        answers: { counts: 4, meaning: ['a'] },
        at: 'yesterday-ish',
      })
    );
    expect(entry).toEqual({ projectId: 'p1', comparisonName: 'KO_vs_WT' });
  });

  it('keeps a text answer next to one of the wrong type', () => {
    const entry = parseLastReading(
      JSON.stringify({ projectId: 'p1', comparisonName: 'KO_vs_WT', answers: { counts: 4, meaning: 'Text.' } })
    );
    expect(entry).toEqual({ projectId: 'p1', comparisonName: 'KO_vs_WT', answers: { meaning: 'Text.' } });
  });
});

describe('readLastReading and writeLastReading', () => {
  beforeEach(() => window.localStorage.clear());

  it('writes under the stored key and reads it back', () => {
    const entry = {
      projectId: 'p1',
      comparisonName: 'KO_vs_WT',
      studyName: 'Skin Study',
      answers: { counts: '12 up and 3 down' },
      at: '2026-11-24T10:00:00.000Z',
    };
    writeLastReading(entry);
    expect(LAST_READING_KEY).toBe('gl-last-reading');
    expect(JSON.parse(window.localStorage.getItem(LAST_READING_KEY) ?? 'null')).toEqual(entry);
    expect(readLastReading()).toEqual(entry);
  });

  it('gives no entry when nothing was written', () => {
    expect(readLastReading()).toBeNull();
  });

  it('gives no entry, and does not throw, when the storage cannot be read', () => {
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      expect(readLastReading()).toBeNull();
    } finally {
      getItem.mockRestore();
    }
  });

  it('does not throw when the storage cannot be written', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    try {
      expect(() =>
        writeLastReading({ projectId: 'p1', comparisonName: 'KO_vs_WT', at: '2026-11-24T10:00:00.000Z' })
      ).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
  });
});
