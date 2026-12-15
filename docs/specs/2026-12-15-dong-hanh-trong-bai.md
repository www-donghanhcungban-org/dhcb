# Bạn Đồng Hành trong lúc học

**Trạng thái:** Approved for implementation · 15/12/2026. Chủ dự án yêu cầu sửa giọng đọc và đưa Bạn Đồng Hành vào tất cả mục học tương tác, gồm hội thoại, luyện nói và luyện nghe.

## Hiện trạng và lựa chọn

- Bộ hiển thị ChatProse hiểu Markdown nhưng Companion chuyển nguyên reply đến speak. Google nhận [văn bản thuần hoặc SSML](https://docs.cloud.google.com/text-to-speech/docs/reference/rpc/google.cloud.texttospeech.v1beta1). Chuẩn hóa bản đọc trước khi chọn giọng để đường TTS máy chủ và trình duyệt đều dùng chung. Giữ lời gốc trong lịch sử. Không bỏ ký hiệu trong câu người học hoặc bài nghe gốc.
- Layout, DesktopSidebar và BottomNav đang chuyển trang, làm gián đoạn bài. Dùng các lối vào sẵn có để mở hộp thoại theo [mẫu WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). Giữ bài học được gắn trên trang, hỗ trợ Escape, giữ tiêu điểm trong hộp và trả lại khi đóng.
- Vận dụng [gợi ý tự học của EEF](https://educationendowmentfoundation.org.uk/16-19/developing-independent-learners/metacognition-and-self-regulation). Cho người học lựa chọn gợi ý phù hợp hoạt động, tự thử và hỏi tiếp. Khi nghe gợi ý từ khóa, khi nói luyện cách diễn đạt, khi viết tập trung một điểm cần sửa. Không tạo một hệ chấm điểm mới.

## Phạm vi và dữ liệu

Người dùng đã đăng nhập, trong các tuyến học của app ĐHCB. Ưu tiên hội thoại, nói, nghe, viết, từ vựng, bài học, đọc, ôn tập, STEM và lập trình. Ngoài vùng học giữ điều hướng cũ. Hỗ trợ toàn trang qua liên kết riêng. Không cung cấp đáp án đề đang thi. Không nhận đề ẩn, lời giải, điểm số, URL, nội dung DOM tự động hay dữ liệu tài khoản vào câu hỏi.

Hỏi qua API Companion đã có, domain learning, chế độ tạm, gửi tên hoạt động do ứng dụng quy định và nội dung người học chủ động chia sẻ. Giới hạn ngữ cảnh theo lượt, không lưu lại khi đóng. Không dùng API mới, không thay đổi cách trừ lượt, không tự thao tác hoặc cập nhật tiến độ. Hộp trợ giúp theo hoạt động độc lập với endpoint chấm theo contentId trong đặc tả S10. Mở hộp không gọi AI hay xin micro. Chỉ đọc khi người dùng yêu cầu, ngăn tranh chấp với ghi âm và phát bài. Hủy khi đóng, chuyển trang hoặc thay tài khoản.

## Kiểm tra và quay lui

- Giữ dấu số thập phân, phép nhân và tiếng Anh. Loại dấu trang trí, liên kết dài trong Markdown, dấu danh sách. Không gửi lời rỗng cho TTS. Kiểm tra nội dung hiển thị, phát lại, hủy.
- Thử mở và đóng trong các kỹ năng trên màn hình hẹp và rộng. Xác nhận giữ URL và bản nháp, gửi một lần, dừng phát, hủy yêu cầu, không lộ thông tin bài khác. Xác minh ngân sách tải, kiểm thử TypeScript, Vitest, Chromium và CI. Không gọi dịch vụ trả phí trong kiểm thử.
- Tải theo yêu cầu, dùng API hiện hành và không migration. Khi có hồi quy, hoàn tác giao diện để trở về đường dẫn toàn trang. Theo dõi lỗi âm thanh, lỗi tải mô-đun và lỗi API ở mức tổng hợp.
