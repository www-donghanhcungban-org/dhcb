# Runbook S5 — dọn dữ liệu máy chủ của bốn môn đã gỡ

Áp dụng cho [đặc tả gỡ bốn môn](../specs/2026-12-17-go-bo-bon-mon.md) mục S5. Công cụ:
`npm run retire:subjects` (`scripts/retire-subjects-data.ts`, lõi ở `scripts/lib/retireSubjectsData.ts`).

**Tự chạy cuối `scripts/deploy.sh`** (chủ dự án chốt 2026-12-17: "cho chạy auto khi deploy xong"),
sau khi PM2 reload để mã chặn ghi cũ đã phục vụ. Chế độ `--auto` tự `pg_dump` sáu bảng sắp sửa
vào `$RETIRE_BACKUP_DIR` (mặc định `~/dhcb-retire-backups`, thư mục 0700, file 0600, KHÔNG tự xoá),
kiểm `pg_restore --list` đủ sáu bảng rồi mới dọn. Không còn gì để dọn thì không dump, không ghi.
Lỗi sao lưu ⇒ không ghi gì và deploy vẫn xong (chỉ cảnh báo). Tắt tạm: `SKIP_RETIRE_SUBJECTS=1`.
Chạy thật là thao tác **không đảo ngược**: sau lần dọn đầu, **giữ file dump** theo thời hạn giữ
dữ liệu cá nhân rồi mới xoá, và nhớ máy chủ cần `pg_dump`/`pg_restore` trên `PATH`.

Quy trình thủ công bên dưới dùng khi muốn chạy ngoài deploy hoặc muốn thử phục hồi đầy đủ.

## Nó làm gì (và KHÔNG làm gì)

Xoá/sửa, theo lô nhỏ, mỗi lô một giao dịch, chạy lại an toàn:

| Bảng                                    | Hành động                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `platform.completion_evidence`, `state` | xoá hàng có `subject_id` thuộc bốn môn (**trừ người được bảo vệ**, xem dưới) |
| `public.stem_lesson_reviews`            | xoá hàng có `mon` thuộc bốn môn                                              |
| `platform.feature_state`                | xoá riêng `feature = 'stem_scratchpad'`                                      |
| `personal.learner_intent`               | hỗn hợp: giữ thứ tự môn còn mở, `grade = NULL`; chỉ môn cũ: xoá hàng         |
| `english.learning_progress.srs`         | gỡ khoá `stem:<môn đã gỡ>:<bài>:<n>`, `version + 1` một lần/hàng             |

**Không** drop bảng; **không** đụng sổ hạn mức/lượt dùng/thưởng/thanh toán, `english.mistakes`,
`programming.*`, CEFR, `sync_receipts`/`sync_conflicts`. Khoá `stem:` lạ được **giữ nguyên**.

**Người được bảo vệ:** người được mời đang chờ thưởng (`rewarded_at` và `reward_blocked_at` đều
rỗng) mà còn bằng chứng STEM đạt do máy chủ chấm — đúng điều kiện `rewardReferralIfEligible` còn
đọc. Bằng chứng + trạng thái của họ được **giữ**; công cụ chỉ báo số lượng. Việc có thưởng cho họ
hay không là quyết định riêng của chủ dự án (không do công cụ này quyết).

## Quy trình

1. **Chạy khô trên DB cô lập trước** (bản phục hồi của bản sao lưu gần nhất) và đọc số liệu:
   `RETIRE_DATABASE_URL=… npm run retire:subjects`. Mặc định không ghi gì.
2. **Sao lưu và THỬ PHỤC HỒI:** `pg_dump -Fc` rồi `pg_restore --exit-on-error` vào DB trống thứ
   hai; so các chỉ số trong [kiểm kê](../research/2026-12-17-kiem-ke-go-bon-mon.md). Chưa phục hồi
   thử được thì **dừng**.
3. Kiểm `PR #1589` (và các bản triển khai sau đó) đã chạy production: chặn ghi cũ phải có hiệu
   lực trên mọi tiến trình trước khi dọn (`/api/learning/evidence` trả 410 cho bốn môn).
4. **Chạy thật** (một người, ngoài giờ cao điểm):
   `npm run retire:subjects -- --apply --yes --backup-verified --batch=200`.
   Công cụ in số trước, số theo lô, số sau. Kết quả mong đợi: mọi mục "sẽ …" về 0; "giữ lại"
   không đổi.
5. **Chạy lần hai** (khô) để chứng minh không còn gì và không đổi gì. Lưu kết quả vào nhật ký vận hành.

## Dừng và phục hồi

- Lỗi giữa chừng: lô đang chạy tự rollback; chạy lại lệnh sẽ tiếp tục từ chỗ còn hàng khớp.
- Sai lệch dữ liệu giữ lại: dừng, phục hồi vào DB cô lập, so thay đổi phát sinh rồi mới đề nghị
  khôi phục có chọn lọc. **Không ghi đè toàn bộ DB đang chạy.**
- Sao lưu cũ vẫn chứa dữ liệu đã xoá: xem thời hạn lưu (`BACKUP_KEEP_DAYS`, cron `-mtime`) và áp
  lại công cụ nếu phục hồi từ bản cũ.

## Đã thử

Test `scripts/retire-subjects-data.test.ts` chạy trên PostgreSQL 16 thật cô lập (đặt
`RETIRE_TEST_DATABASE_URL`, CI không có biến này nên bỏ qua): kiểm lô 1 hàng, giữ khoá lạ và thẻ
khác, `version` +1 đúng một lần, giữ người được bảo vệ, không đụng `cefr_assessment_v1`, chạy lần
hai không đổi gì. **Chưa chạy trên dữ liệu thật.**
