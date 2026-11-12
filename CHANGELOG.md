# Changelog

## 0.4.0 — 2026-11-12

- Phase 6 hosting layer: multi-tenant credit wallet (`src/wallet.ts`, JSON ledger,
  plans free 50 / plus 5,000 / pro 12,000, monthly refill) behind `TUBEALFRED_MVP_WALLET=1`.
- REST charges credits per successful call (batches by resolved count); responses carry
  `x-credits-charged` / `x-credits-remaining`; zero-balance callers get 402.
- Key management: `POST /v1/auth/keys` (admin key or first-key localhost bootstrap),
  `GET /v1/wallet/balance`, `GET /v1/wallet/usage`.
- Google OAuth scaffold (`/v1/auth/google/start|callback`) activates with
  `TUBEALFRED_MVP_GOOGLE_CLIENT_ID/_SECRET/_REDIRECT`; 501 with guidance otherwise.
- Deployment: Dockerfile, docker-compose.yml with `./data` volume, `.env.example`.

## 0.3.0 — 2026-11-12

- Contract at full 35-operation parity with the reference manifest (30 public MCP tools).
- New: `channel_shorts_page`, `channel_streams_page`, `search_hashtag_page`, `trending_shorts`
  (walled note), `channel_playlists_page` / `channel_community_page` (unbacked 501).
- Official-API fallback layer (`ytdata.ts`) for trending and channel playlists behind
  `TUBEALFRED_MVP_YT_API_KEY`; keyless callers receive honest walled errors.
- InnerTube client retries 429/5xx once per upstream `Retry-After` guidance (≤10 s cap).
- Grid-first continuation tokens for channel tabs (first, not last, continuation item).

## 0.2.0 — 2026-11-12

- Contract 8 → 29 operations; REST API (auth/rate-limit/idempotency) and contract-driven CLI.
- New verified tools: channel about/shorts/streams, playlist metadata/content/page, related
  videos (+page), comments page, reply threads, search page/suggest/hashtag, video/channel
  batches (≤50), `transcript_full` (REST/CLI only).
- Honest gaps documented in-contract: trending walled, channel_playlists/community unbacked.

## 0.1.0 — 2026-11-12

- First MVP: 8 tools, contract as single source of truth, keyless data layer
  (InnerTube player/browse/search/next + timedtext transcripts), smoke tests over stdio.
