// api/_lib/base64.ts — Giải mã base64 → bytes, dùng chung cho các handler server-side.
// Giữ atob để từ chối base64 sai trước khi tính lượt. Buffer.from(b64, 'base64') bỏ qua ký tự lỗi.

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  if (typeof Buffer !== 'undefined') {
    // Ghi trực tiếp vào vùng nhớ riêng. Các handler lấy cả .buffer, kể cả với audio rất ngắn.
    Buffer.from(bytes.buffer).write(binary, 'latin1')
    return bytes
  }
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// Chiều ngược lại — dùng cho header cần base64 (vd Pronunciation-Assessment của Azure Speech,
// xem api/_lib/azurePronounce.ts). btoa() chỉ nhận chuỗi Latin1 nên phải đi qua bytes trước.
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!) // i < length nên có
  return btoa(binary)
}
