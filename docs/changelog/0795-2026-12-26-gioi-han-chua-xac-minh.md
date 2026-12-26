# 0795 — 2026-12-26 — Giới hạn tài khoản chưa xác minh email

Chủ dự án yêu cầu giới hạn tài khoản chưa liên kết Gmail hay số điện thoại, mức do tác tử đề xuất. Đặc tả:
`docs/specs/2026-12-26-gioi-han-chua-xac-minh.md`.

## Đã làm

- Máy chủ: chưa xác minh email thì 30 lượt AI mỗi ngày; đã xác minh hoặc đăng nhập Google thì không giới hạn.
- Trang Tiến độ hiện số lượt còn và đường tới trang xác minh; dải nhắc khách nói rõ điều kiện.

## Quyết định

- Không làm xác minh số điện thoại vì SMS tính tiền theo tin.
- Đường lùi: hoàn nguyên PR; không đổi cơ sở dữ liệu.
