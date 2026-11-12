---
name: youtube-audience-research
description: Analyze a YouTube channel's content mix and its audience with tubealfred-mvp.
---

# YouTube Audience Research

1. **Resolve the channel.** `youtube_url_resolve` or accept a UC ID / @handle directly.
2. **Who they are.** `youtube_channel_get` (subscribers, video count) and
   `youtube_channel_about` (description, links, join date, total views).
3. **What they publish.** `youtube_channel_videos` — sample titles; classify topics/formats.
   Continue with `youtube_channel_videos_page` (`channel_id` + `continuation_token`). Add Shorts
   (`youtube_channel_shorts`), streams (`youtube_channel_streams`), playlists
   (`youtube_channel_playlists`), or posts (`youtube_channel_community`) when the user asks.
   A channel with no Playlists tab returns an honest error.
4. **What the audience reacts to.** For the 3–5 most-viewed videos, pull
   `youtube_comments_list` and summarize: recurring questions, praise patterns, common
   objections, unanswered asks.
5. **Synthesize.** A short report: content mix table, publishing cadence clues from
   `published` strings, audience themes, and 3 concrete observations. Label inference
   as inference; cite titles/IDs as evidence.
