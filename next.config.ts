import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * Headers on every response.
 *
 * - No page may be framed by another site (clickjacking: a sign-in form or a
 *   "revoke this device" button under a decoy page). `frame-ancestors` is the
 *   standard; `X-Frame-Options` covers the browsers that ignore it. The full
 *   policy, with its script nonce, is set per request by the middleware
 *   (`src/utils/csp.ts`); this one covers what the middleware skips.
 * - HTTPS only, for two years, subdomains included.
 * - No MIME sniffing: a file is run or rendered only as its declared type.
 * - Other sites see the origin in `Referer`, never the path (project and
 *   contrast names).
 */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  output: "standalone",

  async headers() {
    // `/:path*` also matches `/`. Headers set by the middleware (the page's
    // full CSP, the e-mailed link pages' Referrer-Policy and Cache-Control)
    // take precedence.
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },

  // `turbopack` silences the Next.js 16 error that fires when a webpack
  // plugin (injected by withSentryConfig) is present without a matching
  // turbopack config. Production builds are forced to webpack via the
  // `--webpack` flag in the `build` npm script.
  // resolveAlias mirrors the webpack alias below so react-plotly.js can
  // resolve plotly.js/dist/plotly in Turbopack dev mode.
  turbopack: {
    resolveAlias: {
      "plotly.js/dist/plotly": "plotly.js-dist-min",
    },
  },

  webpack(config) {
    // react-plotly.js@2 does `require("plotly.js/dist/plotly")` at runtime but
    // the project installs plotly.js-dist-min (a lighter standalone bundle)
    // instead of the full plotly.js package. Alias the missing path so webpack
    // can resolve it without needing a second Plotly install.
    config.resolve.alias = {
      ...config.resolve.alias,
      "plotly.js/dist/plotly": require.resolve("plotly.js-dist-min"),
    };
    return config;
  },
};

export default withSentryConfig(nextConfig, {
  // Sentry webpack plugin options
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // Suppress source map upload warnings in CI if token not set
  silent: !process.env.CI,
  // Disable source map upload if no auth token (local dev / CI without token)
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  // Client source maps are hidden (no `sourceMappingURL`) and deleted after
  // upload by default since Sentry 9, which removed `hideSourceMaps`.
  webpack: {
    treeshake: { removeDebugLogging: true },
  },
});
