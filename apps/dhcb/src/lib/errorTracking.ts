// Không khởi tạo SDK bên ngoài khi chưa có quyền gửi báo lỗi theo mục đích.
// Chỉ nhận mã cố định, không nhận ngoại lệ, phản hồi AI, URL hay ngữ cảnh màn hình.
const messages = {
  render: 'Không hiển thị được màn hình',
  network: 'Không kết nối được dịch vụ AI',
  response: 'Phản hồi AI không đúng định dạng',
} as const

export function captureException(code: keyof typeof messages): void {
  console.warn(messages[code])
}
