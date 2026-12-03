# Chairvana

_Calm days behind the chair._

Salon management app for a solo stylist. Built for one salon first, structured so it can support other salons later.

- **Spec:** [docs/SPEC.md](docs/SPEC.md)
- **Starter service menu:** [app/seed/service-menu.json](app/seed/service-menu.json) (all editable)
- **Default booking & cancellation policy:** [app/seed/policies.json](app/seed/policies.json)
- **Database schema:** [supabase/migrations](supabase/migrations)
- **App (Next.js, installable on Android):** [app](app)
- **OpenAI setup and staff pilot:** [docs/ai-pilot.md](docs/ai-pilot.md)

## Develop

```bash
cd app
npm install
npm test        # policy engine tests
npm run dev     # http://localhost:3000
```

Database tests (`*.db.test.ts`) run only when `TEST_DATABASE_URL` is set. Build a
fresh local test database from every migration first, so it matches production:

```bash
cd app
scripts/test-db.sh postgres://postgres@localhost:5432
TEST_DATABASE_URL=postgres://postgres@localhost:5432/chairvana_test npm test
```

Rerun `scripts/test-db.sh` after pulling new migrations; the tests stop with a
reminder when the test database is missing any.

## Deploy (Cloudflare Workers)

Cloudflare Worker `salon` builds from `main` with root directory `app`:

- Build command: `npm run build:cf` (applies pending database migrations on `main`, then builds with OpenNext)
- Deploy command: `npx opennextjs-cloudflare deploy`
- Non-production branches: `npx opennextjs-cloudflare upload`

Runtime variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (secret), `OWNER_EMAILS`.
Build secret: `POSTGRES_URL_NON_POOLING` (for migrations).
