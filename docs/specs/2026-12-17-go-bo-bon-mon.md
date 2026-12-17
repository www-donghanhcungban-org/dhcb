# Đặc tả gỡ Toán, Vật lí, Hoá học và Sinh học

**Ngày** 2026-12-17 · **Trạng thái** **Approved for implementation** cho S1. S2 và S3 đã làm trong
PR #1589 (changelog 0760); S4 mức bảo thủ và công cụ S5 làm ở changelog 0761 (xem mục "Quyết
định ngày 2026-12-17" cuối đặc tả). **Chạy xoá dữ liệu thật (S5) chưa được thực hiện.**

[Mục tiêu](../goals/2026-12-17-go-bo-bon-mon.md) ·
[Kiểm kê, truy vấn và thử phục hồi](../research/2026-12-17-kiem-ke-go-bon-mon.md)

## Phạm vi

Người học chỉ chọn và học Tiếng Anh (`english`) và Lập trình (`programming`).
Gỡ mã, gói bài học, API, dữ liệu học tập và duyệt bài thuộc riêng `mathematics`, `physics`,
`chemistry`, `biology`. Khi được duyệt và merge, đặc tả này thay thế định hướng mở rộng
bốn môn trong [đặc tả cũ](2026-09-13-hoan-thien-4-mon-stem.md).

Giữ kiến thức toán phục vụ Lập trình, dữ liệu và chức năng hai môn, tài khoản, ghi chú,
hội thoại, thanh toán, quyền lợi, lịch sử hạn mức, migration đã phát hành. Chỉ phân loại theo
mã và cấu trúc dữ liệu đã xác minh. Nhóm `stem` vẫn có Lập trình. Nội dung ứng dụng đời sống
và phòng trí nhớ dùng chung cần được tách khỏi liên kết khóa học. Phần chưa rõ chủ sở hữu
hoặc phạm vi phải được kiểm kê riêng trước khi quyết định xóa.

## Các lát triển khai và tiêu chí nghiệm thu

Mỗi lát có PR và kiểm thử riêng sau khi phần tương ứng được duyệt và gộp vào main. Bản sửa cục bộ
là dữ liệu để rà soát. Chưa được chạy thủ tục xóa dữ liệu thật.

### S1. Danh mục, điều hướng và giao diện

- Registry, `/api/subjects`, hub, MCP, WebMCP, trang chủ khách và thành viên, Bắt đầu,
  onboarding, Luyện tập, Hôm nay, tìm kiếm, tiếp tục học, bảng tiến độ, ôn tập, sổ lỗi,
  Bạn Đồng Hành và trang quản trị không mời học hoặc mở bốn môn. Tra mã môn đã gỡ trả 404. Bộ lọc `category=stem` vẫn trả Lập trình.
- Mở trực tiếp hoặc tải lại `/goc-hoc-tap/<môn>`, `/bai-hoc`, `/bai-hoc/<slug>`,
  `/on-tap` dưới môn đã gỡ hiển thị “Môn học này không còn mở” và liên kết tới
  `/goc-hoc-tap`. Các tiền tố cũ trong `subjectsHost.ts` dẫn tới cùng thông báo.
  Giữ nguyên đường dẫn của hai môn đang mở. Không tải bài, gửi câu hỏi AI hay tạo lượt học.
- Kiểm thử cả hai kích thước 390 và 1440 px, ảnh trước và sau, điều hướng bàn phím, ba
  giao diện màu, AA cho tương tác và AAA cho nội dung. Thay tình huống sáu môn trong
  `home-quick-ask` và `onboarding-by-subject` bằng hành vi hai môn, vẫn kiểm tra không gọi AI,
  khả năng truy cập và chọn Lập trình. Chuyển các ca E2E phụ thuộc URL cũ ngay trong PR chặn tuyến, giữ kiểm tra trợ năng trên thông báo và các luồng còn mở. Giữ kiểm thử thu gọn danh sách dài bằng dữ liệu giả.

### S2. Chặn ghi cũ, duy trì hợp đồng dùng chung

- Gỡ `/api/stem-scratchpad`, `/api/vision-solve`, `/api/admin-stem-review` (404).
  Giữ giới hạn lượt và xác thực trên `/api/learning/evidence`. Sau xác thực, GET và POST
  không có action trả 410 `SUBJECT_RETIRED`, không đọc hoặc ghi bằng chứng. POST
  `cefr-dialogue-start` và `cefr-dialogue` giữ nguyên hợp đồng. Action lạ trả 400.
- `/api/learner-intent` GET và bộ đọc bên máy khách phải hiểu dữ liệu cũ trước khi lọc.
  Giữ thứ tự các môn còn mở và trường tùy chọn hợp lệ, bỏ `grade`. Nếu hết môn, trả
  `intent: null` và cho chọn lại. PUT có môn cũ hoặc lớp không hợp lệ trả 400, không ghi.
  Khi gộp khách, lỗi đọc tài khoản phải được phân biệt với tài khoản chưa có ý định học.
- Kiểm tra khóa thẻ dạng `stem:<môn>:<bài>:<chỉ số>` không phân biệt hoa thường.
  Loại thẻ xác định được của bốn môn khỏi kết quả đọc, gợi ý, tổng hợp, nhắc học, ghi mới,
  phản hồi xung đột và hợp nhất. Khóa lạ cần được giữ nguyên để phân loại, không tính vào
  gợi ý hoặc chuyển sang tài khoản khác. Bản cục bộ đang lọc cả tiền tố `stem:` ở
  `progress.ts` và `guestProgress.ts`. Đây là điểm phải sửa trước khi phát hành.
- Triển khai chặn ghi trên mọi tiến trình trước khi dọn kho. Kiểm thử hai thiết bị, phiên
  đăng nhập hết hạn, quyền theo người dùng và gửi lại cùng mã yêu cầu. Không phát sinh
  thưởng, tiến độ, thay đổi quyền hoặc chi phí do thao tác dọn dữ liệu.

### S3. Gỡ mã và nội dung riêng

- Tháo nơi gọi và các công cụ phụ thuộc trước khi gỡ bốn workspace. Rà cả các lệnh npm,
  cấu hình TypeScript, lockfile, tệp sinh, tài liệu hiện hành, tài nguyên tĩnh và cache.
  Giữ bộ đọc dữ liệu cũ tối thiểu cho S4 và S5, chỉ bỏ khi không còn thiết bị cần nâng cấp.
- Từ bản cài sạch, kiểm tra không còn import tới bốn gói, tệp bài học trong đầu ra
  trình duyệt và máy chủ, hoặc liên kết do công cụ sinh lại. Kiểm thử hồi quy cả lộ trình,
  bài học, thẻ ôn, hội thoại CEFR, chạy mã và lưu tiến độ Lập trình. Chuyển các ca E2E
  chuyên biệt sang kiểm tra URL cũ và chức năng tương đương còn dùng, giữ nguyên các
  ngưỡng chất lượng và kiểm tra trợ năng.

### S4. Nâng cấp dữ liệu trên thiết bị

- Trước khi khôi phục, gộp khách và gửi hàng đợi, kiểm tra đúng chủ, phiên bản và từng
  bản ghi theo [bảng nơi lưu](../research/2026-12-17-kiem-ke-go-bon-mon.md). Làm sạch
  bộ nhớ, localStorage và IndexedDB theo từng người dùng. Với ý định hỗn hợp áp dụng S2.
  Chỉ loại phiên, bằng chứng và lượt chờ gắn chắc chắn với bốn môn. Không gửi lại khi nhận 410. Giữ hành vi thử lại khi mất mạng, 401 hoặc 5xx cho luồng còn hoạt động.
- Cập nhật hai kho IndexedDB trong cùng giao dịch. Chỉ đánh dấu hoàn tất sau khi đọc lại
  và kiểm tra từng nơi lưu. Nếu hết dung lượng, bị chặn quyền hoặc tab đóng giữa chừng,
  lần mở sau phải tiếp tục an toàn. Lọc lại ở đường đọc và ghi kể cả sau nâng cấp để
  chặn tab cũ. Thay phiên bản cache ứng dụng và loại đúng tài nguyên cũ trong danh mục.
- Kiểm thử với hai tài khoản và một khách trên cùng máy, hai tab, mất mạng rồi nối lại,
  localStorage trống nhưng IndexedDB còn dữ liệu, bản ghi hỏng, khóa chưa rõ, thao tác
  trùng. Chạy hai lần, lần hai không đổi dữ liệu đã xử lý. Thiết bị không kết nối lại và
  origin cũ được ghi là chưa xác minh.

### S5. Dọn dữ liệu máy chủ có kiểm soát

1. Đối chiếu schema, khóa ngoại, bản xuất, cấu hình lưu bản sao và các chỉ số trước khi ghi.
   Phân loại mọi cảnh báo. Đặc biệt, `referral.ts` có thể dùng bằng chứng đạt bài để xét
   thưởng. Dừng nếu có lượt đang chờ phụ thuộc nguồn này mà chưa có quyết định đối soát.
   Không tự cấp hoặc thu hồi quyền lợi. Giữ nguyên các đường đọc CEFR và xóa tài khoản.
2. Chuẩn bị migration có phiên bản, thử trên DB cô lập. Tách bước chuẩn bị tương thích ngược
   khỏi thao tác xóa cần cấp quyền riêng, tránh chạy xóa tự động khi deploy. Không drop
   bảng. Dừng các đường ghi cũ, sao lưu, phục hồi thử và so sánh dữ liệu trước khi tiếp tục.
3. Xử lý theo lô nhỏ, thứ tự người dùng cố định, giao dịch ngắn. Dùng cùng thứ tự khóa với
   `lockLearningProgress` rồi đọc hàng tiến độ `FOR UPDATE`. Khóa và đọc lại ý định ngay
   trước khi sửa. Cập nhật theo khóa chính và dữ liệu hiện hành. Lỗi giữa chừng phải rollback
   cả giao dịch. Thử lại nguyên giao dịch có giới hạn khi xung đột khóa.
4. Với ý định hỗn hợp, giữ thứ tự và thông tin còn hợp lệ, đặt `grade = NULL`. Nếu chỉ có
   môn đã gỡ, xóa riêng hàng ý định sau khi được duyệt vì CHECK cấm mảng rỗng. Với SRS,
   chỉ loại khóa đã xác minh, giữ nguyên các cột nghiệp vụ khác và tăng `version` đúng một
   lần khi hàng thay đổi. Chỉ dọn `feature = 'stem_scratchpad'`, lượt duyệt theo `mon`,
   trạng thái và bằng chứng theo `subject_id`. Không suy ra môn từ văn bản hoặc mã bài đơn lẻ.
5. Đếm lại và so sánh từng khóa, giá trị cần giữ. Kết quả phải có 0 bản ghi đích còn lại,
   0 sai lệch dữ liệu giữ lại và 0 thay đổi khi chạy lần hai. Kiểm thử đồng bộ chen ngang,
   gửi lại, lỗi giữa lô, vị trí tiếp tục và phục hồi. Không ghi thông tin nhận diện vào log.

## Phát hành, phục hồi và điểm dừng

- Trước khi xử lý dữ liệu có thể quay về bản ứng dụng trước. Sau khi bắt đầu xử lý, giữ
  lớp chặn ghi cũ. Nếu sai lệch, dừng lô, giữ bằng chứng kiểm đếm và phục hồi vào DB cô lập.
  So sánh thay đổi mới phát sinh trước khi đề nghị khôi phục có chọn lọc. Không ghi đè
  toàn bộ DB đang chạy. Dữ liệu khách chỉ có trên máy có thể không phục hồi được sau xóa.
- Bản sao cũ phải được kiểm kê theo nơi lưu, ngày hết hạn và người phụ trách. Khi phục hồi
  từ bản cũ, áp lại biện pháp ngăn tái nhập và xác minh trước khi mở ghi. Không kết luận
  đã xóa ở nơi chưa kiểm chứng. Mọi thao tác với production hoặc dữ liệu thật cần quyền riêng.
- Nghiệm thu trên main với build, typecheck, lint, format, test, E2E đầy đủ, kiểm tra
  khả năng truy cập, ảnh và đối soát dữ liệu. Không gọi nhà cung cấp trả phí khi kiểm thử.

## Quyết định ngày 2026-12-17 (chủ dự án ủy quyền "bạn quyết hết")

Chọn theo thứ tự: đúng và an toàn → giữ đường lùi → đơn giản/test được. Ghi cả lý do để đảo
lại được.

1. **Ứng dụng đời sống và phòng trí nhớ: GIỮ.** Là tính năng chung (tiền điện, lãi kép, GPS,
   Method of Loci…), dùng ở Companion và không thuộc riêng bốn môn. Nhãn `stem_laboratory`,
   `stem_formula` chỉ là chủ đề nội dung. _Đường lùi:_ gỡ riêng sau bằng một đặc tả khác.
2. **Thưởng giới thiệu: KHÔNG nới luật.** Điều kiện vẫn là email đã xác minh và (bằng chứng STEM
   đã đạt do máy chủ chấm HOẶC bài thi CEFR đã xác thực). Không thêm hoạt động Lập trình vì tiến
   độ bài Lập trình có phần do máy khách tự khai, mở rộng quyền lợi VIP vào đó dễ bị lạm dụng.
   Người được mời đang chờ thưởng và còn bằng chứng STEM đạt (`PROTECTED_USERS_SQL`) được **giữ
   nguyên** dữ liệu khi dọn. _Đường lùi/xem lại:_ nếu số lượt giới thiệu hoàn tất tụt, thêm
   hoạt động do máy chủ chấm (quiz chặng Lập trình) bằng một đặc tả riêng có test idempotent.
3. **S4 (thiết bị): làm mức BẢO THỦ** — `retiredDeviceData.ts` bỏ dòng bằng chứng/hàng đợi/trạng
   thái của bốn môn trong localStorage, `learningSession` dọn và không liệt kê phiên của bốn môn.
   **Cố ý không đụng** `srs_<uid>` và IndexedDB: kho SRS dùng chung với Tiếng Anh, có bộ đệm bộ nhớ
   làm nguồn sự thật, thẻ cũ đã bị lọc ở mọi đường đọc/ghi và máy chủ sẽ dọn ở S5 (tăng
   `version` để máy khách kéo lại). Tab cũ ghi lại thẻ cũ chỉ tạo rác tạm thời, không hiện ra.
4. **S5 (máy chủ): công cụ `npm run retire:subjects`.** Mặc định chạy khô; chạy tay cần
   `--apply --yes --backup-verified`. **Cập nhật cùng ngày theo lệnh trực tiếp của chủ dự án
   ("cho chạy auto khi deploy xong"):** cuối `scripts/deploy.sh` chạy `--auto` — tự `pg_dump` sáu
   bảng sắp sửa, kiểm file đọc được rồi dọn; không còn gì để dọn thì không làm gì; lỗi chỉ cảnh
   báo, không ghi gì nếu lỗi ở bước sao lưu. Không nằm trong migration. Tắt tạm:
   `SKIP_RETIRE_SUBJECTS=1`. Quy trình ở [runbook](../ops/go-bon-mon-s5-runbook.md).

Chưa kiểm chứng và được ghi rõ: thiết bị không bao giờ mở lại app, origin `hoc-tap.` cũ, bản
sao/sao lưu ngoài hệ thống và thời hạn hết hạn thực tế của chúng (cần người vận hành xác nhận).
