# 0764 · Giữ ưu đãi còn hạn khi không cập nhật được

Ngày 19/12/2026 · PR chưa có số · [đặc tả](../specs/2026-12-14-uu-dai.md) ·
[0728](0728-2026-12-14-huong-dan-dang-ky-uu-dai.md)

Chủ dự án báo trang ưu đãi mất thông tin: "không cập nhật được thì phải giữ khuyến mãi khi chưa hết hạn".

## Nguyên nhân

`currentOffers` (`packages/core-contracts/offers.ts`) ẩn MỌI ưu đãi sau 72 giờ kể từ `checkedAt`, kể cả
ưu đãi còn hạn. Lượt quét hỏng (nguồn chặn, timeout, Haiku lỗi) không làm mới `checkedAt`, nên sau 3 ngày
cả danh sách biến mất. Tệ hơn, `scanDay` đọc bản cũ qua chính hàm này nên các dòng quá 72 giờ bị loại
VĨNH VIỄN ở lần ghi kế tiếp, không còn đường quay lại.

## Đã làm

- Ưu đãi CÓ hạn đăng ký: giữ tới đúng hạn, không phụ thuộc `checkedAt`.
- Ưu đãi KHÔNG công bố hạn: giữ tối đa 14 ngày (`undatedGraceMs`) từ lần khớp cuối.
- Ưu đãi bị thu hồi thật vẫn ẩn ngay: lượt quét thành công gỡ nó khỏi danh sách (không đổi).
- `checkedAt` lệch tương lai vẫn bị loại.
- Test: biên 72 giờ / 14 ngày / hạn tương lai, và `scanDay` khi mọi nguồn rớt mạng vẫn giữ ưu đãi còn hạn.
- Đặc tả mục 3 sửa theo.

## Quyết định (tự duyệt, mục 12)

- 14 ngày cho ưu đãi không hạn: đủ dài để sống qua sự cố quét kéo dài, đủ ngắn để thông tin không cũ vô hạn.
  Đường lùi: đổi hằng `undatedGraceMs`.
- Trang vẫn hiện "Máy kiểm tra · ngày" nên người đọc thấy độ cũ của từng ưu đãi.

## Chưa đổi (nêu để chủ dự án biết)

- Trang tải được nhưng mất đoạn ưu đãi (đổi cấu trúc) hoặc Haiku bỏ sót id vẫn gỡ ưu đãi ngày đó, đúng
  đặc tả "hãng đổi trang thì ngừng xuất"; ngày sau quét lại sẽ hiện lại nếu khớp.
- Chưa thấy log production nên chưa xác nhận lượt quét nào đã hỏng; cần `pm2 logs dhcb | grep offers`.
