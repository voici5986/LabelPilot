## Agent skills

### Maintenance entry points

Read [Architecture](docs/ARCHITECTURE.md) for module responsibilities and contracts, then [Development](docs/DEVELOPMENT.md) for change entry points and verification. Update the relevant reference in the same change when a responsibility or contract changes. Keep numerical limits and versions defined in code; link to them rather than duplicating them in documentation.

Every change must assess documentation impact. Run `pnpm run check:docs-impact` before finishing; the pre-commit hook checks the staged snapshot, and CI checks the actual change range. Update the affected canonical references, or record a fresh source-bound reason with `pnpm run docs:assess --assess <group> --reason "..."` when existing documentation remains accurate. Never touch unrelated prose just to pass the check. In the final report state which documents changed or why none needed changes. Follow [Development](docs/DEVELOPMENT.md#文档同步检查) for groups, staged usage and limits.

### Issue tracker

Issues and PRDs are tracked in GitHub Issues via `gh`. See `docs/agents/issue-tracker.md`.

### Domain docs

This repo uses a single-context domain-doc layout. See `docs/agents/domain.md`.
