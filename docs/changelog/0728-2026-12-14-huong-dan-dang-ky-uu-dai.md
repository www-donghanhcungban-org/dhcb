# 0728 · Hướng dẫn đăng ký ưu đãi bằng tiếng Việt (Claude Sonnet, medium)

PR #1557, 14/12/2026.

Chủ dự án yêu cầu: mỗi ưu đãi đã xác minh có một trang hướng dẫn đăng ký tiếng Việt do Claude Sonnet mới
nhất viết ở mức `medium`, "mỗi một ưu đãi làm một lần, nghiên cứu thật kỹ". Đặc tả đã duyệt:
[2026-12-14-uu-dai-huong-dan-dang-ky](../specs/2026-12-14-uu-dai-huong-dan-dang-ky.md).

## Đã làm

- **Nghiên cứu kỹ** (`apps/server/src/offers/guide.ts`): với mỗi ưu đãi đọc trang chính thức và tối đa 3 trang
  con cùng tên miền (đăng ký, điều kiện, hỏi đáp), vẫn theo `robots.txt`, HTTPS, chặn chuyển hướng.
- **Một lượt `claude-sonnet-5-5` / `effort: medium` cho MỖI ưu đãi**, đầu ra ràng buộc JSON Schema, ghi token
  (`mode: offers`). Ghi `guides.json` nguyên tử sau từng bản.
- **Chống bịa:** schema chặn liên kết/email/HTML trong văn bản AI; số tiền, năm, ngày (≥ 3 chữ số hoặc có
  dấu phân cách) phải có trong văn bản nguồn; điều chưa rõ đi vào mục "Chưa rõ trên trang chính thức".
- **Tiết kiệm:** nguồn y hệt giữ bản cũ 14 ngày; nguồn đổi chỉ viết lại khi bản cũ ≥ 3 ngày.
- **Cô lập lỗi + tự viết tiếp:** giai đoạn `guideDay` chạy sau lượt quét, không bao giờ ném lỗi; khóa riêng
  theo cửa sổ 45 phút (`guides-<n>.lock`, tạo bằng `wx`) nên sau deploy tự viết mà không phải xóa khóa quét ngày.
- **API:** `GET /api/offers?guide=<id>`; 404 khi ưu đãi không còn hiển thị hoặc chưa có hướng dẫn.
- **Giao diện:** route `/uu-dai/:id` (`OfferGuide.tsx`), nút "Hướng dẫn đăng ký" trên từng thẻ; cảnh báo phí
  tách thành `OfferWarning.tsx` dùng chung. Mã chương trình lạ chuyển thẳng về danh sách, không gọi API.
- `scan.ts`: xuất `download`/`twice`/`agent` và tách `readableText` để dùng chung (hành vi quét không đổi).

## Quyết định cần biết

Đặc tả gốc cấm model "viết trực tiếp nội dung công khai"; chủ dự án cho phép riêng cho hướng dẫn này. Đường
lùi: revert PR, `guides.json` bị bỏ qua, danh sách ưu đãi không đổi. Rủi ro còn lại: AI tóm tắt sai ý trang
chính thức dù đã qua kiểm số liệu, nên trang luôn ghi "AI tóm tắt ngày…, đối chiếu trang chính thức".

## Bằng chứng

- `guide.test.ts` (16 test) và `OfferGuide.test.tsx` (6 test) mới; phá thử 5 chỗ của `guide.ts` (số trang con,
  ngưỡng bám nguồn, luật làm mới, effort, kiểm robots) đều làm test đỏ.
- Test bắt được một lỗi thật khi viết: mã chương trình lạ vẫn gọi API trước khi chuyển hướng.
- CI lần đầu đỏ ở `Unit tests + coverage` vì test cũ "nhận trang 2,25 MB" (#1556) hết trần 5 giây mặc định khi chạy dưới coverage (`TestTimeoutError`, không phải lỗi logic). Đặt trần riêng 30 giây cho đúng test nặng đó, giữ nguyên assertion.
- CodeQL báo 1 cảnh báo cao `js/file-system-race` ở `claimGuides` (bản đầu: `stat` kiểm tuổi khóa rồi ghi đè, hai worker có thể cùng giành). Đã bỏ hẳn bước kiểm-rồi-làm: khóa theo cửa sổ thời gian, chỉ tạo bằng `wx`; thêm test hai bên tranh khóa cùng lúc, đúng một bên thắng.
