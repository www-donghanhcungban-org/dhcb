# 0709 — 2026-12-05 — Khám phá cho tác tử AI: Link header, Markdown, API catalog, MCP, skills, WebMCP, ARD

## Yêu cầu

Chủ dự án gửi kết quả quét `isitagentready.com` của `https://www.donghanhcungban.org` (Discoverability
**33/100**, Level 2 "Bot-Aware"; Bot Access Control 2/2, còn lại 0) và yêu cầu "fix cho tôi" cả 8 mục
thiếu. Đặc tả: `docs/specs/2026-12-05-agent-readiness.md`. **PR:** [#1524](https://github.com/www-donghanhcungban-org/dhcb/pull/1524).

## Quyết định chính (và đường lùi)

- **Chỉ công bố thứ CÓ THẬT.** Changelog 0584 trả 404 cho `/.well-known/*` vì DHCB chưa có agent/MCP/API
  công khai; thẻ MCP trỏ vào endpoint không tồn tại là khai khống. Nên đợt này **dựng thật** một máy chủ
  MCP chỉ-đọc nhỏ (`POST /api/mcp`) và hai skill thật, rồi mới công bố. `/.well-known/*` không có tài
  nguyên thật vẫn 404. _Lùi:_ gỡ dòng `app.all('/api/mcp', …)` hoặc revert — mọi thứ về 404 như trước.
- **MCP chỉ có 3 công cụ đọc dữ liệu đã công khai** (`get_site_overview`, `list_subjects`,
  `search_site`): không DB, không AI, không tiền, không xác thực, không ghi. Đúng AGENTS.md ("AI không
  tự đổi trạng thái thẩm quyền"). Công cụ ghi/đăng nhập cần đặc tả riêng.
- **Markdown chỉ ở trang chủ** (trả `llms.txt`). Các route khác cùng một khung SPA — trả `llms.txt` cho
  chúng là khai sai nội dung trang. Muốn mọi trang có bản Markdown thật cần prerender (đợt riêng) hoặc
  bật "Markdown for Agents" của Cloudflare (có sẵn nếu gói hỗ trợ; việc tay).
- **Origin chuẩn cố định** `https://www.donghanhcungban.org` (`siteOrigin.ts`), không suy từ `Host`.
- **DNS-AID không làm bằng mã** — bản ghi DNS + DNSSEC ở Cloudflare. Viết runbook `docs/ops/dns-aid.md`
  và **khuyến nghị thẳng**: giá trị thật gần bằng 0 (IETF draft cá nhân, chưa rõ client nào dùng), còn
  rủi ro DNSSEC (sai DS = cả domain không phân giải) — chỉ làm nếu cần điểm mục này.
- **Thẻ MCP/ARD là bản nháp** (SEP-1649, ARD v0.91): `endpoint` khai ở cả `transport.endpoint` lẫn gốc
  vì bản nháp chưa chốt vị trí và trình quét đọc ở gốc.

## Đã làm

- `apps/server/src/agentDiscovery.ts` (mới): `Link` header trên trang HTML của host app (kiểu quan hệ
  đã đăng ký IANA); Markdown negotiation (`Accept: text/markdown` tường minh, q-value, `*/*` KHÔNG
  tính; `Vary: Accept`; `x-markdown-tokens` là ước lượng ≈ ký tự/4); `/.well-known/api-catalog`
  (`application/linkset+json` + `profile` RFC 9727); `/openapi.json`; `/.well-known/mcp/server-card.json`;
  `/.well-known/agent-skills/index.json` + `…/<tên>/SKILL.md` (digest tính lúc chạy từ chính bytes
  phục vụ; phục vụ từ bộ nhớ theo khoá tên → không đi lạc thư mục); `/.well-known/ai-catalog.json`
  (CORS `*`, `urn:air:donghanhcungban.org:<tên>:<kind>`, 3–4 `representativeQueries`/mục).
- `apps/server/src/mcpServer.ts` + `api/platform/mcp.ts` (mới) + 1 dòng `routes.ts`: Streamable HTTP không
  phiên; `initialize` thương lượng phiên bản; schema công cụ khai bằng Zod một lần (sinh `inputSchema`);
  đầu vào sai → `isError` (không phải lỗi giao thức); 60 yêu cầu/phút/IP; `GET`/`DELETE` → 405.
- `apps/server/src/llmsIndex.ts` (mới): đọc/phân tích `llms.txt` — nguồn chung cho Markdown và `search_site`.
- `apps/dhcb/public/agent-skills/{dhcb-learning-guide,dhcb-public-api}/SKILL.md` (mới): hai skill thật.
- `apps/dhcb/src/lib/webMcp.ts` + `components/WebMcpTools.tsx` (mới) + 1 dòng `App.tsx`: WebMCP với 4
  công cụ chỉ-đọc/điều hướng (`list_subjects`, `open_subject`, `open_page`, `lookup_word`); nạp ĐỘNG và
  chỉ khi có `document.modelContext`/`navigator.modelContext` → trình duyệt thường không tải thêm byte.
- `index.html`: `<link rel="ai-catalog">`. `robots.txt`: `Agentmap:` + `Allow` cho `/.well-known/`,
  `/openapi.json`, `/api/mcp`, `/api/health` (nếu không, `Disallow: /api/` và `/*.json$` chặn chính chúng).
  `llms.txt`: thêm mục "Dành cho tác tử AI".
- `server.ts`: gắn `registerAgentDiscovery` TRƯỚC `express.static` và TRƯỚC handler 404 `/.well-known/*`
  (sửa lại ghi chú cũ đã lỗi thời).

## Kiểm chứng

- Test mới: 84 ca (`llmsIndex` 10, `mcpServer` 18, `agentDiscovery` 44, `webMcp` 12). Test tích hợp dựng
  Express thật, đọc skill/`llms.txt` thật của repo và **tải từng `url`/`href` mà tài liệu khai** để chứng
  minh mở được (digest skill = sha256 bytes phục vụ; thẻ MCP khớp `initialize`/`tools/list` của máy chủ
  thật; mọi đường dẫn OpenAPI có route trong `routes.ts`). Negative control: Accept của trình duyệt vẫn ra
  HTML, host hub không bị áp, tên skill độc hại → 404, đầu vào MCP/WebMCP độc hại bị chặn.
- `npm run build` xanh; chạy **`server.ts` thật trên bản build thật** rồi `curl`: Link header, Markdown
  (`text/markdown`, `x-markdown-tokens: 1193`), api-catalog (`application/linkset+json; profile=…`),
  thẻ MCP, skills (digest khớp `sha256sum` của bytes tải về), ARD (CORS `*`), MCP `initialize` /
  `tools/call` / 405 / 202 / 400, `/.well-known` lạ → 404, host hub không có Link.
- Chromium thật (Playwright) với `document.modelContext` giả lập: đăng ký đủ 4 công cụ lúc tải ở 1440 px
  **và** 390 px (đi qua đường prerender), `open_subject` điều hướng đúng, 0 lỗi console; trình duyệt không
  có WebMCP: 0 công cụ, 0 lỗi.
- Không đo được trên production từ môi trường phiên (proxy chặn) → **điểm sau triển khai chưa biết**.

## Việc tay còn lại (chủ dự án)

1. Merge + deploy, rồi quét lại `https://www.donghanhcungban.org` trên isitagentready.com và ghi kết quả.
2. (Tuỳ chọn, đọc khuyến nghị trước) DNS-AID theo `docs/ops/dns-aid.md`.
3. (Tuỳ chọn) Bật "Markdown for Agents" ở Cloudflare nếu muốn mọi trang — không bắt buộc cho mục này.
