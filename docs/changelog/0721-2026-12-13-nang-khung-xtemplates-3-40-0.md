# 0721 — 2026-12-13 — Nâng khung X-Templates 3.34.0 → 3.40.0

## Yêu cầu

Chủ dự án: "cài khung mới nhất của xtemplates", theo bản mới nhất (v3.40.0, commit `b2184c9`). `xt.py upgrade check` mặc định chọn
v3.39.0 vì chính sách wave `after-canary` (ngâm 3 ngày); v3.40.0 được cài theo yêu cầu "theo bản mới nhất", không đổi `xt.yaml`.

## Đã làm

- Cài v3.40.0 bằng đúng đường của `xt.py upgrade open-pr` nhưng chạy cục bộ, không push: xác minh attestation và promotion của
  tag trước khi chạy `install.py` từ bản lưu trữ đã xác minh (`.xtemplates/manifest.json`: `verified: true`).
- Gộp tay 18 file mà `install.py` để lại dạng `*.xtemplates-new` (giữ tùy biến của DHCB, nhận thay đổi của khung):
  - Gộp 3 chiều sạch: `executor.md`, `executor-deep.md`, `_lib.sh` (giữ mọi hàm của dự án, thêm hàm mới của khung),
    skill `autopilot`, `complete`, `handover`, `optimize`, `ui-verify`, `upgrade`.
  - Giải xung đột: `session-start.sh` (bản mới của khung + dòng đọc hết stdin của DHCB), skill `audit` (dòng cụm mới của khung, giữ
    `Explore` cho tài liệu), skill `factory` (giữ nhánh "Tiếp tục DHCB" và giai đoạn 1 dùng npm/Vite).
  - Giữ nguyên bản dự án, bỏ bản mẫu của khung: `reviewer.md` (Sonnet), `ci.yml` (job `quality`/`e2e`, chính sách trong
    `scripts/ci-workflow-policy.test.ts`), `pull_request_template.md` (6 mục bắt buộc), `AGENTS.md`, `CLAUDE.md`.
  - `xt.yaml`: giữ bản dự án (`merge_autonomy: L3`, `delivery_phase: harden`, …); chỉ thêm `merge_actor: session` (xem Quyết định).
- Đồng bộ lại `.agents/skills/*` từ `.claude/skills/*` (test gương yêu cầu trùng từng byte); chạy Prettier cho file khung mới.

## Quyết định

- **Không nhận bản mẫu `ci.yml` mới** (thêm job `coverage` riêng, đổi `concurrency`). `ci.yml` của DHCB là cổng bắt buộc (`quality`, `e2e`)
  và có test canh; đổi nó cần PR riêng, có review. _Việc sau:_ cân nhắc job `coverage` riêng khi cần tách thời gian CI.
- **Đặt `merge_actor: session`** (khoá mới của khung 3.40, mặc định `steward`). Giữ đúng luật hiện hành của DHCB: phiên tự merge sau
  `merge-check` (CLAUDE.md mục 11, L3). _Lùi:_ xoá dòng để về mặc định của khung.
- **Không đổi cấu trúc `PROGRESS.md`** (cảnh báo `doctor` về thứ tự mục `##`): thay đổi quy ước của sổ là việc của chủ dự án.

## Ghi chú

- Bộ cài 3.40 còn đặt thêm 6 workflow (`merge-gate`, `pr-steward`, `pr-title`, `release-tag`, `xt-field`, `xt-upgrade`) và `.github/rulesets/*.json`. **Không đưa vào PR này:** có quyền ghi (steward merge PR) và trùng việc với `merge-check` + `pr-policy.yml` hiện có. _Việc sau:_ nếu muốn dùng, thêm bằng PR riêng có review.
- `permissions.ask` vẫn còn `Bash(gh pr merge:*)` (cảnh báo `doctor`): giữ nguyên, người dự án tự quyết bỏ dòng này.

## Bằng chứng

- `xt.py doctor --offline`: 0 lỗi, 4 cảnh báo (không còn file `*.xtemplates-new`).
- Cổng đầy đủ trên cây đã gộp: `format:check`, `typecheck`, `lint`, `build` đều thoát 0; `test:coverage` 22 933 xanh / 36 bỏ qua, 1 đỏ
  (`agent-config-security.test.ts`: 3 hook mới của khung chưa được git theo dõi) — sau khi `git add` 3 hook đó, file test này 42/42 xanh.
- `scripts/claude-hooks.test.ts`, `scripts/ci-workflow-policy.test.ts`, `scripts/skills-mirror.test.ts`: 322/322 xanh.
- `xt.py ci-check` báo 3 workflow cũ thiếu `timeout-minutes` (`deploy`, `pr-policy`, `release`): cùng kết quả với khung 3.34.0, không phải do đợt này.
