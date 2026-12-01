import { apiBaseUrl } from '@/utils/auth/client';
import { THEME_BOOT_SCRIPT } from '@/utils/themeBootScript';

/**
 * The Content-Security-Policy of every page, built per request by the
 * middleware.
 *
 * Scripts. Next's own inline scripts (the RSC payload) differ on every page,
 * so no list of hashes can cover them: a nonce drawn for each request does.
 * Next stamps it on its scripts when it finds it in the request's CSP header,
 * and `'strict-dynamic'` extends that trust to the chunks they load. The
 * root layout's theme script is static, so its hash is enough. `'unsafe-eval'`
 * stays because Plotly's WebGL traces (the volcano is `scattergl`) compile
 * their shaders with `Function`; `'self'` is only read by browsers too old
 * for `'strict-dynamic'`.
 *
 * Connections go to this origin, the API, the admin app and Sentry, which
 * also receives the violation reports when a DSN is configured.
 */
export const CSP_HEADER = 'Content-Security-Policy';

/** 128 random bits, base64. One per request, never reused. */
export function createNonce(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)));
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toBase64(new Uint8Array(digest));
}

/** The origin of an http(s) URL; `null` for anything else, a misconfigured value included. */
function webOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Where the browser SDK sends its events, and Sentry's endpoint for CSP
 * reports, authenticated by the DSN's public key like the events themselves.
 * A DSN reads `https://<public key>@<host>[/<path>]/<project id>`.
 */
function sentryEndpoints(dsn: string | undefined): { origin: string; reportUri: string } | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const segments = url.pathname.split('/').filter(Boolean);
    const projectId = segments.pop();
    if (url.protocol !== 'https:' || !url.username || !projectId) return null;
    const prefix = segments.map((s) => `/${s}`).join('');
    return {
      origin: url.origin,
      reportUri: `${url.origin}${prefix}/api/${projectId}/security/?sentry_key=${url.username}`,
    };
  } catch {
    return null;
  }
}

export interface PolicyInputs {
  nonce: string;
  /** SHA-256 of the theme script, base64. */
  themeScriptHash: string;
  apiUrl?: string;
  adminUrl?: string;
  sentryDsn?: string;
}

export function buildContentSecurityPolicy({
  nonce,
  themeScriptHash,
  apiUrl,
  adminUrl,
  sentryDsn,
}: PolicyInputs): string {
  const sentry = sentryEndpoints(sentryDsn);
  const sources = (...list: Array<string | null | undefined>) =>
    [...new Set(list.filter(Boolean))].join(' ');

  const directives: Array<[string, string]> = [
    ['default-src', "'self'"],
    [
      'script-src',
      sources(
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        `'sha256-${themeScriptHash}'`,
        "'unsafe-eval'",
      ),
    ],
    // Plotly and the charts write `<style>` elements and style attributes.
    ['style-src', "'self' 'unsafe-inline'"],
    // Chart exports, QR codes and logo previews are data: and blob: URLs.
    ['img-src', "'self' data: blob:"],
    ['font-src', "'self' data:"],
    ['connect-src', sources("'self'", webOrigin(apiUrl), webOrigin(adminUrl), sentry?.origin)],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  if (sentry) directives.push(['report-uri', sentry.reportUri]);

  return directives.map(([name, value]) => `${name} ${value}`).join('; ');
}

// The script does not change while the server runs: it is hashed once.
let themeScriptHash: Promise<string> | undefined;

/** The policy for one response, from this deployment's configuration. */
export async function contentSecurityPolicy(nonce: string): Promise<string> {
  themeScriptHash ??= sha256Base64(THEME_BOOT_SCRIPT);
  return buildContentSecurityPolicy({
    nonce,
    themeScriptHash: await themeScriptHash,
    apiUrl: apiBaseUrl(),
    adminUrl: process.env.NEXT_PUBLIC_ADMIN_APP_URL,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });
}
