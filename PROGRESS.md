# PROGRESS.md — Trạng thái dự án

> Mỗi mục MỘT dòng, sửa TẠI CHỖ. Chi tiết: `docs/legacy/progress-luu-tru-den-2026-11-06.md`
> (`Lxxx` = số dòng trong file đó).

## Giai đoạn hiện tại

App chạy thật (`donghanhcungban.org`). **Đóng băng mở rộng phạm vi** tới khi có số đo người học
thật (L239). Việc kỹ thuật tự làm được gần hết; phần lớn mục dưới **chờ chủ dự án**.
Nhật ký: `docs/changelog/` (`npm run changelog`); nợ đã đóng: `docs/legacy/no-ky-thuat-da-dong.md`.

## Tiếp theo

- **[2026-12-26] Giới hạn tài khoản chưa xác minh email** — [0795](docs/changelog/0795-2026-12-26-gioi-han-chua-xac-minh.md): 30 lượt/ngày. Xác minh số điện thoại chưa làm (SMS tính tiền).

- **[2026-12-26] Danh sách người đóng góp** — [0794](docs/changelog/0794-2026-12-26-danh-sach-dong-gop.md). Việc tay sau deploy: kiểm bộ lọc webhook SePay (phải gửi cả giao dịch không có mã đơn) và chuyển thử một khoản có điền tên.

- **[2026-12-26] Miễn phí toàn bộ + đóng góp** — [0792](docs/changelog/0792-2026-12-26-mien-phi-va-dong-gop.md). Chờ chủ dự án: có hoàn tiền cho người đã mua VIP không. Đã bỏ quyền theo gói và xoá mã gói ([0793](docs/changelog/0793-2026-12-26-bo-goi-theo-tai-khoan.md), PR #1643); Cột/bảng gói trong CSDL giữ nguyên (giữ lịch sử thanh toán, lùi được). Còn: tài khoản từ 18 tuổi — chưa có đặc tả.

- **[2026-12-26] Rà giao diện toàn bộ** — [0790](docs/changelog/0790-2026-12-26-ra-giao-dien-toan-bo.md) đã sửa lỗi 390px, công thức/ký tự thô, điều hướng sai. [0791](docs/changelog/0791-2026-12-26-bo-cuc-trang-dai.md) trang P6 chia theo hướng, trang dài có mục lục. Còn: chọn giữ lối vào Đồng Hành nào ở trang chủ.
- **[2026-12-26] SEO/GEO** — [0787](docs/changelog/0787-2026-12-26-seo-meta-theo-trang.md) sơ đồ trang đúng tên miền, tiêu đề/canonical theo trang; [0788](docs/changelog/0788-2026-12-26-seo-geo-toan-dien.md) phủ bài học/truyện, `noindex` trang riêng; [0789](docs/changelog/0789-2026-12-26-seo-404-dia-chi-bia.md) địa chỉ bịa trả 404. Sơ đồ đã gửi Search Console (đọc đủ 937 và 11.688 trang); còn làm hằng tháng theo [hướng dẫn](docs/ops/seo-geo-hang-thang.md).

- **[2026-12-25] Dải nhắc và phòng nói** — [0784](docs/changelog/0784-2026-12-25-dai-nhac-khach-va-phong-noi.md) chữ ở ba dải nhắc đọc được ở giao diện sáng, thẻ số hỗ trợ theo khách khi đăng nhập, tự hỏi lại phiên khi máy chủ lỗi.

- **[2026-12-23] X-gaming** — [0768](docs/changelog/0768-2026-12-23-x-gaming-giong-truyen.md) kết nối đọc theo vai. Xác minh sau phát hành theo [GOAL-2026-1222](docs/goals/GOAL-2026-1222.md).

- **[2026-12-17] Gỡ bốn môn — ĐÃ ĐÓNG** — [0763](docs/changelog/0763-2026-12-17-dong-goal-go-bon-mon.md) (GOAL-2026-1217 COMPLETE; #1588–#1591). Dọn máy chủ tự chạy cuối deploy (`SKIP_RETIRE_SUBJECTS=1` để tắt); lần chạy đầu thấy 0 dữ liệu cần dọn. Còn mở: thiết bị không mở lại app, origin `hoc-tap.` cũ, bản sao ngoài hệ thống; mở rộng thưởng giới thiệu cho Lập trình cần đặc tả riêng ([runbook](docs/ops/go-bon-mon-s5-runbook.md)).

- **[2026-12-15] Trợ giúp trên màn nhỏ** — [0752](docs/changelog/0752-2026-12-15-nut-dong-tro-giup.md) giữ nút Đóng trong vùng nhìn khi gợi ý tự cuộn.

- **[2026-12-15] Trợ giúp CEFR** — [0750](docs/changelog/0750-2026-12-15-dong-hanh-cefr.md) mở trong lộ trình, từ vựng, ngữ pháp, hội thoại; không mở trong bài thi cùng URL.
- **[2026-12-15] Trợ giúp 3D trong bài** — [0749](docs/changelog/0749-2026-12-15-dong-hanh-trong-bai.md) giữ bài và bản nháp, trợ giúp tạm không đọc tiến độ; còn kiểm tra thiết bị thật.
- **[2026-12-15] Giọng đọc lời AI** — [0748](docs/changelog/0748-2026-12-15-giong-doc-tro-giang.md) bỏ định dạng Markdown khỏi lời đọc và xác định phạm vi trợ giúp trong bài.
- **[2026-12-15] Hoàn lượt Companion** — [0746](docs/changelog/0746-2026-12-15-hoan-luot-companion.md) ghi mã lượt nguyên tử, chỉ hoàn một lần khi xác nhận lỗi và giữ lượt chưa rõ kết quả để đối soát.
- **[2026-12-15] Đặc tả hoàn lượt** — [0745](docs/changelog/0745-2026-12-15-dac-ta-hoan-luot.md) chỉ hoàn lỗi đã xác nhận, giữ lượt chưa rõ kết quả để đối soát.
- **[2026-12-15] Giảm tải khi gọi** — [0744](docs/changelog/0744-2026-12-15-giam-tai-silero.md) giảm 82% dung lượng gzip của JavaScript vendor-vad, kiểm tra phiên bản tài nguyên và định dạng WAV.
- **[2026-12-15] Nâng cấp thư viện** — [0743](docs/changelog/0743-2026-12-15-nang-cap-thu-vien.md) nâng 17 thư viện, đồng bộ phông Inter và giữ ưu tiên tải tiếng Việt. Đã kiểm tra cài đặt, dung lượng, Vitest và Chromium.
- **[2026-12-15] Kiểm toán dự án** — [0742](docs/changelog/0742-2026-12-15-kiem-toan-du-an.md) bảo vệ phiên tạm và sao lưu, giảm tải giọng nói, avatar và công cụ phân tích. Đã kiểm tra cục bộ, 5 ca trình duyệt cần chạy lại đều đạt. Thử phục hồi PostgreSQL trên dữ liệu giả đạt 4 ca.
- **[2026-12-15] Xác minh phục hồi** — [0747](docs/changelog/0747-2026-12-15-xac-minh-phuc-hoi.md) từ chối bản phục hồi thiếu dữ liệu ở một trong ba bảng lõi.
- **[2026-12-15] Gọi trực tiếp** — [0741](docs/changelog/0741-2026-12-15-dam-thoai-truc-tiep.md) (#1571) Bạn Đồng Hành tự tách lời bằng Silero trên thiết bị, dùng Groq và WaveNet, hỗ trợ ngắt lời và gác máy.
- **[2026-12-15] Âm thanh trợ giúp** — [0751](docs/changelog/0751-2026-12-15-phoi-hop-am-thanh-tro-giup.md) chỉ đọc gợi ý khi bài rảnh, giữ vị trí phát và lượt ghi âm.
- **[2026-12-15] Ngữ cảnh AI** — [0740](docs/changelog/0740-2026-12-15-ngu-canh-tro-chuyen.md) (#1570) rút trích phản hồi cũ theo câu hỏi trong Bạn Đồng Hành, giữ nguyên dữ liệu đã lưu.
- **[2026-12-15] Trò chuyện** — [0739](docs/changelog/0739-2026-12-15-tro-chuyen-lien-mach.md) (#1569) nhớ nhân vật theo tài khoản trên thiết bị, đổi nút Đồng Hành thành micro trong Trò chuyện và cuộn tin nhắn riêng.
- **[2026-12-25] Bạn Đồng Hành** — [0783](docs/changelog/0783-2026-12-25-27-nhan-vat-toan-than.md) (#1598) đủ 27 nhân vật toàn thân, bỏ An, Minh, Linh, Khoa, giọng gọi trực tiếp khớp nhân vật.
- **[2026-12-16] Bạn Đồng Hành** — [0757](docs/changelog/0757-2026-12-16-ty-le-nhan-vat.md) (#1587) hiện toàn thân theo tỷ lệ ảnh gốc cho 26 mẫu, chuyển sang chân dung khi trò chuyện hoặc thử giọng.

- **[2026-12-14] Ưu đãi công nghệ** — đã chạy production (#1552, #1556: 13 ưu đãi thật); [S3](docs/goals/2026-12-14-uu-dai.md) hướng dẫn đăng ký tiếng Việt bằng Sonnet medium: [0728](docs/changelog/0728-2026-12-14-huong-dan-dang-ky-uu-dai.md).

- **[2026-12-05] Khám phá cho tác tử AI** — đã merge #1524 (`0709`); việc tay: quét lại isitagentready.com, DNS-AID (rủi ro DNSSEC): `docs/ops/dns-aid.md`.
- **[2026-12-05] Pha HARDEN** — audit delta (#1526), đợt sửa 1–4 (#1527, #1529–#1531, `0712`–`0715`), delta 2 (#1537, #1538, `0716`–`0719`); còn 2 🟠; NO-GO chờ chủ dự án: `BLUEPRINT.md`, AUD-SEC-005, AUD-HAR-003, gỡ ask `gh pr merge`
- **[2026-10-16] Nâng cấp từ stored** — S01–S06 đã merge/deploy; WAITING chủ dự án: nhãn tay + floor S05, benchmark vector thật, đo acoustic S06 (`docs/goals/2026-10-16-stored-upgrades.md`). L107
- **[2026-10-13] Gợi ý rà soát chéo** — mục 2/3/5/6 xong; mục 1 (`opusplan`) chờ chủ dự án quyết chi phí (`0630`). L128
- **[2026-10-11] Bạn Đồng Hành 4 GĐ** — code xong; còn việc tay sau deploy: `migrate:pg`, key Gemini, bật 3 công tắc, eval companion/routing, theo dõi chi phí. L134
- **[2026-10-09] Dự án trục T2/T3 Lập trình** — đủ P1→P5; nội dung `draft`, chưa ai duyệt sư phạm (`0571`). L173
- **[2026-10-05] 20 khoá AI Engineering** — B2 hoạt hoạ Git chờ chuyên gia chốt storyboard; 3 hoạt hoạ chờ reviewer; gói chấm #1239 chờ quyết kiến trúc. L183–L185
- **[2026-09-23] Nâng cấp UI/UX + sư phạm** — S05/S10 chờ chuyên gia, S12 chờ pilot; thiếu bằng chứng a11y trên thiết bị thật (`docs/goals/2026-09-23-uiux-su-pham.md`). L198
- **[2026-09-06] Mời 5 người học thật, quan sát 2 tuần** — việc tay chủ dự án; sau đó đọc phễu + DAU/returning mới quyết bước tiếp. L243
- **Góc học tập / redesign trang chủ** — slice đã thi hành hết phần Approved; UX-R4 chưa làm; việc tay: 301 nginx + Search Console (`0377`). L294–L336
- **Nội dung** — `vsl-b1` cần bộ từ tiếng Việt phân bậc (cần đặc tả); Swift PR-M4–M6 chặn chờ `swift:conformance`. L339–L468
- **Kỹ thuật** — ECC đợt 2 mục (6) chờ quyết (`0468`); đọc lại `pm2 logs dhcb --err` (Redis) sau khi VPS có swap. L522–L540

## ⚠️ Cần làm tay (không cần PR)

- **[2026-10-10] Siết TLS Cloudflare + DNS/cert `run.`**, đặt `VITE_CODE_RUNNER_ORIGIN`, 7 ngày Report-Only rồi R4 (`0588`). L558
- **[2026-10-09] Claude AI chính** — kiểm key/credit, đặt `AI_DAILY_BUDGET_USD`, chấm thử 5 màn, `eval:action-canvas` (`0568`). L577
- **[2026-12-25] Cảnh báo sự cố qua thư** — sau deploy: đặt `OPS_ALERT_EMAIL`, chạy `npm run alert:test`, xem `/admin-s` (`0782`).
- **[2026-10-09] Đặt `ERASED_BENEFIT_LEDGER_KEY` trên VPS** trước deploy, kiểm log khởi động (`0545`). L601
- **[2026-10-08] ElevenLabs** — điền key, nghe tone-sample, `--check`, seed theo hạn mức (`0517`). L609
- **[2026-09-30] Kiểm production** — hub trong `ALLOWED_ORIGINS`, câu Free cũ trong bullets, chạy `cwv:prod` (`0466`). L618
- **[2026-09-27] VPS sau audit bảo mật 2** — ~~xoay khoá VAPID~~ (chủ xác nhận xong 2026-12-24), áp `nginx/en-vi.conf` mới, ufw chỉ cho Cloudflare (`0465`). L632
- **[2026-09-27] Sales-Hunter** — bật lối vào chỉ sau khi Sales nghiệm thu (`0460`). L646
- **[2026-08-27] `npm run swift:conformance`** trên máy có Swift — gỡ chặn PR-M4–M6. L677
- **Scale 50k** — mua VPS, `verify-pg-backup`, chạy k6 (`docs/research/kien-truc-va-ha-tang.md (mục [4])`). L693
- **Biến VPS chưa kiểm** — `GROQ_API_KEY`, `ADMIN_USER_IDS`, `AZURE_SPEECH_*`. L708
- **SePay** — đăng ký, điền biến VPS, tạo webhook, chuyển khoản thử (`docs/research/marketing-va-thanh-toan.md (mục [3])`). L834
- **seed-all** — thử `--sync-r2 --dry-run` trên VPS (`docs/seed-guide.md`). L902

## Quyết định quan trọng

- **[2026-12-26] Chấp nhận việc tra được đáp án hội thoại CEFR** từ `dialogues.json`: mọi cấp đã mở, gian lận chỉ tự thiệt; đoán mò vẫn bị chặn (`0559`).
- **[2026-10-09] Claude là AI chính**, model theo nhiệm vụ (Anthropic → Groq → Gemini); chấm điểm dùng structured outputs (`0568`). L722
- **[2026-09-05] Tầng 8b bắt buộc** — chụp 1440/390 px trước/sau cho mọi đợt chạm UI (`docs/framework/QUY-TRINH-AUDIT.md`). L736
- **[2026-09-03] Giữ màu Tailwind cố định**, không token hoá ~4.100 chỗ; code mới kèm `theme-light:text-*-800/900`. L753
- **[2026-08-04] Tự viết `codemap`**; không cài `obra/superpowers`/GitNexus (license). L778–L787
- **[2026-07-31] Nền tảng đa lĩnh vực** — nguồn sự thật `docs/adr/0001-nen-tang-da-linh-vuc.md`. L798
- **Bảng xếp hạng tạm tắt** bằng cầu dao `leaderboardEnabled` — bật lại khi đủ đông (~200/tuần). L802
- **[2026-12-26] Miễn phí toàn bộ, không quyền theo gói** — đóng góp tự nguyện ở `/dong-gop`; tài khoản dùng AI không giới hạn, khách giữ hạn mức thử, Studio/ElevenLabs tắt (`0793`).

## Nợ kỹ thuật còn mở

- 🟠 **[2026-12-05] Audit: HAR-003 còn mở** — AUD-SEC-005 đóng 2026-12-24 theo xác nhận của chủ dự án (`docs/ops/AUDIT-STATUS.md`). L944
- 🟡 **[2026-10-12] Red-team AI: còn eval injection với key thật** (`0622`). L970
- 🟡 **[2026-10-08] Xuất/xoá dữ liệu cá nhân: mã xong** — chỉ còn việc tay `ERASED_BENEFIT_LEDGER_KEY` (`0527`). L996
- 🟡 **[2026-09-30] Audit UI/UX 2026: còn rail mục lục trước h1 + thử trình đọc màn hình thật** (`0512`). L1046
- 🟡 **[2026-09-27] Audit bảo mật 2: còn (4) thử tay gọi thẳng IP gốc với `CF-Connecting-IP` giả** (`0465`). L1062
- 🟡 **[2026-09-22] Nợ sau React 19/Tailwind 4: Node 26 chờ VPS; TS 7, ESLint 10 chờ upstream** (`0415`). L1080
- 🟡 **[2026-09-22] Audit UI/UX sâu: theme `kid` chỉ đổi màu; nhiều lối vào cùng đích** (`docs/audit/2026-09-22-danh-gia-sau-ui-ux.md`). L1097
- 🟡 **[2026-09-22] Audit câu chữ: 58 câu mẫu chưa gán vòng; nội dung chưa có người chuyên môn đọc** (`0406`). L1128
- 🟡 **[2026-09-21] Hoạt ảnh bài học: môn Anh chưa có cấu trúc animation** (`docs/specs/2026-09-21-hoat-anh-mo-phong-bai-hoc.md`). L1147
- 🟡 **[2026-09-17] S13-2 AC-8 ma trận thị giác CHƯA CHẤM** — chủ dự án chấm 30 ô; ảnh: `npm run shots:learning-ux`. L1174
- 🟡 **[2026-09-15] Dữ liệu đã ghi ở origin `hoc-tap.` không migrate** — đóng sau 60 ngày (`0326`, `0383`). L1176
- 🟡 **[2026-08-26] Chiều B: còn bộ từ tiếng Việt phân bậc cho `vsl-b1`** — cần đặc tả riêng. L1190
- 🟡 **[2026-08-26] Redis rớt ~7 lần/ngày dưới 1 giây** — gốc rễ chờ đọc log (`0583`). L1227
- 🟡 **[2026-10-28] Đệm coverage/bundle: CSS 23,76/26 kB mỏng nhất** — xem lại khi CSS > 25 kB hoặc branches < 91 % (`0685`). L1267
- 🟡 **[2026-08-25] Core Web Vitals: LCP mobile Từ điển/CEFR > 2,5 s; Tầng 9 vận hành là việc tay** (`0601`). L1285
- 🟡 **[2026-08-26] Nhiễu eval: còn chạy `eval:tutor --runs 3 --write-baseline`** (`docs/research/eval-tutor-baseline.md`). L1337
- 🟡 **[2026-08-23] Mã hoá dữ liệu CŨ chưa backfill** — chờ chốt nơi cất `USER_DATA_MASTER_KEY` (`docs/van-hanh-khoa-ma-hoa.md`). L1362
- 🟡 **[2026-08-21] Gemini Live chưa test với key thật, chưa có client** — đã KHOÁ hai đường vào, giữ mã; mở lại khi có lớp an toàn cho lời nói (`0785`). L1398
