# 0747 · Xác minh dữ liệu sau khi phục hồi PostgreSQL

Lệnh `restore:r2 -- --restore-into` trước đây báo thành công nếu đọc được số hàng người dùng, kể cả số 0. Nay lệnh yêu cầu ba bảng users, profiles và app_settings thuộc schema public đều có dữ liệu như công cụ kiểm tra sao lưu cục bộ. Các lệnh psql bỏ qua cấu hình cá nhân và dừng khi SQL lỗi.

Bước kiểm tra diễn ra **sau khi nạp**. Nó không tự khôi phục nội dung cũ của database đích. Luôn dùng database thử riêng và [đối chiếu dữ liệu](../kiem-thu-restore-into-staging.md) trước khi chuyển hệ thống. Tệp tải về được giữ lại nếu xác minh thất bại.

Trên PostgreSQL 16.2 cô lập, chạy công cụ sao lưu và phục hồi với lớp lưu trữ đối tượng giả lập. Đối chiếu đủ 5 hàng ở ba bảng. Ba biến thể lần lượt làm rỗng từng bảng đều bị từ chối. Chưa kiểm chứng kết nối hay dữ liệu R2 thật.

Không thay đổi schema. Khi quay lui bằng revert, kiểm tra thủ công cả ba bảng theo hướng dẫn trên.
