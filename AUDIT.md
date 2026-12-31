# AUDIT.md — Quy Trình Kiểm Toán & Dò Lỗi Vi Mô Toàn Diện (Micro-Level Deep Audit Framework)

> Tiêu chuẩn kiểm toán và dò lỗi vi mô toàn dự án Đồng Hành (**OWASP ASVS L3**, **ISO/IEC 25010**, **WCAG 2.2 AAA/AA**,
> **Google SRE**), loại lỗi trước khi lên Production.

## 0. Nguyên Tắc Kiểm Toán Cốt Lõi (Zero-Defect Core Principles)

1. **Bằng chứng thực nghiệm:** "Đạt" phải kèm lệnh chạy thật (exit 0, log, assertion); cấm giả định.
2. **Dung sai 0:** typecheck, lint (`--max-warnings 0`), Prettier; bảo mật (SQLi, IDOR, XSS, lộ secret, deserialization); tính
   tiền/đếm lượt/tiến độ; chu trình import (`cycles: 0`) và route không khai báo; lỗi nuốt âm thầm: tất cả bằng 0.
3. **Hai chiều:** Audit Rộng (quét tĩnh 10 tầng) và Audit Sâu (truy dòng dữ liệu 8 luồng: Auth, Payment, Voice/TTS, Chat, SRS,
   State Persistence, Cross-Domain Graph, Automation).

## 1. Khung 10 Tầng Kiểm Toán Vi Mô (10-Layer Micro-Audit Matrix)

1 Cổng tự động → 2 OWASP → 3 CSDL/Concurrency → 4 React/bộ nhớ → 5 Test/ca biên → 6 A11y → 7 Múi giờ → 8 Voice/cache → 9 AI
gateway → 10 PWA/WebSocket/telemetry.

### TẦNG 1: Cổng Tự Động & Static Analysis Khắt Khe Nhất

| Chỉ tiêu           | Lệnh                   | Đạt chuẩn                                            | Lỗi cần bắt                              |
| :----------------- | :--------------------- | :--------------------------------------------------- | :--------------------------------------- |
| TypeScript Strict  | `npm run typecheck`    | 0 lỗi trên 4 tsconfigs (`root`, `api`, `e2e`, `hub`) | implicit `any`, `as unknown as T`        |
| ESLint             | `npm run lint`         | 0 errors, 0 warnings                                 | biến thừa, thiếu dep hook, `console.log` |
| Prettier           | `npm run format:check` | 100%                                                 | khoảng trắng, ký tự điều khiển ẩn        |
| Unit & Integration | `npm test`             | **100% passed** (≥ 12.152 test, đo 2026-09-05)       | unhandled rejection, flaky, stderr lạ    |
| Bundle Budget      | `npm run size`         | Mục tiêu Brotli JS ≤ 140 kB, CSS ≤ 20 kB             | code-splitting hỏng                      |
| Build              | `npm run build`        | Client, Server, Hub OK                               | lỗi Vite, circular chunking              |

Ngưỡng CI của gói tải ban đầu trong `.size-limit.json` là 160 kB JS và 26 kB CSS sau Brotli. Ghi rõ khi đạt CI nhưng vượt mục tiêu ở bảng trên.

### TẦNG 2: An Ninh Ứng Dụng & Kiểm Soát Quyền (OWASP ASVS Level 3)

| Vi phạm          | Cách quét                                                    | Dấu hiệu                                                                  |
| :--------------- | :----------------------------------------------------------- | :------------------------------------------------------------------------ |
| SQL Injection    | `grep -rn "query(" apps/server/src/ packages/`               | nối chuỗi/`${var}` thay mảng tham số `[$1, $2]`                           |
| IDOR / quyền     | mọi handler nhận `id`, `userId`, `roomId`                    | dùng tham số client thay vì `auth.userId` từ token                        |
| XSS              | `grep -rn "dangerouslySetInnerHTML" apps/`                   | HTML thô chưa qua DOMPurify                                               |
| Lộ Secret / PII  | `grep -rn "sk-\|AIza\|Bearer \|password" apps/ packages/`    | key hardcode, in token/password, PII lên Sentry                           |
| CSRF / token     | cookie `session_token` trong `validateAuth()` (Bearer đã bỏ) | POST/PUT/DELETE chỉ dựa cookie không an toàn                              |
| Dependency       | `npm audit --omit=dev`                                       | High/Critical ở production                                                |
| Security Headers | CSP ở `apps/server/src/routes.ts` và `nginx/en-vi.conf`      | thiếu `Strict-Transport-Security`, `nosniff`, `Referrer-Policy`, CSP lỏng |

### TẦNG 3: Toàn Vẹn CSDL, Transaction & Concurrency Vi Mô

1. **Atomicity và idempotency thanh toán:** cộng gói Pro/VIP, ghi `payment_history`, cập nhật `users.plan` trong một
   `BEGIN ... COMMIT`; webhook SePay/VietQR gọi lặp 10 lần vẫn chỉ cộng một lần.
2. **Race và double-submit:** client khoá ref đồng bộ (`submittingRef.current = true`) ngay khi click, không chỉ `useState`;
   server đếm lượt AI atomic (PostgreSQL/Redis), hoàn lượt (`0004_refund_usage`) khi provider 5xx.
3. **Hiệu năng/pool:** `pool.connect()` phải `client.release()` trong `finally`; bảng lớn (`tts_cache`, `chat_messages`,
   `learning_progress`) dùng **keyset pagination** (`WHERE id > $last_id`), cấm `OFFSET` sâu; không N+1.

### TẦNG 4: Vòng Đời React, Quản Lý Hook & Rò Rỉ Bộ Nhớ (Memory Leaks)

1. Tác vụ async dài (AI, TTS, fetch) dùng `useMountedRef()` hoặc `AbortController`.
2. Dependency array đầy đủ; tránh `{}`/`[]` mới trong prop.
3. Cleanup `addEventListener`, `setInterval`, `setTimeout`; tắt mic (`track.stop()`) khi rời Speaking/Chat Voice.

### TẦNG 5: Độ Phủ Kiểm Thử & Kiểm Thử Ca Biên (Edge Cases)

1. **Mục tiêu audit** tính theo thứ tự Statements, Branches, Functions, Lines là 97/93/96/97%. Cổng CI trong `vitest.config.ts` yêu cầu tối thiểu 94/90/94/94%. Báo riêng kết quả theo từng mức.
2. **Ma trận biên:** `null` vs `0` vs `undefined` ("chưa có dữ liệu" khác "bằng 0"); `[]`, `""`, chuỗi > 2.000 ký tự, Unicode,
   payload SQLi; mất mạng giữa chừng khi gửi chat, tải audio, đồng bộ bài.

### TẦNG 6: Tiêu Chuẩn Khả Năng Tiếp Cận (WCAG AAA/AA)

1. Văn bản/tiêu đề (`h1-h6`, `p`, `li`, `blockquote`): **AAA** (≥ 7:1 mọi nền).
2. Tương tác (nav, button, input, tag): **AA** (≥ 4.5:1, vùng chạm ≥ 44×44px / `tap-44`).
3. **5 giao diện** (_Xanh đêm, Blue sky, Hồng ngọt ngào, Rực rỡ, Nhi đồng_): Playwright axe trên 15 trang chính × 5, **0 vi
   phạm**. Token `--c-white` bị đảo ở theme sáng: nút nền cố định tối (OAuth, brand) dùng `#fff` cứng.

### TẦNG 7: Xử Lý Thời Gian & Toàn Vẹn Múi Giờ (UTC vs VN UTC+7)

- Streak, reset lượt, biểu đồ học dùng `vnDateStr()` (`src/lib/date.ts`, `packages/core-db/date.ts`).
- Cấm `new Date().toISOString().slice(0, 10)` cho ngày học (00:00–07:00 VN bị tính hôm trước).

### TẦNG 8: Voice Engine, Mã Hóa & Toàn Vẹn Cache (TTS/STT Storage)

- Audio trên VPS/R2 mã hoá **AES-256-GCM**, chỉ giải mã khi có session hợp lệ.
- Chống cache HIT giả: `isServableUrl()` kiểm URL trong `tts_cache`; trỏ file local không tồn tại sau khi chuyển R2 → MISS, sinh lại.
- Không xoá LRU `pronunciations` và mẫu câu; chỉ dọn orphan qua script xác minh.

### TẦNG 9: AI Gateway, Guardrails & Kiểm Soát Chi Phí

- Trần: 2.000 ký tự mỗi TIN NHẮN (Thử thách 1 phút: 5.000, `apps/server/src/api/_lib/agentPrompts.ts`), 40.000 ký tự tổng và
  64 KB thân request (`packages/core-ai/ai.ts`).
- Fallback đa tầng (`Groq Whisper` ⇄ `OpenAI Whisper`, `Gemini` ⇄ `Groq LLaMA` ⇄ `Claude`), timeout tối đa 30s.
- Đổi prompt môn Anh (`packages/subject-english/*Prompt*.ts`) bắt buộc `npm run eval:tutor`.

### TẦNG 10: PWA Ngoại Tuyến, WebSocket & Telemetry

- Service worker phân vùng `SHELL_CACHE` (theo deploy) và `DATA_CACHE` (từ điển 15MB bền qua deploy).
- WebSocket: ping/pong 30s, reconnect exponential backoff, dọn presence khi đóng.
- Web Push nhận `410`/`404` thì xoá subscription khỏi `push_subscriptions`.

## 2. Tập Lệnh Quét Tự Động Toàn Diện (Automated Audit Suite)

```bash
# 1. Kiến trúc
npm run codemap
npm run codemap -- cycles      # không chu trình import
npm run codemap -- hotspots
# 2. Tĩnh
npm run typecheck              # 0 lỗi, 4 tsconfigs
npm run lint                   # 0 errors, 0 warnings
npm run format:check
# 3. Test & coverage
npm test                       # 100% (≥ 12.152 test)
npm run test:coverage          # đối chiếu cả hai mức ở tầng 5
# 4. An ninh
npm audit --omit=dev           # 0 vulnerabilities
# PostgreSQL tạm, đã áp migration và đặt DATABASE_URL riêng cho kiểm thử
npm run check:sql
# 5. Build
npm run build
npm run size
# 6. E2E & a11y
npm run test:e2e
```

## 3. Quy Trình Dò Lỗi Thủ Công Chuyên Sâu (Deep Code Inspection Checklist)

Sau khi cổng tự động đạt, bắt buộc chạy:

```bash
# 1. Nối chuỗi SQL
grep -rnF 'query(' apps/server/src/ packages/core-db/ --include='*.ts' | grep -v '\.test\.' | grep -E '\+|`.*\$'
# 2. Shell / file path ghép chuỗi
grep -rn -E "exec\(|execSync\(|path\.join\(.*req\." apps/server/src/
# 3. XSS thô
grep -rn "dangerouslySetInnerHTML" apps/
# 4. console.log sót
grep -rn "console\.log" apps/dhcb/src/ apps/server/src/ packages/ --include=*.ts --include=*.tsx | grep -v "\.test\."
# 5. any
grep -rn -E ":\s*any|as\s+any" apps/dhcb/src/ apps/server/src/ packages/ --include=*.ts --include=*.tsx | grep -v "\.test\."
# 6. catch rỗng
grep -rn -A 2 "catch\s*(" apps/server/src/ packages/ apps/dhcb/src/ --include=*.ts --include=*.tsx | grep -B 1 "{\s*}"
# 7. toISOString sai múi giờ VN
grep -rnE "\.toISOString\(\)\.slice\(0,\s*10\)" apps/dhcb/src/ apps/server/src/ packages/ --include=*.ts --include=*.tsx | grep -v "\.test\."
```

## 4. Mẫu Báo Cáo Kiểm Toán Nghiêm Ngặt (Audit Report Template)

```markdown
=== BÁO CÁO KIỂM TOÁN CHẤT LƯỢNG TOÀN HỆ THỐNG ===
Thời gian: <YYYY-MM-DD HH:mm:ss UTC+7> | Nhánh: <branch_name> | Commit: <commit_hash>

1. CỔNG TỰ ĐỘNG

- Typecheck ✅ 0 errors (4 tsconfigs) | Lint ✅ 0/0 | Prettier ✅
- Test ✅ X / X | Coverage: Statements X% | Branches X% | Functions X% | Lines X%
- Bundle Brotli: JS X kB, CSS X kB | Mục tiêu 140/20 kB | CI 160/26 kB
- Build ✅ Client, Server, Hub | npm audit ✅ 0 vulnerabilities

2. AN NINH

- SQL tham số hoá ✅ | IDOR, validateAuth() ✅ | XSS ✅ | Secret/PII ✅

3. CSDL & CONCURRENCY

- Thanh toán atomic + idempotent ✅ | Keyset pagination ✅ | Race/đếm lượt ✅

4. UX & A11Y

- Codemap 0 cycles ✅ | WCAG AAA (nội dung) và AA (điều khiển) ✅ | 5 themes ✅

5. HẠ TẦNG

- /api/health/deep Healthy (DB ping < 5ms) ✅ | Audio AES-256-GCM ✅

KẾT LUẬN: SẴN SÀNG TRIỂN KHAI PRODUCTION 100% (ZERO DEFECTS)
```

## 5. Lịch Sử Khắc Phục Lỗi Qua Các Đợt Audit (Historical Evidence)

- **2026-09-05** (12 nhóm): 11 phát hiện, 0 nghiêm trọng; bật `jsx-a11y` (gói chưa từng được cài), lint `scripts/`, chống
  codemap cũ, xoá `nginx/dhcb.conf` trùng, bỏ bẫy `VITE_GEMINI_API_KEY`, vá 5 chỗ lệch múi giờ VN.
- **2026-08-18:** `/api/health/deep`, Web Push chat ngoại tuyến, `OfflineStatusBanner`, 4.258 test pass.
- **2026-08-04:** WCAG AAA cho nội dung trên 5 theme, `tap-44`.
- **2026-07-14:** sửa cache transcript STT khi chấm lại, khoá `submittingRef`.
- **2026-07-06:** quét 22.000 cặp Anh-Việt.
- **2026-06-28** (OWASP v2): vá race đếm lượt, timeout Google TTS, RLS Postgres.
