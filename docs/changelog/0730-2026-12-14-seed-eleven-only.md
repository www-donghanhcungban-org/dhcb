# 0730 · Seed ElevenLabs: cờ `--eleven-only`, vì `--all` kéo theo tác vụ Google/Gemini

Sau #1558 chạy seed tiếng Anh trên production thì script chỉ in báo cáo rồi dừng: "Không có bàn phím tương tác.
Chạy `--all`". Không có TTY thì cách duy nhất vào bước seed là `--all` (cờ `--yes` chỉ xác nhận chi tiêu
ElevenLabs, không bật seed). Nhưng `--all` gọi `seedCategories` cho **mọi** nhóm: ngoài ElevenLabs còn kéo theo
~52 nghìn tác vụ Google/Gemini còn thiếu (giáo trình, hội thoại, phát âm, truyện) — tốn tiền ngoài phạm vi
chủ dự án cho phép (chỉ ElevenLabs, hạn mức 39.000 credit). Đã dừng lại, chưa chạy `--all`.

## Đã làm

- `scripts/seed-all.ts`: cờ `--eleven-only` (hoặc `SEED_ELEVEN_ONLY=1`, chỉ dùng kèm `--eleven`) bỏ hết tác
  vụ Google/Gemini khỏi kế hoạch seed; trần `--eleven-budget` vẫn áp dụng. Phần chọn tác vụ tách thành hàm thuần
  `planCategoryTasks` để test được mà không đụng mạng/DB.
- Sửa lỗi do test bắt được: `--eleven-cat` trùng tên (vd `challenge,challenge`) trước đây bị khử trùng âm
  thầm, trái với tài liệu. Nay tên lạ hoặc trùng đều báo lỗi và thoát.
- `docs/seed-guide.md`: ghi rõ chạy không bàn phím BẮT BUỘC `--eleven-only`, kèm lệnh đầy đủ.
- `scripts/seed-all-eleven.test.ts`: thêm ca cho `--eleven-only` (chỉ còn tác vụ ElevenLabs; không có cờ thì vẫn
  kéo theo Google, chứng minh cờ có tác dụng; trần vẫn áp dụng) và cho giá trị cờ sai (lạ/trùng/thiếu `--eleven`).
  Phá thử bộ lọc làm test đỏ.

## Bằng chứng

Lượt chạy hụt không gọi ElevenLabs lần nào: `tts_cache` trước 1.061.274, sau 1.061.275 (+1, không phải do seed);
credit đã dùng chỉ là ~570 của phần nghe thử và kiểm key.
