---
name: youtube-video-research
description: Deep-dive a YouTube video with tubealfred-mvp — transcript analysis, chaptering, and comment mining.
---

# YouTube Video Research

Use the `tubealfred-mvp` MCP tools (or REST/CLI equivalents) with these steps.

1. **Resolve the input.** `youtube_video_get` accepts a bare id or a full YouTube URL.
   Use `youtube_url_resolve` only when you need the kind split out.
2. **Fetch context.** `youtube_video_get` for title/channel/views/upload date. On error, report it
   verbatim (e.g. `playability: LOGIN_REQUIRED`) — never guess content.
3. **Read the transcript.** `youtube_video_transcript` with `language` (for example `zh-TW`) and,
   only when the user asked, `kind` of `manual`, `auto`, or `any`. If captions are missing or the
   player is bot-walled, say so; do not fabricate.
4. **Analyze.** Build from `segments` only:
   - A step/checklist conversion → group by topic jumps, cite `start` timestamps.
   - A summary → one line per main idea with timestamp citations, in the user's language.
5. **Audience signal.** If the user wants audience questions or sentiment, call
   `youtube_comments_list` (`count`, `sort` of `top` or `newest`) and
   `youtube_comments_page` with `video_id` plus `continuation_token`;
   quantify recurring question patterns and note top-liked answers.
6. Cite every claim with timestamps. If data is unavailable, state exactly what failed.
