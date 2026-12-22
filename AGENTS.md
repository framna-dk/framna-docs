# Agent guidelines

Guidance for AI agents (and humans) contributing to this repository.

## Confidentiality in commits, pull requests, and attachments

- Never mention real repository names, project names, or client names in commit messages, pull request titles, or pull request bodies. This applies to every repository this portal serves, not just this one.
- The same applies to screenshots, recordings, and any other media attached to pull requests or issues: no real project or client names may be visible. Compose screenshots from fictional placeholder data (for example "Aurora API" owned by "acme").
- Watch for indirect leaks: URLs, code search queries, log excerpts, and test fixtures in diffs all count. Use fictional names in test data.
- When describing a bug or verification, refer to repositories generically (for example "a monorepo with specs in subdirectories") instead of naming the real repository it was observed in.

## Branching and pull requests

- This repository uses trunk-based development. `main` is the only long-lived branch.
- Branch from `main` and open every pull request against `main`. Pull requests are squash-merged.
- Stacked pull requests are the exception: a PR that builds on another open PR targets that PR's branch and is retargeted (or auto-retargeted by GitHub) when the base PR merges.
- Keep pull requests small and focused. Rebase on `main` instead of letting a branch live for long.

## Keep `main` releasable

- Any commit on `main` may become a release, so it must always build, pass the checks and work.
- Do not merge unfinished features in a state users can reach. Put them behind a feature flag or an environment variable that is off by default.
- Database changes must work with both the previous and the new version of the app: add columns and tables first, and remove them in a later release. Add schema changes to `create-tables.sql` and as a new idempotent script in `migrations/`, so they can run more than once.
- When you add or rename an environment variable, update `.env.example` and the "Setting Environment Variables" wiki article in the same pull request.
- This is a general, self-hostable codebase. Keep it free of details about any specific installation, such as cloud accounts, hostnames, resource names or secrets.

## Releases

- Releases are git tags on `main` in the form `MAJOR.MINOR.PATCH`, without a `v` prefix (for example `1.7.0`).
- Agents must not create, move or delete release tags; a maintainer releases.
- A hotfix is an ordinary pull request against `main`, released with the next patch version.

## Checks before opening a pull request

Run the same checks CI requires on `main`, and fix any failure before opening the pull request:

- `npm run lint`
- `npm test`
- `npm run build` (copy `.env.example` to `.env.local` first if it does not exist)
- When you change `create-tables.sql`, `drop-tables.sql` or `migrations/`, make sure the steps in `.github/workflows/test-sql-queries.yml` still pass against a local Postgres.
