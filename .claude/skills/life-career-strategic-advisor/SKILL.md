---
name: life-career-strategic-advisor
description: 'Rào chắn & phạm vi còn lại của mảng "chiến lược cuộc sống/sự nghiệp" sau khi ba trụ Career · Startup · Life bị xoá: Action Canvas, sổ quyết định (Decision Ledger), mục tiêu/đồ thị cá nhân. Kích hoạt khi có yêu cầu về định hướng sự nghiệp, khởi nghiệp, đời sống, tổng hợp đa miền, hoặc khi đụng Action Canvas / Decision Ledger / life-goals.'
---

# LIFE & CAREER — PHẠM VI CÒN LẠI

Ba trụ **Career · Startup · Life đã XOÁ HẲN** (ADR-0010, migration
`postgres/migrations/0085_drop_career_startup_life.sql`). Skill lệch mã thì **mã thắng**.

## 1. Rào chắn

- "Tư vấn sự nghiệp / chấm CV / kế hoạch khởi nghiệp / theo dõi đời sống" = đảo ngược ADR → hỏi chủ dự án
  (CLAUDE.md mục 12); không dựng dưới tên khác.
- Mã sót miền đã xoá thì ghi nợ hoặc gỡ, không mở rộng.
- **Không điểm tổng hợp "cuộc sống"** (HAS/LSI/CRS, xác suất, %, x/100). `GET /api/life-synthesis`
  (`packages/core-personal/lifeSynthesisService.ts`, `packages/core-contracts/lifeSynthesis.ts`) chỉ đếm 30 ngày
  (ngày học, chuỗi, bài hoàn thành lần đầu, việc/ghi chú) + nhận xét tất định có `ruleId`, không AI; POST 405. Thêm
  câu chữ: ca biên hai phía + `findForbiddenLanguage` trong `lifeSynthesisService.test.ts`. Đặc tả
  `docs/specs/2026-10-09-tong-hop-da-mien-du-lieu-that.md`.
- Nếu quay lại: giới tính không là trục kỳ vọng; kết quả chẩn đoán không bao giờ là màn hình chính
  (`docs/research/*-2026-08-23.md`).

## 2. Action Canvas

`packages/core-personal/actionCanvasService.ts`, `/action-canvas`, `apps/dhcb/src/components/ActionCanvas/`; lối
vào duy nhất là banner cuối studio "Kế hoạch".

- Chưa có canvas → `createEmptyCanvas`, hai lối "Tạo sơ đồ từ mục tiêu"/"Thêm thẻ"; **đừng** tự dựng thẻ mẫu.
- AI đề xuất phân rã (đặc tả `docs/specs/2026-10-09-action-canvas-phan-ra-muc-tieu-ai.md`): đếm lượt, kiểm DAG/
  trần, trả **chưa lưu**; thẻ: Bản nháp · người làm Bạn · tag `ai-de-xuat`, ghi "đề xuất của AI". Khuôn mẫu cố định
  `synthesizeCrossDomainGoalCanvas` đã gỡ; AI lỗi thì báo lỗi thật + hoàn lượt.
- Prompt (`packages/core-personal/actionCanvasPrompt.ts`) chỉ giới thiệu Học tập, Ghi chú; mục tiêu khác dùng miền
  `general`. AI trả `career`/`startup`/`life` bị TỪ CHỐI; canvas CŨ có các miền đó được đổi về `general` khi đọc
  (đừng bỏ bước này, nếu không lưu lại sẽ 400).
- Miền (`CanvasDomainSchema`): `learning` · `work` · `general`. Nhãn lấy từ `CANVAS_*_LABELS`, không in enum thô.
- `autoLayoutCanvasNodes` (bố cục cây), `exportCanvasToMarkdown`.

## 3. Decision Ledger — có API, chưa có UI

`packages/core-contracts/decisionRecord.ts`, `apps/server/src/api/personal/decision-ledger.ts`.
`open → decided → review_due → reviewed` (hoặc `superseded`). Lưu artifact có nguồn gốc, không lưu cả chat;
`assumptions`/`evidence` trỏ `EvidenceRef`. Quyết định tốt: bối cảnh & giả định, ≥ 2 phương án, đánh đổi, mốc xem
lại (30/90/180 ngày). Xoá qua `packages/core-personal/personErasureService.ts`.

## 4. Mục tiêu & đồ thị cá nhân

`/api/life-goals`, `/api/life-graph` (`apps/server/src/api/personal/`), bảng `personal.life_graph_*` **cố ý giữ**
(learning goal chiếu vào đó; `contextEngine` đọc theo `COMPANION_CONSENT_SCOPES.memory` =
`personal_memory.read`, `packages/core-contracts/consentGrant.ts`; scope `life_graph` cũ không cấp được). Xoá sẽ
gãy Learning + Companion, chờ quyết định riêng (`PROGRESS.md`).
