# Lưu trên thiết bị và xin quyền theo mục đích

**Trạng thái** · Approved for implementation. Chủ dự án đã chốt phạm vi, quyền xử lý, quyền lưu và cách chuyển dữ liệu cũ ngày 30/12/2026. [Mục tiêu và kiểm kê](../goals/GOAL-2026-1230-local.md).

## Phạm vi và giới hạn

Áp dụng cho toàn ứng dụng, gồm khách, người đăng nhập, Hub, PWA, máy chủ, tác vụ nền và nhà cung cấp. Mặc định lưu nội dung trên thiết bị, tách theo tài khoản và khách. Không tự tải dữ liệu cục bộ lên khi đăng nhập. Không cho tài khoản khác xem dữ liệu cũ trên cùng trình duyệt. Khi máy hết chỗ, chặn thao tác cần lưu bền và hướng dẫn xuất tệp. Không chuyển sang lưu máy chủ.

Máy chủ chỉ giữ tiến độ tối thiểu (mã bài, mốc hoàn thành, điểm và lịch ôn cần thiết), dữ liệu tối thiểu để vận hành tài khoản, phiên, bảo vệ truy cập và thanh toán, cùng dữ liệu đã được cấp quyền lưu cụ thể. Hạn mức chỉ dùng bộ đếm cần thiết để thực thi quyền sử dụng. Không dùng hạn mức để lập hồ sơ hành vi. Không lưu nội dung trong nhãn, mã lỗi, khóa bộ nhớ đệm hay bằng chứng đồng ý. Lập danh sách trường và thời hạn cho từng ngoại lệ, từ chối trường ngoài danh sách. Giữ nguyên kiểm soát ủy quyền, chống lạm dụng, tính phí và đối soát.

## Hai quyền độc lập

Trước lần gửi đầu cho từng mục đích, nêu dữ liệu, bên nhận, lý do, thời gian xử lý và cách rút quyền. Nút cho phép và từ chối đều dễ thấy. Từ chối hoặc đóng hộp thoại giữ nguyên bản nháp, không gửi. Không gộp với đăng ký, quyền micro hoặc đồng ý điều khoản. Chỉ hỏi lại khi người dùng mở cài đặt hoặc khi thay đổi phạm vi cần xin mới.

Quyền xử lý cho phép gửi đúng nội dung cần thiết cho mục đích được chọn, ví dụ chấm bài, chat AI hoặc nhận giọng nói trực tuyến. Quyền lưu là lựa chọn riêng, tắt mặc định. Nếu thiếu quyền lưu, không ghi yêu cầu, phản hồi, bản tóm tắt hoặc dữ liệu suy ra vào lịch sử máy chủ, tệp, log, cache, hàng đợi hay sao lưu. Nếu không xác minh được bên nhận có thể xử lý theo giới hạn này, không gửi. Tin nhắn cần lưu để chuyển cho người khác phải giải thích và xin quyền trước.

Kiểm tra quyền ở cả giao diện và máy chủ theo chủ thể, mục đích, loại dữ liệu, bên nhận, phiên bản và thời hạn. Không tin cờ do máy khách tự khai. Rút quyền trong Dữ liệu và quyền riêng tư. Chặn ngay tại máy, hủy yêu cầu có thể hủy và chặn gửi lại. Máy chủ kiểm tra lại trước khi ghi, kể cả công việc nền và khi nhận bản cũ. Khi ngoại tuyến phải báo rõ nếu chưa đồng bộ thay đổi sang máy khác. Quyền xử lý không cho phép lưu, quyền lưu không tự cấp quyền gửi. Rút quyền không tự xóa dữ liệu đã lưu.

## Nhật ký chất lượng cục bộ

Chỉ giữ tổng số lần thành công, lỗi, kết quả trống và phân bố thời gian theo nhóm tính năng, ngày và phiên bản ứng dụng. Không ghi chuỗi tự do, đường dẫn, từ khóa, giọng nói, bản chép, nội dung bài, mã người dùng, mã thiết bị, IP, token hoặc lỗi thô. Không thay sự kiện tiếp thị bằng bản sao cục bộ. Dữ liệu tổng hợp đo độ ổn định, không đủ tính WER hoặc CER trên lời nói thật.

Không giới hạn thời gian lưu trên thiết bị. Không tự xóa bản ghi cũ theo tuổi hoặc số lượng. Khi hết chỗ, giữ bản cũ, dừng ghi mới và báo để người dùng xuất hoặc xóa. Có nút tắt, xem, xuất JSON đã xem trước và xóa ngay trên máy. Không tự gửi tệp, không đưa vào đồng bộ hay báo lỗi. Không ghi khi không xác định đúng vùng lưu. Khi bộ nhớ bị chặn, bỏ qua phép đo, không cản thao tác chính. Phiên bản cũ gọi POST /api/analytics không được làm phát sinh dòng mới hoặc log thân yêu cầu. Giữ xác thực, giới hạn yêu cầu và kiểm tra đầu vào hiện hành.

## Chuyển dữ liệu cũ

1. Kiểm kê theo tài khoản và miền. Phân biệt dữ liệu riêng, dữ liệu chung, tiến độ, tài khoản và giao dịch cần giữ. Không tự xóa khi triển khai.
2. Sau xác minh danh tính, cho tải về máy theo phiên bản nhất quán. Kiểm tra dung lượng, số mục, tệp đính kèm, tính toàn vẹn và khả năng mở lại. Cho tải tiếp nếu mất mạng. Không ghi đè bản trên máy khi xung đột.
3. Hiển thị số mục đã nhận, mục thiếu và phần máy chủ còn giữ. Chỉ mở bước xóa khi đối chiếu đủ, người dùng xác nhận đã nhận đủ và chọn xóa bản máy chủ. Tạo yêu cầu riêng có xác minh lại. Không suy ra xác nhận từ tải tệp thành công.
4. Chỉ xóa đúng tập đã xác nhận, kiểm tra phiên bản trước khi xóa. Dữ liệu thay đổi phải đối chiếu lại. Thử lại an toàn, không xóa dữ liệu người khác, không cấp lại quyền lợi hoặc làm mất giao dịch. Dọn chỉ mục, bản dẫn xuất, hàng đợi và bộ nhớ đệm. Theo dõi hạn xóa bản sao lưu và ngăn khôi phục lại dữ liệu đã xóa. Báo rõ phần còn tồn tại. Giữ đường xóa tài khoản độc lập.

## Thông báo sau khi kiểm chứng

> Mặc định, nội dung của bạn được lưu trên thiết bị này. Máy chủ lưu tiến độ học tập, thông tin tối thiểu để duy trì tài khoản, phiên đăng nhập và thanh toán, cùng những gì bạn cho phép lưu. Trước lần đầu gửi nội dung cho từng mục đích, chúng tôi sẽ hỏi bạn. Bạn có thể rút quyền trong phần Dữ liệu và quyền riêng tư.

> Nhật ký chất lượng chỉ chứa số liệu tổng hợp trên máy này và không tự hết hạn. Bạn có thể xem, tắt, tải về hoặc xóa. Nếu xóa dữ liệu trình duyệt hay đổi máy, bạn có thể mất dữ liệu chưa xuất.

Thông báo riêng cho tài khoản còn dữ liệu cũ phải nêu dữ liệu nào vẫn ở máy chủ, nút tải và trạng thái xác nhận. Trước khi chuyển xong không dùng lời hứa trên cho đường ghi chưa đạt. Cập nhật đồng bộ tiếng Việt và tiếng Anh, trang đăng ký, chính sách, cài đặt và hộp xin quyền.

## Nghiệm thu

| Mã  | Kiểm tra bằng dữ liệu giả                                              | Kết quả bắt buộc                                                                                           |
| --- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| AC1 | Khách, tài khoản mới, từ chối, đóng, đổi tài khoản                     | Không gửi tùy chọn qua HTTP, WebSocket, beacon hoặc URL. Không lộ dữ liệu chéo.                            |
| AC2 | Chỉ đồng ý xử lý, thử gọi API trực tiếp, thao tác đồng thời            | Đúng bên nhận và mục đích. Không có nội dung trong DB, log, hàng đợi, lưu trữ hoặc nhà cung cấp sau xử lý. |
| AC3 | Rút quyền khi đang gửi, mất mạng, mở tab khác và thử lại               | Kiểm tra lại quyền trước ghi, không đồng bộ ngược hoặc tự khôi phục quyền.                                 |
| AC4 | Nhật ký, trình duyệt cũ, hết dung lượng, đổi ngày, xuất và xóa         | Bản cũ vẫn còn sau 365 ngày giả lập. Không ghi máy chủ, không cản học. Xóa xong không xuất hiện lại.       |
| AC5 | Thiếu tệp, sai tài khoản, mất mạng, chưa xác nhận, có bản mới, xóa lặp | Không xóa nhầm hoặc xóa sớm. Có bằng chứng đối chiếu, kiểm tra phục hồi và trạng thái sao lưu.             |
| AC6 | Đăng nhập, học, trả phí, hoàn tiền, khôi phục tài khoản                | Tiến độ và quyền lợi chính xác, không tính hai lần, không thêm nội dung ngoài danh sách.                   |
| AC7 | Kiểm tra ở từng màn hình, hai ngôn ngữ, bàn phím và trình đọc màn hình | Thông báo đúng hành vi và trạng thái dữ liệu cũ. Đạt hai bộ E2E trợ năng của dự án.                        |

Hoàn tác bằng cách tắt đường gửi hoặc lưu tùy chọn và giữ khả năng đọc, xuất bản trên máy. Không bật lại thu thập mặc định. Mọi thay đổi dữ liệu thật cần kế hoạch riêng, truy vấn xác minh và phương án phục hồi trước khi thực hiện.
