# Hoàn lượt Bạn Đồng Hành khi lỗi đã được xác nhận

**Ngày** 15/12/2026 · **Trạng thái:** Approved for implementation

Chủ dự án giao chọn phương án xử lý khi máy chủ khởi động lại trong phiên 15/12/2026. Quyết định theo ủy quyền là chỉ hoàn lỗi đã xác nhận. Mọi lượt chưa rõ kết quả giữ nguyên để đối soát. Phạm vi áp dụng chỉ là lượt chat của Bạn Đồng Hành.

## 1. Vấn đề và bằng chứng

Sau #1572, một yêu cầu dùng một cờ chung cho JSON và SSE. Cờ mất theo tiến trình. Hàm refund_usage trong migration 0065 chỉ nhận người dùng, ngày, cột và môn. Thử hai kết nối PostgreSQL 16.2 cục bộ gọi hàm trên cùng bộ thông số, bộ đếm giả lập từ 3 xuống 1, ngày khác vẫn là 2. Phép thử trực tiếp hàm SQL chỉ ra rủi ro khi phát lại thao tác hoàn. Chưa có bằng chứng phát sinh hoàn trùng ở người dùng thật.

Không tự hoàn theo tuổi bản ghi vì máy chủ có thể đã trả câu trả lời hoặc đã phát sinh phí. Không thử lại lời gọi AI vì có thể tạo phản hồi thứ hai. Không dùng Redis làm chứng từ vì cần ghi nguyên tử cùng bộ đếm PostgreSQL.

## 2. Điểm chạm

| Thao tác | Đường dẫn file                                   | Phạm vi                                                               |
| -------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| Sửa      | `packages/core-billing/usage.ts`                 | Nhánh tính lượt dành riêng cho Companion, giữ nguyên API các nơi khác |
| Sửa      | `apps/server/src/api/personal/companion.ts`      | Kết thúc lượt JSON và SSE                                             |
| Sửa      | `apps/server/src/api/personal/companion.test.ts` | Kiểm thử các kết quả và lỗi                                           |
| Sửa      | `postgres/migrations/README.md`                  | Đăng ký migration bổ sung                                             |

## 3. Quy tắc và dữ liệu

- Máy chủ cấp mã UUID riêng cho mỗi lượt mới. Không nhận mã từ client, mô hình hay công cụ AI. Một HTTP request mới vẫn là lượt mới. Không thay chính sách chống lặp lời nhắn.
- Sau xác thực, kiểm tra cầu dao, hạn mức và gói theo logic hiện tại. Chỉ ghi một dòng chờ khi đã tăng thành công chat_count, trong cùng giao dịch. Áp dụng cả VIP và khi tắt giới hạn theo môn. Nếu không ghi nhận được, từ chối trước khi gọi AI. Không tự thử lại bước trừ.
- Bảng chờ lưu duy nhất mã lượt, người dùng, ngày Việt Nam gốc, môn và thời điểm. Liên kết với dữ liệu người dùng, xóa theo tài khoản. Không ghi câu hỏi, câu trả lời, audio, mức độ nhạy cảm, IP hoặc token. Không cung cấp API công khai để kết thúc hay tra cứu lượt.
- Phản hồi thành công đóng dòng chờ và giữ nguyên bộ đếm. Với câu mẫu dự phòng, phản hồi an toàn cố định hoặc lỗi đã xác nhận theo quy ước hiện tại, chỉ tiến trình lấy được dòng chờ theo đúng người dùng và mã lượt mới được trừ một lần khỏi bộ đếm gốc. Đóng và hoàn trong cùng giao dịch, không được âm. Khi đã đóng, mọi lệnh kết thúc lặp lại đều không thay đổi dữ liệu.
- Nếu máy chủ dừng giữa chừng hoặc không xác định được kết quả ghi, không tự chuyển trạng thái dựa vào thời gian. Thử lại có giới hạn đúng thao tác kết thúc với cùng mã khi lỗi kết nối. Không gọi hàm hoàn cũ làm dự phòng. Ghi cảnh báo tổng hợp khi thất bại. Các dòng chờ tồn lâu cần đối soát có thẩm quyền, không tự sửa.
- Không đổi giao diện, định dạng JSON, SSE, xử lý khủng hoảng hay quyền học. Không giữ giao dịch PostgreSQL mở trong lúc gọi AI.

## 4. Kiểm thử chấp nhận

1. Trên PostgreSQL cô lập, hai phiên hoàn cùng mã chỉ giảm một, hai mã độc lập giảm hai. Lặp sau mất phản hồi commit, sai người dùng, ngày đã đổi và lượt đã thành công không được giảm thêm.
2. Khi hỏng giữa ghi lượt và ghi dòng chờ, không tăng bộ đếm. Hết hạn mức không sinh dòng chờ hay gọi AI. Kiểm tra Free, VIP, tắt giới hạn và cầu dao.
3. Dừng sau khi trừ, khởi động lại vẫn còn dòng chờ, không tự hoàn. Không tạo nội dung hội thoại trong bảng chờ. Kiểm tra JSON, SSE, dự phòng, lỗi mã hóa và đường thành công.
4. Xác minh không hồi quy các API khác, chạy typecheck, lint, build, format, Vitest và E2E. Không dùng dữ liệu sản xuất hay gọi nhà cung cấp trả phí.

## 5. Phát hành và quay lui

Migration chỉ tạo mới, chạy trước ứng dụng. Xác nhận bảng và khóa bằng danh mục PostgreSQL. Theo dõi số dòng chờ và tuổi lớn nhất, lỗi kết thúc và tỷ lệ từ chối theo tổng hợp, không xuất mã cá nhân. Nếu lỗi, quay lại ứng dụng cũ, giữ nguyên bảng và các dòng chờ để đối soát. Không chạy lại trừ hoặc hoàn hàng loạt. Quyết định tiếp theo về đối soát từng trường hợp thuộc chủ dự án.
