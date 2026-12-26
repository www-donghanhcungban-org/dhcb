# CLAUDE.md — phần chi tiết, lý do và lịch sử

> Phần bổ sung cho `CLAUDE.md`: lý do, số đo và mô tả mà luật đã tóm tắt. **LUẬT hiện hành nằm ở `CLAUDE.md`**;
> hai nơi lệch nhau thì `CLAUDE.md` thắng. Mỗi mục `§` khớp số mục của `CLAUDE.md`
> (`scripts/claude-md-split.test.ts` canh).

## §1 — Dự án này là gì

**DHCB — "Đồng hành cùng bạn"** (2026-08-23): nền tảng đồng hành cá nhân — trụ Learning (nhiều môn) + Ghi chú,
Companion "Bạn Đồng Hành" xuyên suốt. App chính `apps/dhcb`.

**English là một môn** trong Learning, hai chiều (biến `direction`, `getDirection`/`setDirection` ở
`apps/dhcb/src/lib/storage.ts`): **A** người Việt học Anh (giải thích giọng Việt) · **B** người nước ngoài học
Việt qua tiếng Anh (giải thích giọng Anh). Ba chế độ: (1) Chat tổng hợp, có "Kết thúc & chấm điểm" kiểu IELTS
Speaking; (2) Luyện viết + chấm kiểu IELTS, ước lượng band; (3) **Luyện nói song ngữ** (tính năng chính): STT →
trả lời bằng giọng ngôn ngữ đích + sửa lỗi/giải thích bằng giọng tiếng mẹ đẻ (TTS hai giọng).

## §2 — Tài liệu của dự án

- `@PROJECT.md` — cần xây gì (vấn đề, MVP, schema, DoD).
- `PROGRESS.md` — trạng thái, nợ kỹ thuật, việc làm tay; sửa TẠI CHỖ.
- `docs/changelog/` — mỗi đợt một file (`docs/changelog/README.md`; `npm run changelog`).
- `TRAPS.md` — bẫy đã mắc; `scripts/check-progress-freshness.sh` cảnh báo `PROGRESS.md` nhắc nhánh lỗi thời.
- `App-Gia-Su-Tieng-Anh-AI.md` — kế hoạch sản phẩm đầy đủ.
- `docs/framework/KHUNG-1..3-*.md` (quy trình 9 giai đoạn, luật AI, research-first) · `BO-SUNG-*.md` (chất
  lượng, theme, i18n/PWA/SEO) · `AP-DUNG-vao-du-an-co-san.md`.
- `docs/framework/QUY-TRINH-AUDIT.md` — audit toàn diện. **Tầng 8b (ảnh chụp 1440px + 390px, trước/sau) BẮT
  BUỘC với mọi đợt chạm giao diện.**
- **Năng lực cá nhân** (đọc trước mọi việc hồ sơ năng lực/lộ trình): `docs/research/nang-luc-va-do-tuoi.md`
  (gộp đặc tả theo độ tuổi, luồng người mới, tư thế đồng hành…) và
  `docs/research/luong-nguoi-moi-ho-so-nang-luc-an-2026-08-23.md`. Luật bắt buộc: giới tính KHÔNG là trục
  kỳ vọng năng lực (dùng "vai trò chăm sóc & gián đoạn nghề"); kết quả chẩn đoán KHÔNG bao giờ là màn hình
  chính (7 test bất biến chặn CI).
- **Môn Lập trình**: 14 hướng chuyên sâu (11 sản phẩm + 3 NỀN: kiến trúc, thuật toán, toán), mỗi hướng 4 chặng
  S1→S4. Nguồn sự thật là MÃ: `packages/subject-programming/specializations/` (`registry.ts` · `<hướng>.ts` ·
  `details/<hướng>-<chặng>.ts` · `stageUnits.ts`). `docs/research/mon-lap-trinh.md` chỉ là bối cảnh. Đặc tả
  chặng: `docs/specs/*-bai-hoc-that.md`. Đọc trước khi đụng P6 hoặc nội dung sau P5.
- `docs/templates/dac-ta-tinh-nang.md` + `adr.md` — khuôn đặc tả giao việc (7 ô: có mục "KHÔNG làm", hợp đồng
  vào-ra, tiêu chí AC-n đo được, khối "Luật chung" cho brief) và khuôn ADR.
- Vận hành: `docs/deploy-vps-ubuntu.md` · `docs/DEPLOY.md` · `docs/ke-hoach-khoi-phuc-su-co-server.md` (sự cố,
  restore) · `docs/rollback-runbook.md`. ADR: `docs/adr/`.
- `docs/MASTER_SPEC.md`, `docs/phases/`, `docs/architecture-v2/` — chỉ tham khảo; nguồn thi hành duy nhất là
  `PROGRESS.md` + `docs/research/kien-truc-va-ha-tang.md` mục [1].

## §2.1 — Bộ skill miền (`.agents/skills/`)

Skill miền ở `.claude/skills/<tên>/SKILL.md` được Claude Code **tự nạp** (ADR-0013); `.agents/skills/` là bản
gương cho tác tử khác (Claude Code không đọc), sửa thì sửa cả hai. Skill miền: `autonomous-agent-orchestrator` ·
`financial-security-sentinel` · `pedagogy-linguistics-master` · `principal-engineer-architect` · `ui-ux` ·
`gamification-viral-growth-architect` · `multimodal-realtime-voice-master` ·
`memory-palace-cognitive-scaffolder` · `life-career-strategic-advisor` (trụ Career/Life đã xoá). Skill lệch mã
thì mã thắng.

## §3 — Cách quản lý dự án

Usage limit ≥ 70% → xong việc đang làm, tạo PR rồi DỪNG; < 70% → sau khi merge tự tiếp mục kế trong
`PROGRESS.md`. Hook Stop `.claude/hooks/usage-guard.sh` tự nhắc (bật: copy `.claude/usage-budget.example.sh`
thành `.claude/usage-budget.sh`, điền quota; không commit).

## §4 — Nguyên tắc kỹ thuật bất biến

- Cổng a11y **chặn CI, tuyệt đối** (không baseline): `e2e/a11y.spec.ts` (A/AA) + `e2e/a11y-aaa.spec.ts` (AAA
  cho nội dung/tiêu đề), × 3 theme; Hub có `e2e/a11y-hub.spec.ts`. Kèm lint `jsx-a11y` (flat config).
- Chữ gradient axe không đo được → mọi bộ màu lấy từ `packages/core-ui/gradientText.ts`
  (`scripts/fixed-color-contrast-audit.test.ts` đo đủ 3 theme, cấm `.tsx` tự viết `bg-clip-text`).
- Không ép AAA toàn site: W3C khuyến nghị không lấy AAA làm chính sách toàn site.

## §6 — Công nghệ (stack) & lệnh

- **Stack:** React 19 · Vite 8 (rolldown) · TypeScript `~6.0.3` · Tailwind 4 (qua `@config`, giữ
  `apps/*/tailwind.config.js` và token `--a-*`/`--z-*`) · ESLint 9 flat (ADR-0011) · Express 5 · Node 24 ·
  PostgreSQL tự host (`pg`, `packages/core-db/pgPool.ts`; đã rời Supabase, `docs/migration-thoat-ly-supabase.md`)
  · auth tự viết (`packages/core-auth/auth.ts`, `authService.ts`; email/mật khẩu + Google Identity Services).
- **Chưa nâng được vì ràng buộc thật** (đừng thử lại trước khi ràng buộc mất): TypeScript 7
  (`@typescript-eslint/parser` chỉ tới `<6.1.0`) · ESLint 10 (`eslint-plugin-jsx-a11y`) · Node 26 (repo đã chạy
  xanh, chờ VPS; khi nâng đổi cùng một PR: `.nvmrc`, `node-version` trong `ci.yml`, `engines`,
  `docs/deploy-vps-ubuntu.md`).
- **Vite 8:** rolldown kiểm `exports` nghiêm (không gói nào khai `"."`) → viết đủ `@dhcb/<gói>/<file>`; không
  sinh `.br` (nginx chỉ `gzip_static`). `parseCssColor` (`scripts/lib/contrast.ts`) ném lỗi khi gặp màu lạ
  (Tailwind 4 dùng `oklch()`) — đừng đổi thành bỏ qua.
- **AI:** `/api/agent`. Claude là chính, model theo nhiệm vụ (Haiku cho trò chuyện/luyện nói, Sonnet cho chấm
  bài/Companion/góp ý code — `packages/core-ai/aiConfig.ts#getAnthropicRoute`, `anthropicClient.ts`); Groq →
  Gemini dự phòng. STT `/api/stt` (Whisper qua Groq/OpenAI). TTS `/api/tts` (Google Cloud; cache mã hoá
  AES-256-GCM trên R2 qua `STORAGE_DRIVER=r2`, `packages/core-ai/fileStorage.ts`; Web Speech chỉ fallback).
  **Cache `tts_cache`/`pronunciations` giữ vĩnh viễn** (không LRU), chỉ xoá orphan bằng
  `npm run seed:all -- --verify --clean-orphans --yes`; gần đầy R2 thì trả thêm phí.
- **Miễn phí** (2026-12-26, `docs/specs/2026-12-26-mien-phi-va-dong-gop.md`): không bán gói
  (`/api/checkout` trả 410); webhook SePay còn nhận đóng góp và đơn cũ. Email đã xác minh 365 lượt/ngày
  (`VERIFIED_DAILY_LIMIT`); chưa xác minh 30 (`UNVERIFIED_DAILY_LIMIT`, `packages/core-billing/usage.ts`); khách có hạn mức
  thử; Studio/ElevenLabs tắt.
- **Deploy:** VPS Ubuntu (PM2 + Nginx + Let's Encrypt), https://en-vi.donghanhcungban.org; `.com` là redirect.
- **Cấu trúc (npm workspace):** `apps/dhcb` (`@dhcb/app`, build ra `dist/` ở gốc) · `apps/server`
  (`@dhcb/server`: `src/server.ts`, `src/routes.ts`, `src/api/<trụ>/`; ra `dist-server/server.js`) · `apps/hub`
  (app riêng cho trang chủ ở domain gốc) · `packages/` (`core-*`, `subject-*`, mỗi gói `package.json` +
  `tsconfig.json` composite) · `postgres/`, `scripts/`, `docs/`. `core-domains` chỉ còn trụ `work` ("Ghi chú",
  `/ghi-chu`); Career · Startup · Life đã xoá hẳn (migration `0085`); môn STEM và `core-grading` đã gỡ
  (`docs/goals/2026-12-17-go-bo-bon-mon.md`).
- Các gói ít được nhắc: `core-contracts` (hợp đồng Zod + tiện ích thuần: `shuffle.ts`, `seededRandom.ts`,
  `vnDate.ts`) · `core-errors` (`AppError`) · `core-config` (che biến bí mật, mã hoá dữ liệu người dùng) ·
  `core-learner` (mở cấp CEFR, read model tiến độ) · `core-chat` (chat WebSocket + Redis, Web Push) ·
  `core-location` ("Đi chung") · `core-examplan` (ôn thi) · `core-integrations` (Google Calendar/Notion).
- **Import:** xuyên gói `@dhcb/<gói>/<file>` (không đuôi `.js`), nội bộ gói đường tương đối có `.js`;
  `packages/` không import `apps/`/`api/` (ESLint chặn). Build backend = `npm run build:packages` (`tsc -b`)
  rồi `tsc -p tsconfig.server.json`; dev phân giải `@dhcb` về source. CI boot check
  `node dist-server/server.js` + `/api/health`.
- **Lệnh:** `npm run dev` · `build` · `typecheck` · `lint` (max-warnings 0) · `format` · `test` · `test:e2e` ·
  `budget` (phần còn lại của size-limit + ngưỡng coverage; cần `dist/`, `coverage/`) · `start` · `migrate:pg`
  (tự chạy trong `scripts/deploy.sh`, `postgres/migrations/README.md`).

## §7 — Quy ước khi viết code & cách làm việc

- **Lệnh slash** (`.claude/commands/`): `/gate` · `/debug` (6 pha) · `/incident`
  (`docs/ke-hoach-khoi-phuc-su-co-server.md`) · `/consult` · `/protocol` (`AI_DEVELOPMENT_PROTOCOL.md`) · `/adr` ·
  `/contract` · `/grill` · `/review` · `/build-fix` · `/learn` (chờ người dùng duyệt mới ghi `TRAPS.md`).
- **Subagent** (`.claude/agents/`, khác skill: agent = vai trò, skill = kiến thức miền): điều phối 3 tầng
  (`coordinator`, `complex-implementer`, `spec-executor`, `standard-worker`, `mechanical-worker`, `reviewer`,
  `qa-verifier`; `docs/framework/KIEN-TRUC-DIEU-PHOI-3-TANG.md`), tiện ích (`lookup`, `version-check`,
  `security-reviewer`, `build-error-resolver`, `silent-failure-hunter`, `database-reviewer`), khung X-Templates
  (`executor`, `executor-deep`, `researcher`, `reviewer-alt`…).
- **`/review`** lấy file + luật DHCB từ `.opencodereview/rule.json` qua `npm run review:ocr:preview` /
  `npm run review:ocr -- delegate rule <file...>` (không gọi LLM, ADR-0012; luật `**/*` luôn cuối —
  `scripts/ocr-rules-policy.test.ts`).
- **`npm run check:docs`** đối chiếu lệnh ↔ CLAUDE.md và `name:` subagent ↔ tên file — chạy trước khi thêm/xoá.
- **Dấu nợ:** chỗ cố ý dừng ở trần đã biết ghi `DEBT: <giản lược gì> | trần: <giới hạn> | xem lại khi:
<điều kiện>`; thiếu `xem lại khi:` thì `npm run maintain` cảnh báo. `TODO` = việc dở · `DEBT:` = cố ý ·
  `PROGRESS.md` = nợ cấp dự án · ADR = quyết định kiến trúc.
- **Codemap** trước khi sửa file dùng chung: `npm run codemap -- impact <file>` · `callers <file>#<hàm>` ·
  `hotspots` · `cycles` · `orphans` (`scripts/codemap.ts`).
- **Bài Lập trình nạp lười:** app dùng `@dhcb/subject-programming/lessonsLoader` (không import `lessons`, 3 MB);
  đổi bài thì `npm run gen:lesson-index` (`lessonsLazy.test.ts` canh).
- **Trang chủ khách dựng sẵn** (`apps/dhcb/src/lib/guestPrerender.ts`): sửa GuestHome/Layout/BottomNav… thì
  `npm run gen:prerender-home` (`guestHomePrerender.test.tsx` canh).
- **URL có tiêu đề:** route có id nội dung có tiêu đề dùng `<mã>--<slug>` (vd `p1--nhap-mon-tu-duy`) qua
  `buildSlugSegment`/`idFromSlugSegment` (`packages/core-ui/slug.ts`); mã giữ nguyên, trang bỏ qua phần slug.
  Dựng qua MỘT hàm chung (mẫu `apps/dhcb/src/lib/programmingRoutes.ts`). Route chỉ có mã cũ vẫn tra đúng và
  `<Navigate replace>`. Ngoại lệ: `/tu-vung/:word`, mã mời (`/ket-ban/:code`, `/nhom-di-chung/:code`),
  `/lo-trinh-hoc/:levelId` (A1–C2), `/mon-hoc/:subjectId` (định tuyến đa host).

## §8 — Cổng trước khi COMMIT

**Hook `.claude/hooks/`** (test `scripts/claude-hooks.test.ts`, `scripts/agent-config-security.test.ts`):

- `pre-commit-gate.sh` chặn `git commit` khi `typecheck`/`lint`/`test` đỏ (không chạy `build`, CI vẫn bắt),
  đúng cây đang commit kể cả worktree (`TRAPS.md` mục 20). Bỏ qua có chủ đích: `--no-verify`.
- `block-dangerous-git.sh` chặn cứng `reset --hard`/`clean -f`/`branch -D`/`checkout .`/`push --force`/
  `merge --abort`.
- `config-protection.sh` canh CỔNG (lint/format/coverage, `scripts/*-policy.test.ts`, a11y, CI, `.husky/`, hook):
  lần đầu trong phiên từ chối (nói rõ sửa gì, vì sao rồi thử lại), sau đó hỏi quyền (`ask` không hiện ở cloud
  auto mode nên lần đầu phải deny). Bỏ qua: `ALLOW_GATE_EDIT=1`.
- `block-pipe-to-shell.sh` chặn `curl … | sh`, `sh -c "$(curl …)"` — tải file, đọc, rồi chạy. Bỏ qua:
  `ALLOW_PIPE_TO_SHELL=1`.
- `auto-format.sh` chạy Prettier sau khi sửa; `shared-file-reminder.sh` nhắc `codemap impact` khi sửa file ≥ 20
  nơi import.
- Đọc `.env`/`.env.*` (trừ `.env.example`) luôn hỏi.

**Cổng khác:**

- `npm run check:specs` (CI `audit`, chặn merge): đường dẫn ở cột "Đường dẫn file" của đặc tả đã "Approved for
  implementation" phải tồn tại (`scripts/check-spec-paths.ts`).
- `npm run check:sql` (CI job `sql-prepare`): `PREPARE` mọi SQL tĩnh trên schema thật; ngoại lệ kèm lý do ở
  `scripts/sql-prepare-allowlist.json`.
- **Công cụ khớp lockfile:** lỗi ở file không đụng, hoặc local/CI lệch nhau → `npm ci` rồi chạy lại, đừng sửa
  theo lỗi giả (`npx prettier --version` khớp `package.json`); container phiên mới chạy `npm ci` trước lần chạy cổng đầu tiên. Ba biến thể xanh giả: `TRAPS.md` mục 3.
- **Prompt/model AI** ⇒ eval và dán kết quả vào PR: `subject-english/*Prompt*.ts`, `core-ai/aiConfig.ts` →
  `npm run eval:tutor` (recall/precision không tụt so `docs/research/eval-tutor-baseline.md`) ·
  `subject-programming/feedbackPrompt.ts` → `eval:code-feedback` (ca lộ lời giải/không tiếng Việt/gợi ý không
  có câu hỏi thoát 1) · `core-personal/actionCanvasPrompt.ts`/`goalDecomposition.ts` → `eval:action-canvas`.
- **Golden snapshot** `apps/dhcb/src/prompts/golden.test.ts` (không gọi AI) bắt prompt bị sửa không chủ đích;
  sửa có chủ đích → xem diff rồi `npx vitest run <file> -u`, commit `.snap`. Không thay `eval:tutor`. Đổi khoá
  JSON chấm ⇒ sửa `packages/core-ai/gradingSchemas.ts` cùng lúc (`gradingSchemas.contract.test.ts`).
- **Câu chữ nội dung học:** `npm run audit:prose` (`-- --ci` ở CI `audit`) chỉ bắt lỗi máy thấy; dễ hiểu/đúng
  sư phạm vẫn đọc tay (5 tiêu chuẩn, changelog 0406).
- **Sửa từ điển** (`apps/dhcb/public/data/dictionary/chunk-*.json`): chạy
  `npx tsx scripts/archive/sync-vocab-from-dictionary.ts`, rồi `gen-curriculum-json.ts` (kèm
  `curriculum-index.json`; sửa tay `curriculum.json` thì `npm run gen:curriculum-index`) + `gen-learn-json.ts`.
  Chỉ sửa CHỮ thì KHÔNG chạy `gen-a1b2-extra-vocab.ts`/`gen-cefr-c1c2-vocab.ts` (phá câu mẫu viết tay theo id
  vòng). **Đổi bậc hoặc thêm/xoá từ**: sinh lại vòng theo 5 bước ở
  `docs/audit/2026-09-15-sinh-lai-vong-theo-thang-bac.md` §2, rồi
  `npx tsx scripts/archive/reassign-circle-sentences.ts` và viết tay phần còn thiếu. Nhãn không có nguồn
  CEFR-J/Octanove phải tôn trọng `UNSOURCED_LEVEL_FLOORS` (`packages/subject-english/dictionaryLevels.test.ts`;
  `scripts/archive/relevel-unsourced-easy-words.ts`).

## §11 — Quy ước Git

Luật ở `CLAUDE.md` mục 11: **KHÔNG bật auto-merge**. CI xanh thì chạy
`python3 .xtemplates/scripts/xt.py merge-check --pr <số>` (`merge` → squash kèm `expectedHeadSha`; `wait` → chờ;
`human` → dừng, người merge).

## §11.1 — Quy ước CI

CI chậm là tốn của cả dự án. Luật cho mọi thay đổi `.github/workflows/ci.yml`:

1. **Song song:** mỗi cổng một job (`static` · `unit` · `build` · `audit`); bước mới gắn vào job con hợp lý,
   bước nặng độc lập thì job riêng.
2. **Tên `quality` và `e2e` BẤT BIẾN** (required check, cùng `metadata`): chỉ là job tổng hợp `needs:` job con.
   Đổi id = merge kẹt im lặng; job mới phải nối vào `needs`.
3. **E2E chia mảnh** `--shard=N/M`, `fail-fast: false`; chia theo số test nên chọn số mảnh theo đo thật.
4. **Artifact chỉ khi đỏ** (`if: failure()`; báo cáo mảnh xanh tốn ~29 giây).
5. Job tổng hợp gom qua `toJSON(needs)` (liệt kê tay từng bỏ sót job); mọi job có `timeout-minutes` ≈ 3–4× số đo
   (đo lại mới nới); `permissions: contents: read` mặc định, job cần ghi khai riêng.

**Đo, đừng đoán:** đọc thời gian từng job (`started_at`/`completed_at`) và `##[group]Run` trong log. Canh bằng
`scripts/ci-workflow-policy.test.ts` — đỏ thì sửa CI, đừng sửa test.

## §13 — Trạng thái hiện tại

Trạng thái chỉ ghi ở `PROGRESS.md`. Bối cảnh: app chạy thật tại `donghanhcungban.org` · môn Anh A1→C2 hai chiều ·
môn Lập trình P1–P6 + 14 hướng + khoá ngắn + lộ trình mục tiêu · Ghi chú (`/ghi-chu`) · miễn phí + đóng góp
(SePay) · Postgres + Redis + R2, backup đã kiểm chứng · cổng CI: build/type/lint/format/coverage/E2E a11y
AA+AAA.
