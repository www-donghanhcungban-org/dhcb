import { act, StrictMode, useContext } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { AuthContext, type AuthContextValue } from './authContext'
import { SessionVerificationError } from '../lib/auth'
import { clearStoredToken } from '@core/authHeader'
import type { User } from '../types'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const calls = vi.hoisted(() => ({ read: vi.fn(), verified: vi.fn() }))
vi.mock('../lib/auth', async (original) => ({
  ...(await original<typeof import('../lib/auth')>()),
  getCurrentUser: calls.read,
  getCurrentUserVerified: calls.verified,
}))
vi.mock('../lib/preloadBrowse', () => ({ preloadBrowseChunks: vi.fn() }))
vi.mock('../lib/audioCache', () => ({ clearAudioCache: vi.fn(async () => {}) }))
vi.mock('../lib/guestProgressKeys', () => ({ hasGuestProgress: () => false }))
vi.mock('../lib/guestProgress', () => ({ mergeGuestProgressInto: vi.fn() }))
const USER: User = {
  id: 'u1',
  email: 'user@example.com',
  name: 'An',
  plan: 'free',
  onboarded: false,
  createdAt: 1,
}
function deferred() {
  let resolve!: (user: User) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<User>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('AuthProvider refreshVerified', () => {
  let root: Root, container: HTMLDivElement, context: AuthContextValue
  let unmounted = false
  function Consumer() {
    context = useContext(AuthContext)
    return <p>{context.user?.id}</p>
  }
  beforeEach(async () => {
    localStorage.clear()
    localStorage.setItem('gsa_session_present_v1', 'session:u1')
    calls.read.mockReset().mockResolvedValue(USER)
    calls.verified.mockReset()
    unmounted = false
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    await act(async () =>
      root.render(
        <AuthProvider>
          <Consumer />
        </AuthProvider>,
      ),
    )
  })
  afterEach(() => {
    if (!unmounted) act(() => root.unmount())
    container.remove()
  })

  describe('đăng xuất chưa được máy chủ xác nhận', () => {
    const setFlag = (seconds: number) => {
      document.cookie = `dhcb_signed_out=1; Path=/; Max-Age=${seconds}`
    }
    afterEach(() => {
      setFlag(-1)
      vi.unstubAllGlobals()
    })

    it('mở trang: gửi nốt yêu cầu đăng xuất rồi mới nạp phiên', async () => {
      act(() => root.unmount())
      calls.read.mockReset().mockResolvedValue(null)
      setFlag(60)
      let answer: (response: Response) => void = () => {}
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
      )
      root = createRoot(container)
      await act(async () =>
        root.render(
          <AuthProvider>
            <Consumer />
          </AuthProvider>,
        ),
      )
      expect(calls.read).not.toHaveBeenCalled()
      expect(context.loading).toBe(true)
      await act(async () => answer(new Response('{"ok":true}')))
      expect(calls.read).toHaveBeenCalledTimes(1)
      expect(context.isGuest).toBe(true)
    })

    it('đăng xuất ở tên miền con khác: quay lại trang này là thoát', async () => {
      expect(context.user?.id).toBe('u1')
      const back = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))
      calls.read.mockClear().mockResolvedValue(null)
      await back()
      expect(calls.read).not.toHaveBeenCalled()
      setFlag(60)
      await back()
      expect(context.isGuest).toBe(true)
    })
  })

  it('khởi động chỉ có cookie: adoption đặt token mới vẫn áp dụng user', async () => {
    act(() => root.unmount())
    localStorage.removeItem('gsa_session_present_v1')
    calls.read.mockImplementationOnce(async () => {
      localStorage.setItem('gsa_session_present_v1', 'session:adopted')
      return USER
    })
    root = createRoot(container)
    await act(async () =>
      root.render(
        <AuthProvider>
          <Consumer />
        </AuthProvider>,
      ),
    )
    expect(context.user?.id).toBe('u1')
    expect(context.loading).toBe(false)
    expect(localStorage.getItem('gsa_session_present_v1')).toBe('session:adopted')
  })

  it.each(['success', 'reject'] as const)(
    'StrictMode: request cũ %s không kết thúc loading trước phiên hiện hành',
    async (outcome) => {
      act(() => root.unmount())
      const old = deferred()
      const current = deferred()
      calls.read.mockReset().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
      root = createRoot(container)
      await act(async () =>
        root.render(
          <StrictMode>
            <AuthProvider>
              <Consumer />
            </AuthProvider>
          </StrictMode>,
        ),
      )
      expect(calls.read).toHaveBeenCalledTimes(2)
      await act(async () => {
        if (outcome === 'success') old.resolve(USER)
        else old.reject(new Error('stale offline'))
      })
      expect(context.loading).toBe(true)
      expect(context.user).toBeNull()
      await act(async () => current.resolve({ ...USER, id: 'u2' }))
      expect(context.loading).toBe(false)
      expect(context.user?.id).toBe('u2')
    },
  )

  it.each(['success', 'reject'] as const)(
    'StrictMode: request cũ %s sau phiên hiện hành không ghi đè user/loading',
    async (outcome) => {
      act(() => root.unmount())
      const old = deferred()
      const current = deferred()
      calls.read.mockReset().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
      root = createRoot(container)
      await act(async () =>
        root.render(
          <StrictMode>
            <AuthProvider>
              <Consumer />
            </AuthProvider>
          </StrictMode>,
        ),
      )
      await act(async () => current.resolve({ ...USER, id: 'u2' }))
      expect(context.loading).toBe(false)
      expect(context.user?.id).toBe('u2')
      await act(async () => {
        if (outcome === 'success') old.resolve(USER)
        else old.reject(new Error('stale offline'))
      })
      expect(context.loading).toBe(false)
      expect(context.user?.id).toBe('u2')
    },
  )

  describe('máy chủ lỗi khi hỏi lại phiên', () => {
    const KEY = 'gsa_session_present_v1'
    /** 5xx: getCurrentUser trả null và để nguyên dấu phiên; mất mạng: ném lỗi. */
    const fail = (how: '5xx' | 'mạng') =>
      how === '5xx'
        ? calls.read.mockResolvedValue(null)
        : calls.read.mockRejectedValue(new TypeError('Failed to fetch'))
    const refresh = () => act(async () => void (await context.refresh().catch(() => undefined)))
    /** Thẻ khác đổi dấu phiên; `now` là giá trị trong bộ nhớ lúc thẻ này đọc. */
    const elsewhere = async (newValue: string | null, now = newValue) => {
      if (now) localStorage.setItem(KEY, now)
      else localStorage.removeItem(KEY)
      await act(async () => {
        // Trình duyệt tự nuốt lỗi của lời gọi trong sự kiện; ở đây chỉ cần kết quả.
        window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue }))
      })
    }

    it.each(['5xx', 'mạng'] as const)('%s: vẫn là người đó', async (how) => {
      fail(how)
      await refresh()
      expect(context.user?.id).toBe('u1')
      expect(context.loading).toBe(false)
    })

    it('5xx sau khi thẻ khác đổi dấu phiên: vẫn là người đó', async () => {
      fail('5xx')
      await elsewhere('session:moi')
      expect(context.user?.id).toBe('u1')
    })

    it.each(['5xx', 'mạng'] as const)('%s lúc mở trang: vào như khách, không kẹt', async (how) => {
      act(() => root.unmount())
      fail(how)
      root = createRoot(container)
      await act(async () =>
        root.render(
          <AuthProvider>
            <Consumer />
          </AuthProvider>,
        ),
      )
      expect(context.loading).toBe(false)
      expect(context.isGuest).toBe(true)
    })

    it('đăng xuất ở thẻ này hoặc thẻ khác: thoát dù máy chủ lỗi', async () => {
      fail('5xx')
      localStorage.removeItem(KEY)
      await refresh()
      expect(context.isGuest).toBe(true)
      calls.read.mockResolvedValue(USER)
      await elsewhere('session:u1')
      expect(context.user?.id).toBe('u1')
      fail('5xx')
      await elsewhere(null)
      expect(context.isGuest).toBe(true)
    })

    it.each(['5xx', 'mạng'] as const)(
      '%s: thẻ khác đăng xuất rồi người khác đăng nhập ngay, không giữ người cũ',
      async (how) => {
        fail(how)
        // Thẻ này đọc bộ nhớ thì đã thấy dấu phiên của người mới.
        await elsewhere(null, 'session:u2').catch(() => undefined)
        expect(context.isGuest).toBe(true)
        // Vào lại được rồi thì lỗi sau đó lại giữ người đang dùng.
        calls.read.mockResolvedValue({ ...USER, id: 'u2' })
        await refresh()
        fail(how)
        await refresh()
        expect(context.user?.id).toBe('u2')
      },
    )
  })

  describe('máy chủ lỗi thì tự hỏi lại phiên', () => {
    const KEY = 'gsa_session_present_v1'
    const wait = (seconds: number) =>
      act(async () => void (await vi.advanceTimersByTimeAsync(seconds * 1000)))
    const refresh = () => act(async () => void (await context.refresh().catch(() => undefined)))
    const setHidden = (hidden: boolean) =>
      act(async () => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
        document.dispatchEvent(new Event('visibilitychange'))
      })
    const online = () => act(async () => void window.dispatchEvent(new Event('online')))
    /** Máy chủ bắt đầu lỗi; trả về số lần hỏi kể từ sau lần hỏng đầu tiên. */
    async function startFailing() {
      calls.read.mockReset().mockResolvedValue(null)
      await refresh()
      calls.read.mockClear()
      return () => calls.read.mock.calls.length
    }
    beforeEach(() => {
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
      Reflect.deleteProperty(document, 'hidden')
    })

    it('sau 5 giây hỏi lại, nhận người mới rồi thôi', async () => {
      const asked = await startFailing()
      await wait(4.9)
      expect(asked()).toBe(0)
      calls.read.mockResolvedValue({ ...USER, id: 'u2' })
      await wait(0.2)
      expect(context.user?.id).toBe('u2')
      await wait(3600)
      expect(asked()).toBe(1)
    })

    it('lỗi mãi: giãn dần, không quá 4 lần trong phút đầu, trần 5 phút', async () => {
      const asked = await startFailing()
      const at: number[] = []
      for (let second = 1; second <= 1500; second++) {
        const before = asked()
        await wait(1)
        if (asked() > before) at.push(second)
      }
      expect(at).toEqual([5, 15, 35, 75, 155, 315, 615, 915, 1215])
      expect(context.user?.id).toBe('u1')
    })

    it('mất mạng (ném lỗi) cũng hỏi lại, không để lỗi rơi ra ngoài', async () => {
      const asked = await startFailing()
      calls.read.mockRejectedValue(new TypeError('Failed to fetch'))
      await wait(16)
      expect(asked()).toBe(2)
      expect(context.user?.id).toBe('u1')
    })

    it('phiên đã hết (401): thành khách, thôi hỏi', async () => {
      const asked = await startFailing()
      calls.read.mockImplementation(async () => {
        clearStoredToken()
        return null
      })
      await wait(5)
      expect(context.isGuest).toBe(true)
      await wait(3600)
      expect(asked()).toBe(1)
    })

    it('đăng xuất ở thẻ này hoặc thẻ khác: thôi hỏi', async () => {
      const asked = await startFailing()
      act(() => clearStoredToken())
      await wait(3600)
      expect(asked()).toBe(0)
      localStorage.setItem(KEY, 'session:u1')
      await startFailing()
      localStorage.removeItem(KEY)
      await act(
        async () =>
          void window.dispatchEvent(
            new StorageEvent('storage', { key: KEY, oldValue: 'session:u1', newValue: null }),
          ),
      )
      expect(context.isGuest).toBe(true)
      expect(asked()).toBe(1) // chính lần hỏi do thẻ kia đăng xuất
      await wait(3600)
      expect(asked()).toBe(1)
    })

    it('đăng xuất đúng lúc một lần hỏi lại chưa có trả lời: không hẹn thêm', async () => {
      const asked = await startFailing()
      let answer: (user: null) => void = () => {}
      calls.read.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
      await wait(5)
      act(() => clearStoredToken())
      await act(async () => answer(null))
      expect(context.isGuest).toBe(true)
      await wait(3600)
      expect(asked()).toBe(1)
    })

    it('gỡ khỏi trang: thôi hỏi, có mạng lại cũng không', async () => {
      const asked = await startFailing()
      act(() => root.unmount())
      unmounted = true
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(3_600_000)
      expect(asked()).toBe(0)
    })

    it('có mạng lại: hỏi ngay; mạng chập chờn không dội máy chủ', async () => {
      const asked = await startFailing()
      await online()
      expect(asked()).toBe(0) // vừa hỏi xong: giữ hẹn 5 giây
      await wait(5 + 10)
      expect(asked()).toBe(2)
      await wait(12) // lần kế vốn còn 8 giây
      await online()
      expect(asked()).toBe(3)
      for (let second = 1; second <= 60; second++) {
        await online()
        await wait(1)
      }
      expect(asked()).toBe(3 + 6)
    })

    it('có mạng lại mà phiên không có gì phải hỏi: không gọi máy chủ', async () => {
      calls.read.mockClear()
      await online()
      await wait(3600)
      expect(calls.read).not.toHaveBeenCalled()
    })

    it('trang đang ẩn thì chờ, mở lại mới hỏi; mở lại trước giờ hẹn thì vẫn đúng hẹn', async () => {
      const asked = await startFailing()
      await setHidden(true)
      await wait(600)
      expect(asked()).toBe(0)
      await setHidden(false)
      expect(asked()).toBe(1)
      await setHidden(true)
      await setHidden(false)
      expect(asked()).toBe(1)
      await wait(10)
      expect(asked()).toBe(2)
    })

    it('trang khác xác nhận được phiên: thôi hỏi; xác nhận hỏng thì vẫn giữ lịch hỏi', async () => {
      const asked = await startFailing()
      calls.verified.mockRejectedValueOnce(new SessionVerificationError('http'))
      await act(async () => void (await context.refreshVerified('u1').catch(() => undefined)))
      await wait(10) // lần xác nhận hỏng cũng là một lần gọi máy chủ nên nhịp giãn ra
      expect(asked()).toBe(1)
      calls.verified.mockResolvedValueOnce(USER)
      await act(async () => void (await context.refreshVerified('u1')))
      await wait(3600)
      expect(asked()).toBe(1)
    })

    /** Lần gọi kế tiếp treo tới khi gọi hàm trả về. */
    function hold(call: typeof calls.read) {
      let answer: (user: User | null) => void = () => {}
      let fail: (error: Error) => void = () => {}
      call.mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            answer = resolve
            fail = reject
          }),
      )
      return { answer: (u: User | null) => answer(u), fail: (e: Error) => fail(e) }
    }
    const start = (run: () => Promise<unknown>) =>
      act(async () => void run().catch(() => undefined))
    const HTTP = new SessionVerificationError('http')

    it('xác nhận hỏng chen ngang lần hỏi ĐẦU đang bay: vẫn hẹn hỏi lại', async () => {
      calls.read.mockReset().mockResolvedValue({ ...USER, id: 'u2' })
      const first = hold(calls.read)
      await start(() => context.refresh())
      calls.verified.mockRejectedValueOnce(HTTP)
      await start(() => context.refreshVerified('u1'))
      await act(async () => first.answer(null))
      await wait(5)
      expect(context.user?.id).toBe('u2')
    })

    it('trả lời muộn của lần hỏi cũ không hẹn thêm khi lần mới đã xong', async () => {
      calls.read.mockReset().mockResolvedValue(USER)
      const old = hold(calls.read)
      await start(() => context.refresh())
      await refresh()
      await act(async () => old.answer(null))
      await wait(3600)
      expect(calls.read).toHaveBeenCalledTimes(2)
    })

    it('đã hỏi được rồi mới hỏng lại: nhịp bắt đầu lại từ 5 giây', async () => {
      const asked = await startFailing()
      await wait(5 + 10)
      expect(asked()).toBe(2)
      calls.read.mockResolvedValue(USER)
      await refresh()
      const again = await startFailing()
      await wait(5)
      expect(again()).toBe(1)
    })

    it('đang có một lần hỏi hoặc xác nhận chưa trả lời thì hẹn cũ không nổ', async () => {
      const asked = await startFailing()
      const slow = hold(calls.read)
      await start(() => context.refresh())
      await wait(60)
      expect(asked()).toBe(1)
      await act(async () => slow.answer(null))
      const check = hold(calls.verified)
      await start(() => context.refreshVerified('u1'))
      await wait(600)
      expect(asked()).toBe(1)
      await act(async () => check.fail(HTTP))
    })

    it('đã xác nhận được là ai: lần xác nhận sau hỏng không mở lại lịch hỏi', async () => {
      const asked = await startFailing()
      calls.verified.mockResolvedValueOnce(USER)
      await start(() => context.refreshVerified('u1'))
      calls.verified.mockRejectedValueOnce(HTTP)
      await start(() => context.refreshVerified('u1'))
      await wait(3600)
      expect(asked()).toBe(0)
    })

    it('xác nhận hỏng muộn không hẹn chồng lên lần hỏi mới đang bay', async () => {
      const asked = await startFailing()
      const check = hold(calls.verified)
      await start(() => context.refreshVerified('u1'))
      const slow = hold(calls.read)
      await start(() => context.refresh())
      await act(async () => check.fail(HTTP))
      await wait(600)
      expect(asked()).toBe(1)
      await act(async () => slow.answer(USER))
    })

    it('đồng hồ máy lùi, hoặc hẹn nổ sớm một chút: vẫn hỏi lại', async () => {
      const asked = await startFailing()
      vi.setSystemTime(Date.now() - 3_600_000)
      await wait(5)
      expect(asked()).toBe(1)
      vi.setSystemTime(Date.now() - 3_600_000)
      const real = performance.now.bind(performance)
      const early = vi.spyOn(performance, 'now').mockImplementation(() => real() - 3)
      await wait(10)
      early.mockRestore()
      await wait(1)
      expect(asked()).toBe(2)
    })

    it('máy ngủ làm đồng hồ trong trang đứng yên: mở lại là hỏi, không chờ nốt giờ hẹn', async () => {
      const asked = await startFailing()
      await wait(5 + 10)
      expect(asked()).toBe(2)
      await setHidden(true)
      vi.setSystemTime(Date.now() + 21_000) // chỉ đồng hồ máy chạy tiếp; hẹn kế là 20 giây
      await setHidden(false)
      expect(asked()).toBe(3)
    })

    it('xác nhận hỏng chen ngang lần hỏi lại đang chờ: vẫn còn lịch hỏi', async () => {
      const asked = await startFailing()
      let answer: (user: null) => void = () => {}
      calls.read.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
      await wait(5)
      calls.verified.mockRejectedValueOnce(new SessionVerificationError('http'))
      await act(async () => void (await context.refreshVerified('u1').catch(() => undefined)))
      await act(async () => answer(null))
      await wait(20)
      expect(asked()).toBe(2)
    })
  })

  it('verified success cập nhật cùng user và trả hồ sơ server', async () => {
    calls.verified.mockResolvedValue({ ...USER, onboarded: true })
    await act(async () =>
      expect(await context.refreshVerified('u1')).toMatchObject({ id: 'u1', onboarded: true }),
    )
    expect(context.user?.onboarded).toBe(true)
  })
  it.each(['offline', 'http', 'invalid-response'])('lỗi %s giữ phiên và token', async (reason) => {
    calls.verified.mockRejectedValue(new Error(reason))
    await expect(context.refreshVerified('u1')).rejects.toThrow(reason)
    expect(context.user).toEqual(USER)
    expect(localStorage.getItem('gsa_session_present_v1')).toBe('session:u1')
  })
  it('401 hợp lệ chuyển guest và xóa token, không trả success', async () => {
    calls.verified.mockRejectedValue(new SessionVerificationError('unauthorized'))
    await act(async () => {
      await expect(context.refreshVerified('u1')).rejects.toThrow()
    })
    expect(context.isGuest).toBe(true)
    expect(localStorage.getItem('gsa_session_present_v1')).toBeNull()
  })
  it('response user khác bị từ chối trước khi áp dụng context', async () => {
    calls.verified.mockResolvedValue({ ...USER, id: 'u2' })
    await expect(context.refreshVerified('u1')).rejects.toThrow()
    expect(context.user?.id).toBe('u1')
  })
  it.each(['success', '401'] as const)(
    'response %s cũ sau đổi tài khoản không khôi phục/xóa phiên mới',
    async (outcome) => {
      const old = deferred()
      calls.verified.mockReturnValue(old.promise)
      const checking = context.refreshVerified('u1').catch(() => undefined)
      localStorage.setItem('gsa_session_present_v1', 'session:u2')
      calls.read.mockResolvedValue({ ...USER, id: 'u2' })
      await act(async () => context.refresh())
      await act(async () => {
        if (outcome === 'success') old.resolve({ ...USER, onboarded: true })
        else old.reject(new SessionVerificationError('unauthorized'))
        await checking
      })
      expect(context.user?.id).toBe('u2')
      expect(localStorage.getItem('gsa_session_present_v1')).toBe('session:u2')
    },
  )
  it('response cũ sau logout không khôi phục user', async () => {
    const old = deferred()
    calls.verified.mockReturnValue(old.promise)
    const checking = context.refreshVerified('u1').catch(() => undefined)
    localStorage.removeItem('gsa_session_present_v1')
    calls.read.mockResolvedValue(null)
    await act(async () => context.refresh())
    await act(async () => {
      old.resolve(USER)
      await checking
    })
    expect(context.isGuest).toBe(true)
  })
  it('response sau unmount bị từ chối', async () => {
    const old = deferred()
    calls.verified.mockReturnValue(old.promise)
    const checking = context.refreshVerified('u1')
    act(() => root.unmount())
    unmounted = true
    old.resolve(USER)
    await expect(checking).rejects.toThrow()
  })
})
