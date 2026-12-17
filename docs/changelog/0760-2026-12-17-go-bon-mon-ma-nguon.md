# 0760 · Gỡ hẳn mã, nội dung và kiểm thử của bốn môn Toán, Vật lí, Hoá học, Sinh học (S2+S3)

Ngày 17/12/2026 · PR #1589 · theo [đặc tả](../specs/2026-12-17-go-bo-bon-mon.md) và
[goal](../goals/2026-12-17-go-bo-bon-mon.md)

Chủ dự án yêu cầu: _"chỉ giữ lại những thứ còn liên quan đến dự án hiện tại (môn tiếng Anh, lập
trình...), những thứ không liên quan xoá luôn"_. Đợt này thi hành phần **mã, nội dung, kiểm thử,
tài liệu sống và công cụ** của yêu cầu đó, trên nền S1 (0759). **Không đụng dữ liệu thật.**

## Đã xoá

- **5 gói npm:** `subject-math`, `subject-physics`, `subject-chemistry`, `subject-biology` và
  `core-grading` (engine chấm của riêng bốn môn). `package-lock.json` chỉ bớt 40 dòng.
- **Giao diện và máy chủ:** trang bài/ôn/chi tiết môn STEM, Bảng nháp STEM (Scratchpad), giải bài
  bằng ảnh (Vision Solver), bảng duyệt chuyên môn của quản trị, ba API (`stem-scratchpad`,
  `vision-solve`, `admin-stem-review`), engine chấm STEM, bộ nạp bài lười.
- **Hợp đồng/kiểm thử/công cụ:** 5 script sinh chỉ mục và hàng đợi duyệt, 4 file hàng đợi duyệt
  nội dung (`docs/audit/review-queue/`), cụm hợp đồng duyệt bài (`lessonReview*`), bộ luật hoàn
  thành STEM (`completionRules`), 5 spec E2E chỉ dành cho STEM, spec `lesson-animation-zoom` (chỉ đo trên bài Sinh; nút "Xem lớn"
  vẫn được `lesson-animation-replay` phủ trên bài Lập trình), skill `stem-science-reasoning-master`.
  Các spec dùng chung (trợ năng, điều hướng, ôn tập, hồ sơ…) được chuyển sang Lập trình/Tiếng Anh.

## Thay đổi hành vi (cần biết)

- **Ý định học** chỉ nhận `english`/`programming`; trường `grade` bỏ. Dữ liệu cũ (CSDL, thiết bị)
  vẫn đọc được qua `readStoredLearnerIntent`: bỏ môn đã gỡ, giữ phần còn lại, hết môn thì hỏi
  lại người học. **Ghi** vẫn chặt: mã môn đã gỡ bị từ chối (400).
- **Thẻ ôn** có khoá `stem:<môn đã gỡ>:…` bị lọc khỏi hàng đợi và khỏi gộp khách → tài khoản
  (`retiredSubjects.ts`). Khoá `stem:` của môn khác vẫn giữ nguyên. Dữ liệu trên thiết bị
  **không bị xoá**, chỉ không hiện.
- `/api/learning/evidence` trả **410 `SUBJECT_RETIRED`** cho môn đã gỡ; hành động hội thoại CEFR
  của Tiếng Anh giữ nguyên.
- Chip "Giải Toán & STEM" ở ô hỏi nhanh đổi thành "Hỏi bài Lập trình" (dẫn tới môn Lập trình).
- Trang Giới thiệu, FAQ trong `index.html`, hub, `llms.txt`, skill công khai cho tác tử AI và
  mô tả công cụ WebMCP không còn nhắc bốn môn.

## Lỗi có sẵn lộ ra và đã sửa

- Trang Sổ lỗi, ở chế độ có dữ liệu, rớt **WCAG AAA** (chữ đỏ 5,91:1; chữ gợi ý sửa 6,96:1;
  hai nhãn nhỏ 6,55:1 ở theme tối). Trước đây cổng a11y chỉ quét trạng thái rỗng nên chưa thấy.
  Sửa token chữ (không nới cổng): `red-800`/`accent-900` ở theme sáng, `text-content-secondary` cho
  nhãn. Test a11y "lọc Sổ lỗi theo Tiếng Anh" nay gieo một lỗi mẫu (`e2e/helpers/mistakes.ts`)
  để quét đúng trạng thái đó; trước đó nó hết hạn 30 giây trên CI vì chờ tab không tồn tại.
- Ngân sách bundle: sau khi xoá mã, `useLang` thành chunk khởi động riêng. Thêm glob
  `dist/js/useLang-*.js` vào nhóm "Initial JS" của `.size-limit.json`, **giữ trần 160 kB**
  (đo 142,9 kB).

## Hai cổng CI lộ ra khi CI chạy lần đầu (sửa trong cùng PR)

- **`check:specs`** đỏ vì 43 đường dẫn trong bảy đặc tả STEM còn ghi "Approved for implementation"
  trong khi mã đã xoá. Đổi trạng thái của bảy đặc tả đó thành "Superseded 2026-12-17" (giữ lịch
  sử trong ngoặc); không đổi script.
- **"Ngân sách chunk chương bài học" (`npm run size:chunks`)** đỏ vì chỉ đo chunk `sinh|hoa|ly|toan*.js`
  của bốn môn đã xoá — không còn gì để đo, và chính script này cố ý đỏ khi không thấy chunk nào.
  Gỡ cổng (script, lệnh `size:chunks`, bước trong `ci.yml`, dòng trong `build-error-resolver`).
  **Không** nới ngân sách nào khác: `size-limit` giữ trần 160 kB, độ phủ giữ sàn 94/90/94/94. Đường
  lùi: revert PR; nếu sau này có môn mới nạp bài bằng chunk JS thì tạo lại cổng với tiền tố mới.
- CodeQL báo 5 cảnh báo mức cao ở `companionBreakReminder.ts`, `useChat.ts`, worker chạy mã…:
  đều ở file PR này không sửa; `main` đang có sẵn 78 cảnh báo mức cao mở. Không phải check bắt buộc.

## Giữ lại có chủ đích (quyết định + đường lùi)

- **Hợp đồng bằng chứng `stem_lesson_check`, cột/bảng CSDL, khoá lưu trữ khách `dhcb_evidence_*`,
  bảng `stem_lesson_reviews` trong luồng xoá tài khoản:** là dữ liệu đã lưu và đường dọn dữ liệu;
  xoá mã đọc chúng sẽ để lại dữ liệu mồ côi hoặc làm hỏng việc xoá tài khoản.
- **Thưởng giới thiệu (`referral.ts`):** điều kiện vẫn là email đã xác minh VÀ (bằng chứng STEM đã
  đạt HOẶC bài thi CEFR đã xác thực). Hệ quả thật: người được mời **không thể tạo bằng chứng STEM
  mới**, và nộp bài STEM không còn kích hoạt xét thưởng. Nhánh bài thi CEFR vẫn kích hoạt. Người
  được mời đã có bằng chứng STEM đạt nhưng chưa nhận thưởng sẽ chỉ được xét lại khi họ đạt một
  bài thi CEFR. **Chưa đo trên dữ liệu thật; chủ dự án cần quyết** có cho phép hoạt động Lập
  trình đủ điều kiện xét thưởng hay không (đụng quyền lợi VIP nên không tự đổi).
- **Ứng dụng đời sống / Phòng trí nhớ / Thư viện kiến thức** (10 thí nghiệm, chủ đề
  `stem_laboratory`): nội dung dùng chung, không thuộc riêng bốn môn → chờ chủ dự án.
- **Tài liệu lịch sử** (changelog, spec, research, `docs/ux-upgrade/s09-s12/`): giữ làm bằng
  chứng, vì `check:specs` và nhiều nhật ký trỏ tới.
- **Cột `learner_intent.grade`:** để nguyên, luôn ghi `NULL` (thêm-bớt cộng dồn, không migration).

## Chưa làm (cần chủ dự án duyệt trước)

S4 (dọn dữ liệu trên thiết bị) và S5 (dọn dữ liệu máy chủ, sao lưu) — xoá dữ liệu thật, không
đảo ngược. Cổng chuyển đổi `git stash` `S2-chan-ghi-cu` đã dùng hết (đã gộp vào đợt này).

## Bằng chứng

Chạy trên trạng thái cuối ở máy:

- `npm run build`, `typecheck`, `lint` (0 cảnh báo), `format:check`: đạt.
- `npm run test:coverage`: 981 file đạt, 22.043 test đạt, 37 bỏ qua, 0 lỗi; độ phủ 96,05% câu
  lệnh / 92,15% nhánh / 96,55% hàm / 96,73% dòng (sàn 94/90/94/94).
- `npm run size`: 142,9 kB / trần 160 kB, 11 chunk khởi động đều được đếm.
- `npm ci --dry-run`: thành công với `package-lock.json` đã cắt tay (chỉ xoá 40 dòng; npm cục bộ
  làm rơi các dòng `libc` nên không dùng `npm install` để sinh lại).
- E2E Chromium toàn bộ (lần đầu): 1.371 đạt, 3 bỏ qua, 33 đỏ — toàn bộ do spec còn chờ chữ
  "Toán", ô chọn "Toán học" hoặc nút "Mở bảng nháp". Đã sửa; chạy lại ba file đó: 40/40 đạt.
  Các ca sửa trước đó (a11y Sổ lỗi, home-clarity, modal-sticky-header…) đạt khi chạy riêng.
  **Chưa chạy lại toàn bộ E2E sau lần sửa chữ giao diện cuối** (Landing, ô hỏi nhanh, Practice,
  lời chào Bạn Đồng Hành, tiêu đề studio) — CI chạy chia mảnh.
- Ảnh chụp Tầng 8b 1440/390 px cho `/luyen-tap`, `/bat-dau`, Trang chủ đã xem; lộ thêm hai chuỗi
  cũ ("bẫy biến đổi Toán - Lý - Hóa", gợi ý ô nhập) và đã sửa. Chưa có ảnh "trước".

Hoàn tác: revert PR; không có migration, không có thay đổi dữ liệu.
