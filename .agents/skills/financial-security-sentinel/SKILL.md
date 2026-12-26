---
name: financial-security-sentinel
description: 'Kỹ năng Nghiệp vụ Tài chính, Thanh toán, Kiểm soát Chi phí AI & Bảo mật (Financial Integrity, Billing, SePay Webhook, đếm lượt AI, Zero-Trust Auth, OWASP). Kích hoạt khi đụng tới thanh toán, gói cước, webhook ngân hàng, cấp quyền/entitlements, chi phí token LLM, xác thực auth, cookie/token và bảo mật dữ liệu.'
---

# FINANCIAL INTEGRITY, BILLING & SECURITY SENTINEL

Vùng **dừng và hỏi** (CLAUDE.md mục 12): thanh toán, dữ liệu người dùng thật, quyền truy cập. Rà diff bằng
`security-reviewer` + `silent-failure-hunter` (fail-open) + `database-reviewer` (SQL/migration). Skill lệch mã thì
**mã thắng**.

## 1. Thanh toán SePay (đã ngừng bán)

Dự án **miễn phí toàn bộ**, không bán gói: `POST /api/checkout` trả 410; webhook chỉ xử lý đơn tạo trước đó.
`packages/core-billing/plan.ts` còn giá trị `free`/`vip` cho dữ liệu cũ (`plus`/`pro` đọc thành `vip` tới hết
`plan_expires_at`), không còn quyết định hạn mức AI; chu kỳ ở `packages/core-billing/prices.ts`.

Webhook `apps/server/src/api/billing/payment-webhook.ts`:

1. `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>`, so bằng `timingSafeEqual` (`packages/core-billing/sepay.ts`);
   sai → 401 + `logSecurityEvent`.
2. Bỏ tiền RA; tách mã từ code/content; không khớp đơn → 200 + log UNMATCHED.
3. Đơn `paid` đúng mã giao dịch này → 200 (idempotent).
4. Đơn `cancelled` · `user_id` null · `paid` bằng mã khác/khớp tay → `payment_refunds` (ON CONFLICT DO NOTHING),
   200, không cấp gói (mã đang là chứng từ đơn KHÁC ⇒ chỉ log). Lỗi CSDL → 500 để SePay gửi lại.
5. Quá hạn + ân hạn 24h → `late_review`; chuyển thiếu → `underpaid_review`; giữ `pending`, 200. Hai nhánh: khoá
   dòng đơn, đọc lại trạng thái; mã đơn khác ⇒ chỉ log; lỗi CSDL → 500.
6. `withTransaction`: `UPDATE payments SET status='paid' … AND status='pending'` (rowCount=0 → đọc lại; vừa bị
   huỷ/ẩn danh/trả bằng mã khác → `payment_refunds` cùng transaction; cùng mã → dừng) + `grantPlanDays` cùng
   transaction.
7. 200 (lỗi 23505 trùng `provider_txn_id` = đã xử lý).

### Bất biến

1. Xác thực trước khi tin payload. SePay **không** ký HMAC.
2. Chống trùng hai lớp: `WHERE status='pending'` + `UNIQUE provider_txn_id`. SePay retry tới 7 lần, nhánh đã xử
   lý phải trả 200.
3. Đánh dấu trả và cấp gói trong CÙNG transaction.
4. Lệch (thiếu/quá hạn) không tự cấp: ghi dòng cần đối chiếu (migration `0100`), không cộng dồn khoản thiếu;
   chuyển đủ sau (còn hạn) vẫn khớp. Khoá `for no key update`, không `for update` (khoá chéo FK của
   `payment_refunds`).
5. Tiền cho đơn đã huỷ/không chủ → hàng chờ hoàn (migration `0090`):
   - Người dùng huỷ qua `POST /api/payment-cancel` (UPDATE `user_id = <phiên> and status='pending'`).
     `public.payment_refunds` UNIQUE `(provider, provider_txn_id)`, không lưu nội dung CK. Admin hoàn tay rồi
     `mark-refunded` (ghi chú bắt buộc); trigger đóng MỘT CHIỀU `needed → refunded | not_needed`, cấm sửa/xoá.
     Khớp tay (`manual-match`) đơn `cancelled` bị chặn.
   - `paid` mà giao dịch mã khác → `duplicate_payment` (migration `0099`); đơn khớp tay (`MANUAL_…`/trống) →
     `manual_match_review`.
   - `mark-not-needed` (ghi chú bắt buộc) CHỈ cho `REFUND_REVIEW_REASONS`
     (`packages/core-contracts/paymentCancel.ts`: `manual_match_review`, `underpaid_review`, `late_review`), CHECK
     CSDL canh. Cột `refunded_*`/`refund_note` dùng chung ⇒ tính tiền đã hoàn phải lọc `status='refunded'`.
   - Khớp tay không tự đóng dòng; API trả `openRefunds`, `refundedRefunds`. Tiêu chí hoàn: khoản đã được TÍNH cho
     đơn chưa (không phải "đơn đã có khoản khác").
   - Mã là `provider_txn_id` đơn khác ⇒ log `SEPAY_PAYMENT_TXN_OF_OTHER_ORDER` (trừ `cancelled_by_user`,
     `account_deleted`); không mã đơn/sai mã ⇒ log `SEPAY_WEBHOOK_UNMATCHED`.
6. Xoá tài khoản bị chặn khi còn đơn `pending` sống (`LIVE_PENDING_CONDITION_SQL` ở
   `packages/core-billing/paymentCancel.ts`, dùng chung cho `deleteAccount`, UI, ân hạn webhook); người dùng tự gỡ
   bằng nút huỷ đơn có tick xác nhận.

## 2. Không còn quyền lợi để thưởng

`docs/specs/2026-12-26-bo-goi-theo-tai-khoan.md`: đã xoá thưởng "ngày VIP", dùng thử, tự cấp VIP, job hạ gói, cấp
gói tay ở `/admin`.

1. Mời bạn (`apps/server/src/api/_lib/referral.ts`): chỉ đánh dấu `rewarded_at` khi email đã xác minh + bài do
   server chấm; mỗi thiết bị một lượt; tra `packages/core-billing/erasedBenefitLedger.ts`. **Không tính lượt mời
   từ thứ client tự khai.**
2. `grantPlanDays` (`packages/core-billing/planGrant.ts`) chỉ để đối soát đơn cũ; đừng viết đường cấp gói mới.
3. Streak freeze: chỉ mảng `streak_freeze_dates` (`apps/server/src/api/core/progress.ts`).

## 3. Chi phí AI

1. Mọi lệnh gọi AI qua `checkAndConsumeUsage` (`packages/core-billing/usage.ts`): email đã xác minh không giới
   hạn (vẫn ghi sổ); chưa xác minh **30 lượt/ngày** (`UNVERIFIED_DAILY_LIMIT`, hằng số, ngày giờ VN); khách có hạn
   mức thử riêng. Lỗi CSDL ⇒ từ chối (fail-closed). `refundUsage` phải truyền lại `day` lúc trừ. TTS cache MISS ở
   `/api/tts`, `/api/pronunciation` trừ lượt `speaking` trước khi gọi provider; HIT miễn phí.
   **Phanh khẩn:** `aiCircuitBreaker` (`/api/admin-settings`, `0005_ai_circuit_breaker.sql`) chặn mọi lệnh AI.
2. Model do server quyết (`packages/core-ai/aiConfig.ts`); đổi model/prompt → `npm run eval:tutor` /
   `npm run eval:code-feedback`.
3. Prompt caching: `packages/core-ai/chatProviders.ts` (`cache_control`); theo dõi
   `packages/core-ai/capabilityCostTracker.ts`.
   **CHƯA CÓ:** trần USD/ngày và tự hạ model (`checkBudgetExceeded` chưa nơi nào gọi).

## 4. Zero-Trust & riêng tư

1. `validateAuth(req)` ở mọi handler nhạy cảm; **CẤM** tin `userId` từ body/query (IDOR). Không có RLS.
2. Key qua biến môi trường; đọc `.env` phải hỏi; log không chứa token/key.
3. Ẩn danh trước khi gửi API ngoài khi được; audio cache R2 mã hoá AES-256-GCM
   (`packages/core-ai/fileStorage.ts`).
