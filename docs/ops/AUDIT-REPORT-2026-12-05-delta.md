# AUDIT-REPORT — DHCB · 2026-12-05 (delta `a250e26..d56775c`)

> Commit ghi sổ: `d56775c88e6ae9dad3dd1fa6077c1e36545c568e` (trên `main`; cây trùng `ecf9132`, commit đã quét — kiểm bằng `git diff d56775c ecf9132 --stat` rỗng) · Phạm vi: delta của #1507, #1524, #1525 và khung X-Templates 3.34.0 (94 file ngoài tài liệu đổi sau SHA quét cũ) · Người quét: phiên chính + 3 reviewer chỉ-đọc (nhóm A hạ tầng/CI/bảo mật, B mã MCP/WebMCP/test, C tài liệu/harness) · Xác minh đối kháng: phiên chính tái hiện lại độc lập từng 🟠 bằng probe riêng hoặc đọc mã trích dẫn.
> `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md` → exit 0 (chế độ thường; `--strict` còn lỗi vì 🟠 mở).

## 1. Tóm tắt

| Mức | Mở                                                    | Đã sửa                  | Chấp nhận | Bác bỏ |
| --- | ----------------------------------------------------- | ----------------------- | --------- | ------ |
| 🔴  | 0                                                     | 4 (cũ, giữ nguyên)      | 0         | 0      |
| 🟠  | 8 (6 mới + AUD-SEC-005, AUD-HAR-003 cũ chờ chủ dự án) | 14 (cũ)                 | 0         | 0      |
| 🟢  | 29 (19 mới + 10 cũ)                                   | 1 (AUD-CODE-003, #1507) | 0         | 0      |

Kết luận: **không có 🔴 mới**; 6 🟠 mới đều là lỗi nhỏ-vừa, không lộ dữ liệu và không mất dữ liệu, nhưng vẫn **chặn `release-check`** (cùng AUD-SEC-005, AUD-HAR-003, thiếu `BLUEPRINT.md`). Hai lỗi chạy thật (AUD-CODE-004, AUD-SEC-008) tái hiện được bằng probe.

## 2. Phạm vi và tín hiệu

Output rút gọn của `xt.py audit plan --status docs/ops/AUDIT-STATUS.md`: 13 nhóm; `review_debt` báo 94 file ngoài tài liệu đổi sau SHA quét cũ. Nhóm 1–9, 11–13 quét lại theo delta; nhóm 10 (DATA) không đổi vì delta không chạm dữ liệu/migration, giữ SHA cũ.

Công cụ thiếu (→ `chưa biết`, không suy diễn): `zizmor` (bị cổng quyền từ chối khi cài), `gitleaks`, `semgrep`, `osv-scanner`, `lychee`, `k6`, `lighthouse`, `axe` chưa cài. Không DAST production, không kiểm cài đặt live của GitHub (branch protection, Environment).

## 3. Lệnh đã chạy

| Nhóm | Lệnh                                      | Exit | Kết quả chính                                                     |
| ---- | ----------------------------------------- | ---- | ----------------------------------------------------------------- |
| HAR  | `xt.py doctor`                            | 0    | 0 lỗi, 2 cảnh báo                                                 |
| HAR  | `xt.py audit check --strict`              | 1    | 2 🟠 mở cũ (AUD-SEC-005, AUD-HAR-003)                             |
| DEP  | `npm audit` (đầy đủ và `--omit=dev`)      | 0    | 0 lỗ hổng sau #1525                                               |
| CI   | `actionlint`                              | 0    | 1 lưu ý SC2034 vô hại (`i`, ci.yml:111)                           |
| CI   | `shellcheck scripts/deploy.sh`            | 1    | SC2034 `PM2_PROCESS` (deploy.sh:23, từ 2026-10-28) → AUD-CODE-009 |
| TEST | vitest 84 test mới + 298 test liên quan   | 0    | xanh                                                              |
| CODE | probe `repro2.ts` (MCP, JSON hỏng)        | 0    | 400 `{error}` thay vì -32700 → AUD-CODE-004                       |
| SEC  | probe `probe4.ts` (JSON lồng sâu)         | 0    | 500 + `RangeError` tại routes.ts:200 → AUD-SEC-008                |
| CI   | log Deploy to VPS 2026-12-05 19:14–19:18Z | —    | success, Health OK, đi qua cổng Node>=24                          |
| HAR  | `xt.py release-check --json`              | 1    | NO-GO: `blueprint`, `audit`, `review_debt` FAIL                   |

## 4. Phát hiện chi tiết

### AUD-CODE-004 🟠 JSON hỏng gửi tới /api/mcp trả 400 `{error}`, không phải JSON-RPC -32700

- **Bằng chứng:** đo được — `apps/server/src/routes.ts:260` (`express.json` chạy trước handler), `:423` (bộ bắt lỗi body); `apps/server/src/api/platform/mcp.ts:42-47` định xử lý -32700 nhưng không bao giờ chạm tới; `agentDiscovery.test.ts:303-307` dùng `text/plain` nên né `express.json`.
- **Tái hiện:** 1. POST `/api/mcp` với `Content-Type: application/json`, thân `{` → 2. phản hồi 400 `{"error":"Nội dung yêu cầu không hợp lệ"}` (không có `jsonrpc`, không có mã -32700).
- **Xác minh đối kháng:** phiên chính chạy lại probe độc lập, cùng kết quả (cũng với thân chuỗi hợp lệ nhưng sai kiểu).
- **Đề xuất sửa:** bắt lỗi body riêng cho `/api/mcp` trả JSON-RPC -32700, thêm test dùng `application/json`; hoặc sửa changelog 0709/spec cho đúng hành vi · **Gate:** `vitest run apps/server/src/agentDiscovery.test.ts`.

### AUD-SEC-008 🟠 JSON lồng sâu làm `JSON.stringify` tràn stack trong `wrapEdge`

- **Bằng chứng:** đo được — `routes.ts:200`; thân lồng ~5000 cấp (54 KB và 64 KB) → 500 + `RangeError: Maximum call stack size exceeded` tại `JSON.stringify`, trước bộ giới hạn tốc độ.
- **Tái hiện:** 1. POST thân `[[[[…]]]]` ~5000 cấp tới một route bọc `wrapEdge` → 2. 500 `Internal server error` và log lỗi handler (đường lên Sentry).
- **Xác minh đối kháng:** phiên chính chạy lại probe, tái hiện ở hai kích thước. Có từ trước #1524; `/api/mcp` công khai làm bề mặt rộng hơn. Không sập tiến trình.
- **Đề xuất sửa:** bắt `RangeError` trong `wrapEdge` → 400, hoặc giới hạn độ sâu khi parse · **Gate:** test thân lồng 10000 cấp → 4xx.

### AUD-TEST-003 🟠 Test xanh giả và khoảng trống test quanh WebMCP/MCP

- **Bằng chứng:** đo được (đọc mã test) — `webMcp.test.tsx:179-189` ca `không có WebMCP` chỉ assert `getModelContext()` là `null`; `agentDiscovery.test.ts:47-62` dựng app riêng, không đi qua `server.ts` thật; nhánh 429/OPTIONS/413/cache không có ca. Mức tác động là suy luận (chưa chạy đột biến).
- **Xác minh đối kháng:** đọc lại đúng các dòng trích dẫn, khớp.
- **Đề xuất sửa:** thêm assert dương tính (không ném lỗi, không đăng ký), test thứ tự middleware trên app thật, ca 429/OPTIONS/413/cache · **Gate:** đảo thứ tự middleware ⇒ test đỏ.

### AUD-DOC-002 🟠 `PROGRESS.md` 8409 B vượt trần 8192 B

- **Bằng chứng:** đo được — `wc -c`; `main` trước #1524 là 8190 B; dòng #1524 đẩy vượt; `xt.py progress-check` yêu cầu ≤ 8 KB và đúng 4 mục, khuôn mục của file lệch khung.
- **Xác minh đối kháng:** đo lại kích thước.
- **Đề xuất sửa:** rút các dòng cũ ở mục Tiếp theo · **Gate:** `xt.py progress-check` exit 0.

### AUD-DOC-003 🟠 CLAUDE.md mâu thuẫn `merge_autonomy: L1`

- **Bằng chứng:** đo được — CLAUDE.md §3 và §11 bước 3; `xt.yaml:20`; `xt.py` ~6506-6516 (`autonomy < 2` ⇒ `human`); merge-check của #1524 và #1525 đều HUMAN.
- **Xác minh đối kháng:** đọc lại mã `xt.py` và `xt.yaml`.
- **Đề xuất sửa:** chủ dự án quyết L1 (sửa CLAUDE.md) hay L3 (đổi `xt.yaml`) — việc của chủ dự án.

### AUD-HAR-005 🟠 Yêu cầu CPython 3.15.x không có trong tài liệu DHCB

- **Bằng chứng:** đo được — grep `3.15` và `CPython` trong AGENTS.md, CLAUDE.md, README.md, docs/system-requirements.md, scripts/codex-cloud-setup.sh → 0 kết quả; guard đóng-khi-lỗi nên thiếu Python 3.15 là mọi Bash bị chặn (đã gặp trong phiên này).
- **Xác minh đối kháng:** grep chạy lại, vẫn 0 kết quả.
- **Đề xuất sửa:** ghi yêu cầu vào AGENTS.md/system-requirements; để `codex-cloud-setup.sh` kiểm hoặc cài · **Gate:** `doctor` hoặc script setup báo rõ khi thiếu.

## 5. Kế hoạch sửa theo đợt (tự duyệt — theo CLAUDE.md §12)

| Đợt | Phát hiện                                              | PR dự kiến                                                        | Gate của đợt                                        |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------- |
| 1   | AUD-DOC-002, AUD-CODE-004, AUD-CODE-006, AUD-HAR-005   | `fix(server): MCP trả -32700, dựng URL từ điển; rút gọn PROGRESS` | `vitest` MCP/WebMCP, `xt.py progress-check`         |
| 2   | AUD-SEC-008, AUD-TEST-003, AUD-CODE-005, AUD-CODE-007  | `fix(server): chịu JSON lồng sâu, bổ sung test MCP/WebMCP`        | test mới đỏ-trước rồi xanh; `npm run test:coverage` |
| 3   | AUD-DOC-004, AUD-DOC-005, AUD-DOC-006, AUD-CFG-002/003 | `docs: đồng bộ phiên bản Node/TS và link gãy`                     | `npm run check:specs`, grep phiên bản               |
| 4   | AUD-DOC-003, AUD-CI-003, AUD-HAR-007, AUD-DEP-001      | (chủ dự án quyết — loop defer)                                    | do chủ dự án                                        |

## 6. Nợ 🟢 giữ lại

| ID                       | Chủ         | Hạn        | Lý do chưa sửa                     |
| ------------------------ | ----------- | ---------- | ---------------------------------- |
| AUD-CFG-002, AUD-CFG-003 | phiên chính | 2026-12-19 | gom vào đợt tài liệu               |
| AUD-DEP-001              | chủ dự án   | 2026-12-31 | tái sinh lockfile cần quyết        |
| AUD-CI-003, AUD-CI-004   | chủ dự án   | 2026-12-31 | GitHub Environment là cài đặt live |
| AUD-CODE-005..009        | phiên chính | 2026-12-19 | tác động nhỏ, gom đợt 2            |
| AUD-SEC-009, AUD-SEC-010 | phiên chính | 2026-12-31 | trong ngưỡng chấp nhận hiện nay    |
| AUD-XFEAT-007            | phiên chính | 2026-12-19 | lệch mô tả nhỏ                     |
| AUD-DOC-004..006         | phiên chính | 2026-12-19 | sửa chữ                            |
| AUD-HAR-006..008         | chủ dự án   | 2026-12-31 | cần quyền sửa cấu hình harness     |
