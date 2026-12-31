# GOAL-2026-1230-local · Lưu dữ liệu trên thiết bị

Chủ dự án quyết định phạm vi toàn ứng dụng ngày 30/12/2026. Trạng thái ACTIVE, đã duyệt [đặc tả](../specs/2026-12-30-du-lieu-tren-thiet-bi.md). Phạm vi công việc gồm kiểm kê, đặc tả và từng PR có kiểm chứng. Không truy cập sản xuất, xóa dữ liệu cũ hoặc phát hành.

## Hiện trạng và mục tiêu

Đối chiếu mã ở `dfe7e256`. Đây là các đường ghi đã xác nhận bằng mã nguồn, chưa đo lưu lượng thật. Mỗi lần hợp nhất phải rà lại từ main và bổ sung đường ghi gián tiếp, tác vụ nền, truy vấn động, bộ nhớ đệm và bản sao lưu.

| Nhóm          | Điểm kiểm tra                                                                                     | Việc cần làm                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Đo sử dụng    | `apps/dhcb/src/lib/analytics.ts`, `apps/server/src/api/platform/analytics.ts`                     | Ngừng gửi và ghi sự kiện kèm tài khoản, đường dẫn, nguồn giới thiệu. Kiểm tra cả phiên bản ứng dụng cũ.   |
| Báo lỗi và AI | `apps/dhcb/src/lib/errorTracking.ts`, `packages/core-ai/providerHealth.ts`                        | Chặn nội dung lỗi, dấu vết và dữ liệu định danh. Kiểm tra nhà cung cấp, log hạ tầng và chi phí tối thiểu. |
| Học tập       | `apps/server/src/api/core/history.ts`, `apps/dhcb/src/lib/syncOutboxStorage.ts`                   | Tách tiến độ khỏi lịch sử, câu trả lời, bản ghi âm và bài nộp. Xét lại quyền khi gửi lại.                 |
| Bạn Đồng Hành | `packages/core-personal/companionMessageService.ts`, `memoryService.ts`, `consentService.ts`      | Kiểm tra quyền cả tin nhắn, tóm tắt, suy luận và ghi nhớ. Không coi quyền xử lý là quyền lưu.             |
| Chia sẻ       | `packages/core-chat/chatService.ts`, `packages/core-location/locationService.ts`                  | Tách người nhận, mục đích và thời hạn. Chặn chia sẻ nền khi hết quyền.                                    |
| Vòng đời      | `packages/core-personal/accountErasureService.ts`, `apps/server/src/api/_lib/retentionCleanup.ts` | Đối chiếu bản xuất, xóa, lưu cũ, sao lưu và phục hồi.                                                     |

## Các PR và điều kiện hoàn tất

P0 đã hợp nhất qua #1676 tại `12b6a7de`. P1 xử lý sự kiện tiếp thị và đo lượt tải tiến độ học tập của tài khoản. Khách không ghi nhật ký. Không tìm thấy nơi gọi `/api/analytics` trong Hub. Chưa thay đổi báo lỗi, nội dung học tập, AI hay dữ liệu cũ. P2 tiếp tục kiểm tra báo lỗi và log hạ tầng.

1. P0 · Kiểm kê và duyệt đặc tả. Lập danh sách trường được giữ cho tài khoản, thanh toán, hạn mức và tiến độ trước khi đổi từng đường ghi.
2. P1 · Thay sự kiện sử dụng bằng nhật ký chất lượng trên thiết bị, không tự hết hạn. Chặn ghi ở API cũ. Xác minh không có yêu cầu nền hoặc dòng mới. Kiểm tra cả Hub.
3. P2 · Chặn báo lỗi ngoài phạm vi và lọc log máy chủ, hàng đợi, nhà cung cấp. Kiểm tra bằng dữ liệu giả có dấu nhận biết.
4. P3 · Cấp và rút quyền theo mục đích. Tách đồng bộ tiến độ. Từng PR riêng cho lịch sử, AI, ghi chú, tin nhắn, vị trí, tệp, thông báo và các miền còn lại.
5. P4 · Chuyển dữ liệu cũ về máy, đối chiếu đủ và chỉ xóa sau xác nhận của người dùng. Kiểm tra xuất và xóa trên hai thiết bị, tài khoản dùng chung máy, bản cũ và phục hồi.
6. P5 · Đối chiếu thông báo Việt và Anh với hành vi thực tế tại đăng ký, cài đặt và lúc xin quyền. Chỉ công bố cam kết chung sau khi kiểm tra đầy đủ.

Đích nghiệm thu là 0 nội dung ngoài phạm vi ở mọi nơi lưu phía máy chủ và 0 lần gửi tùy chọn khi chưa được phép. Mỗi PR ghi bằng chứng trên main, phần thiếu, rủi ro và bước kế. Chủ dự án xác nhận sau kiểm tra hồi quy, quyền truy cập, thanh toán và E2E. Chưa đạt đích.
