# 0729 · Seed ElevenLabs theo ngôn ngữ và theo nhóm: tiếng Anh trước, nhóm nhỏ làm trọn

Chủ dự án có hạn mức 39.000 credit ElevenLabs và muốn seed **tiếng Anh trước, rồi mới tiếng Việt**. Script
chưa có cách lọc theo ngôn ngữ cho phần ElevenLabs (`--pron-lang` chỉ dành cho từ điển).

## Đã làm

- `scripts/seed-all.ts`: cờ mới `--eleven-lang=en-US|vi-VN` (hoặc `SEED_ELEVEN_LANG`), lọc ngay ở `addEleven`
  nên ước tính, trần `--eleven-budget` và seed thật cùng theo một bộ lọc. Giá trị lạ thì báo lỗi và thoát.
  Không đặt cờ thì hành vi y hệt trước. Chỉ lọc tác vụ ElevenLabs, không đụng tác vụ Google/Gemini.
- `scripts/seed-all.ts`: cờ thứ hai `--eleven-cat=a,b` (hoặc `SEED_ELEVEN_CAT`) chỉ seed các nhóm liệt kê và
  xếp ngân sách theo ĐÚNG thứ tự liệt kê. Lý do: trần cắt ngay khi lố, nên với hạn mức 39.000 credit thứ tự
  mặc định (CEFR 147.456 ký tự đứng trước Challenge 58.512) dồn hết vào một phần CEFR; chủ dự án chốt làm
  Challenge trước rồi CEFR để nhóm nhỏ được làm TRỌN. Tên nhóm lạ/trùng thì báo lỗi và thoát.
- `docs/seed-guide.md`: ghi cách dùng và lệnh mẫu.
- `scripts/seed-all-eleven.test.ts`: 6 ca mới (3 cho ngôn ngữ, 3 cho nhóm: chỉ giữ nhóm liệt kê, thứ tự theo danh sách và trần cắt ở nhóm sau, cờ vô tác dụng khi không có `--eleven`; phá thử thứ tự và bộ lọc đều làm test đỏ). Ca ngôn ngữ — en-US chỉ giữ câu Anh, vi-VN chỉ giữ câu Việt, hợp của hai
  phần bằng toàn bộ; không đụng tác vụ Google; không có `--eleven` thì cờ vô tác dụng (không tự sinh việc tính tiền).

## Cần biết

- Hash ElevenLabs bỏ `lang`, nên cùng một chuỗi chữ có thể nằm ở cả danh sách Anh lẫn Việt. Chạy lần lượt thì
  lần sau tự bỏ qua câu đã có trong DB, không tốn tiền hai lần.
- Ước tính đo trên production ngày 14/12 (chưa có audio ElevenLabs nào): toàn bộ ~17,34 triệu credit (CEFR
  147.456 · hội thoại 594.231 + 1.305.039 · Challenge 58.512 · Cụm từ 7.732.998 · giáo trình phần còn lại).
  Hạn mức 39.000 credit chỉ phủ một phần rất nhỏ; lệnh dự kiến: `--eleven --eleven-lang=en-US --eleven-budget=37000`.
- Chưa gọi ElevenLabs lần nào: key trong `.env` đang là ID của key (ElevenLabs trả `invalid_api_key`), chờ chủ dự án tạo lại.
