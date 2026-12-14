# 0731 · Seed Google Cloud TTS trong mức miễn phí (`--google-only`, `--google-budget`)

Chủ dự án muốn seed phần Google còn thiếu nhưng **chỉ trong mức miễn phí**. Trang giá Google Cloud TTS
(kiểm 2026-12-14): Chirp 3 HD và Studio mỗi loại miễn phí 1 triệu ký tự/tháng, vượt là $30 / $160 mỗi triệu
ký tự. Script chưa có cách đặt trần cho Google (chỉ có `--eleven-budget` cho ElevenLabs).

## Đã làm

- `scripts/seed-all.ts`: `--google-only` (chỉ tác vụ Google Cloud TTS, bỏ ElevenLabs/Gemini) bắt buộc kèm
  `--google-budget=N` — trần N ký tự áp **riêng cho từng loại giọng** (Chirp 3 HD, Studio), vì hạn mức miễn
  phí tính riêng. Thứ tự ưu tiên CEFR → hội thoại → phát âm → Challenge → giáo trình → Cụm từ; dừng ở tác vụ đầu
  tiên làm lố (kết quả xác định). Có bảng ước tính theo nhóm × loại giọng ở `--check` và trước khi seed thật.
  Không dùng chung với `--eleven-only`; trần không phải số nguyên dương thì báo lỗi và thoát.
- `scripts/seed-all-google.test.ts` (9 ca): lọc đúng tác vụ, trần theo từng loại giọng, thứ tự ưu tiên, dừng ở
  tác vụ đầu tiên làm lố (phần giữ lại là tiền tố của danh sách không trần), không đụng ElevenLabs khi chạy
  chung, không đặt cờ thì kế hoạch y hệt trước, các giá trị cờ sai.
- `docs/seed-guide.md`: mục mới kèm lệnh.

## Lưu ý vận hành

- Ước tính đếm theo số ký tự gửi đi; tác vụ remap được thì không tốn quota nên thực tế thường thấp hơn.
- Hạn mức miễn phí là theo THÁNG và dùng chung với lưu lượng chạy thật của app (cache miss lúc người dùng
  nghe). Đặt `N` chừa dư: tháng 12 này tới nay app mới tạo 1 dòng cache Google.
- Chỉ có MỘT key Google TTS (không có bể xoay vòng), nên giới hạn tốc độ theo phút của Google áp lên một key.
