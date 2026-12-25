# 0779 · Thẻ số hỗ trợ không mất khi người học rời màn

Ngày 25/12/2026 · chồng lên 0774 và 0775 · đặc tả: mục ⑦ của
`docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md`

Người học gửi một câu có dấu hiệu khủng hoảng cho Bạn Đồng Hành rồi đổi sang màn giọng nói, rời trang hoặc đóng hộp
trợ giúp trong bài trước khi máy chủ trả lời: ứng dụng ngắt kết nối ngay nên thẻ không bao giờ tới. Đợt này sửa chỗ
đó và các lỗi hiển thị còn lại của lượt rà cuối.

## Đã làm

- **Thẻ về muộn vẫn hiện, ở hộp chung.** Rời lượt không ngắt kết nối ngay nữa mà nghe thêm, chỉ để nhận thẻ
  (`onLateSafety` ở `apps/dhcb/src/lib/companionApi.ts`). Áp dụng cho cả luồng trả lời lẫn phản hồi lỗi kèm thẻ.
  - Có thẻ, hoặc AI bắt đầu trả lời (máy chủ luôn gửi thẻ trước lời đáp), là ngắt ngay. Trần 30 giây tính từ lúc rời:
    bộ phân loại ở máy chủ chờ tối đa 8 giây, phần còn lại dành cho mạng yếu.
  - Lời đáp, đề xuất và báo lỗi về muộn vẫn bị bỏ như trước, không đọc to, không lẫn sang lượt khác.
  - Đăng xuất hay đổi tài khoản thì thẻ của người trước không hiện. Trình duyệt chặn bộ nhớ nên không phân biệt được
    phiên thì cũng không chờ.
  - Số lượt không đổi: máy chủ vốn chạy hết lượt đã nhận dù ứng dụng ngắt lúc nào.
- **Nút "Dừng" giữ như cũ.** Khi câu đã gửi, nút này chỉ tắt phần đọc; lời đáp và thẻ vẫn hiện trong trang. Bấm Dừng
  lúc còn đang ghi âm hay nhận diện thì chưa có câu nào được gửi nên không có thẻ.
- **Báo lỗi không khuất sau thanh đầu trang khi mất mạng.** Dải "ngoại tuyến" làm thanh đầu trang cao gần gấp đôi; bài
  kiểm chặng và màn giọng nói nay chừa chỗ theo chiều cao đo được thay vì một số cố định.
- **Thông báo thành công thay được lỗi cũ** khi còn thẻ trên trang. Trước đây lỗi luôn thắng, nên làm lại thành công mà
  màn hình vẫn báo hỏng. Thông tin chung vẫn nhường lỗi.
- **Hết lượt theo bộ đếm ở máy không khoá ô gõ nữa.** Ở Chat, bấm "Bắt đầu" khi hết lượt rồi mở hội thoại cũ thì gõ
  được, và lỗi lúc bắt đầu không theo vào hội thoại đó. Luyện nói cũng vậy: báo hết lượt nhưng không khoá nút nào.
- **Chat báo đúng lý do hết lượt**, không còn "Không tải được dữ liệu", "lỗi kết nối" hay nút Thử lại. Nhận ra bằng câu
  chữ của máy chủ; test đọc câu thật nên đổi chữ mà quên giao diện là đỏ.

## Còn treo

- Thẻ về đúng lúc trang mới đang tải (đã bấm liên kết, trang cũ còn trên màn) thì hiện ở trang cũ rồi mất cùng trang đó.
  Mọi màn có thẻ trong trang đều vậy.
- Đóng hẳn thẻ trình duyệt hoặc tải lại trang thì không nhận được thẻ.
- Lỗi khác của `/api/agent` không phải hết lượt (AI tạm dừng, quá tần suất) vẫn dùng khung "Không tải được dữ liệu".

## Đường lùi

Hoàn tác PR. Không đổi máy chủ, không đổi dữ liệu.

## Kiểm chứng

- `companionLateSafety.test.tsx` chạy lớp gọi mạng thật với kết nối giả: bốn cách rời lượt, luồng và lỗi 429/500, trần
  thời gian, đăng xuất, đổi tài khoản, hai lượt cùng lúc; sau mỗi ca không còn kết nối hay hẹn giờ nào. 18/27 ca đỏ trên
  bản trước.
- `e2e/safety-notice.spec.ts` thêm ở 360x640 và 390x844: ba cách rời lượt, bài kiểm và màn giọng nói khi có dải ngoại
  tuyến, trợ giúp trong bài gặp lỗi khi chưa có và đã có thẻ, Chat nhận thẻ kèm lỗi lúc hộp trợ giúp đang mở rồi đóng
  hết sau 12 giây.
