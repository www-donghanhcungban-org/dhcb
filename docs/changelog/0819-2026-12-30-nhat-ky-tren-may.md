# Nhật ký tải tiến độ trên thiết bị

Trong Trang cá nhân, người dùng xem, tắt, tải JSON hoặc xóa số liệu tải tiến độ trên máy này. Tắt ghi vẫn giữ số liệu đã có. Nhật ký không tự hết hạn. Ứng dụng ngừng gửi sự kiện tiếp thị và máy chủ ngừng ghi sự kiện từ phiên bản cũ. Báo cáo quản trị chỉ còn dữ liệu sự kiện lịch sử và các chỉ số suy ra độc lập.

Chưa thay đổi các đường lưu khác. Khi có lỗi, dừng ghi cục bộ, giữ dữ liệu cũ và giữ API tiếp thị ở chế độ không ghi.
