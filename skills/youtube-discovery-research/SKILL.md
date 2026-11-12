---
name: youtube-discovery-research
description: Discover what is alive on YouTube around a topic with tubealfred-mvp — suggestions, search, hashtags.
---

# YouTube Discovery Research

1. **Widen the topic.** `youtube_search_suggest` with `q` (at least 2 characters), then on 1–2
   refined variants; suggestions are live user language — quote them as-is.
2. **Map the space.** `youtube_search_query` per promising variant. Narrow with `type`,
   `upload_date`, `duration`, `sort`, `features`, `live`, `shorts`, or `channel_id` when the
   user asked. Paginate with `youtube_search_page` (`query` + `continuation_token`).
3. **Hashtag veins.** `youtube_search_hashtag` with `hashtag` (the `#` is optional);
   paginate with `youtube_search_hashtag_page`.
4. **Channel anchors.** For the 2–3 channels that dominate results, use
   `youtube_channel_get` / `youtube_channel_videos` to see whether the niche is one
   video or a sustained franchise.
5. **Deliver.** A ranked shortlist: what's actively watched (views + recency), what is
   dominated (single channel), and gaps where demand phrases exist but supply is thin.
   Cite IDs and views. Trending feeds are walled keyless — say so if relevant.
