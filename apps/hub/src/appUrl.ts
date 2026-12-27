// URL app nền tảng. Tên biến mới là VITE_APP_URL; vẫn đọc VITE_ENGLISH_APP_URL để không
// phải sửa .env trên VPS ngay (tên cũ có từ thời nền tảng chỉ có môn tiếng Anh).
export const APP_URL =
  (import.meta.env.VITE_APP_URL as string | undefined) ||
  (import.meta.env.VITE_ENGLISH_APP_URL as string | undefined) ||
  'https://www.donghanhcungban.org'
