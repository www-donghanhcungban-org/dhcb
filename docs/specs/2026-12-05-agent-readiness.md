# Khám phá cho tác tử AI (Agent Readiness)

**Trạng thái:** Approved for implementation — yêu cầu trực tiếp của chủ dự án trong phiên ngày 2026-12-05
("fix cho tôi" kèm kết quả quét `isitagentready.com` của `https://www.donghanhcungban.org`:
Discoverability 33/100, Level 2 "Bot-Aware").

## Outcome và phạm vi

Trang `www.donghanhcungban.org` để tác tử AI tự tìm ra site có gì và dùng được thế nào, theo 8 mục
trình quét chấm. Nguyên tắc nền: **chỉ công bố thứ CÓ THẬT.** Changelog 0584 từng trả 404 cho
`/.well-known/*` đúng vì lúc đó DHCB chưa có agent/MCP/API công khai nào; khai khống làm registry
lập chỉ mục sai. Nên thi hành gồm cả việc dựng các tài nguyên thật để công bố, không chỉ thêm tệp
mô tả.

| #   | Mục quét                    | Thi hành                                                                                                 |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Link header (RFC 8288/9727) | Header `Link` trên trang HTML của host app: `api-catalog`, `service-desc`, `service-doc`, `describedby`. |
| 2   | DNS-AID                     | **Ngoài mã nguồn** (bản ghi DNS + DNSSEC ở Cloudflare). Runbook: `docs/ops/dns-aid.md`. Việc tay.        |
| 3   | Markdown cho tác tử         | `Accept: text/markdown` ở `/` → `llms.txt` (`text/markdown`, `x-markdown-tokens`, `Vary: Accept`).       |
| 4   | API catalog (RFC 9727)      | `/.well-known/api-catalog` (`application/linkset+json`) + `/openapi.json` cho phần API công khai.        |
| 5   | MCP Server Card             | `/.well-known/mcp/server-card.json` trỏ vào máy chủ MCP **thật** `POST /api/mcp` (chỉ-đọc).              |
| 6   | Agent Skills index          | `/.well-known/agent-skills/index.json` + hai skill thật (`dhcb-learning-guide`, `dhcb-public-api`).      |
| 7   | WebMCP                      | `document.modelContext.registerTool` — 4 công cụ chỉ-đọc/điều hướng, nạp động, chỉ khi trình duyệt có.   |
| 8   | ARD manifest                | `/.well-known/ai-catalog.json` (CORS `*`) + `<link rel="ai-catalog">` + dòng `Agentmap:` trong robots.   |

## Hợp đồng

- **MCP** (`apps/server/src/mcpServer.ts`, handler `api/platform/mcp.ts`): Streamable HTTP, không
  phiên, trả JSON thường. Ba công cụ **chỉ-đọc**: `get_site_overview`, `list_subjects`,
  `search_site`. Nguồn dữ liệu duy nhất là `llms.txt` + sổ môn học (`subjectRegistry`). Không DB,
  không AI, không tiền, không xác thực. Tần suất 60/phút/IP (`checkRateLimit`, đóng khi Redis
  rớt ở production). `GET`/`DELETE` → 405. Đầu vào sai là `isError` (mô hình tự sửa), không phải
  lỗi giao thức.
- **Nguồn sự thật chung:** `llms.txt` là nguồn cho Markdown và `search_site`; schema công cụ MCP
  khai bằng Zod một lần và sinh `inputSchema` cho `tools/list` lẫn thẻ máy chủ; digest skill tính
  lúc chạy từ chính bytes phục vụ.
- **Origin chuẩn** cố định `https://www.donghanhcungban.org` (`siteOrigin.ts`), không suy từ
  `Host`, để registry không lập chỉ mục trùng nhiều host.
- **Phạm vi host:** Link + Markdown chỉ áp cho host app chính (không hub, không runner).
- **Markdown chỉ ở trang chủ.** Các route khác là cùng một khung SPA; trả `llms.txt` cho chúng là
  khai sai nội dung trang. Chúng vẫn trả HTML.
- **WebMCP** (`lib/webMcp.ts`): chỉ đọc + điều hướng tới bảng route công khai cứng; mã môn phải có
  trong sổ môn học; từ tra cứu chặn ký tự đổi được đường dẫn. Không công cụ nào gọi AI/ghi dữ liệu.
  Công cụ ghi/đăng nhập cần đặc tả riêng (AGENTS.md: AI không tự đổi trạng thái thẩm quyền).

## Nghiệm thu

1. Test đơn vị + tích hợp (Express thật, cổng ngẫu nhiên): mỗi `url`/`href` mà tài liệu khám phá
   khai ra **mở được thật** và nhất quán (digest skill = sha256 bytes phục vụ; thẻ MCP khớp
   `initialize`/`tools/list` của máy chủ thật; đường dẫn OpenAPI có route trong `routes.ts`).
2. Negative control: `Accept` của trình duyệt/`*/*` vẫn ra HTML; tên skill đi lạc thư mục → 404;
   đường dẫn `/.well-known/*` không có tài nguyên thật vẫn 404.
3. Chạy `server.ts` thật trên bản build thật và `curl` từng mục; Chromium thật xác nhận WebMCP đăng
   ký lúc tải ở 1440 px và 390 px, trình duyệt thường không tải thêm gì.
4. Full gate. **Không đo được trên production từ môi trường phiên** (proxy chặn) — điểm sau triển
   khai phải quét lại trên `isitagentready.com` (WAITING chủ dự án).

## Rủi ro, rollout, rollback

- Bề mặt công khai mới duy nhất: `POST /api/mcp`. Chỉ đọc dữ liệu đã công khai, có giới hạn tần
  suất, thân ≤ 64 kB, mảng ≤ 20 thông điệp. Không migration, không biến môi trường mới.
- Rollback: revert PR (mọi đường dẫn mới biến mất, `/.well-known/*` về 404 như trước). Tắt riêng
  MCP: gỡ dòng `app.all('/api/mcp', …)` trong `routes.ts`.
- Thẻ MCP bám SEP-1649 và ARD v0.91 — đều **bản nháp**; trường có thể đổi. Test canh cấu trúc mà
  trình quét yêu cầu, không canh lược đồ chưa chốt.
- DNS-AID là IETF Internet-Draft cá nhân; chưa rõ client nào dùng. Làm sau cùng, chi phí thấp.
