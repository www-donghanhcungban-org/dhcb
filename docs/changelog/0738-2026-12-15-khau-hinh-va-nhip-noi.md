# 0738 · Khẩu hình và nét mặt theo nhịp nói (#1568)

An, Minh, Linh và Khoa dùng 18 tư thế kể cả nghỉ, kết hợp các kênh môi,
hàm, răng và lưỡi sẵn có. Khi hai môi cần chạm nhau, giảm độ mở sau khi
làm mượt để giữ âm ngắn. Điều chỉnh nụ cười khi tròn môi, nhấc mày và gật
nhẹ theo nhịp, ưu tiên chớp mắt ở khoảng nghỉ. Vòng vẽ nhắm 60 khung/giây
khi nói và 30 khi nghỉ, giữ chế độ giảm chuyển động.

- TTS có mốc từ và IPA dùng trọng số theo từng âm, giữ cả phụ âm cuối.
  Khung mới thêm trường tùy chọn `shape`, vẫn có `viseme` thuộc năm nhãn cũ.
  Cache cũ tiếp tục phát. Không phát sinh lượt tổng hợp hay di trú dữ liệu.
- Khi thiếu mốc, dùng đỉnh năng lượng và âm tiết tiếng Việt nếu khớp.
  Khi không chắc, dùng phổ âm. Không lưu thêm văn bản, không gửi giọng ra ngoài.
- Kiểm thử gồm phụ âm cuối, nguyên âm có dấu, khoảng nghỉ, mốc chồng lấn,
  độ lệch pha khung hình và đọc lại cache cũ. Thời điểm âm vị vẫn là ước lượng.
  Web Speech không cung cấp sóng âm nên môi nghỉ khi chỉ có nguồn này.

Hoàn tác bằng cách revert thay đổi. Bản trước đọc được nhãn cũ đi kèm từng hình môi.
