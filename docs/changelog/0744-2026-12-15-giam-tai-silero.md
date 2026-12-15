# 0744 · Giảm tải khi gọi trực tiếp

Điểm vào chung của vad-web 0.0.31 nạp cả bộ xử lý tệp âm thanh ngoại tuyến. Đàm thoại chỉ cần MicVAD thời gian thực và bộ mã hóa WAV. Hai mô-đun này được nạp đồng thời khi người dùng nhấn gọi. Bộ kiểm thử đọc tiêu đề WAV thật để xác nhận một kênh, 16 kHz và PCM 16 bit.

| JavaScript vendor-vad |   Trước |    Sau |
| --------------------- | ------: | -----: |
| Số byte bản dựng      | 423.693 | 65.658 |
| Số byte gzip          | 115.673 | 20.820 |

Bản Brotli đạt 18,72 kB. Đặt giới hạn riêng 25 kB, giữ nguyên giới hạn khởi động. Mức giảm gzip 82% chỉ áp dụng cho tệp JS này. Mô hình, WASM và quy trình nhận diện vẫn giữ nguyên.

Đường dẫn tài nguyên dùng chung cho trình duyệt và Vite. Nếu thay phiên bản gói mà chưa cập nhật đường dẫn, Vite dừng và yêu cầu kiểm tra. Khi nâng vad-web cần đối chiếu lại hai đường dẫn mô-đun trong dist. So sánh riêng WASM bằng gzip -9 cho thấy bản ONNX 1.31.1 tăng từ 2.868.737 lên 3.799.585 byte so với 1.22.0. Giữ bản hiện tại trong khi chờ đánh giá trên điện thoại.

Đã thử Chromium với đầu vào im lặng giả lập, ba lần ở máy chủ phát triển và ba lần trên bản dựng. Kiểm tra chờ thao tác gọi mới tải, vào trạng thái sẵn sàng, không gửi im lặng và nhả micro khi gác. Chưa đo độ trễ âm thanh thật.

Nếu lỗi khởi động micro, hoàn tác PR và dựng lại. Không cần đổi API, dữ liệu hay xóa bộ nhớ đệm.
