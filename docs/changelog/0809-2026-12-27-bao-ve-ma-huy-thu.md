# 0809 — 2026-12-27 — loại mã huỷ thư khỏi sự kiện lỗi máy chủ

AUD-SEC-015. Chỉ gửi đường dẫn không có query. Lọc sự kiện chứa tuyến huỷ trước khi gửi đến Sentry.

Sự kiện đã lọc có ít thông tin chẩn đoán hơn. Kiểm tra bằng SDK giả khi có lỗi DB.

Không đổi schema. Có thể lùi riêng thay đổi này.
