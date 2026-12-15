# 0741 · Gọi trực tiếp với Bạn Đồng Hành (#1571)

Trong **Bạn Đồng Hành → Đàm thoại giọng nói**, chọn **Gọi trực tiếp** và cấp
quyền micro. Chờ **Mời bạn nói**. Mỗi đoạn nói tự gửi và tính theo hạn mức
STT, AI và đọc giọng hiện hành. Dùng tai nghe để hạn chế tiếng vọng. Nói khi
đang nghe trả lời để ngắt đọc. Trong khi nhận diện hoặc chờ AI, hãy đợi đến
lượt tiếp theo. Nút **Gác máy** tắt micro và dừng đọc. Tin đã gửi vẫn có thể
trả về văn bản. Chế độ **Nhấn để nói** và nhắn tin vẫn dùng riêng.

- Silero VAD v5 chạy trên thiết bị. Khi gọi lần đầu, trình duyệt tải khoảng
  13 MB mô hình và ONNX Runtime từ cùng nguồn. Giữ 288 ms trước tiếng nói,
  xác nhận sau 256 ms tiếng nói và kết đoạn sau khoảng 544 ms im lặng.
  Chỉ gửi từng đoạn WAV mono 16 kHz. Không truyền micro liên tục. Nhận diện
  có thể nhầm tiếng TV hoặc giọng người bên cạnh.
- Dừng khi ẩn trang, đổi phiên, mất micro, nói liên tục 45 giây, im lặng
  90 giây hoặc đạt 10 phút. Khi WebAssembly hoặc quyền micro bị chặn, dùng
  điều khiển thủ công hoặc nhắn tin.
- Máy chủ dùng cấu hình Groq hiện có (Whisper large v3 turbo mặc định,
  có thể ghi đè bằng STT_MODEL), sau đó GPT-OSS 20B với mức suy luận thấp.
  Thiếu Groq thì dừng trước khi trừ lượt STT. Giữ kiểm tra an toàn, ngữ cảnh
  rút gọn và lựa chọn phiên tạm. Tắt công cụ thao tác dữ liệu trong cuộc gọi.
- Chờ phản hồi cuối đã kiểm tra trước khi đọc bằng Google Cloud TTS WaveNet
  tiếng Việt, A cho An, Linh và Robot, B cho Minh và Khoa. Tách cache theo
  giọng ở cả máy khách và máy chủ. Khi lỗi TTS, trình duyệt có thể đọc thay.
  Dùng cấu hình Google TTS hiện có. Không thêm khoá vào trình duyệt.
- Kiểm chứng bằng Silero thật trên Chromium với micro mô phỏng, mẫu giọng nói
  và phản hồi HTTP giả lập. Chưa đo độ trễ mạng, chi phí nhà cung cấp hay
  khả năng khử vọng trên điện thoại thật. Khi cần hoàn tác, revert PR này.
