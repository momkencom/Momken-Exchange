# Release process

## Versioning

- Use SemVer tags prefixed with `v`.
- Release candidates use a prerelease suffix, for example `v1.0.0-rc.1`.
- The root `package.json` version and `package-lock.json` root package versions must match the tag exactly.

## Automated publication

Pushing a version tag starts `.github/workflows/release.yml`. The workflow:
1. Checks out the exact tagged commit.
2. Verifies the tag matches the root package version.
3. Installs dependencies with `npm ci`.
4. Runs Prisma client generation, lint, typecheck, tests, and the production web build.
5. Validates both Compose configurations and builds the production service images.
6. Publishes a GitHub Release only after every verification step succeeds.

The workflow creates prereleases automatically when the version contains a SemVer prerelease suffix. It does not deploy to Coolify or mutate a production database.

## Release safety

A successful source release means the tagged source passed the checks above. It does not imply a successful production deployment, database upgrade, external SMTP inbox delivery, or Exchange protocol parity. Document known limitations in `CHANGELOG.md` and keep the release marked as a prerelease until production acceptance criteria are met.
