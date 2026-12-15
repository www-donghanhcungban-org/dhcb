# 0743 · Nâng cấp thư viện sau kiểm toán

Ngày 15/12/2026 · Tiếp theo [0742](0742-2026-12-15-kiem-toan-du-an.md).

Cập nhật phiên bản trong `package-lock.json`, giữ các giới hạn trong `package.json`. Số mục phụ thuộc trong tệp khóa giảm từ 854 xuống 852, không tính gốc dự án.

| Nhóm                     | Thay đổi                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| AI và xác thực           | @anthropic-ai/sdk 1.21.0, @google/genai 3.9.0, google-auth-library 11.4.1                            |
| Lưu trữ, thư và giám sát | @aws-sdk/client-s3 3.1190.0, ioredis 6.2.0, nodemailer 10.6.7, @sentry/node và @sentry/react 11.27.0 |
| Giao diện                | @fontsource-variable/inter 5.3.2, lucide-react 1.92.0, @types/react 19.3.4                           |
| Công cụ                  | Vite 8.4.3, tsx 4.23.16, Prettier 3.10.3, typescript-eslint cùng parser và eslint-plugin 8.76.0      |

Inter mở rộng dải ký tự Latin từ U+20AD–20C0 thành U+20AD–20C4. Đã đồng bộ fonts.css, giữ thứ tự để ưu tiên tiếng Việt. Kiểm tra Chromium với một đoạn tiếng Việt có dấu chỉ tải hai tệp latin và vietnamese.

Giữ ESLint và @eslint/js ở nhánh 9 để tương thích với eslint-plugin-jsx-a11y. TypeScript 7 nằm ngoài phạm vi hỗ trợ của bộ kiểm tra hiện tại. Giữ axe-core theo [quyết định trước](./0722-2026-12-13-ghim-axe-core-4-14-0-giu-cong-a11y-aaa.md) và onnxruntime-web 1.22.0 cho đến khi kiểm tra được bộ WASM/MJS đồng phiên bản và hiệu năng micro trên điện thoại.

Kiểm tra bằng npm ci, build, size, typecheck, lint, format, Vitest và Chromium. Các dịch vụ bên ngoài dùng phản hồi giả lập. npm audit ghi nhận 0 cảnh báo tại thời điểm kiểm tra.

Sau khi phát hành, theo dõi lỗi xác thực, gửi thư, lưu tệp, kết nối Redis và tải tài nguyên. Nếu có hồi quy, hoàn tác PR, chạy npm ci và dựng lại bản trước. Không có migration.
