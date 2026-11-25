# Database

## Migration files are written by the owner

- **Rule:** an agent does not create or edit files in `database-manager/migrations/`. A schema change proposes the SQL in the plan or the pull request; the owner lands the migration file.
- **Reason:** migration files are the history Prisma replays; a hand-edited or regenerated file corrupts it (`guide/ai-development.md`, "Pre-Hooks").
- **Where:** `.claude/settings.json` — the first `Edit|Write` hook denies any path matching `database-manager/migrations`.
- **Exception:** none active. Prefer owner-landed migrations.

## Forward-only migrations

- **Rule:** no down migrations; a schema change must not break the version that is still running.
- **Reason:** an older image or task revision may be restored without touching the schema (`guide/release-management.md`, "Database Migrations").
- **Where:** convention in `guide/release-management.md` and `guide/database-management.md`; migration files under `database-manager/migrations/`.

## The Prisma client is generated

- **Rule:** never edit `database-manager/generated/`; regenerate it with `npm run db:generate`.
- **Where:** `.gitignore`; `cspell.json` and `nestjs-doctor.config.json` ignore it.
