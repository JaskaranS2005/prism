# PRISM

**Public Response & Issue Service Management** is a civic grievance API for citizens and government administrators. The current implementation is a TypeScript backend; the `frontend/` directory is still a placeholder.

## Current implementation

- Node.js 24, Express 5, TypeScript, and Prisma 7
- PostgreSQL, including Neon
- JWT access tokens with rotating, hashed refresh tokens
- Citizen complaints, administrative hierarchy and scope checks, audit events, and user notifications
- Liveness and database-readiness endpoints
- Unit and opt-in PostgreSQL integration suites

The API is under active development. It has not been deployed as a public production service yet.

## Local setup

1. Install Node.js 24 and npm.
2. Run `npm ci` from the repository root.
3. Copy `backend/.env.example` to `backend/.env` and set the values described below.
4. Generate the Prisma client and apply migrations to your development database:

   ```sh
   npm run db:generate
   npm run db:migrate:deploy
   ```

5. Start the API with `npm run dev --workspace=@prism/backend`.

The local API listens on `http://localhost:8000` by default. Its prefix is `/api/v1`.

## Configuration

| Variable                   | Purpose                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| `PORT`                     | HTTP port; defaults to `8000`                                             |
| `NODE_ENV`                 | `development`, `test`, or `production`                                    |
| `DATABASE_URL`             | PostgreSQL application connection URL; use Neon’s pooled URL for the API  |
| `DIRECT_DATABASE_URL`      | Direct PostgreSQL URL for Prisma migrations                               |
| `JWT_SECRET`               | Secret of at least 32 characters                                          |
| `JWT_EXPIRES_IN`           | Access-token lifetime, such as `15m` or `7d`                              |
| `REFRESH_TOKEN_EXPIRES_IN` | Refresh-token lifetime, such as `30d`                                     |
| `CORS_ORIGIN`              | Allowed browser origin; set the exact HTTPS frontend origin in production |
| `TRUST_PROXY`              | Set `true` only when requests come through a trusted reverse proxy        |

Keep real credentials in an untracked local environment file or the hosting provider’s secret manager. Never commit database or JWT secrets.

Prisma 7 generates its client under `backend/src/generated/prisma`; run `npm run db:generate` after every clean install or schema change. The API uses `DATABASE_URL`, while Prisma CLI commands use `DIRECT_DATABASE_URL` when it is available and otherwise fall back to `DATABASE_URL`. For Neon, use the pooled URL for the API and the direct URL for migrations and seeding.

## API checks

- `GET /api/v1/health` is a liveness check.
- `GET /api/v1/health/ready` checks database connectivity and returns `503` when the database cannot be reached.
- Import and exercise routes in Postman using the `/api/v1` prefix. Route definitions are in `backend/src/modules/*/routes.ts` and `backend/src/routes/`.

## Build and checks

```sh
npm run lint
npm run format:check
npm run db:validate
npm run db:generate
npm run build --workspace=@prism/backend
npm test --workspace=@prism/backend
```

PostgreSQL integration tests are opt-in and require a disposable test database. Do not point them at a production database. GitHub Actions runs formatting, lint, Prisma validation/generation, the TypeScript build, and unit tests; it does not run database integration tests.

## Container deployment

Build from the repository root so npm can use the workspace lockfile:

```sh
docker build -f backend/Dockerfile --target runtime -t prism-backend .
```

Configure the runtime environment variables above in the hosting platform. For each release, run the migration image as a one-off release job before shifting application traffic:

```sh
docker build -f backend/Dockerfile --target migrate -t prism-backend-migrate .
docker run --rm --env-file backend/.env prism-backend-migrate
```

The API listens on port `8000` in the container by default. Configure the host’s liveness probe at `/api/v1/health` and readiness probe at `/api/v1/health/ready`. Keep migration credentials and application credentials in the platform’s secret manager for a real deployment. Do not run migrations independently from every application replica.

Before public launch, choose a hosting provider and domain, set production secrets and exact CORS origin, configure trusted-proxy behavior, and enable centralized logs, alerts, backups, and an operational owner. No provider-specific account or live deployment is configured in this repository.
