# 0792 — 2026-12-26 — Miễn phí toàn bộ, đóng góp vì cộng đồng

Chủ dự án yêu cầu bỏ nâng cấp gói, miễn phí toàn bộ và giữ phần đóng góp duy trì dự án. Đặc tả:
`docs/specs/2026-12-26-mien-phi-va-dong-gop.md`.

## Đã làm

- Gỡ trang giá, các dải khuyến mãi/hết hạn gói và mọi lời mời nâng cấp ở ứng dụng, trang chủ tên miền
  gốc, siêu dữ liệu, `llms.txt`, OpenAPI và tài liệu cho tác tử AI.
- Trang `/dong-gop` công khai: chọn số tiền hoặc tuỳ tâm, mã QR, số tài khoản; kèm cách góp sức không cần
  tiền. `/nang-cap` chuyển về trang này.
- Mọi cấp tiếng Anh, bậc lập trình và đóng vai mở cho mọi người.
- Công tắc tính năng ở `/admin` không còn xét theo gói: chỉ tắt khi tắt ở mọi gói. Trên máy chủ thật, trò
  chuyện, luyện nói, hội thoại và đóng vai đang "free tắt" từ thời bán gói; nay mở cho mọi người.
- Tám giọng Google và sáu giọng đọc truyện mở cho mọi tài khoản.
- `POST /api/checkout` trả 410, không tạo đơn mới. `GET /api/support-info` trả thông tin chuyển khoản.

- Sửa ghi chú ở tab admin "Tính năng theo gói" theo luật mới; gỡ test của hai dải nhắc đã bỏ (E2E mảnh 1
  trên PR đỏ 6 ca vì chúng).
- Báo cáo tuần cho người thân đọc "cấp mở cao nhất" làm trình độ đang học, nên khi mọi cấp mở thì ai cũng
  thành C2. Nay suy từ bài thi đã đạt và quyền mở cấp đóng băng từ trước, mặc định A1.

## Quyết định

- Giữ mức dùng AI mỗi ngày (mặc định 30, đổi ở `/admin`) cho tài khoản không có quyền không giới hạn, để một
  người không dùng hết ngân sách của cả cộng đồng. Tài khoản đang có quyền không giới hạn giữ nguyên.
- Giọng Studio và ElevenLabs không mở thêm vì tính tiền theo ký tự; ứng dụng ẩn chúng.
- Webhook, tra trạng thái và đối soát đơn cũ giữ nguyên để không ai mất quyền đã trả tiền.
- Đường lùi: hoàn nguyên PR. Không đổi cơ sở dữ liệu.

## Chưa làm

- Chủ dự án quyết có hoàn tiền cho người đã mua VIP hay không.
- Chủ dự án xem `promo_until` ở `/admin` (mặc định `2027-01-01`): còn khuyến mãi thì tài khoản free được
  tính như VIP (không giới hạn lượt, máy chủ cho giọng Studio); hết hạn thì về 30 lượt mà không còn dải báo.
- Giọng đọc truyện (Gemini TTS, tính tiền) nay mở cho free và khách với văn bản bất kỳ tới 4000 ký tự, chỉ
  chặn bằng hạn mức lượt và giới hạn tần suất.
- Tab admin "Khuyến mãi giá" và "Nội dung gói" không còn nơi đọc; gỡ ở đợt sau.
- Khoản đóng góp chuyển khoản không tự ghi nhận trong ứng dụng; xem ở sao kê ngân hàng.
