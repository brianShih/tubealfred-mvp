# tubealfred-mvp 0.5.0 vs hosted TubeAlfred

Compared on 2026-11-12 after the drop-in fixes. Hosted connector: 34 `youtube_*` tools (schemas from the live TubeAlfred MCP). Self-hosted: this repo, 34 public MCP tools generated from `contracts/tubealfred-mvp-youtube-operations.v1.json`. No YouTube Data API key was set.

**Bottom line: the tool names and required inputs match hosted, and the previously broken pages return real items.** Two listings stay honestly unavailable without credentials: trending, and player-signed captions on videos this IP bot-walls.

## Tests

| Step | Result |
| --- | --- |
| `scripts/sync-contract.mjs` | 35 operations, 34 public MCP tools |
| `npm test` (network) | 19/19 pass |
| `SKIP_NET_TESTS=1 npm test` | 14 pass, 5 skipped, 0 fail |
| `node scripts/dev-check.mjs` | 48/48 pass |

`test(name, options, fn)` is the Node order, so `SKIP_NET_TESTS=1` now skips the network cases in `tests/smoke.test.mjs`, `tests/cli.test.mjs`, `tests/rest.test.mjs`, and `tests/regressions.test.mjs`.

## Schema

Hosted required names are what the MCP schema requires. These older names are optional aliases, copied onto the canonical field before validation: `continuation` → `continuation_token`, `lang` → `language`, `query` → `q` (suggest only), `tag` → `hashtag`, `max_results` → `count` (comments and replies). Search still uses `query`. `max_results` on non-comment tools is an optional cap, not a hosted parameter.

`fields` keeps the named top-level keys and drops the rest. It does not invent missing keys.

`youtube_trending` and `youtube_trending_shorts` still accept optional `region` (default `US`). Hosted sends no arguments; that still works. Shorts trending has no official chart either way.

## What the live run returned

Fixtures: `dQw4w9WgXcQ`, `5ZQUuER667w`, `Z5L6hwVWWFg`, `@MrBeast`, `@laogao`, `@眾樂樂539`, playlist `PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY` (302 videos), queries `今彩539` and `never gonna give you up`, hashtags `mrbeast` and `今彩539`.

| Tool | Result | Evidence |
| --- | --- | --- |
| `youtube_url_resolve` | Pass | `@%E7%9C%BE%E6%A8%82%E6%A8%82539` → handle `@眾樂樂539`. Watch URLs stay videos; `list=` is used when the field is a playlist id. |
| `youtube_video_get` | Pass | Rick: `uploadDate` `2009-10-24T23:57:33-07:00`, category `Music`. A `youtu.be` URL with `fields=id,title` returns only those keys. |
| `youtube_video_get` (zh) | Pass, partial | `5ZQUuER667w` title `這群人 TGOP│職業大暴走 Wrath of the Industry`, 17,934,195 views, date `Apr 30, 2017`, channel `UC6FcYHEm7SO1jpu5TKjNXEA`. Player status stays `LOGIN_REQUIRED`; those fields come from watch-next, not the player. `category` is null. |
| `youtube_video_enhanced` | Pass | Rick publish date, category, caption track list. |
| `youtube_video_transcript` | Pass for Rick | `language=en`, `kind=manual`: English manual, 61 segments. `lang` alias works. |
| `youtube_video_transcript` (zh-TW) | Honest failure | `5ZQUuER667w`: `captions unavailable … (playability: LOGIN_REQUIRED: Sign in to confirm you’re not a bot)`. ANDROID, WEB, and the watch HTML all refuse the player. No segments were invented. |
| `youtube_videos_batch` | Pass | Bare id and `youtu.be` URL both resolve. |
| `youtube_related_videos` / `_page` | Pass | Page 2 returns a non-empty rail. The comments-panel token is no longer the one we resume. |
| `youtube_comments_list` / `_page` | Pass | `sort=newest` on Rick. `Z5L6hwVWWFg` also returned comments. |
| `youtube_replies_list` | Pass | Replies for a first-page comment. `sort` is accepted; if YouTube exposes no reply sort token the response says so in `sortNote` and keeps the default order. |
| `youtube_channel_get` | Pass | `@MrBeast` and `@眾樂樂539`. The Chinese handle is stored decoded, not as `%E7%9C%BE…`. |
| `youtube_channel_about` | Pass | MrBeast description, joined date, country, and external links from the About page. |
| `youtube_channel_videos` / `_page` | Pass | MrBeast and `@眾樂樂539` both return videos, and page 2 is a different set. The videos tab param is `EgZ2aWRlb3PyBgQKAjoA`. |
| `youtube_channel_shorts` / `_page` | Pass | MrBeast shorts, second page non-empty. |
| `youtube_channel_streams` / `_page` | Pass | NASA streams, second page non-empty. |
| `youtube_channel_playlists` | Pass where the tab exists | `@laogao`: 7 playlists (`財富自由團專享影片`, `傳說`, …), no fake next page. NASA's tab continues (30 then another page). |
| `youtube_channel_playlists` (@MrBeast) | Honest failure | `playlists tab not found`. That channel's tabs are Home, Videos, Shorts, Shows, Posts. No official key was set, so there is no `playlists.list` fallback. |
| `youtube_channel_community` / `_page` | Pass | MrBeast posts, including text such as the Hunger Games post, and a non-empty second page. |
| `youtube_channels_batch` | Pass | `@MrBeast` and NASA. |
| `youtube_playlist_metadata` | Pass, description null | Title `New Uploads`, owner `MrBeast`, `itemCountText` `302 videos`. The header only exposes a `…more` truncation and an empty microformat description, so `description` stays null. |
| `youtube_playlist_get` / `_page` | Pass | First response includes the continuation after the first ~100 lockups (`continuationItemViewModel`). Page 2 items are not on page 1. |
| `youtube_search_query` / `_page` | Pass | `今彩539` and `never gonna give you up`, second page non-empty. |
| search filters | Pass | `type=channel` returns channels. `duration=under_three_mins` matches YouTube's "Under 3 minutes" chip (`EgIYBA==`). `channel_id=@MrBeast` plus `squid` uses the channel search page and returns Squid Game titles. `sort=popularity` is `CAM=`. |
| `youtube_search_suggest` | Pass | `q` and the `query` alias. `今彩539` returns live suggestions. |
| `youtube_search_hashtag` / `_page` | Pass | `mrbeast` (second page) and `今彩539`. |
| `youtube_trending` | Honest failure | Keyless `FEtrending` is still HTTP 400 and `/feed/trending` is an empty shell. Set `TUBEALFRED_MVP_YT_API_KEY` for the official mostPopular chart. |
| `youtube_trending_shorts` | Honest failure | No keyless feed and no official shorts chart. |

## Still not achievable keylessly, and why

1. **Trending and trending shorts.** YouTube rejects `FEtrending` for anonymous clients and serves an empty HTML shell. Shorts have no Data API chart even with a key. Trending videos need `TUBEALFRED_MVP_YT_API_KEY`.
2. **Signed caption tracks when the player is bot-walled.** On this IP, `5ZQUuER667w` (and the other 這群人 uploads tried) return `LOGIN_REQUIRED` from ANDROID, WEB, TVHTML5, MWEB, and the watch HTML. `get_transcript` returns HTTP 400 precondition. The unsigned timedtext URL is empty. Rick Astley's player still returns tracks, and those GETs retry on 429.
3. **Channel playlists when the channel has no Playlists tab.** @MrBeast exposes Shows instead. The known playlists proto then stays on Home, so we do not pretend those videos are playlists. An official API key covers this case.
4. **Playlist description text** when YouTube only sends the collapsed `…more` preview.
5. **Reply `sort`.** Comment sort (`top` / `newest`) follows the watch-page sort menu. Reply threads often have no separate menu; the tool says so instead of claiming the order changed.
6. **Microformat fields on bot-walled videos.** `category`, ISO `publishDate`, `isFamilySafe`, and `availableCountries` come from `playerMicroformatRenderer`. Watch-next does not carry them, so they stay null there. `uploadDate` is the watch-page date string (`Apr 30, 2017`) in that fallback.
