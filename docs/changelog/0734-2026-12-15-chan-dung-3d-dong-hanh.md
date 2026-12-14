# 0734 · Bốn chân dung 3D trong Bạn Đồng Hành (#1563)

Tại `/ban-dong-hanh`, chọn **Nhân vật 3D** rồi chọn An, Minh, Linh hoặc Khoa.
Bốn chân dung nhìn thẳng, chớp mắt và đổi nét mặt khi lắng nghe, suy nghĩ hay nói.
Đã gỡ trang thử `/avatar-demo` cho cả quản trị viên và người học.

- Màn hình nhỏ vẫn mở ở chế độ Gọn nhẹ. Robot vẫn là mặc định của chế độ 3D.
  Trình duyệt chỉ tải mô hình đã chọn (3,3–3,9 MB). Nếu tải lỗi hoặc thiếu WebGL,
  Robot thay thế. Chế độ giảm chuyển động hiển thị khung tĩnh.
- Khi trả lời bằng giọng nói, nhân vật dùng mốc khẩu hình của âm thanh đang phát.
  Nếu thiếu mốc, trình duyệt ước lượng theo tín hiệu đã giải mã. Với Web Speech
  hoặc khi không giải mã được, môi nghỉ. Chọn nhân vật không đổi giọng đọc.
- Không thêm yêu cầu AI, quyền micro hay lưu trữ âm thanh. Không cần di trú dữ liệu.
  Có thể hoàn tác bằng cách revert PR.
