# tubealfred-mvp

TubeAlfred 式的自架（keyless）YouTube 整合——MCP 伺服器 + REST API + CLI，共用同一份契約與同一組 handlers。
讓任何 MCP 客戶端（Claude Desktop、Cursor、Claude Code…）使用 YouTube 公開資料：
字幕稿、影片、頻道、搜尋、留言、回覆、播放清單、相關片、批次……**不需要 YouTube API key，也沒有積分系統。**

`contracts/tubealfred-mvp-youtube-operations.v1.json` 是唯一事實源（v0.2.0：29 操作 / 26 公開 MCP 工具）：
MCP 工具、REST 路徑、CLI 名稱、參數驗證全由契約生成，build 前由 `scripts/sync-contract.mjs` 檢查
（沿用 tubealfred/youtube-mcp 的契約檢查模式）。審核記錄見 `AUDIT.md`。

## Install & run

```sh
npm install
npm test          # 建置 + 煙霧/CLI/REST 全套測試（SKIP_NET_TESTS=1 可跳網路用例）
npm start         # stdio MCP 伺服器（預設）
npm start -- serve               # REST API（127.0.0.1:0，看 stderr 取得埠）
node dist/index.js video --video_id dQw4w9WgXcQ     # CLI（--help 或 help 列全部）
```

### Claude Desktop（MCP）

```json
{ "mcpServers": { "tubealfred-mvp": { "command": "node", "args": ["<絕對路徑>/tubealfred-mvp/dist/index.js"] } } }
```

### REST API

```sh
TUBEALFRED_MVP_API_KEY=ta_mvp_... npm start -- serve
curl -H "x-api-key: ta_mvp_..." http://127.0.0.1:<port>/v1/youtube/video/dQw4w9WgXcQ
```

- 鑑權：設定 `TUBEALFRED_MVP_API_KEY` 即強制 `x-api-key`；不設定則綁 127.0.0.1 且免鑑權。
- 限流：每 key/IP 60 req/分（`TUBEALFRED_MVP_RATE` 可調），429 附 `Retry-After`。
- 冪等：POST 帶 `Idempotency-Key` 標頭，24 小時內重放同回應（`idempotency-replayed: true`）。
- 未支援操作（`note: unbacked`）回 501＋原因。

### 錢包模式（多租戶積分）— `TUBEALFRED_MVP_WALLET=1`

```sh
# 首枚金鑰：錢包空的時候可在 127.0.0.1 直接 bootstrap；之後需 TUBEALFRED_MVP_ADMIN_KEY
curl -X POST http://127.0.0.1:3000/v1/auth/keys -d '{"plan":"free"}'
curl -H "x-api-key: <key>" http://127.0.0.1:3000/v1/youtube/video/dQw4w9WgXcQ   # 回應帶 x-credits-charged/remaining
curl -H "x-api-key: <key>" http://127.0.0.1:3000/v1/wallet/balance
```

- 方案積分：free 50/月、plus 5,000/月、pro 12,000/月，月週期自動補滿（JSON 帳本 `data/wallet.json`）。
- 計費：成功呼叫 1 分（批次按 resolved 數計）；失敗/抓不到不扣費；餘額 0 → 402。

### 部署（Docker）

```sh
cp .env.example .env   # 填入鑑權/金鑰
docker compose up -d --build
# 帳本與日誌在 ./data/
```

- `Dockerfile`：node:22-alpine，僅 production 依賴＋dist；健康即可用度由 compose restart 政策照看。
- OAuth：填 `TUBEALFRED_MVP_GOOGLE_*` 三個變數後 `/v1/auth/google/start` 開始登入、callback 自動發發行金鑰。

## Tools（26 公開 MCP 工具 + 3 REST/CLI only）

工具命名與 REST/CLI 映射沿原版：`youtube_*`、`/v1/youtube/…`、`clients.cli`。
完整清單 `help`：影片（get/enhanced/transcript）、相關片+分頁、留言+分頁、回覆+分頁、
搜尋+分頁+建議詞+Hashtag、頻道（get/about/videos+page/shorts/streams）、
播放清單（metadata/內容+分頁）、批次（videos/channels ≤50）、URL 解析。

## 已知限制

- **trending**：YouTube 對免金鑰封鎖 `FEtrending`（HTTP 400，含 TV client 也試過）、HTML 空殼
  （2026-11-12 實證）→ 工具誠實回錯誤；解法需 cookie-session 或官方 API。
- **channel_playlists / channel_community**：免金鑰 tab 參數被上游拒絕、HTML 是殼
  → 契約標記 `unbacked`，REST 501，MCP 不公開。
- 留言 `_page` 與回覆只涵蓋第一頁續頁鏈；回覆限「出現在第一頁的留言」。
- 快取 90s；無官方 API 配額管理（資料層自建）。

## 架構

```mermaid
flowchart LR
    C[MCP 客戶端] -->|stdio| S["dist/index.js<br/>契約註冊 26 工具"]
    R[REST 客戶端] -->|HTTP + x-api-key| V["rest.ts<br/>路由/限流/冪等"]
    L[終端] -->|CLI| X["index.ts dispatch<br/>契約查表 handlers"]
    S --> HD[handlers.ts]
    V --> HD
    X --> HD
    HD --> D1[InnerTube player/next/browse/search]
    HD --> D2["HTML ytInitialData<br/>頻道 tabs（shorts/streams）"]
    HD --> D3[suggestqueries 建議詞]
```
