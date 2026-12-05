---
name: dhcb-public-api
description: Dùng API công khai chỉ-đọc và máy chủ MCP của Đồng Hành Cùng Bạn (DHCB) — tìm trang, liệt kê môn học, đọc bảng giá, kiểm tra tình trạng dịch vụ. Use when an agent needs machine-readable access to DHCB (MCP over Streamable HTTP, OpenAPI, health check) without logging in.
---

# API công khai và MCP của DHCB

Chỉ có **một phần nhỏ, chỉ-đọc, không cần đăng nhập** của DHCB được công khai cho tác tử. Mọi thứ
còn lại (`/api/auth`, tiến độ, thanh toán, gọi AI…) là API nội bộ của ứng dụng, **cần phiên đăng
nhập và không dành cho bên thứ ba** — đừng gọi thử.

Gốc: `https://www.donghanhcungban.org`

## Tài liệu máy đọc được

| Tài nguyên              | URL                                    |
| ----------------------- | -------------------------------------- |
| Danh mục API (RFC 9727) | `/.well-known/api-catalog`             |
| Đặc tả OpenAPI 3.1      | `/openapi.json`                        |
| Thẻ máy chủ MCP         | `/.well-known/mcp/server-card.json`    |
| Danh mục tác tử (ARD)   | `/.well-known/ai-catalog.json`         |
| Chỉ mục skill           | `/.well-known/agent-skills/index.json` |
| Mô tả site cho LLM      | `/llms.txt`                            |

## Máy chủ MCP

- Điểm cuối: `POST https://www.donghanhcungban.org/api/mcp` (Streamable HTTP, JSON-RPC 2.0).
- Không cần xác thực. **Chỉ-đọc**: không công cụ nào ghi dữ liệu, gọi AI hay tốn tiền.
- Không có phiên: mỗi yêu cầu độc lập. `GET` trả 405 (không có luồng SSE).
- Giới hạn: 60 yêu cầu/phút/IP; vượt thì HTTP 429.

Công cụ:

| Tên                 | Đầu vào                            | Trả về                                         |
| ------------------- | ---------------------------------- | ---------------------------------------------- |
| `get_site_overview` | —                                  | Mô tả site dạng Markdown (nội dung `llms.txt`) |
| `list_subjects`     | —                                  | Các môn học: mã, tên, mô tả, URL               |
| `search_site`       | `query` (bắt buộc), `limit` (1–10) | Các trang khớp từ khoá: tiêu đề, URL, mô tả    |

Ví dụ:

```bash
curl -s https://www.donghanhcungban.org/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_site","arguments":{"query":"luyện nói tiếng Anh"}}}'
```

## API HTTP công khai

- `GET /api/health` — `{"status":"ok","uptime":…,"time":"…"}`. Dùng để kiểm tra dịch vụ còn sống.
- `GET /api/plan-prices` — bảng giá VIP hiện hành (kèm khuyến mãi nếu đang hiệu lực). Giới hạn
  30 yêu cầu/phút/IP.

Đặc tả đầy đủ ở `/openapi.json`. Giá trị tiền là **VND**.

## Lưu ý

- Gặp HTTP 429 thì giảm tần suất; không quét dồn dập.
- Nội dung học (bài, từ điển, đề) thuộc về DHCB và các nguồn được ghi trên từng trang — xem điều
  khoản trên website trước khi sao chép hàng loạt.
