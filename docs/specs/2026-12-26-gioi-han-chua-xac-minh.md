# Giới hạn tài khoản chưa xác minh

**Trạng thái:** Approved for implementation. Chủ dự án yêu cầu trong phiên ngày 2026-12-26: "giới hạn khi chưa
liên kết gmail, sđt... theo bạn đề xuất". Mức và cách xác minh ở mục ② do tác tử đề xuất; chủ dự án duyệt khi
merge. Thay quyết định "có tài khoản thì không giới hạn" của `docs/specs/2026-12-26-bo-goi-theo-tai-khoan.md`.

## ① Phạm vi

- Email đã xác minh (nhập mã) hoặc đăng nhập Google: AI không giới hạn lượt.
- Tài khoản chưa xác minh: 30 lượt AI mỗi ngày, tính chung mọi tính năng.
- Khách: giữ như cũ.

KHÔNG làm: xác minh số điện thoại (SMS tính tiền theo tin), đổi luồng đăng ký, đổi cơ sở dữ liệu.

## ② Quyết định

1. Nguồn sự thật là `public.users.email_verified`, đọc ở máy chủ mỗi lượt. Đổi email thì cờ bị xoá như hiện
   nay nên giới hạn trở lại tới khi xác minh.
2. Không đọc được trạng thái thì từ chối.
3. Tài khoản cũ chưa xác minh cũng bị giới hạn ngay.

## ③ Tiêu chí chấp nhận

- **AC-1** Tài khoản chưa xác minh bị chặn sau 30 lượt, lời báo chỉ cách xác minh.
- **AC-2** Xác minh xong là hết giới hạn, không cần đăng nhập lại.
- **AC-3** Trang Tiến độ hiện số lượt còn lại và đường tới trang xác minh cho tài khoản chưa xác minh.

## ④ Rủi ro và đường lùi

- Người không nhận được thư xác minh (hết hạn mức gửi thư, thư vào rác) bị giới hạn; đăng nhập Google là lối
  khác.
- Email dùng một lần vẫn xác minh được, nên đây là rào giảm lạm dụng, không chặn hẳn.
- Đường lùi: hoàn nguyên PR.
