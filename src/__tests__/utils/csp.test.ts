/** @jest-environment node */
/**
 * The page's Content-Security-Policy. Scripts run only with this request's
 * nonce (Next's own and the chunks they load) or, for the root layout's theme
 * script, by its hash; connections go to the app, the API, the admin app and
 * Sentry, nowhere else.
 */
import { createHash } from 'node:crypto';

import { buildContentSecurityPolicy, contentSecurityPolicy, createNonce } from '@/utils/csp';
import { THEME_BOOT_SCRIPT } from '@/utils/themeBootScript';

/** The policy as `{ directive: [sources] }`. */
function parse(policy: string): Record<string, string[]> {
  return Object.fromEntries(
    policy.split(';').map((d) => {
      const [name, ...sources] = d.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

const BASE = { nonce: 'bm9uY2U=', themeScriptHash: 'aGFzaA==' };

describe('buildContentSecurityPolicy', () => {
  it('lets scripts run by nonce, strict-dynamic and the theme hash only', () => {
    const csp = parse(buildContentSecurityPolicy(BASE));

    expect(csp['script-src']).toEqual([
      "'self'",
      "'nonce-bm9uY2U='",
      "'strict-dynamic'",
      "'sha256-aGFzaA=='",
      "'unsafe-eval'",
    ]);
    expect(csp['script-src']).not.toContain("'unsafe-inline'");
  });

  it('forbids framing, plugins and a foreign base URL', () => {
    const csp = parse(buildContentSecurityPolicy(BASE));

    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
    expect(csp['default-src']).toEqual(["'self'"]);
  });

  it('connects to the API, the admin app and Sentry by origin', () => {
    const csp = parse(
      buildContentSecurityPolicy({
        ...BASE,
        apiUrl: 'https://api.example.test/api/v1',
        adminUrl: 'https://admin.example.test/users',
        sentryDsn: 'https://pubkey@o1.ingest.example.test/42',
      }),
    );

    expect(csp['connect-src']).toEqual([
      "'self'",
      'https://api.example.test',
      'https://admin.example.test',
      'https://o1.ingest.example.test',
    ]);
  });

  it('ignores an admin URL that is not http(s)', () => {
    const csp = parse(buildContentSecurityPolicy({ ...BASE, adminUrl: 'javascript:alert(1)' }));

    expect(csp['connect-src']).toEqual(["'self'"]);
  });

  it('lists an origin once when the API and the admin app share it', () => {
    const csp = parse(
      buildContentSecurityPolicy({
        ...BASE,
        apiUrl: 'https://example.test/api/v1',
        adminUrl: 'https://example.test/admin',
      }),
    );

    expect(csp['connect-src']).toEqual(["'self'", 'https://example.test']);
  });

  it("reports violations to Sentry's security endpoint", () => {
    const csp = parse(
      buildContentSecurityPolicy({ ...BASE, sentryDsn: 'https://pubkey@o1.ingest.example.test/42' }),
    );

    expect(csp['report-uri']).toEqual([
      'https://o1.ingest.example.test/api/42/security/?sentry_key=pubkey',
    ]);
  });

  it('keeps the path of a self-hosted Sentry', () => {
    const csp = parse(
      buildContentSecurityPolicy({ ...BASE, sentryDsn: 'https://pubkey@sentry.example.test/s/7' }),
    );

    expect(csp['report-uri']).toEqual([
      'https://sentry.example.test/s/api/7/security/?sentry_key=pubkey',
    ]);
  });

  it.each([undefined, '', 'not a url', 'https://o1.ingest.example.test/42', 'http://k@h/1'])(
    'reports nowhere without a usable DSN (%p)',
    (sentryDsn) => {
      const csp = parse(buildContentSecurityPolicy({ ...BASE, sentryDsn }));

      expect(csp['report-uri']).toBeUndefined();
      expect(csp['connect-src']).toEqual(["'self'"]);
    },
  );
});

describe('contentSecurityPolicy', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.NEXT_PUBLIC_ADMIN_APP_URL;
  });

  it('allows the theme script the layout renders, by its exact hash', async () => {
    const expected = createHash('sha256').update(THEME_BOOT_SCRIPT).digest('base64');

    const csp = parse(await contentSecurityPolicy('n'));

    expect(csp['script-src']).toContain(`'sha256-${expected}'`);
  });

  it("takes the API and the admin app from the deployment's configuration", async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.test/api/v1/';
    process.env.NEXT_PUBLIC_ADMIN_APP_URL = 'https://admin.example.test';

    const csp = parse(await contentSecurityPolicy('n'));

    expect(csp['connect-src']).toEqual(
      expect.arrayContaining(['https://api.example.test', 'https://admin.example.test']),
    );
    expect(csp['script-src']).toContain("'nonce-n'");
  });
});

describe('createNonce', () => {
  it('draws 128 random bits, base64, different every time', () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));

    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(Buffer.from(nonce, 'base64')).toHaveLength(16);
  });
});
