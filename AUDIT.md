# AUDIT — tubealfred-mvp 0.1.0

審核日期：2026-11-12（開發後首次獨立複核）
方法：規模盤點、源碼走讀、安全掃描（`console.log|eval|exec|spawn|secret|apikey…`）、
沿 MCP 線路的 12 案邊界探測（`scripts/edge-probe.mjs`）、煙霧測試（`tests/smoke.test.mjs`）。

## 規模

| 部分 | 行數 |
| --- | --- |
| `src/` TypeScript（契約載入、資料層 7 模組、工具註冊、伺服器） | 647 |
| `contracts/` 操作契約 | 117（8 操作） |
| `scripts/`（契約閘門、dev-check、edge-probe） | 150 |
| `tests/` 煙霧測試（6 案例，走真 stdio） | 130 |

## 發現並已修復（本次審核）

1. **[bug] 裸 ID 解析失敗（urlresolve.ts）**：`new URL("dQw4w9WgXcQ")` 拋錯後，
   `https://` 補前綴重試把裸 ID 包成偽主機 URL，永遠走不到裸 ID 分支。
   修法：裸 ID 檢查移到 URL 解析**之前**。邊界探測原 10/12 → 修後 12/12。
2. **[改善] 不可用影片回傳 ok:true＋全 null（video.ts）**：壞 ID 時 `playability:"ERROR"`
   卻包成成功回應，容易誤導代理。修法：無 `videoDetails` 且 playability ≠ OK 時拋出
   `video unavailable … (playability: ERROR)`，MCP 回 `ok:false`＋`isError`。
3. 兩項都加了回歸測試（smoke.test.mjs 現 6 案例）。

## 驗證矩陣

| 檢查 | 結果 |
| --- | --- |
| 契約閘門（形制、唯一名、handler 覆蓋） | ✅ 8/8 |
| 煙霧測試（stdio 端到端） | ✅ 6/6 |
| 邊界探測（URL 7 案、錯誤處理 2 案、語系回退、上限、emoji） | ✅ 12/12 |
| 真實資料抽檢（前輪 dev-check：影片/頻道/頻道片/留言/搜尋/字幕） | ✅ 7 項 |
| 安全掃描 | ✅ 無 stdout 輸出、無 eval/exec/spawn、無金鑰留存 |
| git | ✅ 工作樹乾淨，單一提交 95ed665 |

## 已知限制與風險（未修，屬設計範圍）

- **無分頁**：`*_page`、續頁僅 `hasMore` 旗標；留言只取第一頁。
- **trending 被牆**：`FEtrending` 免金鑰 400（含完整瀏覽器標頭/visitorData/Cookie 均試過）、
  `/feed/trending` 空殼（2026-11-12 實證）；工具誠實回錯誤，修法列 Roadmap。
- **快取**：TTL 90s，無強制失效與限流；高頻代理可能觸發上游 429（未實測閾值）。
- **字幕單軌**：只取最吻合語言的第一軌；無多軌對照、無翻譯軌。
- **上游脆弱性**：InnerTube 未標定契約，YouTube 改版可能無預警失效（本輪已見 lockupViewModel 取代 videoRenderer）。
- **測試覆蓋偏窄**：channel/comments 網路路徑在 dev-check（人跑）不在 CI 測試；契約擴充時建議補。

## 判定

MVP 達到「契約驅動、免金鑰、可實測」的目標，7/8 工具回真實資料，1 項誠實不可用。
審核發現的 2 個問題已修復並有回歸保護。可進入階段二（分頁/批次/擴充/REST）。

## 第二階段複核（2026-11-12，0.2.0）

- 契約 8 → **29 操作**（26 公開 MCP 工具 + REST-only 完整字幕稿 + 2 個 `unbacked` gap）。
- 新增能力經逐項探測後實作：頻道 shorts/streams（shorts 走驗證過的 protobuf 參數、
  streams 走 HTML 路由）、播放清單 metadata/內容/分頁（VL browse）、相關片+分頁、
  建議詞（suggestqueries JSONP）、Hashtag、留言分頁、回覆鏈（回覆 ID 以父留言為前綴過濾）、
  影片/頻道批次（≤50）。dev-check **20/20**。
- REST 層：契約驅動路由、`x-api-key` 鑑權、60 rpm 限流、`Idempotency-Key` 24h 重放、
  unbacked 501；CLI 契約查表分派。測試 11/11（smoke 6 + CLI 4 + REST 1）。
- 階段二發現並修復：tabs 初始資料重複 `JSON.parse` 兩處失敗→修；
  Windows 下大輸出 `process.exit` 截斷 flush（0xC0000409）→改 `process.exitCode`。
- 仍未支援：trending（上游封鎖）、channel_playlists/community（未取得有效 keyless tab 參數）。

## 第三至六階段複核（2026-11-12，v0.3.0 → v0.4.0）

- **階段三（b27549c）**：契約達原版全對稱 35 操作（30 公開 MCP 工具）。補 shorts/streams 分頁
  （grid-first 續頁 token——tabs 的續頁用第一個 continuationItemRenderer，修正頁式選錯）、
  hashtag 分頁、官方 API fallback 層 `ytdata.ts`（trending/頻道播放清單，需 `TUBEALFRED_MVP_YT_API_KEY`）。
  FEtrending 連三種新 clientVersion 都 400，確認只剩官方 API 可救。
- **階段四（22fe193）**：InnerTube 客戶端 429/5xx 單次重試（`Retry-After` ≤10s）、MIT LICENSE、
  CHANGELOG、CI workflow、`npm pack` 46kB 就緒。
- **階段五（cbbe6c8）**：三件研究 skills、plugin.json/mcp.json、`.mcpb`（4.5MB 含 prod
  node_modules，解包即用已驗證）、AGENTS.md。archiver 語法錯誤兩修（data 函式契約、pointer API）。
- **階段六（6583c18）**：JSON 帳本錢包（free/plus/pro 月配額）、REST 逐呼叫扣費
  （`x-credits-*` 標頭、402 餘額不足）、金鑰端點（bootstrap/admin）、Google OAuth 掛鉤
  （無憑證時 501 有提示）、Dockerfile/compose/.env.example。
- **測試**：13/13（smoke 6 + CLI 4 + REST 1 + wallet 2）；dev-check 20/20；邊界 12/12。
- 未實測：docker build（無保證本機有 docker daemon）、真 Google OAuth（需憑證）、npm 發布、
  .mcpb 在 Claude Desktop 的正式安裝、Cursor 插件 schema 驗證。

## v0.5.0 複核（2026-11-12）

對照 hosted TubeAlfred 的 34 個工具輸入 schema，並用真實 YouTube 回應修 parser。

- 公開 MCP 工具 30 → **34**。`youtube_channel_playlists(_page)` 走 Playlists tab
  （`EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA`）；沒有該分頁的頻道（@MrBeast）誠實報錯，
  有 `TUBEALFRED_MVP_YT_API_KEY` 才改官方 `playlists.list`。
  `youtube_channel_community(_page)` 走 Posts tab 的 `backstagePostRenderer`。
- 分頁 token 改選「與項目同一陣列」的 continuation，並略過約 136 字元的 header chip。
  相關片、頻道影片、100+ 播放清單都可以翻頁。頻道影片改用 `EgZ2aWRlb3PyBgQKAjoA`，
  `@眾樂樂539` 不再是空的。
- 影片日期／分類來自 WEB player microformat。player 被
  `LOGIN_REQUIRED: Sign in to confirm you’re not a bot` 擋住時（此環境的 `5ZQUuER667w`），
  標題、觀看數、日期、頻道改讀 watch-next；字幕維持不可用，不偽造。
- About 改讀 `/about` 的 `aboutChannelViewModel`。handle `decodeURIComponent`。
  搜尋篩選的 protobuf 與 YouTube 篩選芯片的 `sp` 一致（含 Shorts = type 9、Under 3 minutes = duration 4）。
- `npm test` 19/19（含網路）。`SKIP_NET_TESTS=1` 跳過 5 個網路案例、其餘通過。
  `scripts/dev-check.mjs` 48/48。細節見 `docs/compare-v0.5.md`。

