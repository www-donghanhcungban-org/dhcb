// api/auth.ts — Đăng ký/đăng nhập/đăng xuất (Giai đoạn B, thay Supabase Auth).
// Xem docs/migration-thoat-ly-supabase.md — kiến trúc auth tự viết GỐC dùng Bearer token.
// [Cập nhật Bước 6, docs/adr/0002-quan-ly-nguoi-dung.md] Đã đổi sang cookie `session_token`
// (packages/core-auth/sessionCookie.ts) làm cơ chế DUY NHẤT — mọi endpoint "cần đăng nhập"
// dưới đây giờ xác thực qua cookie trình duyệt tự gửi, không còn qua header Authorization.
//
// POST /api/auth  body { action: 'register', email, name, password, acceptTerms: true }
// POST /api/auth  body { action: 'login', email, password }
// POST /api/auth  body { action: 'google', idToken }             (One Tap — cũ, giữ tương thích)
// POST /api/auth  body { action: 'google-token', accessToken }   (popup OAuth2 — dùng cho Safari/iOS/PWA)
// POST /api/auth  body { action: 'facebook', accessToken }
// POST /api/auth  body { action: 'apple', idToken, name? }
// POST /api/auth  body { action: 'microsoft', idToken }
// POST /api/auth  body { action: 'logout' }               (cần đăng nhập — cookie)
// GET  /api/auth?action=me                                 (cần đăng nhập — cookie)

import { reserveSignup, releaseSignup, SIGNUP_LIMIT_MESSAGE } from './signupLimit.js'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  createUserWithPassword,
  verifyUserPassword,
  verifyGoogleIdToken,
  verifyGoogleAccessToken,
  findOrCreateGoogleUser,
  verifyFacebookAccessToken,
  findOrCreateFacebookUser,
  verifyAppleIdToken,
  findOrCreateAppleUser,
  verifyMicrosoftIdToken,
  findOrCreateMicrosoftUser,
  OAuthAccountLinkRequiredError,
  createSession,
  revokeSession,
  ensureProfileRow,
  getUserById,
  validateSessionToken,
  recordTermsAccepted,
} from './authService.js'
import type { Plan } from '@dhcb/core-billing/plan'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  consumeWindowCounter,
  resetCounter,
  validateAuth,
  logSecurityEvent,
  isTrustedMutation,
} from './security.js'
import { validateBody, readJsonBody } from '@dhcb/core-http/validation'
import { sendVerificationCode, verifyCode, isEmailVerified } from './emailVerification.js'
import { isAdminUser } from './adminAuth.js'
import { changeEmail } from './changeEmail.js'
import { changePassword, getPasswordStatus } from './changePassword.js'
import { requestPasswordReset, resetPassword } from './passwordReset.js'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import { isReservedName } from './reservedNames.js'
import { buildSessionCookie, buildClearSessionCookie, readSessionCookie } from './sessionCookie.js'

const NewPasswordSchema = z
  .string()
  .refine((password) => Array.from(password).length >= 15, {
    message: 'Mật khẩu tối thiểu 15 ký tự',
  })
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Mật khẩu tối thiểu 15 ký tự, tối đa 72 byte UTF-8',
  })

const RegisterSchema = z.object({
  action: z.literal('register'),
  // Đủ 16 tuổi và đồng ý Điều khoản + Quyền riêng tư (đặc tả 2026-12-26). Kiểm ở server, không tin client.
  acceptTerms: z.literal(true),
  email: z.string().trim().toLowerCase().email(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    // Chặn tên dễ gây nhầm là admin/CSKH (giả danh lừa người dùng khác) — xem
    // api/_lib/reservedNames.ts + docs/research/dac-ta-admin-dashboard-2026-07-25.md Phần B.
    .refine((name) => !isReservedName(name), {
      message: 'Tên này không thể sử dụng, vui lòng chọn tên khác',
    }),
  password: NewPasswordSchema,
})
const LoginSchema = z.object({
  action: z.literal('login'),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
})
const GoogleSchema = z.object({
  action: z.literal('google'),
  idToken: z.string().min(10),
})
const GoogleTokenSchema = z.object({
  action: z.literal('google-token'),
  accessToken: z.string().min(10),
})
const FacebookSchema = z.object({
  action: z.literal('facebook'),
  accessToken: z.string().min(10),
})
const AppleSchema = z.object({
  action: z.literal('apple'),
  idToken: z.string().min(10),
  // Chỉ có ở LẦN ĐẦU đăng nhập (Apple chỉ gửi tên 1 lần duy nhất, xem authService.ts) —
  // các lần sau không gửi, server tự dùng phần trước @ của email.
  name: z.string().trim().min(1).max(80).optional(),
})
const MicrosoftSchema = z.object({
  action: z.literal('microsoft'),
  idToken: z.string().min(10),
})
// Xác nhận phiên cookie cho giao diện trên origin mới, không trả secret ra JavaScript.
const SessionFromCookieSchema = z.object({ action: z.literal('session-from-cookie') })

const LogoutSchema = z.object({ action: z.literal('logout') })
// Gửi lại mã xác thực email (cần đăng nhập) — chống email giả cày thưởng mời bạn.
const SendVerificationSchema = z.object({ action: z.literal('send-verification') })
const VerifyEmailSchema = z.object({
  action: z.literal('verify-email'),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Mã xác thực gồm 6 chữ số'),
})
// Đổi email (cần đăng nhập). Mật khẩu bắt buộc với tài khoản email/password — xem
// api/_lib/changeEmail.ts để biết vì sao.
const ChangeEmailSchema = z.object({
  action: z.literal('change-email'),
  newEmail: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200).optional(),
})
// Quên mật khẩu: yêu cầu gửi link reset — KHÔNG cần đăng nhập (đây chính là lúc không đăng
// nhập được). Không rate-limit riêng vì checkRateLimit theo IP ở đầu handler đã áp dụng chung.
const RequestPasswordResetSchema = z.object({
  action: z.literal('request-password-reset'),
  email: z.string().trim().toLowerCase().email(),
})
const ResetPasswordSchema = z.object({
  action: z.literal('reset-password'),
  token: z.string().trim().min(20).max(200),
  newPassword: NewPasswordSchema,
})
const ChangePasswordSchema = z
  .object({
    action: z.literal('change-password'),
    currentPassword: z.string().min(1).max(200),
    newPassword: NewPasswordSchema,
  })
  .strict()

const BodySchema = z.union([
  RegisterSchema,
  LoginSchema,
  GoogleSchema,
  GoogleTokenSchema,
  FacebookSchema,
  AppleSchema,
  MicrosoftSchema,
  LogoutSchema,
  SessionFromCookieSchema,
  SendVerificationSchema,
  VerifyEmailSchema,
  ChangeEmailSchema,
  ChangePasswordSchema,
  RequestPasswordResetSchema,
  ResetPasswordSchema,
])

// Trả về đúng shape AppUser phía client mong đợi (xem src/types.ts) — email lấy từ input vì
// bảng users hiện chưa cần trả qua API này (chỉ id cần thiết cho các nơi khác dùng).
function authResponse(
  user: { id: string; email: string },
  profile: {
    plan: Plan
    onboarded: boolean
    name: string
    planExpiresAt: string | null
    isFounder?: boolean
  },
) {
  return {
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: profile.name,
      plan: profile.plan,
      onboarded: profile.onboarded,
      planExpiresAt: profile.planExpiresAt,
      isFounder: profile.isFounder === true,
      createdAt: Date.now(),
    },
  }
}

// Dùng chung cho mọi kênh OAuth (Google/Facebook/Apple/Microsoft): tạo/lấy hồ sơ, tạo phiên,
// trả đúng shape authResponse.
async function oauthLoginResponse(user: { id: string; email: string }, name: string) {
  const profile = await ensureProfileRow(user.id, name)
  const token = await createSession(user.id)
  return { token, body: authResponse(user, profile) }
}

// ── Giới hạn thử mật khẩu theo TÀI KHOẢN (vá 2026-09-27) ─────────────────────────────────
// Rate limit theo IP (10/phút) một mình không đủ: kẻ có nhiều IP (botnet, cả dải IPv6) dò MỘT
// tài khoản song song từ mọi nơi. Bộ đếm này theo email: tối đa 10 lần thử / 15 phút, đăng nhập
// đúng thì xoá. Áp cho cả email CHƯA đăng ký (khoá theo chuỗi email) nên không lộ email nào có
// thật. Bị chặn thì vẫn còn đăng nhập Google/Facebook/Apple/Microsoft và "Quên mật khẩu".
export const LOGIN_ACCOUNT_MAX_ATTEMPTS = 10
export const LOGIN_ACCOUNT_WINDOW_MS = 15 * 60_000

/** Khoá đếm theo email đã chuẩn hoá — băm để Redis không giữ email dạng rõ. */
export function loginAccountKey(email: string): string {
  const digest = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  return `login-acct:${digest}`
}

export default async function handler(req: Request): Promise<Response> {
  const allHeaders = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: allHeaders })

  // Secret phiên chỉ đi qua cookie HttpOnly, không xuất hiện trong JSON.
  const reqHost = req.headers.get('host') || req.headers.get('Host') || ''
  const withCookie = (token: string) => ({
    ...allHeaders,
    'Set-Cookie': buildSessionCookie(token, reqHost),
  })

  const clientIp = getClientIp(req)
  // Giới hạn chặt hơn route thường — chống dò mật khẩu/tạo tài khoản hàng loạt.
  if (!(await checkRateLimit(clientIp, 10, 'auth'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/auth' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, allHeaders)
  }

  const url = new URL(req.url)

  // Chỉ tiết lộ việc có mật khẩu cục bộ cho chính chủ tài khoản; không trả hash.
  if (req.method === 'GET' && url.searchParams.get('action') === 'password-status') {
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)
    try {
      const hasPassword = await getPasswordStatus(auth.userId)
      if (hasPassword === null) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)
      return jsonResponse({ hasPassword }, 200, { ...allHeaders, 'Cache-Control': 'no-store' })
    } catch {
      return jsonResponse(
        { error: 'Không tải được thông tin bảo mật. Thử lại sau.' },
        503,
        allHeaders,
      )
    }
  }

  if (req.method === 'GET' && url.searchParams.get('action') === 'me') {
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)
    const [user, profile] = await Promise.all([
      getUserById(auth.userId),
      ensureProfileRow(auth.userId, ''),
    ])
    if (!user) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)
    return jsonResponse(
      {
        id: auth.userId,
        email: user.email,
        name: profile.name,
        plan: profile.plan,
        onboarded: profile.onboarded,
        planExpiresAt: profile.planExpiresAt,
        // Huy hiệu "Người tiên phong" — chỉ để hiển thị, quyền VIP vẫn theo (plan, hạn dùng).
        isFounder: profile.isFounder === true,
        // Để UI biết có cần nhắc xác thực email không (xem src/components/EmailVerifySection.tsx).
        emailVerified: await isEmailVerified(auth.userId),
        // Để UI ẩn/hiện link "/admin" — server tự kiểm lại quyền mỗi lần gọi API admin, đây
        // chỉ là cờ hiển thị UI, không phải nguồn xác thực (xem api/_lib/adminAuth.ts).
        isAdmin: isAdminUser(user.id),
      },
      200,
      allHeaders,
    )
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, allHeaders)
  }

  const parsedBody = await readJsonBody(req)
  if (!parsedBody.ok)
    return jsonResponse({ error: parsedBody.error.message }, parsedBody.error.status, allHeaders)
  const result = validateBody(BodySchema, parsedBody.raw)
  if (!result.ok)
    return jsonResponse({ error: result.error.message }, result.error.status, allHeaders)

  // Xác nhận cookie SSO và trả hồ sơ + cờ không bí mật cho origin hiện tại.
  // Không tạo phiên mới, không kéo dài hạn và không tiết lộ token cookie.
  if (result.data.action === 'session-from-cookie') {
    const cookieToken = readSessionCookie(req)
    // [audit 2026-09-30 minor 7] KHÔNG có cookie = khách chưa đăng nhập — trạng thái BÌNH
    // THƯỜNG, không phải lỗi. Mọi trang khách gọi action này lúc tải (client không đọc được
    // cookie HttpOnly nên không tự biết có phiên SSO hay không); trả 401 ở đây làm console đỏ
    // mỗi lần khách mở trang. Cookie CÓ nhưng sai/hết hạn vẫn 401 như cũ.
    if (!cookieToken) return jsonResponse({ authenticated: false }, 200, allHeaders)

    const session = await validateSessionToken(cookieToken).catch(() => null)
    if (!session) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

    const [user, profile] = await Promise.all([
      getUserById(session.userId),
      ensureProfileRow(session.userId, ''),
    ])
    if (!user) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

    return jsonResponse(authResponse(user, profile), 200, allHeaders)
  }

  if (result.data.action === 'register') {
    const { email, name, password } = result.data
    if (!(await reserveSignup(clientIp))) {
      logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/auth', stage: 'signup' })
      return jsonResponse({ error: SIGNUP_LIMIT_MESSAGE }, 429, allHeaders)
    }
    const user = await createUserWithPassword(email, password)
    if (!user) {
      await releaseSignup(clientIp)
      // Không nói rõ "email đã tồn tại" để tránh dò email hàng loạt — trả lỗi chung.
      return jsonResponse({ error: 'Không đăng ký được tài khoản này' }, 409, allHeaders)
    }
    await recordTermsAccepted(user.id)
    const profile = await ensureProfileRow(user.id, name)
    const token = await createSession(user.id)
    // Gửi mã xác thực ngay sau khi tạo tài khoản. KHÔNG chặn đăng ký nếu gửi lỗi/chưa cấu hình
    // SMTP — người dùng vẫn vào học được, chỉ là chưa mở khoá phần thưởng mời bạn (họ bấm
    // "gửi lại mã" trong Hồ sơ sau). Xem api/_lib/emailVerification.ts.
    await sendVerificationCode(user.id).catch((err) => {
      console.error('[auth] Không gửi được mã xác thực lúc đăng ký:', err)
    })
    // KHÔNG cấp quà dùng thử ở đây (quyết định 2026-07-28, chốt lại lần 2): tài khoản
    // email/password phải XÁC THỰC EMAIL trước mới được cấp (chống lạm dụng email rác tạo
    // hàng loạt để cày trial). 4 kênh OAuth (Google/Facebook/Apple/Microsoft) COI NHƯ ĐÃ XÁC
    // THỰC (provider tự verify email) nên vẫn cấp NGAY — xem oauthLoginResponse() +
    // action 'verify-email' bên dưới.
    return jsonResponse(authResponse(user, profile), 200, withCookie(token))
  }

  if (result.data.action === 'login') {
    const { email, password } = result.data
    const accountKey = loginAccountKey(email)
    if (
      !(await consumeWindowCounter(accountKey, LOGIN_ACCOUNT_MAX_ATTEMPTS, LOGIN_ACCOUNT_WINDOW_MS))
    ) {
      logSecurityEvent('LOGIN_ACCOUNT_THROTTLED', clientIp, { email })
      return jsonResponse(
        {
          error:
            'Tài khoản này đã thử sai mật khẩu quá nhiều lần. Thử lại sau 15 phút, hoặc dùng "Quên mật khẩu".',
        },
        429,
        { ...allHeaders, 'Retry-After': String(LOGIN_ACCOUNT_WINDOW_MS / 1000) },
      )
    }
    const user = await verifyUserPassword(email, password)
    if (!user) {
      logSecurityEvent('LOGIN_FAILED', clientIp, { email })
      return jsonResponse({ error: 'Email hoặc mật khẩu không đúng' }, 401, allHeaders)
    }
    await resetCounter(accountKey)
    const profile = await ensureProfileRow(user.id, user.email.split('@')[0] ?? user.email)
    const token = await createSession(user.id)
    return jsonResponse(authResponse(user, profile), 200, withCookie(token))
  }

  try {
    if (result.data.action === 'google') {
      const info = await verifyGoogleIdToken(result.data.idToken)
      if (!info) return jsonResponse({ error: 'Google token không hợp lệ' }, 401, allHeaders)
      const { user } = await findOrCreateGoogleUser(info.googleId, info.email)
      const session = await oauthLoginResponse(user, info.name)
      return jsonResponse(session.body, 200, withCookie(session.token))
    }

    if (result.data.action === 'google-token') {
      const info = await verifyGoogleAccessToken(result.data.accessToken)
      if (!info) return jsonResponse({ error: 'Google token không hợp lệ' }, 401, allHeaders)
      const { user } = await findOrCreateGoogleUser(info.googleId, info.email)
      const session = await oauthLoginResponse(user, info.name)
      return jsonResponse(session.body, 200, withCookie(session.token))
    }

    if (result.data.action === 'facebook') {
      const info = await verifyFacebookAccessToken(result.data.accessToken)
      if (!info) return jsonResponse({ error: 'Facebook token không hợp lệ' }, 401, allHeaders)
      const { user } = await findOrCreateFacebookUser(info.facebookId, info.email)
      const session = await oauthLoginResponse(user, info.name)
      return jsonResponse(session.body, 200, withCookie(session.token))
    }

    if (result.data.action === 'apple') {
      const info = await verifyAppleIdToken(result.data.idToken, result.data.name)
      if (!info) return jsonResponse({ error: 'Apple token không hợp lệ' }, 401, allHeaders)
      const { user } = await findOrCreateAppleUser(info.appleId, info.email)
      const session = await oauthLoginResponse(user, info.name)
      return jsonResponse(session.body, 200, withCookie(session.token))
    }

    if (result.data.action === 'microsoft') {
      const info = await verifyMicrosoftIdToken(result.data.idToken)
      if (!info) return jsonResponse({ error: 'Microsoft token không hợp lệ' }, 401, allHeaders)
      const { user } = await findOrCreateMicrosoftUser(info.microsoftId, info.email)
      const session = await oauthLoginResponse(user, info.name)
      return jsonResponse(session.body, 200, withCookie(session.token))
    }
  } catch (error) {
    if (error instanceof OAuthAccountLinkRequiredError) {
      return jsonResponse(
        { error: error.message, code: 'OAUTH_ACCOUNT_LINK_REQUIRED' },
        409,
        allHeaders,
      )
    }
    throw error
  }

  // ── Xác thực email (chống email giả cày thưởng mời bạn) ────────────────────
  // Phải nằm TRƯỚC nhánh logout bên dưới vì đó là nhánh fallthrough cuối hàm.
  if (result.data.action === 'send-verification') {
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

    const sent = await sendVerificationCode(auth.userId)
    if (!sent.ok) {
      const messages: Record<typeof sent.reason, string> = {
        already_verified: 'Email của bạn đã được xác thực rồi',
        cooldown: 'Vui lòng đợi một phút trước khi gửi lại mã',
        user_not_found: 'Không tìm thấy tài khoản',
      }
      return jsonResponse({ error: messages[sent.reason] }, 400, allHeaders)
    }
    // Trả trạng thái gửi thật để UI báo đúng: 'rejected' = địa chỉ không nhận được thư
    // (nhiều khả năng gõ sai email), 'not_configured'/'error' = lỗi phía máy chủ.
    return jsonResponse({ ok: true, mail: sent.mail }, 200, allHeaders)
  }

  if (result.data.action === 'verify-email') {
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

    const verified = await verifyCode(auth.userId, result.data.code)
    if (!verified.ok) {
      const messages: Record<typeof verified.reason, string> = {
        no_code: 'Chưa có mã nào đang chờ — hãy bấm gửi mã trước',
        expired: 'Mã đã hết hạn, hãy gửi lại mã mới',
        too_many_attempts: 'Nhập sai quá nhiều lần, hãy gửi lại mã mới',
        wrong_code: 'Mã không đúng',
      }
      logSecurityEvent('EMAIL_VERIFY_FAILED', clientIp, { reason: verified.reason })
      return jsonResponse({ error: messages[verified.reason] }, 400, allHeaders)
    }
    return jsonResponse({ ok: true }, 200, allHeaders)
  }

  if (result.data.action === 'change-password') {
    // Kiểm tại handler cả khi được gọi ngoài Express wrapper (test/adapter khác).
    if (!isTrustedMutation(req)) return jsonResponse({ error: 'Forbidden' }, 403, allHeaders)
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)
    const windowMs = 15 * 60_000
    if (!(await consumeWindowCounter(`change-password:${auth.userId}`, 5, windowMs))) {
      return jsonResponse(
        { error: 'Đã thử đổi mật khẩu quá nhiều lần. Thử lại sau 15 phút.' },
        429,
        { ...allHeaders, 'Retry-After': String(windowMs / 1000) },
      )
    }
    try {
      const changed = await changePassword(
        auth.userId,
        result.data.currentPassword,
        result.data.newPassword,
      )
      if (!changed.ok) {
        const messages: Record<typeof changed.reason, string> = {
          wrong_password: 'Mật khẩu hiện tại không đúng.',
          no_password:
            'Tài khoản dùng đăng nhập liên kết chưa có mật khẩu riêng. Hãy quản lý mật khẩu tại nhà cung cấp đăng nhập.',
          same_password: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
          changed_concurrently:
            'Thông tin bảo mật vừa thay đổi. Hãy đăng nhập lại trước khi thử tiếp.',
        }
        logSecurityEvent('CHANGE_PASSWORD_FAILED', clientIp, {
          userId: auth.userId,
          reason: changed.reason,
        })
        return jsonResponse(
          { error: messages[changed.reason], code: changed.reason },
          changed.reason === 'changed_concurrently' ? 409 : 400,
          allHeaders,
        )
      }
      logSecurityEvent('CHANGE_PASSWORD_OK', clientIp, { userId: auth.userId })
      return jsonResponse({ ok: true }, 200, {
        ...allHeaders,
        'Cache-Control': 'no-store',
        'Set-Cookie': buildClearSessionCookie(reqHost),
      })
    } catch {
      // Không ghi đối tượng lỗi DB: nó có thể chứa tham số nhạy cảm.
      return jsonResponse(
        { error: 'Chưa đổi được mật khẩu. Vui lòng thử lại sau.' },
        503,
        allHeaders,
      )
    }
  }

  if (result.data.action === 'change-email') {
    const auth = await validateAuth(req)
    if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

    const changed = await changeEmail(
      auth.userId,
      result.data.newEmail,
      result.data.password ?? null,
    )
    if (!changed.ok) {
      const messages: Record<typeof changed.reason, string> = {
        user_not_found: 'Không tìm thấy tài khoản',
        wrong_password: 'Mật khẩu không đúng',
        password_required: 'Nhập mật khẩu hiện tại để đổi email',
        email_taken: 'Email này đã được dùng cho tài khoản khác',
        same_email: 'Email mới trùng email hiện tại',
      }
      logSecurityEvent('CHANGE_EMAIL_FAILED', clientIp, { reason: changed.reason })
      return jsonResponse({ error: messages[changed.reason] }, 400, allHeaders)
    }
    logSecurityEvent('CHANGE_EMAIL_OK', clientIp, { userId: auth.userId })
    return jsonResponse({ ok: true, mail: changed.mail }, 200, allHeaders)
  }

  if (result.data.action === 'request-password-reset') {
    // LUÔN trả cùng 1 kết quả bất kể email có tồn tại hay không — chống dò email hàng loạt.
    // Xem chú thích bảo mật trong api/_lib/passwordReset.ts.
    await requestPasswordReset(result.data.email)
    return jsonResponse({ ok: true }, 200, allHeaders)
  }

  if (result.data.action === 'reset-password') {
    const reset = await resetPassword(result.data.token, result.data.newPassword)
    if (!reset.ok) {
      const messages: Record<typeof reset.reason, string> = {
        invalid_or_expired: 'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
        already_used: 'Link này đã được dùng rồi — yêu cầu link mới nếu cần đổi lại',
      }
      logSecurityEvent('PASSWORD_RESET_FAILED', clientIp, { reason: reset.reason })
      return jsonResponse({ error: messages[reset.reason] }, 400, allHeaders)
    }
    logSecurityEvent('PASSWORD_RESET_OK', clientIp, {})
    return jsonResponse({ ok: true }, 200, allHeaders)
  }

  // action === 'logout' — Bearer đã bỏ (Bước 6), chỉ còn cookie làm nguồn sự thật.
  const token = readSessionCookie(req) || ''
  if (token) await revokeSession(token)
  return jsonResponse({ ok: true }, 200, {
    ...allHeaders,
    'Set-Cookie': buildClearSessionCookie(reqHost),
  })
}
