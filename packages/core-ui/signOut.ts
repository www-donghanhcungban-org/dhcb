// Đăng xuất bền: từ lúc bấm, trình duyệt này coi như đã đăng xuất, dù máy chủ chưa trả lời.
//
// Cookie phiên là HttpOnly nên chỉ máy chủ xoá được. Mạng hỏng thì cookie còn đó, vì vậy ghi một cờ
// "đã đăng xuất" TRƯỚC khi gọi mạng. Còn cờ thì `getCurrentUser` không nhận phiên từ cookie, và trang
// tự gửi lại yêu cầu thu hồi. Cờ chỉ gỡ khi máy chủ xác nhận hoặc có người đăng nhập xong.
import { clearStoredToken, SESSION_MARKER_KEY, setStoredToken } from './authHeader.js'

const FLAG = 'dhcb_signed_out'
const LOCK = 'dhcb-session'
const FLAG_SECONDS = 30 * 24 * 60 * 60 // bằng hạn phiên (SESSION_TTL_MS): quá hạn thì phiên cũng hết
const SEND_MS = 8_000
const LOGIN_WAIT_MS = 10_000 // hơn SEND_MS để luôn chờ được một lượt thu hồi đang chạy
const FIRST_RETRY_MS = 15_000
const LAST_RETRY_MS = 5 * 60_000
const BUSY_RETRY_MS = 2_000 // thẻ khác đang gửi hoặc đang đăng nhập: xem lại sớm, chưa gọi mạng

// ── Cờ ──────────────────────────────────────────────────────────────────────────────────
// Dùng cookie thường vì cookie phiên có hiệu lực ở mọi tên miền con, còn localStorage thì tách theo
// từng tên miền. localStorage và biến trong trang chỉ thay khi trình duyệt không cho ghi cookie.
let inPage = false

function cookieHasFlag(): boolean {
  try {
    return document.cookie.split('; ').includes(`${FLAG}=1`)
  } catch {
    return false
  }
}

function writeCookie(maxAge: number): void {
  const domain = /(?:^|\.)(donghanhcungban\.(?:org|com))$/.exec(location.hostname)?.[1]
  try {
    document.cookie =
      `${FLAG}=1; Path=/; SameSite=Lax; Max-Age=${maxAge}` +
      (location.protocol === 'https:' ? '; Secure' : '') +
      (domain ? `; Domain=.${domain}` : '')
  } catch {
    /* đã có chỗ ghi thay */
  }
}

/** Trình duyệt này đã đăng xuất mà máy chủ chưa xác nhận. */
export function signOutPending(): boolean {
  if (inPage || cookieHasFlag()) return true
  try {
    return localStorage.getItem(FLAG) === '1'
  } catch {
    return false
  }
}

function setPending(): void {
  writeCookie(FLAG_SECONDS)
  if (cookieHasFlag()) return
  try {
    localStorage.setItem(FLAG, '1')
  } catch {
    inPage = true
  }
}

function clearPending(): void {
  inPage = false
  writeCookie(-1)
  try {
    localStorage.removeItem(FLAG)
    // Cookie đổi không sinh sự kiện: ghi rồi xoá để cửa sổ khác biết mà thôi báo.
    localStorage.setItem(FLAG, '0')
    localStorage.removeItem(FLAG)
  } catch {
    /* không ghi được thì cũng không có gì để xoá */
  }
  settled()
}

// ── Gửi yêu cầu thu hồi ─────────────────────────────────────────────────────────────────
export type SignOutState = 'none' | 'unconfirmed' | 'sending'
let state: SignOutState = 'none'
let sending: Promise<void> | null = null
let signingIn = 0
let retryMs = FIRST_RETRY_MS
let timer: ReturnType<typeof setTimeout> | undefined
let watching = false
const listeners = new Set<() => void>()

function setState(next: SignOutState): void {
  if (state === next) return
  state = next
  for (const listener of listeners) listener()
}

/** Có gì cần báo người dùng không; `none` khi đã xong hoặc lượt gửi đầu chưa có kết quả. */
export const signOutState = (): SignOutState => state
export function onSignOutChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function settled(): void {
  clearTimeout(timer)
  retryMs = FIRST_RETRY_MS
  setState('none')
}

/**
 * Đúng là máy chủ của mình trả lời "xong". Máy chủ không bao giờ trả 401 cho `logout`, nên 401 là của
 * lớp trung gian và không chứng minh gì về phiên.
 */
async function askServer(): Promise<boolean> {
  const giveUp = new AbortController()
  const limit = setTimeout(() => giveUp.abort(), SEND_MS)
  try {
    const resp = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true, // đóng trang ngay sau khi bấm thì yêu cầu vẫn đi
      body: JSON.stringify({ action: 'logout' }),
      signal: giveUp.signal,
    })
    // Cổng đăng nhập Wi-Fi có thể trả 200 kèm trang của nó.
    return resp.ok && ((await resp.json()) as { ok?: unknown }).ok === true
  } catch {
    return false
  } finally {
    clearTimeout(limit)
  }
}

/** Thu hồi và đăng nhập không chạy chồng nhau, kể cả ở hai thẻ: yêu cầu thu hồi mang cookie hiện có. */
function locked<T>(options: LockOptions, run: (lock: unknown) => Promise<T>): Promise<T> {
  // Trình duyệt cũ hoặc trang http: chỉ còn chặn trong cùng một thẻ (`sending`, `signingIn`).
  return navigator.locks ? navigator.locks.request(LOCK, options, run) : run(true)
}

async function send(): Promise<void> {
  if (state === 'unconfirmed') setState('sending')
  let confirmed: boolean | null = null
  if (!signingIn)
    await locked({ ifAvailable: true }, async (lock) => {
      // Có người vừa đăng nhập xong thì cookie đã là của phiên mới.
      if (!lock || !signOutPending()) return
      // Safari giới hạn cookie do JavaScript ghi còn 7 ngày: gia hạn mỗi lượt, trong khoá để không
      // dựng lại cờ mà lần đăng nhập ở thẻ khác vừa gỡ.
      if (cookieHasFlag()) writeCookie(FLAG_SECONDS)
      confirmed = await askServer()
    }).catch(() => undefined)
  if (confirmed || !signOutPending()) return clearPending()
  if (confirmed === false || state === 'sending') setState('unconfirmed')
  clearTimeout(timer)
  const wait = confirmed === null ? BUSY_RETRY_MS : retryMs
  timer = setTimeout(() => void confirmSignOut(), wait)
  if (confirmed === false) retryMs = Math.min(retryMs * 2, LAST_RETRY_MS)
}

function watch(): void {
  if (watching) return
  watching = true
  const again = () => void confirmSignOut()
  window.addEventListener('online', again)
  window.addEventListener('storage', ({ key }) => {
    if (key === null || key === FLAG || key === SESSION_MARKER_KEY) again()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) again()
  })
}

/** Thu hồi phiên ở máy chủ nếu còn nợ; tự hẹn gửi lại khi chưa được. Không bao giờ ném lỗi. */
export function confirmSignOut(): Promise<void> {
  if (!signOutPending()) {
    if (watching) settled() // thẻ khác đã xong
    return Promise.resolve()
  }
  watch()
  return (sending ??= send().finally(() => (sending = null)))
}

/** Đăng xuất: hiệu lực ngay ở mọi thẻ; promise xong khi có kết quả của lượt gửi đầu. */
export function logout(): Promise<void> {
  setPending() // trước dấu phiên: thẻ khác nghe dấu phiên đổi là đọc cờ
  clearStoredToken()
  return confirmSignOut()
}

/** Bọc mọi lời gọi tạo phiên. Đăng nhập được thì cờ hết hiệu lực; hỏng thì cờ giữ nguyên. */
export async function startSession<T>(request: () => Promise<T | null>): Promise<T | null> {
  let started = false
  const run = async () => {
    started = true
    const result = await request()
    if (result) {
      clearPending()
      setStoredToken()
    }
    return result
  }
  // Không dùng AbortSignal.timeout: Safari 15 có Web Locks mà chưa có hàm đó.
  const giveUp = new AbortController()
  const limit = setTimeout(() => giveUp.abort(), LOGIN_WAIT_MS)
  signingIn += 1
  try {
    await sending
    return await locked({ signal: giveUp.signal }, run).catch((err) => {
      if (started) throw err
      return run() // thẻ khác giữ khoá quá lâu: không để người dùng kẹt ở màn đăng nhập
    })
  } finally {
    signingIn -= 1
    clearTimeout(limit)
  }
}
