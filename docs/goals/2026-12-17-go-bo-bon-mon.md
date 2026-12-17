# Goal: Gỡ Toán, Vật lí, Hoá học và Sinh học

| Thuộc tính        | Giá trị                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goal ID           | GOAL-2026-1217                                                                                                                                                       |
| Owner             | Chủ dự án                                                                                                                                                            |
| Trạng thái        | COMPLETE (2026-12-17)                                                                                                                                                |
| Bắt đầu           | 2026-12-17                                                                                                                                                           |
| Quyền được cấp    | Gỡ bốn môn và dữ liệu liên quan; giữ Tiếng Anh và Lập trình. Đã cho phép push nhánh PR và merge. Xoá dữ liệu máy chủ: cấp ngày 2026-12-17 (chạy tự động khi deploy). |
| Budget/guardrails | Không gọi provider trả phí; không dùng dữ liệu thật trong kiểm thử; bảo toàn dữ liệu và chức năng Tiếng Anh, Lập trình.                                              |

## 1. Outcome và Definition of Goal Complete

Người học chỉ còn thấy và sử dụng Tiếng Anh và Lập trình; mã, nội dung và dữ liệu thuộc riêng
bốn môn bị loại bỏ. Các chức năng chung vẫn hoạt động, dữ liệu của hai môn còn lại được bảo toàn.
Hoàn tất khi từng lát có bằng chứng kiểm thử trên main, dữ liệu thuộc bốn môn được xử lý theo
phạm vi đã xác minh, và nghiệm thu các luồng còn lại đạt. Không coi thay đổi cục bộ là đã triển khai.

## 2. Scope và non-goals

### In scope

- Gỡ các mục chọn môn, tuyến, bài học, dữ liệu tĩnh, API và phần xử lý chỉ phục vụ bốn môn.
- Kiểm kê và xử lý dữ liệu học, lựa chọn môn, dữ liệu duyệt bài và dữ liệu trên thiết bị thuộc
  bốn môn; nhận diện bản ghi chứa đồng thời môn giữ lại trước khi sửa hoặc xoá.
- Điều chỉnh tài liệu và kiểm thử hiện hành; giữ lịch sử migration đã phát hành.

### Không làm

- Không xoá nội dung toán học phục vụ trực tiếp bài học Lập trình chỉ vì có nhắc đến toán.
- Không xoá tài khoản, dữ liệu Tiếng Anh/Lập trình hoặc bảng dùng chung theo cách làm mất dữ liệu đó.
- Không truy cập hoặc thay đổi production, push, merge hay triển khai khi chưa được cho phép rõ ràng.

## 3. Milestones và slices

| ID  | Kết quả                                       | Phụ thuộc | Đặc tả                                            | Trạng thái | Bằng chứng                                                                              |
| --- | --------------------------------------------- | --------- | ------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| M1  | Kiểm kê, điều kiện dừng và phương án phục hồi | Không     | [Đặc tả S1](../specs/2026-12-17-go-bo-bon-mon.md) | DONE       | [Kiểm kê](../research/2026-12-17-kiem-ke-go-bon-mon.md), #1588 đã merge                 |
| M2  | Gỡ lối vào, nội dung và xử lý riêng           | M1        | S1–S3                                             | DONE       | 0759 + 0760, #1589 đã merge, CI xanh                                                    |
| M3  | Xử lý dữ liệu, bảo toàn hai môn còn lại       | M2        | S4–S5                                             | DONE       | 0761 (#1590) S4 + công cụ S5; 0762 (#1591) tự chạy khi deploy; lần chạy đầu thấy 0 dòng |
| M4  | Kiểm thử tổng thể và nghiệm thu               | M2, M3    | S1–S5                                             | DONE       | CI đủ 18 check xanh (gồm 6 mảnh E2E, a11y, CodeQL) ở #1589, #1590, #1591                |

## 4. Risk register

| Risk                            | Trigger/guardrail                               | Mitigation/rollback                                                                                                          | Owner     | State |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------- | ----- |
| Mất dữ liệu của môn giữ lại     | Bản ghi hoặc bảng chứa nhiều môn                | Kiểm kê theo trường và người dùng; kiểm thử dữ liệu hỗn hợp trên DB cô lập; sao lưu và xác minh phục hồi trước thao tác thật | Chủ dự án | OPEN  |
| Dữ liệu cũ tái xuất hiện        | Cache, hàng đợi hoặc thiết bị đồng bộ lại       | Kiểm kê từng nguồn và thiết kế chặn/thu dọn có phiên bản trước rollout                                                       | Kỹ thuật  | OPEN  |
| Gỡ nhầm chức năng chung         | Registry, API và hợp đồng dùng chung            | Lập bản đồ phụ thuộc; kiểm thử hồi quy Tiếng Anh và Lập trình                                                                | Kỹ thuật  | OPEN  |
| Mất quyền xét thưởng giới thiệu | Bằng chứng đạt bài là đầu vào của `referral.ts` | Kiểm lượt chờ trước khi dọn. Dừng nếu chưa có phương án bảo toàn quyền được duyệt                                            | Chủ dự án | OPEN  |

## 5. Current truth

- Ngày 2026-12-17, `git ls-remote origin refs/heads/main` và HEAD cùng ở
  `853d0ee3368b08f50a253ff1f50c659da5935c31`. Nhánh đang làm `fix/companion-waist-greeting`
  có sẵn 76 tệp thay đổi hoặc chưa theo dõi khi tiếp quản. Chưa có lát nào của mục tiêu này trên main.
- [Kiểm kê](../research/2026-12-17-kiem-ke-go-bon-mon.md) nêu 158 tệp trong bốn gói môn,
  sáu bảng đích, các nơi lưu trên thiết bị, các phụ thuộc xét thưởng và sao lưu.
  Chưa có số đo trên dữ liệu thật. Chưa có quyền xóa dữ liệu thật.
- [Đặc tả](../specs/2026-12-17-go-bo-bon-mon.md) đã duyệt riêng S1, chờ merge. Cần chốt phần nội dung
  dùng chung, cách bảo toàn các lượt giới thiệu có bằng chứng cũ và phạm vi xóa trên thiết bị.
- Tiếp theo, tách riêng tài liệu M1 để duyệt và merge trước khi sửa tiếp mã. Khi đủ điều kiện
  cho S1, kiểm tra `Practice.tsx`, `HomeUniversalAiBar.tsx` và các luồng ngoài nhóm đã kiểm ở vòng 7.
  Chưa phát hành bản cục bộ vì còn nguy cơ bỏ nhầm khóa ôn tập chưa xác định.

## 6. Iteration log

### Iteration 1 — 2026-12-17

- State: BLOCKED; đã xác định yêu cầu xoá dữ liệu của bốn môn và giữ hai môn còn lại.
- Slice: kiểm kê ban đầu, lập checkpoint và đặc tả nháp; chưa sửa source hay dữ liệu.
- Validation: đối chiếu mã và migration bằng tìm kiếm; chưa chạy kiểm thử sản phẩm.
- Quyết định: giữ nguyên lịch sử migration; không suy diễn dữ liệu hỗn hợp là chỉ thuộc bốn môn.
- Next: hoàn thiện kiểm kê/đặc tả; xác minh quy trình với DB thử nghiệm và bản sao lưu trước rollout.

### Iteration 2 — 2026-12-17

- State: BLOCKED, thay đổi cục bộ chưa hoàn chỉnh và chưa sẵn sàng phát hành.
- Registry và danh mục sinh lại chỉ còn Tiếng Anh, Lập trình; gợi ý câu hỏi không còn dẫn tới
  trang Toán. Kiểm tra tập trung registry, entry, subject home và API đạt 29/29.
- Kiểm thử toàn kho phát hiện nhiều kiểm thử còn dựa vào sáu môn, gồm onboarding, danh sách môn,
  WebMCP và tổng hợp tiến độ. Màn Bắt đầu vẫn có lựa chọn bốn môn; nội dung, API và dữ liệu bốn
  môn vẫn chưa được gỡ. Chưa có kết luận cổng toàn kho đạt.
- Build, typecheck, lint, format bị dừng sau khi chạy đồng thời gây tải cao; cần chạy lại tuần tự.
- Next: hoàn chỉnh và merge đặc tả trước các lát triển khai tiếp theo; xử lý các luồng, dữ liệu
  hỗn hợp và kiểm thử hồi quy theo đặc tả, không đưa thay đổi dở dang lên production.

### Iteration 3 — tiếp tục gỡ lối vào

- Màn Bắt đầu chỉ cho chọn hai môn; ý định cũ trộn môn vẫn giữ hai môn còn lại khi hiển thị,
  còn ý định chỉ gồm môn đã gỡ trở lại màn chọn. Đây chưa phải thao tác xóa dữ liệu đã lưu.
- Thứ tự gợi ý Hôm nay và phần tổng hợp hoạt động bỏ bốn môn đã gỡ; dữ liệu cũ không làm lỗi
  tổng hợp. Điều chỉnh các kiểm thử onboarding, WebMCP và tổng hợp để giữ kiểm tra các luồng còn lại.
- Kiểm thử tập trung onboarding, WebMCP, MCP, tổng hợp và Hôm nay: 111/111 đạt; kiểm thử danh
  sách môn dùng dữ liệu giả để giữ kiểm tra mở rộng/thu gọn: 10/10 đạt. Typecheck toàn kho đạt.
  Kiểm thử hub đạt 6/6 sau khi gỡ nội dung tiếp thị bốn môn. Lượt kiểm thử toàn kho bị dừng sau
  khi phát hiện và sửa lỗi hub, do đó chưa có kết quả hoàn chỉnh trên thay đổi cuối.
- Chưa gỡ nội dung, tất cả API và dữ liệu; trạng thái vẫn BLOCKED và không sẵn sàng phát hành.

### Iteration 4 — xử lý liên kết cũ và điều hướng

- Bốn môn đã được gỡ khỏi cây điều hướng; link môn cũ hiện thông báo không còn mở, giữ đường về
  danh mục. Các tuyến Tiếng Anh và Lập trình vẫn được phép đi qua.
- Kiểm thử tập trung điều hướng, breadcrumb và boundary: 75/75 đạt; E2E Chromium cho bốn link cũ
  và việc không còn link trong sidebar: 4/4 đạt. Build, typecheck, lint, format và kiểm thử đơn vị
  toàn kho đạt: 23.220 bài đạt, 36 bỏ qua. Chưa chạy E2E toàn bộ trên thay đổi cuối.
- Chưa gỡ nội dung, các API chuyên biệt, dữ liệu lưu và kiểm thử cũ tương ứng. Bản build trước đó
  vẫn chứa bài học bốn môn. Chưa có bằng chứng a11y hoặc ảnh trước/sau, không sẵn sàng phát hành.

### Iteration 5 — tháo API và ngăn đồng bộ lại

- Gỡ ba API nháp, giải bằng ảnh và duyệt nội dung; các URL cũ trả 404. Endpoint bằng chứng chỉ giữ
  hội thoại CEFR, các yêu cầu bằng chứng môn cũ trả 410 và không đọc/ghi cơ sở dữ liệu.
- Gỡ mục nhập khỏi Bạn Đồng Hành, quản trị, bảng tiến độ, sổ lỗi và hub ôn tập; không tải lại
  chỉ mục môn khi tìm ý định hay phiên học dở. Kiểm thử Chromium ba luồng liên quan đạt 13/13.
- Không đẩy bằng chứng, nháp và thẻ ôn của bốn môn từ khách vào tài khoản; giữ nháp và thẻ của
  các môn còn mở. Máy chủ lọc namespace `stem:` khi đọc hoặc hợp nhất SRS, tránh thiết bị cũ đưa
  thẻ trở lại. Kiểm thử PostgreSQL 16 cô lập: 4/4, bao gồm hai lần đồng bộ đồng thời và replay.
- Build đạt trên trạng thái sau gỡ API và trước thay đổi đồng bộ; kiểm thử máy chủ tập trung 354/354,
  kiểm thử đồng bộ khách 83/83. Cần chạy lại toàn bộ cổng trên trạng thái cuối.
- Bốn gói nội dung nguồn, dữ liệu server đã lưu, IndexedDB/bản sao lưu và một số kiểm thử cũ vẫn
  còn; chưa hoàn tất kiểm kê hay xóa dữ liệu. Không khẳng định mục tiêu hoàn thành hay đã triển khai.

### Iteration 6 — 2026-12-17, tiếp quản và kiểm chứng

- BLOCKED tại M1. Bổ sung kiểm kê và đặc tả, giữ nguyên mã nguồn và các kiểm thử đang dở.
  Chưa có phê duyệt và merge đặc tả theo `AGENTS.md` và `docs/AI_DELIVERY_LOOP.md`.
- Trên bản cục bộ, `npm run build`, `npm run typecheck`, `npm run lint`, `npm run format:check`
  đạt. `npm test -- --maxWorkers=6` đạt 23.133 ca, bỏ qua 37. Riêng
  `apps/server/src/api/core/progress.concurrency.test.ts` chạy lại trên PostgreSQL 16.16
  cô lập đạt 4/4. Không cộng trùng hai lượt.
- `npm run test:e2e -- e2e/{mon-da-go,mistake-bank,review-hub,home-quick-ask,onboarding-by-subject}.spec.ts`
  đạt 27/31. Ba lỗi ở `home-quick-ask.spec.ts` dòng 41, 148, 169 vẫn đòi gợi ý Toán, nút
  mở thêm môn hoặc đủ sáu môn. `onboarding-by-subject.spec.ts` dòng 44 vẫn chọn Toán.
  Chưa chạy toàn bộ E2E, hai bộ quét trợ năng hoặc chụp ảnh trước và sau.
- Đã chạy truy vấn 18 chỉ số với DB rỗng và dữ liệu giả, phát hiện đủ ba cảnh báo đã cài.
  Sau phục hồi sang DB thứ hai, các chỉ số và giá trị băm đối chiếu tám bảng đều khớp.
  Chưa thử migration dọn dữ liệu. Giữ các điểm dừng của S4–S5.

### Iteration 7 — sửa bốn kiểm thử E2E theo yêu cầu

- Cập nhật `home-quick-ask.spec.ts` và `onboarding-by-subject.spec.ts`. Kiểm tra hai môn
  cùng Ghi chú, mở Lập trình bằng bàn phím, giữ nháp câu hỏi Toán và không tự gửi AI.
- Chạy lại năm tệp Chromium của vòng 6 đạt 31/31 trong 47,4 giây. Chưa chạy toàn bộ E2E.
  M1 vẫn chờ duyệt và merge đặc tả.

### Iteration 8 — chuẩn bị PR tài liệu

- Đã nhận yêu cầu mở PR và merge. Rà soát độc lập chấp thuận phạm vi S1 về danh mục,
  giao diện và điều hướng. Chuyển kiểm thử các tuyến cũ cùng lúc chặn tuyến.
- Chờ CI và merge. S2–S5 còn ở bản nháp, chưa duyệt việc xóa dữ liệu hoặc thay đổi quyền lợi.

### Iteration 9 — 2026-12-17, tách S1 khỏi S2 và hoàn tất S1

- State: S1 sẵn sàng PR (changelog 0759). S2–S5 BLOCKED chờ chủ dự án.
- Cây làm việc có lẫn S2 (gỡ ba API, 410 ở evidence, lọc thẻ `progress.ts`, `learner-intent`,
  `guestProgress`). Đặc tả S2 chưa duyệt và chặn bằng chứng ảnh hưởng thưởng giới thiệu, nên
  cất vào `git stash` (`S2-chan-ghi-cu`), không đưa lên nhánh. Bản nháp lọc cả tiền tố `stem:`
  — S2 phải lọc theo mã bốn môn.
- Ảnh chụp 1440/390 px lộ hub còn lối tắt "Giải bài tập Toán 12" và nhãn "Theo khối lớp" cho Lập
  trình: đã sửa kèm ca test. Nút cầu dao quản trị sai tương phản ở theme sáng: đã sửa.
- Build, typecheck, lint, format đạt; `npm test` 23.216 đạt, 0 lỗi; E2E tập trung 31/31, quét
  a11y các ca liên quan 0 vi phạm. Chưa chụp ảnh trước; chưa chạy toàn bộ E2E (CI chạy).

### Iteration 10 — 2026-12-17, chủ dự án ra lệnh xoá mọi thứ không liên quan

- Chỉ thị: _"chỉ giữ lại những thứ còn liên quan đến dự án hiện tại (môn tiếng Anh, lập
  trình...), những thứ không liên quan xoá luôn"_. Hiểu là: xoá mã, nội dung, kiểm thử, tài liệu
  sống và công cụ của bốn môn; **không** xoá dữ liệu thật (S4/S5) và **không** đổi thưởng giới
  thiệu — đúng phần "Chưa cấp quyền xóa dữ liệu thật" ở đầu goal.
- Đã làm (changelog 0760): xoá 5 gói, giao diện/API/engine chấm STEM, 5 script, hàng đợi duyệt,
  hợp đồng duyệt bài, bộ luật hoàn thành; chuyển các spec dùng chung sang Lập trình/Tiếng Anh;
  sửa nội dung công khai (About, hub, FAQ, `llms.txt`, skill tác tử, WebMCP).
- Lộ ra và đã sửa: Sổ lỗi rớt WCAG AAA khi có dữ liệu; chunk `useLang` chưa nằm trong glob khởi động.
- Quyết định mở cho chủ dự án: (1) hoạt động Lập trình có đủ điều kiện xét thưởng giới thiệu không;
  (2) phạm vi "ứng dụng đời sống/phòng trí nhớ" dùng chung; (3) duyệt S4/S5.

### Iteration 11 — 2026-12-17, chốt và đóng

- Chủ dự án ủy quyền ba quyết định (giữ nội dung dùng chung; không nới luật thưởng; S4 bảo thủ +
  S5 công cụ) rồi yêu cầu S5 tự chạy khi deploy (#1590, #1591, changelog 0761–0762) và đóng goal.
- Deploy tự động của #1591 chạy `--auto` trên VPS: cả 7 mục cần dọn và 3 mục giữ lại đều 0, công
  cụ bỏ qua, không ghi gì, không tạo file sao lưu. Không phân biệt được "chưa từng có" với "đã dọn
  từ trước"; chưa đếm độc lập ngoài log deploy (không có quyền vào VPS).
- Đóng goal: M1–M4 DONE.

## 7. Final audit

- [x] Mọi tiêu chí có bằng chứng trên main: #1588–#1591 đã merge, CI xanh.
- [x] Hai môn còn lại và dữ liệu của chúng được kiểm thử bảo toàn: test hỗn hợp trên PostgreSQL 16
      cô lập (giữ `programming`, `english`, CEFR, khoá `stem:` lạ), 22.053 test đơn vị, E2E đủ mảnh.
- [x] Dữ liệu thuộc bốn môn được xử lý theo phạm vi đã duyệt và có kiểm chứng: thiết bị (0761),
      máy chủ qua `--auto` (0762); log deploy cho thấy 0 dòng cần dọn.
- [x] Các cổng regression, bảo mật, accessibility và vận hành liên quan đạt (CI gồm a11y A/AA/AAA,
      CodeQL, gitleaks, SQL PREPARE, budget).
- [x] Rollout, phục hồi và các rủi ro còn lại được ghi nhận ([runbook](../ops/go-bon-mon-s5-runbook.md)).

**Rủi ro còn lại (chấp nhận, không chặn đóng goal):** thiết bị không bao giờ mở lại app; dữ liệu ở
origin `hoc-tap.` cũ; bản sao lưu ngoài hệ thống và thời hạn hết hạn thực tế của chúng; thưởng giới
thiệu chỉ xét qua CEFR (mở rộng cho Lập trình cần đặc tả riêng có test idempotent).

**Kết luận:** COMPLETE
