# 0786 · Thẻ hỗ trợ của khách vừa đăng ký, tiêu điểm hộp chồng nhau, 401 trả muộn

Ngày 25/12/2026 · nối tiếp `0784`

## Đã sửa

- **Khách đăng ký trong lúc chờ lời đáp:** thẻ số hỗ trợ đầu tiên về sau khi đã có dấu phiên mới, rồi trang chuyển sang
  phần chào hỏi thì thẻ mất. Nguyên nhân: `useGuestSafetyHandover` nhớ dấu phiên lúc thẻ hiện, lúc đó đã là dấu mới nên
  không nhận ra khách vừa đăng nhập. Nay nhớ dấu lúc ứng dụng nhận ra người đang ngồi đó.
- **Hộp thoại chồng lên hộp thoại:** ô nhập và nút Gửi ở sàn tranh biện bị khoá trong lúc chờ nên tiêu điểm đã rơi về
  `<body>` khi hộp số hỗ trợ mở; đóng hộp đó thì Tab và Escape của sàn tranh biện mất tác dụng. `useDialogBehavior` nay
  trả tiêu điểm về hộp nằm dưới khi không trả được cho nút mở. Trang không có hộp nào bên dưới thì như cũ.
- **401 trả muộn:** `getCurrentUser` hỏi bằng phiên cũ, trong lúc chờ có người đăng nhập, câu trả lời 401 về sau xoá dấu
  phiên của người mới. Nay dấu đã đổi thì hỏi lại bằng phiên mới, không xoá.

## Kiểm

Bốn ca kiểm mới đều đỏ trước khi sửa. Chạy lại vitest `apps/dhcb/src`, `apps/hub`, `packages/core-ui`: 7.445 đạt.
