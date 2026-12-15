# 0740 · Rút gọn ngữ cảnh hội thoại trước khi gửi AI (#1570)

Áp dụng chọn đoạn theo truy vấn và ngân sách của [X-Templates](https://github.com/www-donghanhcungban-org/X-Templates/blob/3692f96d12b5123cc1081865a67f2fd89332de09/scripts/xt_context/pack.py)
cho Bạn Đồng Hành. Dùng từ khoá ngay trên tối đa 10 tin đã qua Context Engine.
Không lập chỉ mục riêng, không gọi AI tóm tắt và không đưa thêm dữ liệu vào gói.

- Giữ mọi lời người dùng đã được chọn và hai phản hồi mới nhất. Khi lịch sử dài
  hơn 2.400 ký tự, chỉ xét câu trả lời cũ dài từ 480 ký tự. Cần ba từ khoá
  trong truy vấn và hai từ khớp trong cùng một câu. Giữ đầu, cuối, các câu khớp,
  số liệu, dấu hiệu điều kiện và phủ định. Đánh dấu chỗ lược bằng `[…]`.
  Chỉ dùng đoạn rút gọn nếu ngắn hơn ít nhất 20% so với phản hồi đó.
- Giữ toàn bộ khi lớp an toàn cảnh báo hoặc đã có đề xuất hành động.
  Bỏ qua rút trích khi nhận diện yêu cầu hồi tưởng, mã, bảng hoặc danh sách.
  Các khối dữ liệu trùng hoàn toàn cùng nguồn và độ nhạy chỉ bọc một lần.
- Không thay đổi consent, lịch sử lưu, gói hiển thị, giới hạn token, kiểm toán,
  phân loại an toàn hay số lần gọi nhà cung cấp.

Đo trên mẫu tổng hợp trong `companionContextPack.test.ts` bằng độ dài chuỗi
chỉ dẫn hệ thống và nội dung các tin nhắn. Không tính trường giao thức hay
schema công cụ. Hai mẫu đều có năm cặp hỏi đáp.

| Mẫu                     | Trước |   Sau |  Giảm |
| ----------------------- | ----: | ----: | ----: |
| Giải thích lặp lại      | 6.390 | 5.205 | 18,5% |
| Đổi chủ đề xen kẽ       | 5.701 | 5.364 |  5,9% |
| Yêu cầu nhắc nguyên văn | 6.381 | 6.381 |    0% |

Đây là tỷ lệ ký tự trên mẫu, chưa đo hoá đơn hay chất lượng trả lời thực tế.
Khớp từ có thể bỏ sót ý liên quan gián tiếp. Hoàn tác bằng revert PR.
