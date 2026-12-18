# CI/CD and releases

## Branch flow

- Pull requests to `prepro` and `main` run lint, build and frontend tests.
- A push to `prepro` deploys the frontend automatically to the existing Docker preproduction at `https://preprod.scilicium.com`.
- Production is promoted manually from GitHub Actions by running **Frontend CI** on `main`. The `production` environment must require reviewer approval before its job starts.

Vercel Git deployments are disabled in `vercel.json`; production deployments go through the approved GitHub Actions job so a push to `main` cannot bypass the approval gate.

## GitHub configuration

Create the `preproduction` environment and configure the existing `Production` environment in this repository's Settings → Environments.

For `preproduction`, add the `PREPROD_DEPLOY_SSH_KEY` secret. It must allow the `tdarde` account to deploy to `51.91.131.98`.

For `Production`, add the Vercel token as a secret and these project identifiers as environment variables:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID` for `genolens-frontend`
- `VERCEL_ADMIN_PROJECT_ID` for `genolens-admin`

Require at least one reviewer for the `Production` environment. Do not configure production secrets as repository-wide secrets if they can instead be limited to this environment.

## Vercel and preproduction variables

The current preproduction frontend runs in the Docker stack on `51.91.131.98`, not as a Vercel Preview deployment. Its runtime/build configuration comes from the preproduction host and `docker-compose.preprod.yml`. Production Vercel variables are deliberately not copied to the Docker preproduction: API URLs, cookie domains and authentication settings must match the preproduction backend. The Vercel token and project identifiers above are only used by the gated production promotion. The promotion job deploys both Vercel projects (`genolens-frontend` and `genolens-admin`) sequentially; if the second deployment fails, the first may already be live.
