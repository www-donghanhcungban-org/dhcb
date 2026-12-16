# 0754 · Mười nhân vật 3D bán thân cho Bạn Đồng Hành

Trong **Bạn Đồng Hành → Nhân vật 3D → Xem tất cả (15)**, người học có thể
chọn một trong mười mẫu mới, bốn mẫu cũ và Robot. Nút **Thu gọn** giữ lại
nhóm năm mẫu có nhân vật đang chọn. Trợ giúp trong bài dùng cùng bộ chọn.
Lựa chọn vẫn được lưu theo tài khoản trên trình duyệt hiện tại.

## Nguồn và phạm vi

Ảnh gốc ở `docs/design/companion/`. Tên trong cột cuối bỏ tiền tố
`Gemini_Generated_Image_` và đuôi `.webp`. Mỗi GLB dùng đúng một ảnh nguồn.
Ảnh đôi `doi.webp` (d5fc8b5cad3308d5) và ảnh giáp đen cam nhỏ `dong.webp`
(a7b3af710c1d3977 (1)) chỉ lưu tham khảo. Hổ Phách dùng bản 1536 × 2048.

| Tên       | Tệp GLB   | Ảnh nguồn  | Tên gốc              |
| --------- | --------- | ---------- | -------------------- |
| Sa Mạc    | cat.glb   | cat.webp   | 398c9744e9560a19     |
| Bắc Cực   | bang.glb  | bang.webp  | 388e957570eddf42     |
| Neon      | neon.glb  | neon.webp  | dbf9a7ee3dfde639     |
| Thép      | thep.glb  | thep.webp  | 659bb98c30f9c84b     |
| Hồng Ngọc | son.glb   | son.webp   | 398c9744e9560a19 (1) |
| Hổ Phách  | lua.glb   | lua.webp   | 398c9744e9560a19 (2) |
| Bạc Hà    | ngoc.glb  | ngoc.webp  | de0fb8edb3945b51     |
| Tử Quang  | tim.glb   | tim.webp   | fec9e5ab6da73988     |
| Phong     | phong.glb | phong.webp | a3dd4c5b8ed83023     |
| Mầm Xanh  | la.glb    | la.webp    | ec622f0a5727512e     |

## Cách dựng và kiểm tra

Mỗi mẫu có lưới đầu, thân tới thắt lưng, hai cầu vai, tay và ngón tay,
kèm bề mặt và các đích biến dạng cho mắt, môi, răng, lưỡi. Mã ứng dụng
điều khiển khớp và biểu cảm theo trạng thái hội thoại. Nhịp cử chỉ và tay
thuận từng mẫu được đặt riêng, độc lập với thời gian phát tiếng. Cổ tay và
ngón tay đi sau vai khi đổi tư thế. Giữ nguyên chế độ giảm chuyển động.

Mốc hình học trong `scripts/portraits/profiles.mjs` lấy từ ảnh chính diện.
Mặt khuất được ước lượng cho khung trò chuyện, không dùng để xoay xem 360 độ.
Để dựng lại GLB, cài ImageMagick 7 và chạy `node --import tsx scripts/portraits/build.mjs`
từ gốc dự án sau `npm ci`. Ảnh thu nhỏ là khung nghỉ của các mẫu đã dựng.
GLB và ảnh thu nhỏ nằm trong `apps/dhcb/src/components/Companion3D/portraits/assets/`.
Trình duyệt tải GLB của nhân vật được chọn. Khi WebGL hoặc việc tải thất bại,
ứng dụng dùng Robot và giữ lựa chọn đã lưu.

Chạy `npm test -- Companion3D` để kiểm tra ánh xạ ảnh, khớp, biểu cảm và tệp.
Kiểm thử `e2e/companion-portrait.spec.ts` kiểm tra lựa chọn bằng bàn phím,
tải theo nhu cầu, mở lại và chuyển sang Luyện nghe. Chưa đo trên điện thoại thật.

Không đổi API, dữ liệu máy chủ, giọng đọc hoặc hạn mức. Để hoàn tác, revert
thay đổi này. Bản cũ dùng gợi ý mặc định nếu gặp tên chưa hỗ trợ.
