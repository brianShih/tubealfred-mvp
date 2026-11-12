---
name: youtube-video-research
description: Deep-dive a YouTube video with tubealfred-mvp — transcript analysis, chaptering, and comment mining.
---

# YouTube Video Research

Use the `tubealfred-mvp` MCP tools (or REST/CLI equivalents) with these steps.

1. **Resolve the input.** If the user gives a URL, call `youtube_url_resolve`. Bare IDs of 11
   characters are already video IDs.
2. **Fetch context.** `youtube_video_get` for title/channel/views. On error, report it verbatim
   (e.g. `playability: ERROR`) — never guess content.
3. **Read the transcript.** `youtube_video_transcript` with the user's preferred `lang`.
   If captions are missing, say so; do not fabricate.
4. **Analyze.** Build from `segments` only:
   - A step/checklist conversion → group by topic jumps, cite `start` timestamps.
   - A summary → one line per main idea with timestamp citations, in the user's language.
5. **Audience signal.** If the user wants audience questions or sentiment, call
   `youtube_comments_list` (and `youtube_comments_page` via returned `nextToken`);
   quantify recurring question patterns and note top-liked answers.
6. Cite every claim with timestamps. If data is unavailable, state exactly what failed.
