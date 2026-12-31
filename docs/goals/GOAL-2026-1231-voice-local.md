# Goal: Hội thoại cục bộ TinyASR + DongLao, WASM tùy chọn

| Thuộc tính        | Giá trị                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Goal ID           | GOAL-2026-1231-voice-local                                                                               |
| Owner             | Chủ dự án DHCB                                                                                           |
| Trạng thái        | WAITING (đề xuất, chưa duyệt scope triển khai)                                                           |
| Bắt đầu           | 2026-12-31                                                                                               |
| Target review     | Chờ chủ dự án                                                                                            |
| Quyền được cấp    | Research / branch / PR tài liệu; không merge, deploy, cấp quyền dữ liệu hoặc chi phí mới                 |
| Budget/guardrails | Không gọi API mất phí; test offline và mock; client-first, cờ mới tắt, fallback giới hạn và theo consent |

## 1. Outcome và Definition of Goal Complete

- Outcome: Hội thoại Việt–Anh tự nhiên, có thể chọn STT/TTS WASM trên thiết bị đủ khả năng; native server dự phòng và văn bản khi không đạt. Học liệu audio/3D giữ chất lượng và quyền hiện hành.
- Người dùng: người học DHCB và người dùng Bạn Đồng Hành; chỉ mở pilot tự nguyện và nhóm thiết bị qua gate.
- Metric baseline → target: chưa có đo TinyASR/DongLao live trên máy thật; các mục tiêu chất lượng, p95, ngắt lời và 1.000 cuộc gọi đồng thời là ngưỡng đề xuất theo [spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) mục 10–11, không phải kết quả.
- Cửa sổ đo: 30 lượt/thiết bị và cuộc gọi 20–30 phút; test tải từng nấc, báo warm/cold và dữ liệu pilot riêng.
- Guardrails: 0 upload/lưu trái quyền, 0 paid fallback, 0 nhân lượt, không cache chéo người dùng; không thay đổi quyền/billing, không tự chấm phát âm bằng ASR, không phát đoạn AI chưa qua safety.
- Completion approver: chủ dự án, sau khi bằng chứng khớp main và đúng bản ứng viên phát hành.

## 2. Scope và non-goals

- Tận dụng [GOAL-2026-1230](GOAL-2026-1230.md) làm nguồn trạng thái riêng cho dictation (S0–S13); không sao chép trạng thái S1–S13, P1/P2 chỉ là phụ thuộc kiểm chứng.
- Phạm vi đề xuất bổ sung: DongLao native, WASM optional nếu thực nghiệm đạt, live call, playback, khẩu hình 3D, CEFR/audio cache, telemetry, tải và rollout. Chi tiết tại spec liên kết.
- Không tự bỏ freeze, không đổi định hướng Gemini trong PROJECT.md, không triển khai tính năng chỉ vì kế hoạch hợp nhất. Không mở lại lịch seed, không dùng production, không tạo máy hay mua GPU, không thay cơ chế đăng nhập/quota/payment.

## 3. Milestones và slices

Mỗi mốc có thể gồm nhiều PR nhỏ; thực hiện tuần tự ở contracts/cache/quyền dùng chung. P1/P2 do goal TinyASR gốc theo dõi; P7 chỉ bắt đầu khi các phụ thuộc cần thiết có bằng chứng được duyệt.

| ID  | Outcome/AC                                                   | Dependency            | Spec                                                       | Issue   | PR          | State   | Evidence                                          |
| --- | ------------------------------------------------------------ | --------------------- | ---------------------------------------------------------- | ------- | ----------- | ------- | ------------------------------------------------- |
| P0  | Duyệt spec, consent, freeze và quan hệ với định hướng Gemini | Chủ dự án             | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | PR tài liệu | SPEC    | PR tài liệu hiện tại; chưa duyệt triển khai       |
| P1  | Bộ chấm, WASM TinyASR                                        | GOAL-2026-1230 S1–S2  | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Theo goal gốc, không tạo lại                      |
| P2  | Dictation toàn phạm vi đã duyệt                              | GOAL-2026-1230 S3–S13 | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | AC1–15 và bằng chứng từng vị trí; không làm lại   |
| P3  | DongLao native F16/Q8/teacher lab                            | P0                    | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Audio thật, license, chất lượng, RTF, RSS         |
| P4  | Native audio service cách ly                                 | P3                    | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Auth/queue, test 2 vCPU/8 GB, zero paid           |
| P5  | DongLao WASM proof                                           | P3                    | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | G2P/PCM, so native; máy thật                      |
| P6  | Model manifest, PWA cache, lựa chọn máy                      | P1, P5                | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Integrity, cold/warm, tắt cờ, không auto-download |
| P7  | TinyASR adapter liveCall                                     | P1, P2, P6            | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Consent, owner, VAD, no upload sai                |
| P8  | DongLao phát lời AI đã duyệt                                 | P4, P6, P7            | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Safe final, không đổi voice ngầm                  |
| P9  | Streaming playback, barge-in, 3D                             | P8                    | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Clock, stop ≤250 ms, không đọc chunk chưa duyệt   |
| P10 | Học tập, audio seed dry-run                                  | P3, P8                | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Giọng en/vi, ACL, version, không bật lịch         |
| P11 | Fallback giới hạn, kiểm tải và metrics                       | P4, P9                | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | 1.000 mock sessions, outage/backpressure          |
| P12 | Pilot theo nhóm thiết bị                                     | P2, P5–P11, owner     | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | 5→50→100→250→1.000 theo bằng chứng                |
| P13 | Release candidate và rollback                                | P12, owner            | [Spec](../specs/2026-12-31-voice-local-tinyasr-donglao.md) | Chưa mở | —           | BACKLOG | Đúng SHA, CI, audit, nghiệm thu chủ dự án         |

## 4. Risk register

| Risk                                 | Trigger/guardrail                            | Mitigation/rollback                                         | Owner              | State |
| ------------------------------------ | -------------------------------------------- | ----------------------------------------------------------- | ------------------ | ----- |
| Phạm vi hoặc hướng Gemini chưa duyệt | PROGRESS đóng băng                           | Chỉ tài liệu; review riêng trước implementation             | Chủ dự án          | OPEN  |
| DongLao WASM không tương thích/chậm  | Không đọc thật, RTF hoặc bộ nhớ không đạt    | Giữ cờ tắt; native hoặc text; không nới CSP                 | Kỹ thuật           | OPEN  |
| Audio/giọng không đạt chuẩn học tập  | Sai dấu, nghĩa, số hoặc phát âm              | Nghe mù, phân nhóm; giữ giọng cũ                            | Kỹ thuật/sư phạm   | OPEN  |
| Rò dữ liệu/hủy/counter race          | Upload trái quyền, stale output, cache chéo  | Hard gate, negative controls, abort & fencing               | Kỹ thuật/bảo mật   | OPEN  |
| Cold assets và fallback quá tải      | Cache evicted, queue tăng, máy local offline | Tải chủ động, admission, text fallback                      | Vận hành           | OPEN  |
| LLM/gateway không đủ 1.000           | Quota, p95 hoặc hàng chờ không đạt           | Tách tải, limit, pilot tăng nấc; không tăng chi phí tự động | Vận hành/chủ dự án | OPEN  |

## 5. Current truth

- Commit main đã reconcile: `1faf1855bbfd503ca9533e7d740c46a929171a93` (#1679). Goal TinyASR hiện ở S1, S0 hợp nhất #1673. Chỉ số #1679 là STT mock cục bộ, không xác nhận 1.000 cuộc gọi.
- Goal gap: chưa có PoC DongLao WASM, chất lượng native/WASM, thiết bị thật, throughput hoặc nghiệm thu production.
- Blocker: cần chủ dự án review kiến trúc, phạm vi đóng băng, quyền và mục tiêu đo; xác nhận thông tin CPU/GPU/worker thật khi đến P3–P4.
- Next best slice: P0 review và quyết định đặc tả. Công việc TinyASR đã duyệt tiếp tục theo goal gốc nếu được giao; không bắt đầu mã nguồn mới theo tài liệu này.
- Quyền thêm: phê duyệt spec, pilot, tài nguyên và quyền triển khai riêng; không suy diễn từ việc mở PR.

## 6. Iteration log

### Iteration 1 — 2026-12-31

- State: SPEC / WAITING.
- Slice: P0, bổ sung đề xuất kiến trúc, cổng nghiệm thu và lộ trình.
- Goal gap: mô tả bằng chứng cần có; không tuyên bố giảm gap runtime.
- Research/spec/issue/PR: [spec đề xuất](../specs/2026-12-31-voice-local-tinyasr-donglao.md), [TinyASR trước đó](GOAL-2026-1230.md); PR tài liệu hiện hành.
- Thay đổi: chỉ Markdown, không mã nguồn, cờ, config, dependency, CI hay migration.
- Validation: kiểm Markdown trong PR; chưa chạy model, nghiệm thu tải hoặc triển khai.
- Metric/guardrail: ngưỡng đề xuất, giữ nguyên hiện trạng.
- Quyết định: client-first là đề xuất; WASM opt-in, fallback giới hạn.
- Blocker: chờ duyệt P0, giữ freeze.
- Next best slice: review P0; nếu được duyệt thì chia PR P3–P5, P1/P2 theo goal hiện hữu.
- Quyền cần thêm: code/merge/deploy, tài nguyên và dữ liệu thực tùy từng scope.

## 7. Final audit

- [ ] Mọi Goal AC có bằng chứng trên main.
- [ ] Metrics đạt, guardrails không suy giảm.
- [ ] Không còn milestone bắt buộc/blocker cao/migration dang dở.
- [ ] Regression/security/privacy/a11y/operational gates xanh.
- [ ] Production verification hoàn tất nếu thuộc scope.
- [ ] Docs/runbook/telemetry/rollback cập nhật.
- [ ] Residual risks và out-of-scope được ghi rõ.
- [ ] Owner xác nhận completion.

**Kết luận:** NOT COMPLETE
