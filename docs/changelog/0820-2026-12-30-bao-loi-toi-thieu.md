# Giảm dữ liệu trong báo lỗi

P2 · Trình duyệt không tải SDK báo lỗi, không đệm ngoại lệ khởi động và chỉ ghi thông báo cố định cho lỗi giao diện hoặc phản hồi AI. Máy chủ dùng nhãn vận hành cho báo lỗi SDK, bỏ thông tin yêu cầu, ngoại lệ và ngữ cảnh. Cảnh báo khóa VAPID vẫn có nhãn riêng.

Khả năng chẩn đoán từ xa giảm do không còn vết gọi chi tiết. Nếu cần điều tra, tái hiện bằng dữ liệu giả. Không bật lại gửi nội dung thô khi hoàn tác. Báo cáo CSP của trình duyệt, log tác vụ nền và hạ tầng cần kiểm tra riêng trước khi công bố cam kết toàn ứng dụng.
