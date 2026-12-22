# Feature spec: Đọc truyện theo vai cho X-gaming

| Thuộc tính          | Giá trị                         |
| ------------------- | ------------------------------- |
| Outcome             | GOAL-2026-1222                  |
| Spec owner          | DHCB                            |
| Trạng thái          | **Approved for implementation** |
| Người duyệt phạm vi | Chủ yêu cầu X-gaming            |
| Ngày duyệt          | 2026-12-22                      |

Chủ yêu cầu đã duyệt phạm vi “Cho phép cập nhật cả DHCB và GitHub Pages, giữ nguyên quyền và hạn mức”. Phần thiết kế dưới đây cụ thể hoá phạm vi đó.

## Hiện trạng và lựa chọn

Ngày 22/12, trang game có bốn giọng đọc từ. Trang tĩnh ở GitHub Pages không cùng nguồn với dịch vụ đọc câu của DHCB. Kho truyện gồm 129 truyện song ngữ, không có nhãn người nói. Danh mục ở `apps/dhcb/src/lib/voiceTiers.ts` có 28 mã, gồm cả Gemini dùng cho truyện và hai giọng Studio chỉ đọc tiếng Anh. Codemap cho thấy 115 tệp phụ thuộc luồng đọc ở `apps/dhcb/src/lib/tts.ts`.

Dùng lại trình đọc trong phiên DHCB để kế thừa quyền, giới hạn, bộ nhớ đệm và xử lý âm thanh. Giữ nguyên CORS, chính sách khung, xác thực và máy chủ. Cách này cần giữ một thẻ DHCB khi chơi. Bản chơi độc lập vẫn có thể đọc bằng thiết bị. Tham khảo [MessageChannel](https://developer.mozilla.org/en-US/docs/Web/API/MessageChannel) và [postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage) ngày 22/12.

## Hợp đồng và trải nghiệm

- Liên kết có tham số xgame=voice mở màn hình kết nối. Giải thích chi phí lượt, giữ thẻ và cách dừng. Chỉ thao tác bấm mở game mới tạo cửa sổ đến https://www-donghanhcungban-org.github.io/X-gaming/ với mã truyện hợp lệ. Không tự động đọc.
- Bắt tay phiên bản 1 bằng xgame:hello. Chỉ chấp nhận đúng nguồn Pages và tham chiếu cửa sổ vừa mở. Trao đổi tiếp trên cổng MessageChannel riêng. DHCB trả ready với mã giọng được phép. Không chuyển âm thanh, địa chỉ tệp, danh tính hay thông tin đăng nhập.
- Game lưu ngẫu nhiên giọng theo truyện và vai trên máy, tách lời kể. Mỗi lần bấm nghe gửi play kèm số yêu cầu, mã truyện, chỉ số dòng từ 0, ngôn ngữ vi-VN hoặc en-US và mã giọng. Dừng bằng stop. Phản hồi trạng thái phát, kết thúc hoặc lỗi an toàn. Chỉ nhận cấu trúc hợp lệ.
- Đối chiếu danh mục và đọc dòng từ `apps/dhcb/src/data/stories/loader.ts`. Loại yêu cầu lạ, văn bản tự nhập, giọng ngoài quyền hoặc sai ngôn ngữ trước khi gọi dịch vụ. Tối đa một lần tải cùng lúc, bỏ kết quả cũ khi dừng. Ngắt kết nối khi đổi phiên hoặc rời trang. Dịch vụ hiện có kiểm tra lần cuối.
- Nút có tên, dùng được bằng bàn phím, trạng thái trực tiếp, báo khi chặn cửa sổ hoặc thiếu giọng. Có thể chơi mà không kết nối. Không sửa tuỳ chọn giọng chung, thanh toán, hạn mức, dữ liệu cá nhân hoặc schema.

## Tiêu chí nghiệm thu và phát hành

1. Kiểm thử tự động quyền khách và VIP, giọng Studio, sai nguồn, cửa sổ, mã, dòng và tin thừa trường. Không phát sinh yêu cầu dịch vụ cho dữ liệu sai.
2. Thử phát, huỷ, lỗi và kết nối bằng trình duyệt với dữ liệu âm thanh mô phỏng. Xác minh phân vai ổn định và tính khả dụng của 28 mã theo quyền. Không dùng lượt trả phí để thử tự động.
3. Kiểm tra build, kiểu, lint, định dạng, unit, giao diện, CI và liên kết công khai sau triển khai. Không ghi nội dung hoặc thông tin phiên vào nhật ký.
4. Phát hành theo PR sau đặc tả. Nếu có sai quyền, đọc ngoài danh mục hoặc phát ngoài ý muốn, dừng phát hành và hoàn tác PR tính năng. Không có migration. Chơi độc lập vẫn hoạt động.
