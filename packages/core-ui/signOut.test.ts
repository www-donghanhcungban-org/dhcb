// Đăng xuất khi mạng hỏng: chạy clientAuth thật với một máy chủ giả giữ cookie như trình duyệt.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getStoredToken, setStoredToken } from './authHeader.js'

const person = (id: string) => ({
  id,
  email: `${id}@example.com`,
  name: id,
  plan: 'free' as const,
  onboarded: true,
  createdAt: 1,
})
type Fault = 'offline' | 'hang' | number | 'portal' | 'portal-json' | null

/** Cookie phiên nằm ở `cookie`; `alive` là các phiên máy chủ còn nhận. */
const server = { cookie: '', alive: new Set<string>(), fault: null as Fault, calls: [] as string[] }
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

async function fakeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const { action, email } = init.body
    ? (JSON.parse(String(init.body)) as { action: string; email?: string })
    : { action: 'me', email: '' }
  expect(url).toMatch(/^\/api\/auth/)
  server.calls.push(action)
  if (action === 'logout' && server.fault) {
    if (server.fault === 'offline') throw new TypeError('Failed to fetch')
    if (server.fault === 'portal') return new Response('<html>Wi-Fi</html>', { status: 200 })
    if (server.fault === 'portal-json') return answer(200, { login: 'wifi' })
    if (typeof server.fault === 'number') return answer(server.fault, { error: 'x' })
    await new Promise((_, reject) =>
      init.signal!.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))),
    )
  }
  if (action === 'logout') {
    const sent = server.cookie
    await Promise.resolve()
    server.alive.delete(sent)
    server.cookie = '' // Set-Cookie xoá cookie đang có, dù cookie đó là của ai
    return answer(200, { ok: true })
  }
  if (action === 'login') {
    if (email === 'sai') return answer(401, { error: 'x' })
    server.cookie = email!
    server.alive.add(email!)
    return answer(200, { authenticated: true, user: person(email!) })
  }
  if (!server.cookie)
    return action === 'me' ? answer(401, {}) : answer(200, { authenticated: false })
  if (!server.alive.has(server.cookie)) return answer(401, {})
  const user = person(server.cookie)
  return answer(200, action === 'me' ? user : { authenticated: true, user })
}
const count = (action: string) => server.calls.filter((call) => call === action).length

/** Mở (lại) trang: mô-đun nạp mới, chỉ còn cookie và localStorage. */
async function reload() {
  vi.resetModules()
  return {
    ...(await import('./clientAuth.js')),
    ...(await import('./signOut.js')),
  }
}
let auth: Awaited<ReturnType<typeof reload>>
/** Trang của ca trước không được nghe tiếp sự kiện của ca sau. */
const heard: (() => void)[] = []
function trackListeners(target: EventTarget) {
  const add = target.addEventListener.bind(target)
  vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
    add(type, listener, options)
    heard.push(() => target.removeEventListener(type, listener))
  })
}
const forgetFlag = () => {
  document.cookie = 'dhcb_signed_out=1; Path=/; Max-Age=-1'
  localStorage.clear()
}
const withoutLocalStorage = () => {
  const refuse = () => {
    throw new Error('blocked')
  }
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse })
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  Object.assign(server, { cookie: '', fault: null, calls: [] })
  server.alive.clear()
  forgetFlag()
  trackListeners(window)
  trackListeners(document)
  auth = await reload()
  await auth.login('me-con', 'x')
  server.calls = []
})
afterEach(() => {
  for (const stop of heard.splice(0)) stop()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('đăng xuất khi mạng tốt', () => {
  it('thu hồi phiên, không để lại cờ, lần mở sau hỏi cookie như thường', async () => {
    await auth.logout()
    expect([server.cookie, server.alive.size, auth.signOutPending(), getStoredToken()]).toEqual([
      '',
      0,
      false,
      null,
    ])
    expect(await auth.getCurrentUser()).toBeNull()
    expect(count('session-from-cookie')).toBe(1)
  })

  it('trang coi như đã đăng xuất NGAY khi bấm, chưa cần máy chủ trả lời', async () => {
    const done = auth.logout()
    expect(getStoredToken()).toBeNull()
    expect(auth.signOutPending()).toBe(true)
    await done
  })

  it('yêu cầu đi kèm cookie và sống qua lúc đóng trang', async () => {
    await auth.logout()
    expect(vi.mocked(fetch).mock.lastCall?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
      keepalive: true,
    })
  })
})

describe.each(['offline', 'hang', 401, 500, 503, 429, 403, 'portal', 'portal-json'] as const)(
  'máy chủ chưa xác nhận (%s)',
  (fault) => {
    beforeEach(async () => {
      server.fault = fault
      const done = auth.logout()
      await vi.advanceTimersByTimeAsync(8_000)
      await done
    })

    it('không tự nhận lại phiên từ cookie, kể cả sau khi tải lại trang', async () => {
      expect(server.alive.has('me-con')).toBe(true)
      expect(await auth.getCurrentUser()).toBeNull()
      const next = await reload()
      expect(await next.getCurrentUser()).toBeNull()
      await expect(next.getCurrentUserVerified()).rejects.toMatchObject({ reason: 'unauthorized' })
      expect([count('session-from-cookie'), count('me')]).toEqual([0, 0])
      server.fault = null
      await vi.advanceTimersByTimeAsync(8_000)
      await next.confirmSignOut()
    })

    it('báo chưa xác nhận; có mạng lại thì tự thu hồi rồi thôi báo', async () => {
      const seen = vi.fn()
      const stop = auth.onSignOutChange(seen)
      expect(auth.signOutState()).toBe('unconfirmed')
      server.fault = null
      window.dispatchEvent(new Event('online'))
      expect(auth.signOutState()).toBe('sending')
      await vi.advanceTimersByTimeAsync(0)
      expect([server.alive.size, auth.signOutPending(), auth.signOutState()]).toEqual([
        0,
        false,
        'none',
      ])
      expect(seen).toHaveBeenCalled()
      stop()
    })
  },
)

describe('gửi lại', () => {
  beforeEach(async () => {
    server.fault = 500
    await auth.logout()
    server.calls = []
  })

  it('tự gửi lại với nhịp giãn dần, xong thì ngừng', async () => {
    await vi.advanceTimersByTimeAsync(15_000)
    expect(count('logout')).toBe(1)
    await vi.advanceTimersByTimeAsync(29_000)
    expect(count('logout')).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(count('logout')).toBe(2)
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(count('logout')).toBeLessThan(20)
    server.fault = null
    await vi.advanceTimersByTimeAsync(300_000)
    expect(auth.signOutPending()).toBe(false)
    server.calls = []
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    window.dispatchEvent(new Event('online'))
    expect(server.calls).toEqual([])
  })

  it('đang gửi thì không gửi thêm lượt nữa', async () => {
    server.fault = 'hang'
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('online'))
    void auth.confirmSignOut()
    await vi.advanceTimersByTimeAsync(0)
    expect(count('logout')).toBe(1)
    await vi.advanceTimersByTimeAsync(8_000)
  })
})

describe('đăng nhập lại', () => {
  it('ngay sau lần đăng xuất hỏng: phiên mới sống, không lượt gửi lại nào chạm tới', async () => {
    server.fault = 'offline'
    await auth.logout()
    server.fault = null
    expect((await auth.login('con', 'x'))?.id).toBe('con')
    server.calls = []
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(server.calls).toEqual([])
    expect((await auth.getCurrentUser())?.id).toBe('con')
    expect([auth.signOutPending(), auth.signOutState()]).toEqual([false, 'none'])
  })

  it('trong lúc đang đăng xuất: chờ lượt đó xong, phiên mới không bị xoá theo', async () => {
    server.fault = 'hang'
    void auth.logout()
    await vi.advanceTimersByTimeAsync(0)
    const login = auth.login('con', 'x')
    await vi.advanceTimersByTimeAsync(7_000)
    expect(count('login')).toBe(0)
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await login)?.id).toBe('con')
    server.fault = null
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(server.alive.has('con')).toBe(true)
    expect((await auth.getCurrentUser())?.id).toBe('con')
  })

  it('gõ sai mật khẩu thì phiên cũ vẫn không được nhận lại', async () => {
    server.fault = 'offline'
    await auth.logout()
    expect(await auth.login('sai', 'x')).toBeNull()
    expect(await auth.getCurrentUser()).toBeNull()
    expect(auth.signOutPending()).toBe(true)
  })

  it('đang đăng nhập dở thì lượt gửi lại nhường, không thu hồi phiên vừa tạo', async () => {
    server.fault = 'offline'
    await auth.logout()
    server.fault = null
    let release = () => {}
    vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
      await new Promise<void>((done) => (release = done))
      return fakeFetch(url as string, init)
    })
    const login = auth.login('con', 'x')
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(count('logout')).toBe(1) // chỉ lượt lúc bấm
    release()
    await login
    await vi.advanceTimersByTimeAsync(60_000)
    expect(server.alive.has('con')).toBe(true)
  })
})

describe('cuộc đua và thẻ khác', () => {
  it('đang hỏi cookie mà bấm đăng xuất: câu trả lời về sau không đăng nhập lại', async () => {
    localStorage.clear()
    server.fault = 'offline'
    const adopting = auth.getCurrentUser()
    const done = auth.logout()
    expect(await adopting).toBeNull()
    await done
    expect(getStoredToken()).toBeNull()
  })

  it('đang đọc hồ sơ mà bấm đăng xuất: không trả người cũ', async () => {
    server.fault = 'offline'
    const reading = auth.getCurrentUser()
    const verifying = auth.getCurrentUserVerified()
    const done = auth.logout()
    expect(await reading).toBeNull()
    await expect(verifying).rejects.toMatchObject({ reason: 'unauthorized' })
    await done
  })

  it('tên miền con khác còn dấu phiên riêng: cờ thắng, không hiện người cũ', async () => {
    server.fault = 'offline'
    await auth.logout()
    setStoredToken() // localStorage của tên miền con đó không biết việc đăng xuất
    expect(await auth.getCurrentUser()).toBeNull()
    expect(getStoredToken()).toBeNull()
  })

  it('thẻ khác đã được xác nhận thì thẻ này thôi báo khi được mở lại', async () => {
    server.fault = 'offline'
    await auth.logout()
    const other = await reload()
    server.fault = null
    await other.confirmSignOut()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(auth.signOutState()).toBe('none')
  })
})

describe('các cửa sổ cạnh nhau', () => {
  /** Trình duyệt báo sự kiện cho cửa sổ kia mỗi khi cửa sổ này đổi localStorage. */
  const relay = async (act: () => Promise<unknown>) => {
    const events: StorageEvent[] = []
    const real = localStorage
    const write = (key: string, newValue: string | null) => {
      if (real.getItem(key) !== newValue)
        events.push(new StorageEvent('storage', { key, newValue }))
      if (newValue === null) real.removeItem(key)
      else real.setItem(key, newValue)
    }
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => real.getItem(key),
      setItem: write,
      removeItem: (key: string) => write(key, null),
    })
    await act()
    vi.stubGlobal('localStorage', real)
    server.calls = []
    for (const event of events) window.dispatchEvent(event)
  }

  it.each(['đăng nhập', 'xác nhận xong'] as const)(
    'cửa sổ kia %s: cửa sổ này thôi báo ngay, không gọi mạng',
    async (how) => {
      server.fault = 'offline'
      await auth.logout()
      const other = await reload()
      server.fault = null
      expect(auth.signOutState()).toBe('unconfirmed')
      await relay(() => (how === 'đăng nhập' ? other.login('con', 'x') : other.confirmSignOut()))
      expect(auth.signOutState()).toBe('none')
      expect(server.calls).toEqual([])
      expect(localStorage.getItem('dhcb_signed_out')).toBeNull()
    },
  )
})

describe('cookie cờ', () => {
  const at = async (href: string, run: () => Promise<unknown>) => {
    const { hostname, protocol } = new URL(href)
    vi.stubGlobal('location', { hostname, protocol })
    const written = vi.spyOn(document, 'cookie', 'set')
    await run()
    return written.mock.calls.map(([cookie]) => cookie.split('; ').sort())
  }
  const DAYS_30 = `Max-Age=${30 * 24 * 60 * 60}`

  it.each([
    ['https://www.donghanhcungban.org', ['Secure', 'Domain=.donghanhcungban.org']],
    ['https://donghanhcungban.org', ['Secure', 'Domain=.donghanhcungban.org']],
    ['https://en-vi.donghanhcungban.com', ['Secure', 'Domain=.donghanhcungban.com']],
    ['https://xdonghanhcungban.org', ['Secure']],
    ['http://localhost:5173', []],
  ])('%s: đặt và xoá cùng phạm vi', async (href, scope) => {
    const [set, ...rest] = await at(href, () => auth.logout())
    const base = ['dhcb_signed_out=1', 'Path=/', 'SameSite=Lax', ...scope]
    expect(set).toEqual([...base, DAYS_30].sort())
    expect(rest.at(-1)).toEqual([...base, 'Max-Age=-1'].sort())
  })

  it('mở lại trang khi còn cờ: gia hạn đủ 30 ngày', async () => {
    server.fault = 500
    await auth.logout()
    const next = await reload()
    expect(await at('http://localhost', () => next.confirmSignOut())).toEqual([
      expect.arrayContaining([DAYS_30]),
    ])
  })
})

describe('trình duyệt chặn bộ nhớ', () => {
  it('chặn localStorage: vẫn nhớ qua lần tải lại, vẫn đăng nhập lại được', async () => {
    withoutLocalStorage()
    server.fault = 'offline'
    await auth.logout()
    const next = await reload()
    expect(await next.getCurrentUser()).toBeNull()
    server.fault = null
    await next.login('con', 'x')
    expect((await next.getCurrentUser())?.id).toBe('con')
  })

  it('không ghi được cookie: dùng localStorage', async () => {
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('')
    server.fault = 'offline'
    await auth.logout()
    const next = await reload()
    expect(await next.getCurrentUser()).toBeNull()
    await vi.advanceTimersByTimeAsync(0) // lượt gửi do getCurrentUser gọi hỏng xong đã
    server.fault = null
    await next.confirmSignOut()
    expect(next.signOutPending()).toBe(false)
  })

  it('chặn cả hai: trang đang mở vẫn không nhận lại phiên', async () => {
    withoutLocalStorage()
    vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
      throw new DOMException('', 'SecurityError')
    })
    server.fault = 'offline'
    await auth.logout()
    expect(await auth.getCurrentUser()).toBeNull()
    await vi.advanceTimersByTimeAsync(0) // lượt gửi do getCurrentUser gọi hỏng xong đã
    server.fault = null
    await auth.confirmSignOut()
    expect(auth.signOutPending()).toBe(false)
  })
})

describe('khoá giữa các thẻ', () => {
  it('thẻ khác đăng nhập xong đúng lúc thẻ này tới lượt: không gửi gì', async () => {
    server.fault = 'offline'
    await auth.logout()
    server.fault = null
    server.calls = []
    const other = await reload()
    const request = async (_name: string, _options: object, run: (lock: unknown) => unknown) => {
      vi.stubGlobal('navigator', {})
      await other.login('con', 'x')
      return run(true)
    }
    vi.stubGlobal('navigator', { locks: { request } })
    await auth.confirmSignOut()
    expect(server.calls).toEqual(['login'])
    expect(server.alive.has('con')).toBe(true)
    expect(auth.signOutState()).toBe('none')
  })

  it('thẻ khác đang giữ khoá thì không gửi, không báo hỏng; đăng nhập chờ tối đa 10 giây', async () => {
    const request = vi.fn(
      async (
        _name: string,
        options: { ifAvailable?: boolean; signal?: AbortSignal },
        run: (lock: unknown) => unknown,
      ) => {
        if (options.ifAvailable) return run(null)
        throw new DOMException('', 'TimeoutError')
      },
    )
    vi.stubGlobal('navigator', { locks: { request } })
    await auth.logout()
    expect(count('logout')).toBe(0)
    expect([auth.signOutPending(), auth.signOutState()]).toEqual([true, 'none'])
    await vi.advanceTimersByTimeAsync(2_000)
    expect(request).toHaveBeenCalledTimes(2) // xem lại sớm, vẫn chưa gọi mạng
    expect(count('logout')).toBe(0)
    expect((await auth.login('con', 'x'))?.id).toBe('con')
    expect(request.mock.calls[2]![1].signal).toBeInstanceOf(AbortSignal)
  })
})
