# 0729 · Seed ElevenLabs theo ngôn ngữ: tiếng Anh trước, rồi tiếng Việt

Chủ dự án có hạn mức 39.000 credit ElevenLabs và muốn seed **tiếng Anh trước, rồi mới tiếng Việt**. Script
chưa có cách lọc theo ngôn ngữ cho phần ElevenLabs (`--pron-lang` chỉ dành cho từ điển).

## Đã làm

- `scripts/seed-all.ts`: cờ mới `--eleven-lang=en-US|vi-VN` (hoặc `SEED_ELEVEN_LANG`), lọc ngay ở `addEleven`
  nên ước tính, trần `--eleven-budget` và seed thật cùng theo một bộ lọc. Giá trị lạ thì báo lỗi và thoát.
  Không đặt cờ thì hành vi y hệt trước. Chỉ lọc tác vụ ElevenLabs, không đụng tác vụ Google/Gemini.
- `docs/seed-guide.md`: ghi cách dùng và lệnh mẫu.
- `scripts/seed-all-eleven.test.ts`: 3 ca mới — en-US chỉ giữ câu Anh, vi-VN chỉ giữ câu Việt, hợp của hai
  phần bằng toàn bộ; không đụng tác vụ Google; không có `--eleven` thì cờ vô tác dụng (không tự sinh việc tính tiền).

## Cần biết

- Hash ElevenLabs bỏ `lang`, nên cùng một chuỗi chữ có thể nằm ở cả danh sách Anh lẫn Việt. Chạy lần lượt thì
  lần sau tự bỏ qua câu đã có trong DB, không tốn tiền hai lần.
- Ước tính đo trên production ngày 14/12 (chưa có audio ElevenLabs nào): toàn bộ ~17,34 triệu credit (CEFR
  147.456 · hội thoại 594.231 + 1.305.039 · Challenge 58.512 · Cụm từ 7.732.998 · giáo trình phần còn lại).
  Hạn mức 39.000 credit chỉ phủ một phần rất nhỏ; lệnh dự kiến: `--eleven --eleven-lang=en-US --eleven-budget=37000`.
- Chưa gọi ElevenLabs lần nào: key trong `.env` đang là ID của key (ElevenLabs trả `invalid_api_key`), chờ chủ dự án tạo lại.
