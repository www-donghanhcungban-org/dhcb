# TRAPS.md — bẫy đã mắc trong repo này

> Sổ bẫy ĐÃ MẮC THẬT (khác `docs/adr/` ghi quyết định). Gặp lỗi lạ → tìm khuôn ở đây trước khi đọc code từ
> đầu. Khuôn mới → thêm mục; tái phát → thêm ngày/PR vào mục cũ. Số mục được nơi khác trỏ tới, không đánh lại.
> Chi tiết từng vụ: `docs/changelog/`.

## 1. Nhiều đợt việc cùng sửa đầu `PROGRESS.md` → xung đột git hàng loạt

(2026-08-26, PR #693–#697)

- **Khuôn:** mọi đợt chèn mục vào đầu cùng một file → hai PR song song là xung đột. File xung đột lặp lại = lỗi cấu trúc.
- **Chốt:** mỗi đợt một file mới ở `docs/changelog/` (`NNNN-YYYY-MM-DD-slug.md`, `scripts/changelog.test.ts` canh tên); `PROGRESS.md` sửa TẠI CHỖ.

## 2. `PROGRESS.md` ghi nhánh "chưa merge" trong khi đã merge từ lâu

(2026-09-03)

- **Khuôn:** văn xuôi cập nhật tay không đối chiếu git → phiên sau tưởng còn việc dở.
- **Rà:** mục nêu nhánh "đang làm/chưa merge" → `git ls-remote --heads origin <nhánh>` trước khi tin.
- **Chốt:** `scripts/check-progress-freshness.sh` (CI job `audit` khi push `main`, hiện chỉ cảnh báo): bỏ qua nhánh có nhãn "ĐÃ MERGE"/"đã xoá"/`~~gạch~~`.

## 3. Cổng ở máy XANH GIẢ vì môi trường máy khác môi trường CI

(2026-09-13 PR #893; 2026-09-22 changelog 0414)

| Biến thể         | Vì sao                                       | Dấu hiệu / tái hiện                                                                       |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Lockfile lệch    | `npm install` tự liên kết, CI chạy `npm ci`  | Mọi job đỏ sau ~10 giây; PR thêm/xoá gói                                                  |
| Tạo tác build cũ | còn `packages/*/dist` để phân giải kiểu      | Đỏ ở project không đụng; `rm -rf packages/*/dist && npm run typecheck`                    |
| Lệnh khác nhau   | `npm test` không bật coverage                | Chỉ job coverage đỏ, không ca nào hỏng; `npm run test:coverage`                           |
| Máy ĐỎ GIẢ       | `node_modules` khác lockfile (TS 6 thay 5.9) | Lỗi nhắc phiên bản cao hơn `package.json`, ở file cấu hình không sửa; `npx tsc --version` |

- **Chốt (quy ước):** (1) thêm/xoá gói → `npm install`, commit `package-lock.json`, `npm ci` phải exit 0; (2) trước push cuối `rm -rf packages/*/dist dist dist-server` rồi `npm run typecheck`; (3) chạy ĐÚNG lệnh trong `.github/workflows/ci.yml`; (4) lỗi ở file không đụng → `npm ci`, đừng sửa file theo lỗi.

## 4. Test tự kiểm dữ liệu bằng CHÍNH dữ liệu đó → xanh giả, và tài liệu viện dẫn nó làm cổng duyệt

(2026-09-14, PR #893 → #900; `docs/audit/2026-09-14-tinh-chinh-xac-cong-thuc-va-ket-qua.md`)

- **Khuôn:** đầu vào của test được suy ra từ trường đang kiểm (hai cái sai triệt tiêu — lọt 9 câu chấm sai); đặc tả lại dùng cổng đó để bỏ khâu người duyệt.
- **Rà:** đầu vào bài kiểm có ĐỘC LẬP với trường đang kiểm không?
- **Chốt:** đối chiếu với nguồn độc lập (vd lời giải viết tay); **không tài liệu nào được viện cổng máy để bỏ khâu duyệt chuyên môn** — nợ đó ghi ở `PROGRESS.md` với số đo bằng script.

## 5. Nhiều tác nhân ghi song song + thao tác git toàn cây → nội dung bị NHÂN ĐÔI hoặc mất

(2026-09-14, changelog 0309)

- **Khuôn:** `lint-staged` (khi commit) và `git stash` tác động TOÀN cây, áp đè/cất phần của tác nhân khác; dùng chung scratchpad thì ghi đè file nhau. Khoá trùng trong object literal: khoá sau lặng lẽ thắng, không cổng nào báo.
- **Rà:** đếm số khoá giữa HEAD và cây làm việc (`git show HEAD:<f> | grep -c 'animation: {'` so `grep -c 'animation: {' <f>`).
- **Chốt:** còn tác nhân đang ghi thì commit `--no-verify` và tự chạy `npx prettier --check` + `npx eslint --max-warnings 0` trên đúng file mình; **không `git stash`** (so bằng `git show HEAD:<file>`); mỗi tác nhân một thư mục scratchpad riêng; đếm khoá trước khi commit, lệch thì khôi phục từ HEAD rồi làm lại.

## 6. Cho một giá trị "luôn tồn tại" → mọi `if (x)` cũ ÂM THẦM đổi nghĩa

(2026-09-15, PR #919 chế độ Khách)

- **Khuôn:** cấp `User` ảo cho khách → `if (user)` từ "đã đăng nhập" thành "đã tải xong" (không ai vào được trang đăng nhập). Không exception, chỉ chuyển hướng.
- **Rà:** trước khi đổi "có thể null" → "luôn có", liệt kê chỗ dùng: `npm run codemap -- callers apps/dhcb/src/context/useAuth.ts#useAuth`; `grep -rn "if (user)\|if (!user)\|user ? \|user &&" apps/dhcb/src`. Chỗ hỏi "đã đăng nhập?" đổi sang cờ (`isGuest`). Nhiều test đỏ cùng một trang = MỘT lỗi.
- **Chốt:** `e2e/login-redirect.spec.ts`, `e2e/smoke.spec.ts`; route mới trong `App.tsx` mặc định `RequireAccount`, chỉ `AllowGuest` khi không đụng dữ liệu riêng.

## 7. Test chỉ đỏ dưới tải full suite — "Test timed out in 5000ms"

(2026-09-15/16, #937, #949; tái phát 2026-09-25 PR #1179)

- **Khuôn:** chạy riêng file xanh, đỏ khi full `test:coverage` tranh CPU. Một lượt xanh không chứng minh hết flaky.
- **Rà:** `npx vitest run <file> --reporter=verbose`; toàn repo, ca ≥ 60% ngưỡng là rủi ro.
- **Chốt (quy trình tay):** phân loại trước khi sửa — việc test THỪA (vd nạp cả kho bài, O(n²)) thì làm nhanh lên; chi phí THẬT của production (bcrypt 12 vòng, spawn `python3`) thì nới `timeout` đúng `describe`/ca đó kèm số đo.
- **Biến thể E2E "dev server nguội":** `expect` đầu tiên sau `goto`/`reload` phải chờ Vite transform trang nạp lười. Nới timeout đúng expect đó hoặc đi qua helper có bước chờ; đo trên server mới khởi (cổng riêng) hoặc `--repeat-each=12 --workers=6 --retries=0`.

## 8. Ký tự điều khiển gõ THẲNG vào mã nguồn → `git diff` thành nhị phân, file trượt khỏi review

(2026-09-16 PR #964; tái phát #1201, #1383)

- **Khuôn:** NUL gõ thẳng → mã chạy đúng nhưng diff in `Bin`. Công cụ ghi file của tác tử hay giải mã escape `\u…` thành ký tự thật (kể cả trong văn xuôi), gồm ký tự vô hình/bidi (U+200B–U+200D, U+2060, U+FEFF, U+202A–U+202E, U+2066–U+2069) và U+FFFD.
- **Rà:** `git diff --stat | grep Bin`; `npx vitest run scripts/no-control-chars.test.ts`; `file <f>` không được ra `data`; `LC_ALL=C.UTF-8 grep -nP` (exit 2 là lỗi lệnh, không phải sạch); `grep -c $'\xef\xbf\xbd' <f>` phải 0.
- **Sửa:** dùng escape (giá trị lúc chạy không đổi — chứng minh bằng số đo/ghim test, vì hash có thể nằm trong khoá dữ liệu người dùng); bộ dò viết bằng mã điểm số (`String.fromCodePoint`); ghi byte bằng script Python, đừng gõ lại qua cùng công cụ.
- **Chốt:** `scripts/no-control-chars.test.ts` (byte C0 + ký tự vô hình, chừa ZWJ), `scripts/agent-config-security.test.ts`. U+FFFD **chưa có cổng**.

## 9. Margin âm trên phần tử DÍNH → che mất dòng đầu của phần tử sau, và KHÔNG cổng nào bắt được

(2026-09-16, PR #973)

- **Khuôn:** header sticky `-mt-6` chiếm trong luồng ít hơn 24px → phủ lên dòng đầu nội dung. `getByText`, `toBeVisible`, axe đều xanh — chỉ nhìn ảnh mới thấy.
- **Rà:** `grep -rn -- "-mt-\|-my-" --include=*.tsx apps/dhcb/src packages | grep -i "sticky\|fixed"`.
- **Sửa:** bỏ padding cạnh đó của khung, header tự mang padding (margin âm ngang vô hại).
- **Chốt:** `e2e/modal-sticky-header.spec.ts` (so `header.bottom` với `noiDung.top` khi chưa cuộn; jsdom không có bố cục).

## 10. Hoạt ảnh bài học KHÔNG chạy suốt nhiều tháng — mọi cổng vẫn xanh

(2026-09-22 changelog 0407/0408; 2026-09-26/27 changelog 0457, 0459, 0461)

- **Khuôn:** `animation-name` ở thẻ con, `duration`/`play-state` ở `<g>` cha (CSS animation không kế thừa); opacity tĩnh ở con nhân với opacity keyframe ở cha → hình vô hình. Zod, test chuỗi HTML, ảnh mốc 0, jsdom đều không thấy.
- **Rà:** đếm `getAnimations()` trên `[data-animated='true']`; kiểm ≥ 3 mốc thời gian bằng `a.pause(); a.currentTime = t` (KHÔNG dùng `animation-delay` âm — Chromium sai gần cuối) rồi NHÌN ảnh.
- **Chốt:** `packages/core-ui/LessonAnimation.test.tsx` (đủ thuộc tính trên cùng phần tử; `closed` → `<polygon>`; keyframe quyết định opacity; in đủ thuộc tính ở mọi mốc kể cả 0%/100%; `origin`), `animationKeyframes.test.ts` (`giaiMoc`). `npm run shots:lesson-anim` chụp 5 mốc, thoát 1 nếu đứng yên, in ⚠ hình học — **người vẫn phải đọc ảnh**.
- **Luật khi soạn hoạt ảnh:** thuộc tính không khai giữ mốc trước, trước mốc đầu/sau mốc cuối giữ trạng thái đầu/cuối — muốn hiện đột ngột thì khai hai mốc sát nhau; `rotate` quay quanh TÂM hình, muốn khác thì khai `origin`; trục y SVG hướng XUỐNG nên đọc chiều trên ẢNH; bình hở miệng vẽ `polyline` không `closed` (không `rect`; trừ bình có nắp thật: ấm đun, bình khí kín); ký hiệu nền vẽ bằng hình đặt đầu danh sách (nhãn vẽ sau cùng); đồ thị sinh toạ độ bằng công thức + hàm đổi thang; kiểm nhãn đi theo hình, không tràn `viewBox`; đối chiếu `bai.title` với `animation.title` (đã gắn nhầm bài); viết quy ước cấu trúc (màu, chiều) trước rồi soát.
- **Bẫy của công cụ đo:** đọc `durationMs` từ spec, thiếu thì ném lỗi (đừng lấy thẻ `<style>` đầu trang rồi mặc định).

## 11. `vi.mock` KHÔNG áp cho các `import()` động chạy ĐỒNG THỜI — chỉ lượt đầu nhận mock

(2026-09-22, changelog 0411)

- **Khuôn:** `Promise.all` mà mỗi lượt `import()` lại cùng module → chỉ lượt đầu nhận mock, test xanh giả.
- **Rà:** assert `mock.calls.length` đúng số lượt, đừng chỉ assert kết quả cuối. `vi.resetAllMocks`/import tĩnh không cứu được.
- **Chốt:** nguồn `import()` mỗi module MỘT lần rồi chia cho các lượt.

## 12. Phần tử nền tối CỐ ĐỊNH nhưng không tự đặt màu chữ → chữ tối trên nền tối, chỉ lộ dưới tải

(2026-09-22, PR #1114, `CodeEditor.tsx`)

- **Khuôn:** khung rỗng chờ thư viện (CodeMirror, canvas…) tiêm style, nền trần cố định mà chữ thừa hưởng từ theme sáng. Đỏ a11y chỉ khi máy chậm — dễ bị coi là flake.
- **Rà:** `grep -rn 'bg-\[#' apps packages --include=*.tsx`; khung có lúc rỗng phải tự khai `text-[#…]` (`text-white` bị đảo ở theme sáng).
- **Chốt:** `CodeEditor.test.tsx` đo tương phản hai mã màu (cổng chỉ đỏ lúc máy chậm thì không phải cổng).

## 13. Đọc DÒNG ĐẦU của lỗi build rồi kết luận nguyên nhân — dòng có thông tin nằm ở `Caused by`

(2026-09-22, PR #1112 → #1114)

- **Khuôn:** lớp bọc ngoài (rolldown/swc/lightningcss) chỉ cho biết AI báo, không cho biết VÌ SAO; đã hoãn oan một bản nâng cấp (thật ra là bare import `@dhcb/core-*`).
- **Rà:** đừng cắt output; `grep -A20 -i "caused by"` trước khi nêu giả thuyết.
- **Chốt:** trước khi viết "nguyên nhân là X" phải dán được nguyên văn dòng lỗi nói ra X.

## 14. Đọc `location` của lượt render trong handler điều hướng → bấm nhanh hai lần ĐÈ MẤT history entry

(2026-09-25, PR #1179, changelog 0453)

- **Khuôn:** React Router v7 cập nhật location trong `startTransition`; handler cú bấm thứ hai đọc `useLocation()` cũ rồi `replace` đè entry vừa push.
- **Rà:** handler đọc `hash`/`state` để quyết push/replace (`grep -rln "replace: true" apps/dhcb/src --include=*.tsx | xargs grep -ln "\.hash"`) phải đọc qua ref cập nhật NGAY khi điều hướng (`viTriRef`, `hashDangCho`).
- **Chốt:** unit test "hai cú bấm trong CÙNG một `act()`" (`ProgrammingLessonPage.test.tsx`); trang điều hướng theo hash mới phải có ca tương tự.

## 15. Hai nhãn SVG xếp dòng quá sát → cổng AAA không đo được halo, báo "incomplete"

(2026-09-27, PR #1187)

- **Khuôn:** `measureSvgHalo` (`e2e/helpers/svgHaloContrast.ts`) bỏ cuộc khi khung bao nhãn vẽ sau giao nhãn trước.
- **Rà:** hai nhãn chồng dọc phải cách **≥ 1,6 × cỡ chữ** (cỡ 11 → 18 đơn vị), tính cả màn 390px.
- **Chốt:** `e2e/a11y-aaa.spec.ts` chỉ quét vài trang bài, không mọi hoạt ảnh (đề xuất: cảnh báo ở `scripts/shots-lesson-animations.ts`).

## 16. Tin rằng `real_ip` của nginx "lọc" header IP → rate limit né được bằng cách gọi thẳng IP gốc

(2026-09-27, changelog 0465)

- **Khuôn:** `real_ip`/`map` chỉ đổi BIẾN nginx, header client gửi vẫn lên upstream; app tin `CF-Connecting-IP` → mỗi request một bộ đếm. Thử qua Cloudflare thì xanh giả.
- **Rà:** `curl --resolve <domain>:443:<IP_VPS> -H 'CF-Connecting-IP: …'` (đi đường khác edge); muốn chắc phải `proxy_set_header` ghi đè.
- **Chốt:** `scripts/nginx-proxy-headers.test.ts` (mọi `proxy_pass` ghi đè 3 header IP bằng `$remote_addr`) + `packages/core-http/http.test.ts`.

## 17. Tiến trình con THOÁT trước khi đọc hết stdin → bên ghi nhận EPIPE, đỏ chập chờn theo tải máy

(2026-10-02, PR #1206, changelog 0472)

- **Khuôn:** hook `exit` sớm trước `payload="$(cat)"` → `execFileSync` nhận EPIPE tuỳ tốc độ máy.
- **Rà:** gặp `write EPIPE` → tìm `exit` trước chỗ đọc stdin; tái hiện chắc bằng payload > 64 KB.
- **Chốt:** mọi hook đọc stdin ngay sau `set -uo pipefail`; `scripts/claude-hooks.test.ts` "mọi hook đọc hết stdin trước khi thoát" (200 KB, hook mới tự được kiểm).

## 18. Lớp phủ `fixed inset-0` không phủ đúng cửa sổ — tổ tiên giữ `transform`, hoặc `space-y-*` cho nó lề dưới

(2026-10-02, changelog 0474)

- **Khuôn:** (1) hoạt ảnh fill-mode `both` giữ `transform` (cũng `filter`, `backdrop-filter`, `contain`, `will-change`, `translate`/`scale`) → tổ tiên thành containing block của `fixed`; (2) Tailwind 4 `space-y-*` cho lớp phủ `margin-bottom: 16px`.
- **Rà:** `getBoundingClientRect()` lớp phủ phải đúng cả cửa sổ; lệch nhiều → leo tổ tiên; hụt đúng 16px → margin. Lớp phủ chưa portal: `grep -rl "fixed inset-0" apps/dhcb/src --include=*.tsx | xargs grep -L createPortal`.
- **Chốt:** hoạt ảnh chạy một lần dùng `backwards` (`apps/dhcb/src/lib/tailwindAnimations.test.ts`); hộp thoại `createPortal(…, document.body)` như `Modal.tsx`; `e2e/studio-modal-overlay.spec.ts`.

## 19. Playwright `reuseExistingServer` dùng NHẦM dev server của worktree khác → ảnh "sau" không có thay đổi

(2026-10-09, đợt 0545/0557)

- **Khuôn:** cổng 5179 đang do worktree khác giữ → kiểm/chụp mã của nhánh khác, vẫn xanh.
- **Rà:** log `[WebServer]` có in đường dẫn worktree mình không; `ss -ltnp | grep 5179`.
- **Chốt:** mỗi worktree chạy `E2E_PORT=<cổng riêng>` (`scripts/lib/e2ePort.ts`); spec chụp ảnh `expect` phần tử MỚI trước khi chụp. Quên đặt `E2E_PORT` vẫn dính.

## 20. Hook cổng commit chạy ở checkout chính trong khi commit diễn ra ở git worktree → đỏ oan / xanh giả

(2026-10-09, đợt 0566)

- **Khuôn:** hook `cd $CLAUDE_PROJECT_DIR` (luôn là checkout chính) rồi chạy cổng.
- **Rà:** cổng báo lỗi file không nằm trong commit, không tái hiện ở thư mục đang commit.
- **Chốt:** `pre-commit-gate.sh` lấy thư mục từ `cwd` payload → `cd <dir>` → `git -C`; chỉ gác cây cùng `--git-common-dir`; thiếu `node_modules` thì chặn, nhắc `npm ci`. Test: `scripts/claude-hooks.test.ts`.

## 21. Gộp lại nhánh cũ đã squash-merge vào nhánh mới → PR mang commit cũ, gitleaks quét lùi vào lịch sử `main`

(2026-10-10, PR #1325)

- **Khuôn:** nhánh remote cũ còn sống, `git merge -s ours` để push được → PR mang commit không có trong `main`, gitleaks quét `<commit đầu>^..head` rất rộng; gỡ phải force-push (bị chặn).
- **Rà:** trước push đầu, `git log --oneline origin/main..HEAD` chỉ có commit đợt này; gitleaks lạ → đọc dòng `gitleaks cmd:`, chạy `gitleaks git --log-opts="origin/main..HEAD"`.
- **Chốt (quy ước):** KHÔNG gộp nhánh cũ; xin chủ dự án xác nhận `git push origin --delete <nhánh>`, rồi `git switch -C <nhánh> origin/main`, push thường.

## 22. Hook chặn lệnh nguy hiểm so khớp trên chuỗi THÔ → lọt biến thể (refspec `+`, cờ gộp, `bash -c`, nháy lồng)

(2026-10-12, đợt 0619)

- **Khuôn:** lọt `push origin +HEAD:main`, `:main`/`--delete`, `-fu`, `bash -c '…'`, nháy lồng, heredoc `<<-` thụt tab, `checkout -- .`, `stash clear/drop`; cờ `--no-verify` của lệnh khác bị tính cho commit; hai hook chép hai bản bộ lọc lệch nhau.
- **Rà:** chỉ tin "chặn được X" khi có test bảng gồm biến thể VÀ ca không chặn oan.
- **Chốt:** bộ lọc một nguồn `.claude/hooks/_lib.sh` (`hook_scan_text`); so từng token đoạn `git push`; test bảng ở `scripts/claude-hooks.test.ts`.

## 23. `pg` giả trả `rows: []` cho mọi câu → che lỗi THỨ TỰ ghi và khoá ngoại; `check:sql` cũng không thấy

(2026-10-12, PR #1385)

- **Khuôn:** ghi bảng con trước bảng cha → Postgres thật ném FK, mọi cổng xanh (`check:sql` chỉ `PREPARE` từng câu).
- **Rà:** luồng ghi ≥ 2 bảng có khoá ngoại (`grep -n references postgres/migrations/*.sql`) chỉ có mock = chưa kiểm; cha ghi trước, chung transaction.
- **Chốt:** ca chạy trên Postgres THẬT (`npm run eval:v2:red-team` ở job `sql-prepare`, hoặc `*.integration.test.ts`); unit test mock đóng vai FK (`proposedActionService.test.ts`).

## 24. Eval in ca Failed nhưng mã thoát chỉ xét vài chỉ số tổng hợp → xanh giả

(2026-10-16, PR #1399)

- **Khuôn:** exit code chỉ xét vài ngưỡng; tập rỗng được gán giá trị thuận lợi. SDK còn có thể đổi mismatch thành `network_error` trùng nhánh đang chờ.
- **Rà:** đọc điều kiện exit và mẫu số; thử một sai lệch mà ngưỡng tổng vẫn đạt.
- **Chốt:** schema fixture chặn rỗng/thiếu nhóm/ID trùng; mọi ca tất định sai làm đỏ; giữ ngưỡng an toàn cũ làm điều kiện bổ sung; test cả mã thoát CLI bằng tiến trình con (`scripts/lib/memoryEval.test.ts`, `scripts/eval-v2-memory-cli.test.ts`); ledger riêng cho fingerprint/body đã đọc/effect cuối.

## 25. Lọc ứng viên nhưng quên eligibility khi tải ID thiếu

(2026-10-16, PR #1405)

- **Khuôn:** SELECT lấy ID lọc đủ điều kiện, SELECT hydrate chỉ lọc person/ID → record vừa hết hạn/đổi mức nhạy cảm lọt lại.
- **Rà:** mọi SELECT trả nội dung (kể cả tải ID ngoài LIMIT) lọc lại đủ; fake không được tự lọc hộ.
- **Chốt:** `memoryRetrieval.test.ts`; catch fallback chỉ bao provider, lỗi SQL vẫn reject.

## 26. Call chưa instrument làm tổng chi phí trông đầy đủ

(2026-10-16, PR #1406)

- **Khuôn:** adapter gọi HTTP không đăng ký attempt → tổng 0/thiếu mà trông đầy đủ.
- **Rà:** đối chiếu số HTTP giả với ledger, gồm lỗi/timeout/fallback; không lấy ước lượng làm tổng đã biết.
- **Chốt:** `embeddingsTrace.test.ts` (chưa biết → total `null`); không hook thêm ở accounting để bù (sót lỗi HTTP hoặc đếm trùng).

## 27. Xóa một lần có thể ghép lại thẻ dữ liệu mới

(2026-10-16, changelog 0642)

- **Khuôn:** bỏ thẻ một lượt → hai nửa hai bên ghép thành thẻ đóng wrapper mới.
- **Chốt:** xoá tới điểm cố định (tối đa 32 lượt + kiểm ổn định), chưa ổn định thì trả rỗng (fail-closed), không trả phần còn lại. Test public wrapper phải đỏ với bản một lượt.

## 28. Bộ đo ranh giới cũng có thể bỏ qua chính dữ liệu cần kiểm

(2026-10-17, changelog 0643)

- **Khuôn:** chỉ tìm canary (ID còn sống vẫn xanh); ca positive thiếu dữ liệu; đúng ID sai payload/owner vẫn nhận; schema clone mất `__proto__`; hash một lần đọc khác buffer đã parse; đếm accounting trước khi drain pool.
- **Chốt:** oracle kiểm ID/type/nội dung + đối chứng hợp lệ; parse/hash cùng buffer; kiểm sau khi đóng pool; negative control phải đỏ; timeout/thiếu artifact không suy ra sạch. Runbook `docs/ops/companion-boundary-eval.md`.

## 29. Vé tại callback có thể đã thuộc lượt phát khác

(changelog 0644)

- **Khuôn:** callback TTS/Web Speech đọc `playToken` toàn cục → lượt đã huỷ nhận vé mới rồi đọc tiếp hoặc rơi sang giọng dự phòng.
- **Chốt:** claim vé tại public `speak`, trước mọi await; backend giữ nguyên vé qua tải/phát/fallback, không tự tăng; kiểm hai tải A/B đồng thời (resolve/reject/play-error), callback muộn sau cancel; không dùng telemetry làm authority.

## 30. Bỏ callback cũ chưa đồng nghĩa đã đóng tài nguyên cũ

(changelog 0645)

- **Khuôn:** quyền micro về sau unmount vẫn mở; stale guard chỉ `return` nên recorder còn sống; capture bị thay mà không reset → mic kẹt.
- **Chốt:** claim owner trước await, busy ref đồng bộ; vô hiệu identity rồi cleanup, stale owner tự đóng tài nguyên của mình, không chạm owner mới; native complete chỉ cho Stop rõ ràng, cleanup luôn cancel; kiểm marker phiên đăng nhập trước HTTP (không phải quyền server), phản hồi cũ không sync qua cookie mới, receipt thiếu không ép thành 0.

## 31. Chromium cài sẵn của máy không phải bản Playwright ghim

(audit 2026-10-20, F-010)

- **Khuôn:** `playwright.config.ts` ưu tiên Chromium ở `/opt/pw-browsers` cũ hơn bản ghim → đỏ đều ở máy, CI xanh cùng HEAD.
- **Rà:** so `browser.version()` với `node_modules/playwright-core/browsers.json`; đỏ ≥ 5 lượt mà CI xanh → ghi báo cáo, **không sửa/skip test**.
- **Chốt:** `npx playwright install chromium` rồi đặt `PLAYWRIGHT_CHROMIUM_PATH`.

## 32. Đo kích thước bằng `getBoundingClientRect` khi khung cha còn đang chạy hoạt ảnh

(issue #1409, PR #1426)

- **Khuôn:** hộp đã biến đổi tính số thực 32-bit → `translateY` lẻ cho `23.9999…` dù ô 24px.
- **Rà:** hụt ngưỡng một phần cực nhỏ, retry lại xanh → so `offsetHeight`, xem `getAnimations()` của tổ tiên.
- **Chốt:** chờ mọi hoạt ảnh hữu hạn xong (`animation.finished`) trước khi đo (mẫu ca M6 `e2e/u6-user-preferences.spec.ts`); không hạ ngưỡng, không làm tròn, không tăng retries.
