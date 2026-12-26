# QUY TRÌNH AUDIT TOÀN DIỆN

> Chuẩn lặp lại được khi được yêu cầu "audit toàn diện / rà soát toàn bộ" dự án DHCB. Cổng commit/merge cho MỘT
> thay đổi ở `CLAUDE.md` mục 8–10; file này là audit cho TOÀN repo. Cấu hình công cụ:
> `HUONG-DAN-cau-hinh-precommit-CI.md`.

## 0. Khi nào chạy audit này

> **Hai KIỂU audit.** Mục 1–4 là audit **RỘNG** (11 tầng + tầng phụ 1b · 2b · 5b · 6b · **8b**): cổng, bảo mật,
> vệ sinh, độ phủ. Nó KHÔNG bắt được lỗi tính sai âm thầm trong một luồng nghiệp vụ (số hiển thị lệch số
> enforce, ghi một đằng đọc một nẻo) — loại đó cần audit **SÂU** theo luồng dữ liệu (**mục 5**).

Chạy khi: người dùng yêu cầu · trước khi chuyển giai đoạn/thay đổi lớn · trước deploy production · sau một loạt
PR liên quan. Áp cho trạng thái toàn repo, kể cả khi working tree sạch.

## 1. Nguyên tắc

1. **Chạy thật, đọc output thật.**
2. **Không sửa trong lúc audit:** đọc + báo cáo, sửa là PR riêng (trừ khi người dùng yêu cầu sửa luôn).
3. **Phân loại:** AI tự làm được hay cần người dùng thao tác tay (secret VPS, cấu hình production, branch
   protection).
4. **Đối chiếu, không tin trí nhớ** — trạng thái đọc từ repo/lệnh, không lấy từ hook đầu phiên hay ghi chú cũ.

## 2. Các tầng audit

Chạy tuần tự; mỗi tầng có lệnh, tiêu chí đạt, xử lý khi fail.

> **Trước mọi `grep`:** xác nhận đường dẫn còn tồn tại (`ls apps/ packages/`). Thư mục đổi tên làm grep trả 0
> dòng và bị chấm nhầm "0 vi phạm".

### Tầng 1 — Cổng tự động (bắt buộc, luôn chạy)

| Mục         | Lệnh                   | Tiêu chí đạt                                                |
| ----------- | ---------------------- | ----------------------------------------------------------- |
| Build       | `npm run build`        | Thoát 0                                                     |
| Typecheck   | `npm run typecheck`    | 0 lỗi                                                       |
| Lint        | `npm run lint`         | 0 cảnh báo                                                  |
| Format      | `npm run format:check` | Sạch                                                        |
| Unit test   | `npm test`             | 100% pass; ghi `X/Y`                                        |
| Bundle size | `npm run size`         | Trong ngưỡng ở `.size-limit.json` (đọc ở đó, không chép số) |

- Fail = chặn; AI tự sửa được.
- **Ghi cả biên độ còn lại** (`ngưỡng − thực đo`, kèm %); **≥ 95% ngưỡng → cảnh báo**.

**1b. Test KHÔNG ỔN ĐỊNH (flaky) — một lượt xanh không chứng minh được gì:**

- Chạy `npm test` **≥ 3 lượt liên tiếp**; đạt = 3/3 xanh cùng số test.
- Đỏ → chạy riêng file đó ≥ 5 lượt (`npx vitest run <file>`): xanh hết = flaky; đỏ lại = lỗi thật (chặn).
- **Không kết luận "flake" khi chưa chỉ ra cơ chế và chứng minh bằng số.** Nguồn hay gặp: (1) `Math.random()`/
  `Date.now()` trong code được test (tính xác suất rồi đo); (2) phụ thuộc thứ tự/trạng thái chung; (3) timeout
  sát khi tải (`TRAPS.md` mục 7); (4) ranh giới ngày/múi giờ VN.
- Vá **TEST**, không sửa code sản phẩm khi code không sai (test đòi bất biến mạnh hơn hàm cam kết).
- stderr của `ai.test.ts` là log có chủ đích — chỉ đọc dòng `Test Files`/`Tests … passed`.

### Tầng 2 — Bảo mật

| Mục                     | Cách kiểm                                                                                   | Tiêu chí đạt                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Secret hardcode         | Quét `sk-…`, `AIza…`, `api_key=…` trong `apps/*/src`, `packages` (trừ test)                 | 0 khớp                                                                  |
| `.env` bị track         | `git ls-files \| grep -E "^\.env($\|\.)"`                                                   | chỉ `.env.example`                                                      |
| Lỗ hổng dependency      | `npm audit --omit=dev`                                                                      | 0 high/critical (thấp hơn: ghi nhận)                                    |
| Logic nhạy cảm ở server | Rà `apps/server/src/api/`, `server.ts`: `validateAuth`, đếm lượt, gọi AI                    | không có logic nhạy cảm ở client                                        |
| Kiểm quyền mỗi handler  | Mọi endpoint đọc/sửa dữ liệu người dùng gọi `validateAuth()`; endpoint công khai có comment | handler chạm dữ liệu riêng đều kiểm `user_id` khớp token (không có RLS) |

- Secret lộ = chặn, xử lý ngay (xoay key nếu đã push — **người dùng**).

### Tầng 2b — Checklist OWASP mở rộng

> Danh mục mượn từ OWASP WSTG/Web-Checklist, kiểm thủ công bằng grep/đọc code, không cài scanner. Đọc code thật;
> mỗi ❌ ghi vào báo cáo kèm số #. Không lặp các mục đã có ở Tầng 2.

| #   | Nhóm                      | Kiểm tra                                                                             | Cách kiểm                                                                                                                                                                     |
| --- | ------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | SQLi                      | Tham số hoá `$1…`; biến chèn template chỉ là định danh từ hằng số                    | `grep -rnE "(pool\|client\|db)\.query\(\s*\`" apps/server/src packages --include=*.ts \| grep -v "\.test\." \| grep -E '\$\{'`                                                |
| 2   | Command/Path injection    | Không ghép input người dùng vào `exec`/đường dẫn                                     | `grep -rnE "exec\(\|execSync\|spawn\(\|path\.join\(.*req\." apps/server/src packages --include=*.ts`                                                                          |
| 3   | XSS                       | Không `dangerouslySetInnerHTML` với dữ liệu chưa sanitize                            | `grep -rn "dangerouslySetInnerHTML" apps/dhcb/src apps/hub/src`                                                                                                               |
| 4   | CSRF                      | Đổi trạng thái cần Bearer header, không cookie tự gửi; webhook xác minh khoá riêng   | đọc `validateAuth()`, `billing/payment-webhook.ts` (`verifySepayApiKey`)                                                                                                      |
| 5   | Brute force / enumeration | Không lộ email tồn tại; có giới hạn lần thử                                          | `packages/core-auth/auth.ts`, `authService.ts`                                                                                                                                |
| 6   | Session/Token             | Có hạn, thu hồi được, không log token/Sentry                                         | `grep -rnE "console\.(log\|info\|debug).*([Tt]oken\|[Aa]uthorization\|password)" apps/*/src packages`; `errorTracking.ts`, `_lib/sentry.ts` không bật handler/tracing tự động |
| 7   | Authorization / IDOR      | `user_id` lấy từ token, không tin `id`/`userId` client                               | rà `history.ts`, `progress.ts`, `profile.ts`…                                                                                                                                 |
| 8   | File upload (STT)         | Giới hạn kích thước/loại, không ghi ngoài cache                                      | `routes.ts` (`/api/stt` 10mb), `packages/core-ai/stt.ts`                                                                                                                      |
| 9   | Security headers          | CSP (`frame-ancestors`), nosniff, Referrer-Policy, HSTS, Permissions-Policy          | grep trong `apps/server/src`, `core-auth/security.ts`; HSTS/Permissions đặt ở Nginx VPS — `curl -sI https://www.donghanhcungban.org` (`nginx/en-vi.conf` chỉ là file mẫu)     |
| 10  | CORS                      | Whitelist rõ, không `*` kèm credentials                                              | `grep -rn "Access-Control-Allow" apps/server/src packages/core-auth/security.ts`                                                                                              |
| 11  | Rate limiting             | `/api/auth`, `/api/agent`, `/api/stt`, `/api/tts` có giới hạn theo IP, tách đếm lượt | `packages/core-ai/{ai,stt,tts}.ts`, `core-auth/auth.ts`                                                                                                                       |
| 12  | Business logic            | Không vượt lượt bằng gọi song song; webhook idempotent                               | `packages/core-billing/usage.ts`; `payment-webhook.ts` (bỏ qua đơn đã `paid`, đóng góp `provider_txn_id` unique)                                                              |
| 13  | Lộ thông tin lỗi          | Response không kèm stack/chi tiết nội bộ                                             | `grep -rn "\.stack" apps/server/src packages --include=*.ts`                                                                                                                  |
| 14  | Secret ở client           | Client chỉ đọc biến `VITE_*`                                                         | `grep -rn "process\.env\." apps/dhcb/src apps/hub/src \| grep -v VITE_` phải rỗng (đừng dùng `apps/*/src`: nuốt cả server)                                                    |

- AI tự vá được (PR riêng); xoay secret/cấu hình VPS thật = người dùng.

### Tầng 3 — Vệ sinh code

| Mục               | Cách kiểm                                                                                              | Tiêu chí đạt                          |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `console.log` rác | Quét `apps/*/src`, `packages` (trừ test)                                                               | 0 (log khởi động chủ đích không tính) |
| TODO/FIXME/XXX    | Như trên                                                                                               | 0 hoặc có ghi chú ở PROGRESS          |
| `any`             | `: any` / `as any` ngoài test                                                                          | 0 mới                                 |
| Code chết         | lint (`no-unused-vars`)                                                                                | 0 cảnh báo                            |
| Chu trình import  | `npm run codemap -- cycles`                                                                            | Không có                              |
| File mồ côi       | `npm run codemap -- orphans \| grep -vE "test\.ts\|scripts/archive\|main\.tsx"`                        | 0 mồ côi thật                         |
| Đánh số migration | `ls postgres/migrations/*.sql \| xargs -n1 basename \| sed -E 's/^([0-9]+)_.*/\1/' \| sort \| uniq -d` | rỗng, không nhảy cóc                  |

- File còn lại sau lọc: `grep -rn "<TênFile>" apps packages` (loại chính nó); 0 = code chết → **báo cáo, KHÔNG
  tự xoá**.
- Runner `scripts/run-pg-migrations.ts` theo dõi theo tên file nên số trùng không bỏ sót, nhưng thứ tự thành may
  rủi: 2 file trùng số chạm cùng bảng → đổi số ngay (chặn); không thì ghi nợ.

### Tầng 4 — Chất lượng AI (chỉ khi liên quan)

- Kích hoạt khi prompt (`packages/subject-english/*Prompt*.ts`) hoặc `packages/core-ai/aiConfig.ts` đổi NỘI DUNG
  sau baseline: so `git log -1 --format=%ad --date=short -- <file>` với ngày của
  `docs/research/eval-tutor-baseline.md` (phân biệt đổi nội dung với di chuyển file).
- `npm run eval:tutor` (cần key): recall/precision không tụt. Fail thì không merge, dán bảng so sánh. Không có
  key → ghi "cần chạy tay có key".

### Tầng 5 — Độ phủ test (coverage) + rà vùng thiếu test

**5a. Coverage:** `npm run test:coverage` vượt sàn trong `vitest.config.ts` — **đọc sàn từ file
(`grep -A5 thresholds vitest.config.ts`), đừng chép số vào đây**. Ghi biên độ dư. Sàn thấp hơn lần audit trước =
ratchet đi lùi, ghi kèm commit đã hạ. Chỉ đo logic thuần; thêm test thì nâng dần sàn.

**5b. Rà định tính** (`coverage/index.html`), mỗi nhánh logic phức tạp ≥ 1 test ca biên:

- [ ] Rỗng/`undefined`/0.
- [ ] `null` vs 0 (đếm lượt, điểm, streak).
- [ ] Race/idempotency (gọi song song, retry — đếm và hoàn lượt ở `packages/core-billing/usage.ts`).
- [ ] UTC, ranh giới ngày, reset lượt.
- [ ] Nhánh lỗi mạng/DB/AI.

Vùng thiếu → ghi đề xuất vào báo cáo, không tự viết test trong lượt audit.

**5c. E2E + a11y:** `npm run test:e2e` — flow chính xanh, axe không vi phạm mới (cần Chromium; lệch bản xem
`TRAPS.md` mục 31).

### Tầng 6 — Đối chiếu tài liệu & hạ tầng

| Mục          | Cách kiểm                                                                                                        | Tiêu chí đạt                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Git          | `git fetch origin main && git rev-list --left-right --count origin/main...HEAD`                                  | biết ahead/behind                             |
| Working tree | `git status -sb`                                                                                                 | sạch hoặc có chủ đích                         |
| PROGRESS.md  | đối chiếu code/migration thật                                                                                    | không "đã xong" mà code chưa có, và ngược lại |
| Migration    | `postgres/migrations/README.md`; `scripts/deploy.sh` tự chạy `migrate:pg` khi deploy, xem log nếu vừa đổi schema | biết migration đã vào deploy gần nhất         |
| Nợ kỹ thuật  | đối chiếu PROGRESS với thực tế                                                                                   | mỗi nợ còn đúng, có người xử lý               |

AI chỉ đối chiếu + báo cáo; **chạy migration production hoặc rebase phải được người dùng xác nhận**.

**6b. Tài liệu ĐIỀU HÀNH có đúng thực tế không** (AI đọc rồi hành động theo, sai thì im lặng và lan sang mọi
phiên — nguy hiểm hơn code sai):

| Mục                    | Cách kiểm                                                                                    | Tiêu chí đạt                   |
| ---------------------- | -------------------------------------------------------------------------------------------- | ------------------------------ |
| Hook đầu phiên         | `.claude/report-status.sh` đối chiếu CLAUDE.md §13 + PROGRESS                                | 0 khẳng định ghi cứng lỗi thời |
| Đường dẫn trong đặc tả | `grep -oE "(apps\|packages\|docs\|scripts)/[A-Za-z0-9_./*-]+" <file.md> \| sort -u` rồi `ls` | đường dẫn thật còn tồn tại     |
| Cấu trúc thư mục       | `ls apps/ packages/` so CLAUDE.md §6                                                         | mọi app/gói được nhắc          |

Bỏ qua mẫu có `*` và chuỗi bị cắt do dính chữ tiếng Việt.

### Tầng 7 — Báo cáo & phân loại

Theo mẫu §3. **Số không phải thứ tự chạy**: 1 → 1b → 2 → 2b → 3 → 4 → 5 → 6 → 6b → 8 → 8b → 9 → 10 → 11 → Bước bổ
sung → **7** (cuối cùng).

### Tầng 8 — Hiệu năng thực đo (Core Web Vitals)

- Khi audit trước deploy lớn hoặc đổi UI/trang nhiều dữ liệu. Lighthouse trên
  https://en-vi.donghanhcungban.org (trang chủ + 1–2 trang nặng: Dictionary, CEFR level; `npm run cwv:prod`).
- Đạt: LCP ≤ 2.5s · INP ≤ 200ms · CLS ≤ 0.1. Fail: ghi trang + chỉ số, không sửa trong lượt audit.

### Tầng 8b — NHÌN trang thật bằng ảnh chụp

> Có loại lỗi đọc mã không thấy (nội dung lặp giữa các khối cách xa nhau, trang cao hàng chục nghìn px, phần tử
> bị che — `TRAPS.md` mục 9, 18) và không cổng nào bắt. Phải nhìn.

- **BẮT BUỘC với mọi đợt chạm giao diện**; cũng chạy định kỳ cho trang trụ cột.
- Chụp mỗi trang **1440px và 390px**, toàn trang, **trước** và **sau**, rồi **mở ảnh ra nhìn**.
- Trên mỗi ảnh tự trả lời: (1) có câu chữ nào xuất hiện hai lần? (2) chiều cao trang — trên 3–4 màn hình thì có
  đường nhảy tới nội dung không? (3) 1440px có mảng trống lớn, việc chính có ở màn đầu? (4) ảnh 390px sau có hỏng
  so với trước?
- Đạt: không lặp; danh sách > ~3 màn có mục lục/lối tắt; 390px trước/sau khớp (khác biệt cố ý phải nói rõ).
- Fail: lỗi lặp nội dung vá ngay; bố cục lớn tách đợt. Đính ảnh hoặc số đo (chiều cao trước/sau) vào PR ("trông đẹp hơn" không phải bằng chứng).

**Công thức chụp.** Tạo file tạm `e2e/zz-shot.tmp.spec.ts`, chạy `npx playwright test e2e/zz-shot.tmp.spec.ts`,
xem ảnh, **xoá file** trước khi commit:

```ts
import { test } from '@playwright/test'
import { mockLogin } from './helpers/auth'
import { screenshotFullPage, waitForShotReady } from './helpers/fullPageShot'

const OUT = '/tmp/shots' // thư mục nào cũng được, miễn ngoài repo
const ROUTES: [string, string][] = [['/mon-hoc', 'subjects']] // các trang trong phạm vi
const PHASE = process.env.SHOT_PHASE ?? 'before' // đặt 'after' cho lượt sau

for (const [w, h, tag] of [
  [1440, 900, 'desktop'],
  [390, 844, 'mobile'],
] as const) {
  test(`shot ${tag}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await mockLogin(page, 'vi') // dùng helper thật của dự án, đừng tự gieo localStorage
    for (const [route, name] of ROUTES) {
      await page.goto(route)
      // Chờ theo TRẠNG THÁI (DOM đứng yên + hết skeleton), không chờ cứng số giây — xem helper.
      await waitForShotReady(page)
      // KHÔNG dùng page.screenshot({ fullPage: true }) — xem bẫy bên dưới.
      await screenshotFullPage(page, { path: `${OUT}/${PHASE}-${name}-${tag}.png` })
    }
  })
}
```

Bẫy:

- Đăng nhập giả bằng `mockLogin` (`e2e/helpers/auth.ts`); tự gieo sai khoá thì chụp ra màn đăng nhập.
- Không có backend: `page.route('**/api/...')` trả dữ liệu giả đúng hình dạng.
- Đo chiều cao từ header PNG: `python3 -c "import struct;d=open('f.png','rb').read(33);print(struct.unpack('>II',d[16:24]))"`.
- **Không `fullPage: true`**: Chromium cho trang thấy khung 1×1 thoáng qua, `useIsDesktopViewport()` lật và cột
  chính dựng lại → ảnh mờ, lệch (`docs/changelog/0433-*.md`). `screenshotFullPage()`
  (`e2e/helpers/fullPageShot.ts`) nới chiều cao rồi chụp; phần tử `fixed` sẽ cao hết ảnh.
- Nhiều worktree: đặt `E2E_PORT` riêng (`TRAPS.md` mục 19). Hoạt ảnh bài học: `npm run shots:lesson-anim`
  (`TRAPS.md` mục 10).

### Tầng 9 — Kiểm tra vận hành (production)

- Khi audit trước deploy lớn hoặc nghi sự cố: Sentry (lỗi mới), PM2 (restart bất thường), ổ đĩa. Sự cố thật xử
  lý theo `docs/ke-hoach-khoi-phuc-su-co-server.md`.

### Tầng 10 — Tính đúng của logic NGẪU NHIÊN & thống kê

> Không cổng nào bắt: mọi thứ xanh mà phân bố sai; chỉ chạy hàng trăm nghìn lượt rồi đếm mới lộ.

Liệt kê trước: `grep -rn "Math.random" apps/*/src packages --include=*.ts --include=*.tsx | grep -v "\.test\."`.
Ba cờ đỏ:

| #   | Cờ đỏ                                     | Vì sao                                                          |
| --- | ----------------------------------------- | --------------------------------------------------------------- |
| R1  | `sort(() => Math.random() - 0.5)`         | Không phải trộn (đã đo: ô đầu trúng 36% thay vì 25%)            |
| R2  | Đáp án đúng ở vị trí cố định rồi mới trộn | Trộn lệch thì đoán được                                         |
| R3  | Nhiều bản trộn song song                  | Phải gom về `packages/core-contracts/shuffle.ts` (Fisher–Yates) |

- **Đạt:** với phép trộn có nghĩa nghiệp vụ, chạy ≥ 100.000 lượt, mỗi vị trí trong **±1 điểm phần trăm** quanh
  `100/K`; lệch thì fail, ghi số đo.
- Khi vá, thêm test bất biến phân bố (đỏ trước, xanh sau). Kiểm cả chia nhóm A/B, chọn giọng, sinh ID (đủ không
  gian khoá), lấy mẫu từ ôn tập.
- Vá trộn **làm đổi điểm số** — nêu rõ trong báo cáo.

### Tầng 11 — Đường CÀI MỚI & tính lũy đẳng của migration

> Production chỉ áp migration lên DB sẵn có, nên đường cài mới có thể hỏng nhiều tháng không ai biết — cho tới lúc
> dựng lại server.

Chạy offline trong container, **tuyệt đối không chạm DB production**:

```bash
# 1. Cụm Postgres tạm (initdb không chạy bằng root → hạ quyền)
export PATH=/usr/lib/postgresql/16/bin:$PATH
D=/tmp/pgaudit; rm -rf $D; mkdir -p $D; chown -R nobody $D
su -s /bin/bash nobody -c "PATH=$PATH initdb -U postgres -A trust -D $D/data"
su -s /bin/bash nobody -c "PATH=$PATH pg_ctl -D $D/data -o '-p 5433 -k $D' -l $D/log start"
psql -h $D -p 5433 -U postgres -c "create database dhcb_audit;"
# 2. Đúng runner thật; 3. chạy lần 2 để kiểm lũy đẳng
export DATABASE_URL="postgresql://postgres@localhost:5433/dhcb_audit"
npx tsx scripts/run-pg-migrations.ts
npx tsx scripts/run-pg-migrations.ts
# 4. Server đã build sống với DB đó
PORT=3999 NODE_ENV=production node dist-server/server.js &
curl -s localhost:3999/api/health
curl -s localhost:3999/api/health/deep
# 5. Dọn
su -s /bin/bash nobody -c "PATH=$PATH pg_ctl -D $D/data stop"; rm -rf $D
```

**Đạt:** lượt 1 áp N/N (khớp `ls postgres/migrations/*.sql | wc -l`), exit 0; lượt 2 "không có gì mới";
`/api/health` 200. `/api/health/deep` trả 429 khi không có Redis ở production là đúng (rate limit fail-closed).
`schema.sql` không chứa bảng của migration gần đây **không phải drift** (runner áp `schema.sql` rồi tới migration)
— đừng "sửa" cho khớp.

### Bước bổ sung — Quét scripts/ và tính năng chính (kèm mọi lượt audit toàn diện)

- `scripts/*.ts` không có trong `package.json` → tra `grep -rl <tên> docs/ PROGRESS.md apps/*/src/data`: one-off
  có tài liệu (bình thường) hay chết (đề xuất xoá).
- 3 chế độ học (Chat/Viết/Nói), lộ trình CEFR, trang đóng góp: nghi ngờ thì chạy thử tay, không chỉ tin test.
- Đạt: không script/tính năng mồ côi. Xoá phải người dùng xác nhận.

## 3. Mẫu báo cáo audit

```
=== BÁO CÁO AUDIT TOÀN DIỆN — <ngày giờ UTC> · nhánh <tên> ===
1   Build | Type | Lint | Format | Test (X/Y) | Size (JS ../ngưỡng = ..% · CSS ..%, cảnh báo ≥ 95%)
1b  Flaky: lượt Y/X xanh · test đỏ ngẫu nhiên [tên + cơ chế + tỉ lệ đo]
2   Secret | .env | npm audit (high/critical) | handler có validateAuth X/Y, Z công khai chủ đích
2b  Dòng ❌ (# + mô tả) hoặc "0"
3   console | TODO | any | chu trình | code chết [file] | số migration | net: -<N> dòng, -<M> dependency
4   eval:tutor vs baseline | N/A | CẦN CHẠY TAY
5   Coverage (4 số + biên độ) | E2E+a11y X/Y | vùng thiếu test
6   ahead/behind | working tree | PROGRESS khớp | migration chưa áp | nợ
6b  report-status | đường dẫn đặc tả | cấu trúc CLAUDE.md
8   LCP | INP | CLS | N/A     8b ảnh đã xem (trang, chiều cao)
9   Sentry | PM2 | ổ đĩa | N/A
10  Fisher–Yates | phân bố đo (N lượt) | bản trộn lệch
11  N/N migration | lũy đẳng | boot + /api/health
+   scripts mồ côi | tính năng chính

--- ĐÃ RÀ, KHÔNG CÓ LỖI (bằng chứng đã rà) ---
--- PHÂN LOẠI VIỆC --- AI tự làm: [..] · Người dùng làm tay: [..]
Rủi ro: ..   Góp ý: ..
KẾT LUẬN: Sẵn sàng / Cần xử lý: [..]
```

Có ❌ ở Tầng 1–2 thì không được kết luận "Sẵn sàng".

### 3b. Truy vết & HỘI TỤ

Báo cáo là điểm bắt đầu.

- **ID cố định:** phát hiện `F-001`… (`file:dòng`, mức Cao/Trung/Thấp, rủi ro); việc sửa `W-001`… ghi đóng `F-`
  nào. Truy vết `F-` → `W-` → PR → bằng chứng; không `W-` mồ côi, không `F-` bị bỏ rơi.
- **Quét lại sau mỗi đợt sửa** các tầng bị ảnh hưởng; sau đợt cuối quét toàn bộ.
- **Tiêu chí thoát:** 0 Cao còn mở · mọi Trung/Thấp còn lại có quyết định ("đợt sau" hoặc "chấp nhận rủi ro" ghi
  vào nợ `PROGRESS.md` kèm lý do + điều kiện xem lại) · lượt cuối không có Cao mới.
- **Deletion test** cho module "nông": giả định xoá — độ phức tạp chỉ dời chỗ thì không đáng động; dồn lại rõ hơn
  thì đáng gộp. Ghi "dời chỗ"/"dồn lại".
- **Dòng net** cuối Tầng 3: `net: -<N> dòng, -<M> dependency có thể bỏ`.

## 4. Ghi chú vận hành

- Môi trường sạch: `npm ci` trước. Typecheck/lint/format chạy song song được; build trước size.
- Offline không cần secret: Tầng 1, 1b, 2, 2b, 3, 5a, 6, 6b, 10, 11. Tầng 4 và một số E2E cần key/mạng.
- Lâu nhất: 1b (~1,5 phút/lượt) và 5c (~7 phút) — chạy E2E ở nền.
- Phạm vi file này là tài liệu; muốn gộp thành `npm run audit`/job CI thì mở thay đổi riêng.

## 5. Audit LUỒNG DỮ LIỆU (chuyên sâu một luồng)

Quét theo đường đi dữ liệu của MỘT luồng. Lý do: số đếm lệch, khoá ghi/đọc không khớp, hai đường nhập cho hai kết
quả — không làm đỏ cổng nào.

### 5.1. Cách dùng

Chọn TRƯỚC một luồng (một lượt một luồng), rồi giao nguyên văn prompt 5.2.

| Luồng                    | Đầu vào                                  | Đầu ra                                                |
| ------------------------ | ---------------------------------------- | ----------------------------------------------------- |
| SRS + đếm lượt           | Hành động học (local + hàng chờ offline) | Lịch ôn, streak, lượt còn lại ở DB                    |
| Từ điển & nhãn CEFR/freq | CEFR-J, SUBTLEX, dict JSON               | `apps/dhcb/src/data/*.json`, `apps/dhcb/public/data/` |
| Audio TTS/STT + cache    | Text / giọng nói                         | File audio mã hoá AES-256-GCM                         |
| Đóng góp SePay           | Webhook chuyển khoản                     | Bảng `donations` (tên đã che), đơn cũ được xử lý      |

### 5.2. Prompt dùng lại (giao nguyên văn)

```text
Rà soát triệt để các nguồn SAI LỆCH trong <luồng: từ <đầu vào> tới <đầu ra>>.

GIAI ĐOẠN 1 — LẬP DANH SÁCH TRƯỚC KHI RÀ (xong mới được sửa):
A. Không gian đầu vào: mọi biến thể định dạng/nguồn cho phép (lấy từ đặc tả/API thư viện, không từ trí nhớ).
B. Các tầng biến đổi: mỗi bước đọc / đổi đơn vị / gộp / suy diễn / ghi.
C. Mọi hằng số và ngưỡng: mỗi số giả định gì, vỡ khi nào.
D. Các luồng song song cùng mục đích: phải cho cùng kết quả.
Lập ma trận A × B; mỗi ô kiểm bằng thực nghiệm, ghi cả ô đúng.

GIAI ĐOẠN 2 — KIỂM CHỨNG:
1. Thực nghiệm, không tin docstring/comment.
2. Test bất biến: đổi đơn vị (nhân tương ứng) không đổi kết quả; phép biến đổi (xoay/tịnh tiến/lật) không đổi
   đại lượng đo; lồng nhóm = trải phẳng; chia đôi cộng lại = xử lý một lần; chạy hai lần cùng kết quả; ghi ra đọc
   lại đúng số cũ.
3. Đối chiếu độc lập bằng tính tay hoặc công cụ khác.
4. Giá trị biên: rỗng, một phần tử, độ dài 0, trùng, âm, cực lớn/nhỏ, thiếu, dị dạng; mỗi hằng số ở C thử
   dưới/trên/đúng ngưỡng.
5. Coverage phần code liên quan; rà từng nhánh chưa chạy.

GIAI ĐOẠN 3 — SỬA:
- Mỗi lỗi có test FAIL trước, PASS sau.
- Không đổi con số dựa phỏng đoán; sửa có mặt trái đối xứng thì chỉ cảnh báo, để người dùng quyết qua tham số, mặc
  định giữ hành vi cũ.
- Thay đổi làm đổi con số phải nêu trong đầu ra chương trình.
- Sau mỗi sửa chạy toàn bộ test + lint, rà lại phần vừa sửa.

GIAI ĐOẠN 4 — CHỈ DỪNG KHI ĐỒNG THỜI:
[ ] Ma trận tick hết.  [ ] Mọi hằng số có test biên.  [ ] Test bất biến pass.
[ ] Luồng song song cho cùng kết quả.  [ ] Hai vòng rà liên tiếp không lỗi mới.  [ ] Đã chạy dữ liệu THẬT.

BÁO CÁO: bảng nguồn sai lệch (hậu quả + xử lý) · đã rà không lỗi · cân nhắc nhưng không làm (lý do) · lỗi do
chính bạn gây ở đợt trước thì nói thẳng.
```

### 5.3. Điều chỉnh cho dự án này

- **Danh sách D sinh lỗi nhiều nhất:** truy vấn HIỂN THỊ vs hàm ENFORCE · `postgres/schema.sql` vs chuỗi
  `postgres/migrations/` · merge client (`apps/dhcb/src/lib/progressSync.ts`) vs server
  (`apps/server/src/api/_lib/progressMerge.ts`) · `vnDateStr` client (`apps/dhcb/src/lib/date.ts`) vs server
  (`packages/core-db/date.ts`).
- Bất biến khép kín (ghi hàm A, đọc hàm B) rẻ và bắt nhiều nhất (đã bắt lỗi khoá SRS ngữ pháp lệch hoa/thường).
- Danh sách B lập bằng `npm run codemap -- impact <file>`.
- "Dữ liệu THẬT" thường không đạt được từ phiên AI: ghi thẳng là chưa đạt, không coi dữ liệu trong repo là thật.
- Mục 1.2 không áp cho mục 5 (audit-kèm-sửa), nhưng cái nào đổi con số của người dùng thì báo cáo, chờ quyết.

### 5.4. Tiền lệ đã chạy

2026-08-12 SRS + đếm lượt (2 lỗi tiềm ẩn) · 2026-08-24 trộn đáp án trắc nghiệm (Tầng 10 ra đời). Chi tiết:
`PROGRESS.md`/`docs/legacy/`.
