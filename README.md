# tubealfred-mvp

TubeAlfred 式的自架（keyless）YouTube MCP 伺服器——MVP 複製品。
讓任何 MCP 客戶端（Claude Desktop、Cursor、Claude Code…）呼叫 YouTube 公開資料：
字幕稿、影片、頻道、搜尋、留言、發燒。不需要 YouTube API key，也沒有積分系統。

`contracts/tubealfred-mvp-youtube-operations.v1.json` 是唯一事實源：
MCP 工具、REST 路徑（預留）、CLI 名稱、參數驗證全由契約生成，build 前由
`scripts/sync-contract.mjs` 檢查（沿用 tubealfred/youtube-mcp 的契約檢查模式）。

## Install & run

```sh
npm install
npm run build
npm test          # 煙霧測試：stdio 端到端（網路測試可用 SKIP_NET_TESTS=1 跳過）
npm start         # stdio MCP 伺服器
```

### Claude Desktop

```json
{
  "mcpServers": {
    "tubealfred-mvp": {
      "command": "node",
      "args": ["<絶對路徑>/tubealfred-mvp/dist/index.js"]
    }
  }
}
```

## Tools (MVP, 8 of 34)

| MCP tool | 對應 |
| --- | --- |
| `youtube_video_get` | 影片詳情（InnerTube player） |
| `youtube_video_transcript` | 字幕稿＋時間戳（captionTracks → timedtext） |
| `youtube_url_resolve` | URL ↔ kind/id 解析（離線） |
| `youtube_channel_get` | 頻道資料（resolve_url → browse） |
| `youtube_channel_videos` | 頻道影片列表（videos tab 第一頁） |
| `youtube_search_query` | 影片搜尋（InnerTube search） |
| `youtube_comments_list` | 留言第一頁（next → commentEntityPayload） |
| `youtube_trending` | 發燒片 — **暫不可用**：YouTube 對免金鑰呼叫封鎖 `FEtrending`（HTTP 400），`/feed/trending` 只回空殼（2026-11-12 實測）；工具回明確錯誤訊息，解法見 Roadmap |

## 限制（MVP）

- 分頁/續頁未實作（`hasMore` 標記位置）；留言只有第一頁。
- 字幕來自影片 caption 軌：無字幕就回錯誤，不猜測。
- 資料層未經官方 API：上游改版可能失效；`FEtrending` 已被 YouTube 對免金鑰呼叫封鎖。
- TTL 快取 90s、無限流。
- REST/CLI 端點只存在於契約（路徑預留），尚未實作 HTTP 伺服器。

## Roadmap（對照 TubeAlfred 完整版）

1. 分頁（`*_page` 工具）與批次工具
2. 其餘 26 個契約擴充（streams/shorts/playlists/hashtag/enhanced…）
3. REST HTTP 層（同一契約生成）＋冪等鍵＋限流
4. 積分錢包與多租戶（若要商業化）
5. Trending 補救：cookie-session 或官方 API fallback（`FEtrending` 免金鑰已被 YouTube 封鎖）
