# 0719 — 2026-12-07 — Duyệt độc lập vòng 3 của AUD-SEC-011, nâng SHA quét sổ audit (chỉ tài liệu)

## Yêu cầu

Trả nợ review (ADR-0031) cho bản sửa AUD-SEC-011 sau khi #1539 vào `main` (`955804d`). Đợt này **chỉ tài liệu**.

## Đã làm

- Reviewer độc lập (Opus 5.5, effort max) duyệt riêng diff `191750d..955804d` (`routes.ts`, `requestBodyErrors.test.ts`):
  **APPROVE**, 0 🔴 / 0 🟠 / 2 🟢. Đã xác nhận: `inflate: false` có hiệu lực và trả 415 qua handler sẵn có ở cả 3 route; thân
  không nén và header vắng vẫn đi qua; không còn route thân lớn nào bỏ qua `largeJson`; câu "không client nào gửi
  `Content-Encoding`" đúng (grep rộng hơn của tôi: `apps/dhcb/src`, `apps/hub/src`, `packages`, `e2e`, `scripts`, `public`).
- Nâng SHA quét của 12 nhóm trong `docs/ops/AUDIT-STATUS.md` từ `a22f984…` lên `955804d…`; ghi kết quả duyệt vào ghi chú
  AUD-SEC-011.

## Quyết định

- **Không sửa hai điểm 🟢 của reviewer trong đợt này:** (1) ca đối chứng "thân không nén vẫn qua" chỉ kiểm status khác 415/400
  nên chưa ghim 200 (413/403/500 vẫn xanh); (2) chưa có ca `Content-Encoding: identity` tường minh. Cả hai là test yếu, không
  phải lỗ hổng: ca gzip vẫn kiểm đúng 415 + thân phản hồi. Sửa test sẽ đổi file ngoài tài liệu sau SHA đã duyệt và tạo lại nợ
  review ở vòng nữa. _Lùi/việc sau:_ làm khi chạm lại `requestBodyErrors.test.ts` (kèm test cấu trúc bắt route thân lớn mới
  gọi `express.json` trực tiếp, góp ý của reviewer).

## Bằng chứng

- `xt.py audit check docs/ops/AUDIT-STATUS.md` (kết quả ở mô tả PR). Reviewer chạy `requestBodyErrors.test.ts` ở HEAD `955804d`: 41/41 xanh.
- Chưa làm: probe đột biến thật (reviewer bị guard chặn ghi file nên chỉ đột biến tư duy); đối chiếu `TRAPS.md` ở vòng này.

## Còn chặn `release-check`

AUD-SEC-005 (🟠 mở), `BLUEPRINT.md`; AUD-HAR-003 theo ghi chú của sổ. Việc tay khác: AUD-SEC-012 (nginx `limit_req`), gỡ rule
`gh pr merge` khỏi `permissions.ask`, đồng bộ `AGENTS.md` với L3.
