# Release Management

<p align="center">
  <img alt="Release Management" src="assets/release-management.png" width="512px" height="281px">
</p>

Releasing software is not just a technical step - it is a structured process that ensures new functionality can be
delivered safely, predictably, and repeatedly.

A well-defined release process allows teams to:

- deliver features consistently
- minimize production risks
- maintain clear version history
- quickly rollback when necessary

This section describes how releases are managed in this project.

## Release Strategy

One of the most important questions in release management is:

> When should we release?

The answer often depends on the development methodology used by the team.

If the project follows Scrum, the recommended strategy is to produce a release at the end of every sprint.

This approach allows teams to:

- gather feedback early
- validate product assumptions
- reduce the risk of large, unstable releases

A key requirement for successful sprint releases is proper scope management.

Sprint goals must be realistic. If a task is too large to complete within a sprint, it should be split into smaller
increments that gradually expand the feature.

Example:

Instead of implementing a complex recommendation system in a single sprint:

Sprint 1:

- simple product recommendation based on a single factor

Sprint 2:

- improved ranking algorithm

Sprint 3:

- personalization using user behavior

This incremental approach ensures that users receive value early while the system evolves over time.

## Versioning

The project follows Semantic Versioning (SemVer). The version lives in `package.json`.

Version format:

```text
MAJOR.MINOR.PATCH
```

Example:

```text
1.0.0
```

Rules:

##### MAJOR

Breaking changes in API or behavior.

##### MINOR

New backward-compatible features.

##### PATCH

Bug fixes and small improvements.

There is no automated release tool in this repository. Bumping the version, updating `CHANGELOG.md`, tagging, and
shipping the image or schema are intentional steps. A git tag does **not** deploy: this repository has no GitHub Actions
workflows that build an image, run migrations, or update ECS.

Before shipping a version, run the local checks in [Code Quality](code-quality.md#layer-5-pre-release-verification).
When the HTTP contract or `package.json` version changes, regenerate `docs/openapi.json` with `npm run openapi:export`
so `info.version` stays in sync.

## Database Migrations

Database migrations follow a forward-only approach.

Down migrations are intentionally avoided because they can lead to:

- data corruption
- inconsistent schema states

Because of this rule:

- breaking database changes should be avoided
- large schema modifications should only happen in major releases
- a schema change must not break the version that is still running

This keeps application rollbacks safe when an older image or task revision is restored without touching the schema.

## Debugging in Production

Being able to debug issues in production is a critical part of maintaining any software system. No matter how well an
application is designed or tested, situations may arise where engineers need to investigate problems directly in the
running environment.

In practice, this may include tasks such as:

- running diagnostic queries against the production database
- measuring query performance
- removing invalid or corrupted data
- verifying connectivity between services
- inspecting Redis state or clearing cache entries
- connecting to infrastructure instances (e.g., EC2) for deeper troubleshooting

Because of this, it is important to design infrastructure with safe and controlled debugging capabilities in mind.

In this project, production debugging access is carefully configured at the infrastructure level. Detailed instructions
and configuration examples belong with the infrastructure that deploys this service.

These capabilities should not be overlooked — having proper debugging access can significantly reduce the time required
to diagnose and resolve production incidents.
