# 0779 · Thẻ số hỗ trợ không mất khi rời màn, không lộ cho người sau

Ngày 25/12/2026 · tiếp theo 0774 · đặc tả: mục ⑦ của
`docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md`

Người học gửi một câu có dấu hiệu khủng hoảng cho Bạn Đồng Hành rồi đổi sang màn giọng nói, rời trang hoặc đóng hộp
trợ giúp trong bài trước khi máy chủ trả lời: ứng dụng ngắt kết nối ngay nên thẻ không bao giờ tới. Ngược
lại, trên máy dùng chung, thẻ của người vừa đăng xuất có thể hiện hoặc nằm lại ở trang đăng nhập (có từ 0774). Đợt này
sửa cả hai và các lỗi hiển thị còn lại của lượt rà cuối.

## Đã làm

- **Thẻ gắn với phiên lúc gửi.** Mỗi lần đăng nhập, bấm đăng xuất, phiên bị từ chối hay thẻ trình duyệt khác đăng xuất thì
  số hiệu phiên tăng (`packages/core-ui/sessionEpoch.ts`). Số lúc nhận khác số lúc gửi thì thẻ không hiện ở đâu cả; thẻ đang
  mở, ở hộp chung hay trong trang, được gỡ ngay.
  - **Quyết định: bấm Đăng xuất là ẩn ngay**, không chờ máy chủ trả lời, vì người bấm coi như đã rời máy. Đăng xuất ở thẻ trình
    duyệt khác thì thẻ này chỉ biết khi việc đăng xuất đó xong.
  - Lượt `/api/agent` có thẻ mà phiên đã đổi thì bỏ cả lời đáp, để câu đó không vào Sổ lỗi như câu thường.
  - Khách dùng thử vẫn thấy thẻ của lượt mình. Trình duyệt chặn bộ nhớ vẫn đúng vì số hiệu nằm trong bộ nhớ trang.
  - Chat bỏ hội thoại đang mở khi đổi người dùng; trước đây hội thoại của người trước còn trên màn.
  - Phiên đổi mà vẫn ở màn đó rồi gửi câu mới có thẻ: thẻ mới hiện bình thường, vì số hiệu phiên ghi theo từng thẻ.
- **Tài khoản rời đi thì trang cho khách xem được dựng lại** (`apps/dhcb/src/lib/usePersonKey.ts`). Trước đây đăng xuất ở thẻ
  trình duyệt khác thì chữ người trước đang gõ còn trong ô nhập của bài kiểm chặng, Luyện viết, Chạy thử mã, phỏng vấn
  ngược, Giải thích AI và Hồ sơ bằng chứng. Vẫn là người đó, vẫn là khách đó, hoặc khách
  đăng nhập ở thẻ khác thì không mất chữ nào, bài đang chờ chấm vẫn nhận kết quả.
  Thẻ số hỗ trợ của khách cũng còn khi khách đăng nhập; chỉ mất khi một tài khoản rời đi hoặc bị thay.
- **Máy chủ lỗi khi hỏi lại phiên thì giữ người đang dùng**, không biến họ thành khách. Chỉ đăng xuất hoặc 401 mới là hết phiên.
  Lỗi mạng lúc vừa mở trang thì vào như khách; trước đây kẹt ở màn tải.
- **Thẻ về muộn vẫn hiện, ở hộp chung.** Rời lượt không ngắt kết nối ngay nữa mà nghe thêm, chỉ để nhận thẻ
  (`onLateSafety` ở `apps/dhcb/src/lib/companionApi.ts`). Áp dụng cho cả luồng trả lời lẫn phản hồi lỗi kèm thẻ.
  - Có thẻ, hoặc AI bắt đầu trả lời (máy chủ luôn gửi thẻ trước lời đáp), là ngắt ngay. Trần 30 giây tính từ lúc rời:
    bộ phân loại ở máy chủ chờ tối đa 8 giây, phần còn lại dành cho mạng yếu.
  - Lời đáp, đề xuất và báo lỗi về muộn vẫn bị bỏ như trước, không đọc to, không lẫn sang lượt khác.
  - Đăng xuất hay đổi tài khoản thì ngắt kết nối ngay.
  - Số lượt không đổi: máy chủ vốn chạy hết lượt đã nhận dù ứng dụng ngắt lúc nào.
- **Nút "Dừng" giữ như cũ.** Khi câu đã gửi, nút này chỉ tắt phần đọc; lời đáp và thẻ vẫn hiện trong trang. Bấm Dừng
  lúc còn đang ghi âm hay nhận diện thì chưa có câu nào được gửi nên không có thẻ.
- **Báo lỗi không khuất sau thanh đầu trang khi mất mạng.** Dải "ngoại tuyến" làm thanh đầu trang cao gần gấp đôi; bài
  kiểm chặng và màn giọng nói nay chừa chỗ theo chiều cao đo được thay vì một số cố định. Dải hiện SAU báo lỗi thì vẫn đè
  dòng lỗi, nên bài kiểm chặng báo nổi thêm.
- **Thông báo thành công thay được lỗi cũ** khi còn thẻ trên trang. Trước đây lỗi luôn thắng, nên làm lại thành công mà
  màn hình vẫn báo hỏng. Thông tin chung vẫn nhường lỗi. Vì vậy lời đáp của Bạn Đồng Hành đứt giữa chừng
  nay ghi lỗi ngay trong bong bóng, sau phần chữ đã nhận.
- **Hết lượt theo bộ đếm ở máy không khoá ô gõ nữa.** Ở Chat, bấm "Bắt đầu" khi hết lượt rồi mở hội thoại cũ thì gõ
  được, và lỗi lúc bắt đầu không theo vào hội thoại đó. Luyện nói cũng vậy: báo hết lượt nhưng không khoá nút nào.
- **Chat báo đúng lý do hết lượt**, không còn "Không tải được dữ liệu", "lỗi kết nối" hay nút Thử lại. Nhận ra bằng câu
  chữ của máy chủ; test đọc câu thật nên đổi chữ mà quên giao diện là đỏ.
- **Lỗi ở Chat không chen vào hội thoại khác:** mở hội thoại khác trong lúc chờ thì lỗi chỉ báo nổi.
- **"Thử lại" ở Chat không xoá mất lời đáp cũ:** nút chỉ có khi câu cuối là của người học. Trước đây chấm điểm hỏng rồi bấm
  Thử lại là xoá lời đáp cuối và gửi lại câu cũ.
- **Bạn Đồng Hành:** thẻ về lúc hộp "Minh bạch ngữ cảnh" đang mở thì hiện thêm ở hộp chung, bấm được ngay.

## Còn treo

- Thẻ về đúng lúc trang mới đang tải (đã bấm liên kết, trang cũ còn trên màn) thì hiện ở trang cũ rồi mất cùng trang đó.
  Mọi màn có thẻ trong trang đều vậy.
- Đóng hẳn thẻ trình duyệt hoặc tải lại trang thì không nhận được thẻ.
- Lỗi khác của `/api/agent` không phải hết lượt (AI tạm dừng, quá tần suất) vẫn dùng khung "Không tải được dữ liệu".

## Đường lùi

Hoàn tác PR. Không đổi máy chủ, không đổi dữ liệu.

## Kiểm chứng

- `companionLateSafety.test.tsx` chạy lớp gọi mạng thật với kết nối giả: bốn cách rời lượt, luồng và lỗi 429/500, trần
  thời gian, đăng xuất, đổi tài khoản, hai lượt cùng lúc; sau mỗi ca chỉ lượt còn chờ thẻ được giữ hẹn giờ.
- `safetyNotice.mounted.test.tsx`: bốn cách đổi phiên, với thẻ đang mở và thẻ về sau; khách dùng thử; Chat.
- `e2e/safety-notice.spec.ts` thêm ở 360x640 và 390x844: ba cách rời lượt, bài kiểm và màn giọng nói khi có dải ngoại
  tuyến, trợ giúp trong bài gặp lỗi khi chưa có và đã có thẻ, Chat nhận thẻ kèm lỗi lúc hộp trợ giúp đang mở rồi đóng
  hết sau 12 giây, đăng xuất đang chờ, đăng xuất ở thẻ trình duyệt khác, chữ đang gõ ở năm màn khi đổi người dùng, câu mới sau khi
  đăng nhập lại, dải ngoại tuyến trước và sau báo lỗi, dùng bàn
  phím, hộp Minh bạch ngữ cảnh, luồng đứt giữa chừng.
