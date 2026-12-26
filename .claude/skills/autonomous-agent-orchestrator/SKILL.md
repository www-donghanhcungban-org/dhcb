---
name: autonomous-agent-orchestrator
description: 'Kỹ năng Nghiệp vụ Tác tử AI trong sản phẩm: đề xuất hành động có xác nhận (ProposedAction), điều phối agent nhiều bước, phân rã mục tiêu (Goal AutoPilot), giới hạn ngân sách/bước và người-xác-nhận. Kích hoạt khi xây hoặc sửa luồng Companion đề xuất/thực thi hành động, studio Điều phối Agent, hoặc bất kỳ vòng lặp AI tự chạy nhiều bước nào.'
---

# AUTONOMOUS AGENT ORCHESTRATION & RELIABILITY

Cho tác tử AI **trong sản phẩm** (subagent Claude Code ở `.claude/agents/`). Skill lệch mã thì **mã thắng**.
**KHÔNG tồn tại:** đồng thuận Delphi (`multiAgentConsensusService.ts`), `dynamicToolSynthesizer.ts`,
`remConsolidationService.ts`, trần $0,02/phiên.

## 1. Đề xuất hành động có xác nhận

`packages/core-personal/proposedActionService.ts` (API `/api/proposed-actions`, hợp đồng
`packages/core-contracts/proposedAction.ts`): Companion đề xuất, người dùng xác nhận/từ chối
(`handleConfirmAction`/`handleRejectAction`), rồi mới thực thi. **Lập kế hoạch ≠ Thực thi ≠ Đổi trạng thái.**

## 1b. Lớp an toàn khủng hoảng

`packages/core-ai/safetyGuard.ts` chạy TRƯỚC khi sinh trả lời mỗi lượt Companion và `/api/agent` có chữ người học
(`packages/core-ai/agentSafety.ts`): từ khoá tất định + Claude Haiku (route `safety`, ≤ 3 lượt gần đây). Mức cao
hơn thắng; Haiku hỏng thì về từ khoá, **không mở vì AI hỏng**. Giữ: `concern`/`imminent` không lập kế hoạch tác
vụ; `imminent` trả `IMMINENT_SAFETY_REPLY` (không LLM), không lưu transcript, hoàn lượt. Số 111/115/Ngày Mai ở
`packages/core-contracts/companionSafety.ts` (đổi số phải đổi ghi chú nguồn). Prompt:
`packages/core-personal/companionPrompt.ts` (dữ liệu người dùng bọc thẻ mã ngẫu nhiên, là DỮ LIỆU).

## 2. Studio điều phối agent — ĐÃ GỠ

`apps/server/src/api/platform/agent-orchestrator.ts` trả 501 `AGENT_ORCHESTRATOR_UNAVAILABLE`. **Đừng dựng UI
"agent đã chạy" khi chưa thực thi thật**; làm thật cần đặc tả, mỗi bước: đếm lượt (`checkAndConsumeUsage`), Zod,
ghi trạng thái đúng như xảy ra, giới hạn token/chi phí/thời gian thi hành thật.

## 3. "Thẻ hôm nay"

`packages/core-personal/companionDailyCards.ts` + `/api/companion-cards` +
`apps/dhcb/src/components/CompanionStudios/CompanionDailyCards.tsx`: ≤ 3 thẻ/ngày (giờ VN, CSDL giữ trần), tất
định từ dữ liệu thật, không AI; 👎 tắt loại thẻ 7 ngày; thẻ chỉ dẫn trang, không thực thi. Nhắc nghỉ cho trẻ:
`apps/dhcb/src/lib/companionBreakReminder.ts` (client, chỉ `nhi_dong`/`thieu_nien`).
CHƯA CÓ: push/email, câu chữ do AI.

## 3b. Action Canvas (mẫu "AI đề xuất, người xác nhận")

Đặc tả `docs/specs/2026-10-09-action-canvas-phan-ra-muc-tieu-ai.md`.

- `POST /api/action-canvas?action=synthesize`: 1 lời gọi `generateChatText`, trần
  `GOAL_DECOMPOSITION_MAX_TOKENS`, không tự thử lại; prompt `packages/core-personal/actionCanvasPrompt.ts` (mục
  tiêu bọc `<muc_tieu>`).
- `checkAndConsumeUsage(userId,'chat')`, **hoàn** khi provider không trả lời/đầu ra hỏng/lỗi sau trừ. Chống đua
  `tryAcquireFeatureLock` (`packages/core-db/featureState.ts`), request thứ hai 409 không trừ. Rate limit IP +
  người dùng.
- `parseGoalDecomposition` (`packages/core-personal/goalDecomposition.ts`): Zod strict, 2–8 bước, DAG, sâu ≤ 4,
  không link, miền `learning`/`work`/`general`. Hỏng ⇒ 502 + hoàn, **không** khung mẫu.
- Không lưu ở server; người dùng sửa rồi tự Lưu; không bước nào được thực thi.
- `npm run eval:action-canvas` tốn phí, chạy tay khi sửa prompt/bộ kiểm.

## 4. Rào chắn cho mọi vòng lặp tự chạy

1. Giới hạn bước cứng (5–10); cấm đệ quy vô hạn.
2. Đếm lượt (fail-closed), tôn trọng `aiCircuitBreaker`; chưa có trần USD, muốn có thì làm thật.
3. Người xác nhận cho đổi vĩnh viễn dữ liệu, gửi email thật, giao dịch.
4. Đầu ra AI là dữ liệu chưa tin: Zod + luật nghiệp vụ trước khi ghi (`principal-engineer-architect` mục 5).
5. Không hiện `completed` cho thứ chưa xảy ra.

**CHƯA CÓ (cần đặc tả + `/consult`):** đa tác tử đồng thuận, sinh và chạy mã do AI viết (cần sandbox), tác vụ đêm
gom ký ức.
