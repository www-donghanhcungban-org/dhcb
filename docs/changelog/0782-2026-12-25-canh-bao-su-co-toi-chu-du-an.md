# 0782 · Máy chủ tự gửi thư cho chủ dự án khi AI hoặc sao lưu có sự cố

Ngày 25/12/2026 · đặc tả `docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md` (chờ chủ dự án duyệt) · số
`0779`–`0781` dành cho nhánh khác

AI chính bị từ chối khoảng 8 ngày mà không ai biết: ứng dụng lặng lẽ chạy AI dự phòng. Mục "Trạng thái tính năng"
có sẵn chỉ ghi vào CSDL và nhật ký, không gửi cho ai, và chỉ chạy khi có người bấm hoặc cron trên máy chủ gọi vào.

## Đã làm

- **Máy chủ tự kiểm mỗi 5 phút**, không cần cron. Báo bốn loại sự cố: AI chính thiếu khoá, bị từ chối
  khoá hoặc lỗi kéo dài; mọi AI hỏng; vượt `AI_DAILY_BUDGET_USD`; bản sao lưu trên R2 quá 36 giờ, không có, hoặc không
  kiểm được.
- **Thư:** một khi bắt đầu, nhắc tối đa mỗi 24 giờ và chỉ khi còn lỗi mới, một khi hồi phục. Thư nêu nhóm tính năng nào
  hỏng và giờ lỗi cuối. Gửi hỏng thì thử lại, giãn dần. Sự cố tái phát
  liên tục thì phải yên lâu hơn mới đóng (30 phút, 2, 8, rồi 24 giờ), để không thành bão thư.
- **Một luật cho mọi loại lỗi của AI chính:** mỗi nhóm (model nhanh, model thông minh, mục Ưu đãi, lời gọi kiểm khoá)
  xét riêng. Hỏng khi có ≥ 5 lượt lỗi liền trải ≥ 30 phút, hoặc ≥ 50% lỗi trong một giờ. Lượt thật và lời gọi kiểm cùng
  bị từ chối khoá thì báo ngay. Chỉ nhóm đã hỏng mới giữ sự cố. Nó hết khi có lượt chạy được sau lượt lỗi cuối và một
  giờ qua lỗi dưới 50%. Khoá và số dư dùng chung cả tài khoản, nên hai lỗi này được xoá bởi lượt chạy được ở
  bất kỳ nhóm nào. Loại "Toàn bộ AI" dùng đúng luật hết đó, xét theo từng nhà cung cấp: một bên chạy lại được là đủ.
- **Kết quả lượt gọi AI thật** được đếm ở chính hàm gọi, cho mọi lượt sinh văn bản của Claude (kể cả mục Ưu đãi chạy
  nền), Groq và Gemini, rồi cộng dồn vào CSDL. Mỗi lượt đếm một lần theo kết quả cuối: Groq thử khoá hay model khác
  trong bể, và các bước của vòng công cụ Bạn Đồng Hành, không đếm riêng. Nhờ vậy thấy được lỗi hết số dư mà lời gọi kiểm miễn phí không thấy.
  Không đếm giọng nói, embedding và nhận diện ảnh.
- **R2 lỗi** chỉ được báo khi hai lượt kiểm liền đều lỗi và đã quá 2 giờ kể từ lần đọc được danh sách gần nhất (chưa đọc
  được lần nào thì báo ở lượt lỗi thứ hai). Một lượt lỗi lẻ không gửi thư.
- **Migration `0101_ops_alerts.sql`:** ba bảng mới, không có dữ liệu người dùng.
- **`/admin-s`** hiện sự cố đang mở, việc cần làm, lần kiểm cuối, ghi rõ khi sự cố đã tốt lại mà đang chờ đủ yên, và cảnh báo khi bộ tự kiểm dừng hoặc chưa gửi được thư.
- **`npm run alert:test`** gửi một thư kiểm tới người nhận.

## Quyết định

- Khoá và trạng thái đặt trong PostgreSQL, giành lượt theo hạn thời gian thay vì giữ khoá phiên: không chiếm kết nối
  lúc chờ máy chủ thư, tiến trình chết thì tiến trình khác làm tiếp.
- Không có dữ liệu mới thì giữ nguyên sự cố nhưng không nhắc. Im lặng không phải là hồi phục, cũng không phải là còn hỏng.
- Lời gọi kiểm khoá không xoá được lỗi của lượt thật: khoá được chấp nhận mà lượt thật vẫn bị từ chối thì vẫn báo.
- Lỗi AI phải kéo dài 30 phút mới báo (trừ khoá chắc chắn bị từ chối): chậm hơn một chút, đổi lại không báo lỗi lẻ.
- Có thể trùng một thư nếu tiến trình chết ngay sau khi gửi; chọn trùng thay vì mất.

## Triển khai và đường lùi

Migration chỉ thêm bảng. Lùi mã là đủ. Bật và thử: mục "Cảnh báo sự cố qua thư" trong `docs/deploy-vps-ubuntu.md`.

## Còn treo

- Cả máy chủ, PostgreSQL hoặc đường gửi thư chết thì không có thư, vì bộ kiểm nằm trong ứng dụng.
- Một nhiệm vụ hỏng hẳn vẫn có thể bị nhiệm vụ khác cùng nhóm model che, khi tỉ lệ lỗi chung dưới 50%.
- Nhóm có dưới 5 lượt lỗi mỗi giờ mà xen lượt chạy được thì có thể không có thư, kể cả khi phần lớn lượt bị lỗi.
- "Toàn bộ AI" xét gộp mọi nhóm model của Claude: một nhóm hỏng mà AI dự phòng cũng hỏng hoặc không được gọi tới thì sự cố
  này có thể còn mở và còn nhắc dù nhóm kia vẫn trả lời được; mọi AI lại cùng sập thì không có thư bắt đầu mới.
- Tối khuya không còn ai dùng: một lượt được rồi một giờ không có lỗi là đủ đóng sự cố; hỏng tiếp thì sáng ra báo lại.
- `.env.example` chưa có dòng `OPS_ALERT_EMAIL`; biến này tuỳ chọn, bỏ trống thì gửi tới email admin.

## Kiểm chứng

- PostgreSQL 17.10 thật ở máy (CI chạy bản 16): `opsAlerts.integration.test.ts` 29/29, gồm bốn lượt chạy cùng lúc
  lặp 20 lần chỉ một thư, gửi chậm quá hạn không trùng, tiến trình chết giữa chừng. `check:sql` exit 0. Áp migration
  hai lần không lỗi.
- `opsAlertRules.test.ts` 103/103: mô phỏng nhiều ngày cho từng điều luôn phải đúng (a)–(f) trong đặc tả.
- Mô phỏng ngẫu nhiên 1.200 lần × 3 ngày, ba nhóm bật tắt tuỳ ý: nhiều nhất 7 thư trong 24 giờ; không thư nào nói sai
  tình trạng lúc gửi. Cố ý dò ca xấu nhất thì tới 9 thư. Loại "Toàn bộ AI" 1.500 lần × 4 ngày: cũng
  nhiều nhất 7 thư, không thư nào nói sai, mọi AI chạy lại được thì đều đóng.
- Chạy hàm gọi Groq thật với mạng giả trên PostgreSQL thật, 14 giờ, bể 3 khoá có một khoá bị từ chối và một khoá hết hạn
  mức: sự cố đóng, lần sập thứ hai có thư, giống hệt bể 3 khoá đều tốt. Bản trước đếm theo lần thử nên kẹt mở.
- Phá thử 36 lần trong luật của AI chính, "Toàn bộ AI" và vòng đời sự cố: chỗ nào cũng làm `opsAlertRules.test.ts` đỏ. Thêm 11 lần
  ở cách đếm lượt và phần sao lưu: đều bị test bắt. Phần nối
  CSDL đã phá thử ở bản trước, không đổi từ đó.
- Bản trước khi đơn giản hoá luật: hai tiến trình máy chủ đã build chạy cùng lúc với PostgreSQL thật và máy thư giả ở máy: đúng một thư; nhận lệnh dừng
  thì ghi nốt số đếm rồi thoát.
- `e2e/admin-ops-alerts.spec.ts` hai theme, 1440px và 390px, kèm kiểm axe; đã xem ảnh chụp.
