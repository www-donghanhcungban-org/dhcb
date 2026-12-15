# 0736 · Hướng dẫn ưu đãi: cắt đầu ra dư cho vừa schema

Sau khi khoá Anthropic được bật lại, log mới của #1564 (ghi `id` + lý do) cho thấy lý do thật khiến `cf` và `mongo` không
có hướng dẫn: Claude viết dư — 6 lưu ý khi trần là 5, 7 điều kiện khi trần là 6 — dù prompt đã nêu giới hạn; `guideSchema`
chặt nên cả bản bị bỏ và lượt nào cũng lặp lại lỗi đó. (Trước đó cũng có lỗi `401 invalid x-api-key` do khoá bị thu hồi —
việc của chủ dự án, đã xử lý.)

## Đã làm

- `apps/server/src/offers/guide.ts`: `fit()` cắt số mục và độ dài từng câu cho vừa trần của `guideSchema` TRƯỚC khi kiểm;
  mục thừa ở cuối bị bỏ, riêng `cautions` giữ mục CUỐI (prompt đặt lưu ý "đối chiếu lại trang chính thức" ở đó). Chỉ cắt
  độ dài/số mục: liên kết, số liệu không bám nguồn, câu trả lời cụt… vẫn bị từ chối như cũ.
- Test: 2 ca mới (đầu ra dư vẫn thành bản hợp lệ; nội dung đã vừa giữ nguyên). Phá thử bỏ "giữ mục cuối" làm test đỏ.

## Rủi ro / rollback

Chỉ đổi job nền hướng dẫn. Cắt cuối có thể làm mất một ý phụ của mục thừa (chấp nhận được, chủ đạo là có hướng dẫn);
số liệu vẫn phải bám nguồn. Rollback: revert PR.
