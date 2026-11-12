# AGENTS.md — tubealfred-mvp

Rules for coding agents touching this repository.

## Contract first

- `contracts/tubealfred-mvp-youtube-operations.v1.json` is the **single source of truth**.
  Every MCP tool name, REST path, CLI command and parameter is generated from it.
- To add/change an operation: edit the contract, then add the matching key in
  `src/handlers.ts`, then build. `scripts/sync-contract.mjs` fails the build when they drift.
- Ops with `"note": "unbacked…"` are documented parity gaps; they get no handler and
  REST returns 501. Do not fake data for them. As of 0.5.0, channel playlists and
  community posts are backed (they are not unbacked).

## Data-layer honesty

- Never invent YouTube data. Missing captions/comments → throw a specific error
  (`no captions available`, `no comment section`, …).
- Walled listings (trending, community) must keep their explanatory errors; the official
  API fallback lives behind `TUBEALFRED_MVP_YT_API_KEY` in `src/data/ytdata.ts`.
- New InnerTube shape assumptions go behind a probe script first (`scripts/probe-*.mjs`),
  and probes are deleted once the parser is in.

## Tests

- `npm test` runs contract gate + build + smoke/CLI/REST suites. Network cases respect
  `SKIP_NET_TESTS=1`. New bug fixes need a regression case in the relevant suite.
- `node scripts/dev-check.mjs` is the human-run real-data battery; keep its labels in
  sync with new tools.

## Packaging

- `npm pack --dry-run` must stay ≤ ~100 kB; only `dist`, `contracts`, `plugin.json`,
  `mcp.json`, `skills` and docs ship.
- `npm run build:mcpb` regenerates the Claude Desktop extension.
