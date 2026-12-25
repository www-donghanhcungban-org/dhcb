// Số hiệu phiên trong thẻ trình duyệt này: tăng mỗi khi một tài khoản rời đi hoặc bị thay (bấm
// đăng xuất, phiên bị từ chối, đăng nhập đè, thẻ khác đăng xuất). Khách đăng nhập thì không tăng. Thứ riêng tư của một người (thẻ số hỗ trợ) ghi lại số lúc
// gửi; số đã khác là của người trước. Không dựa vào localStorage nên bị chặn bộ nhớ vẫn đúng, và khách
// chưa đăng nhập vẫn có phiên của mình.
let epoch = 0
const listeners = new Set<() => void>()

export const sessionEpoch = (): number => epoch

export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function markSessionChanged(): void {
  epoch += 1
  for (const notify of [...listeners]) notify()
}
