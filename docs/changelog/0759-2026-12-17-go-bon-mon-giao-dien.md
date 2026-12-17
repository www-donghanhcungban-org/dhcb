# 0759 · Gỡ bốn môn khỏi danh mục, điều hướng và giao diện (S1)

Ngày 17/12/2026 · PR chờ số · theo [đặc tả S1](../specs/2026-12-17-go-bo-bon-mon.md)

Người học chỉ còn thấy Tiếng Anh và Lập trình ở danh mục môn, hub, Bắt đầu, onboarding,
Hôm nay, ôn tập, sổ lỗi, tiến độ, Bạn Đồng Hành, quản trị và WebMCP. Mở trực tiếp
`/goc-hoc-tap/<môn đã gỡ>/bai-hoc|on-tap` hiện "Môn học này không còn mở" kèm lối về
`/goc-hoc-tap`, không tải bài và không gọi AI.

## Quyết định

- **Tách S2 khỏi PR này.** Cây làm việc tiếp quản có lẫn phần S2 (gỡ ba API, 410 ở
  `/api/learning/evidence`, lọc thẻ ôn ở `progress.ts`, `learner-intent`, `guestProgress`).
  Đặc tả S2 vẫn là bản nháp, và chặn bằng chứng làm lượt giới thiệu đang chờ không đủ điều
  kiện xét thưởng — việc chủ dự án chưa duyệt. Phần đó cất vào `git stash`
  (`S2-chan-ghi-cu`), chưa đưa lên nhánh. Đường lùi: `git stash pop`.
- Ghi nhận sẵn cho S2: bản nháp lọc **cả tiền tố `stem:`**, trong khi khoá thẻ có dạng
  `stem:<môn>:<bài>:<chỉ số>`. Phải lọc theo mã bốn môn, không lọc cả tiền tố.

## Sửa trong lúc tiếp quản

- Ảnh chụp 1440/390 px lộ `/goc-hoc-tap` vẫn mời "Giải bài tập Toán 12 từng bước", thẻ Lập
  trình mang nhãn sai "Theo khối lớp" và thiếu icon/màu riêng. Đã bỏ lối tắt Toán, đặt nhãn
  "Theo bậc P1–P6" và thêm ca `Subjects.test.tsx` chặn tái phát.
- Hai ca quét trợ năng `/admin-s` (theme `blue-sky`, `kid`) đỏ vì nút cầu dao dùng
  `text-white` trên nền cố định, bị đảo thành màu tối ở theme sáng. Lỗi có sẵn, trước đây
  chưa test nào quét tab mặc định. Đổi sang `text-[#fff]`.
- `docs/FEATURE-MAP.md` sinh lại theo mã S1 (bản trong cây làm việc phản ánh cả phần S2).

## Bằng chứng (trên trạng thái cuối, chạy lại sau mọi sửa)

- `npm run build`, `typecheck`, `lint` (0 cảnh báo), `format:check`: đạt.
- `npm test -- --maxWorkers=6`: 23.216 đạt, 36 bỏ qua, 0 lỗi.
- E2E Chromium tập trung (`mon-da-go`, `mistake-bank`, `review-hub`, `home-quick-ask`,
  `onboarding-by-subject`): 31/31. Quét a11y A/AA và AAA các ca môn đã gỡ, admin và
  `on-tap`: 0 vi phạm sau sửa.
- Ảnh chụp sau ở 1440 và 390 px cho Góc học tập, Bắt đầu, thông báo môn đã gỡ và Ôn tập.
  **Chưa chụp ảnh "trước"** (cần dựng lại bản HEAD); chưa chạy toàn bộ E2E — CI chạy
  chia mảnh.

## Còn lại

S2–S5 chưa làm. Chờ chủ dự án: phạm vi ứng dụng đời sống/phòng trí nhớ dùng chung, cách
bảo toàn thưởng giới thiệu đang chờ, phạm vi xoá dữ liệu trên thiết bị. Chip "Khoa học
STEM" ở hub nay chỉ lọc ra Lập trình (đặc tả giữ `category=stem`).

Hoàn tác: revert PR này; phần S2 vẫn nằm riêng trong stash.
