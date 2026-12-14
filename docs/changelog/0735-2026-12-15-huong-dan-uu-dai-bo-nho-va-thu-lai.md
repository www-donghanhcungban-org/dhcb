# 0735 · Hướng dẫn đăng ký ưu đãi: bớt RAM, ghi lý do lỗi, tự thử lại tới khi đủ

Trên VPS chỉ viết được 8/13 hướng dẫn đăng ký ưu đãi. Đo thật: bước gom nguồn làm RSS của worker PM2 số 0 nhảy
~130 → ~385 MB (cộng ~280 MB nền) nên vượt `max_memory_restart: 400M`, worker bị khởi động lại giữa chừng; job chỉ
chạy một lần mỗi ngày và khoá cửa sổ 45 phút nên phần còn thiếu không được làm tiếp. Lỗi từng ưu đãi cũng bị nuốt
im lặng nên không biết ưu đãi nào hỏng vì sao.

## Đã làm

- `scan.ts`: `lean()` gỡ script/style/svg/template/chú thích trên chuỗi TRƯỚC khi dựng DOM linkedom và chặn trần
  700.000 ký tự; `readableText` và `relatedLinks` dùng nó. Đo trên 16 trang thật: trang cloud.google.com 2,25 → 0,55 MB,
  đỉnh RSS khi dựng DOM một trang giảm 81 → 55 MB (~32%).
- `guide.ts`: `young()` — bản viết < 3 ngày thì KHÔNG tải lại trang nguồn (trước đây mỗi lượt thử lại tải đủ 13 trang
  chỉ để rồi bỏ qua); log `[offers] guide failed|skipped` kèm `id` và lý do cắt ngắn (không kèm nội dung trang).
- `job.ts`: `guideDay` trả `complete | partial | skipped`; `guideUntilDone` thử lại tối đa 6 lần, cách nhau
  cửa sổ khoá + 5 phút, dừng ngay khi đủ. Worker bị khởi động lại giữa chừng thì lượt khởi động sau làm tiếp
  phần thiếu (bản đã ghi được giữ).
- Test: 8 ca mới trong `guide.test.ts` (lean, trang 3 MB, bỏ qua bản mới, log lý do, trạng thái, thử lại, trần số lần).

## Chưa làm / ghi chú

Chưa nâng `max_memory_restart` của PM2 (quyết định vận hành của chủ dự án). Cách chữa chính là bớt đỉnh RAM và tiến độ
tăng dần qua các lần khởi động lại, không phụ thuộc vào việc worker có sống hết lượt hay không.

## Rủi ro / rollback

Chỉ đổi job nền hướng dẫn (không đổi API hay dữ liệu). Rollback: revert PR; bản hướng dẫn đã ghi vẫn dùng được.
