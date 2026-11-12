---
name: youtube-discovery-research
description: Discover what is alive on YouTube around a topic with tubealfred-mvp — suggestions, search, hashtags.
---

# YouTube Discovery Research

1. **Widen the topic.** `youtube_search_suggest` on the seed term, then on 1–2 refined
   variants; suggestions are live user language — quote them as-is.
2. **Map the space.** `youtube_search_query` (max_results 10–20) per promising variant;
   paginate with `youtube_search_page` for depth. Record: title, channel, views, age.
3. **Hashtag veins.** `youtube_search_hashtag` on 2–3 hashtags harvested from titles;
   paginate with `youtube_search_hashtag_page`.
4. **Channel anchors.** For the 2–3 channels that dominate results, use
   `youtube_channel_get` / `youtube_channel_videos` to see whether the niche is one
   video or a sustained franchise.
5. **Deliver.** A ranked shortlist: what's actively watched (views + recency), what is
   dominated (single channel), and gaps where demand phrases exist but supply is thin.
   Cite IDs and views. Trending feeds are walled keyless — say so if relevant.
