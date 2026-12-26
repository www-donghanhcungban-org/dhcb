---
name: ui-ux
description: 'Quy chuẩn thiết kế UI/UX đỉnh cao và quy trình triển khai giao diện cho Đồng Hành (Personal AI Companion & English Tutor). Bắt buộc kích hoạt khi tạo mới, thiết kế, review hoặc sửa đổi bất kỳ trang (page), layout, modal, form, audio/voice widget, quiz, flashcard, dashboard hay component nào.'
---

# UI/UX — QUY CHUẨN THIẾT KẾ & GIAO DIỆN ĐỒNG HÀNH

## 1. Quy trình

Áp cho `apps/dhcb/src/**` và `apps/hub/src/**`. Trước khi code đọc `docs/ui-ux/decision-contract.json` và profile
app trong `docs/ui-ux/apps/`. Thứ tự: bối cảnh → token & bố cục → đủ 5 trạng thái → vi tương tác → kiểm chứng.

**4 studio của Bạn Đồng Hành** (tab: `STUDIO_TABS_CONFIG` ở
`apps/dhcb/src/components/CompanionStudios/studioTypes.ts`; skill lệch mã thì **mã thắng**):

1. **Trò chuyện** (`StudioDialogue.tsx`): chat + voice. Avatar
   `apps/dhcb/src/components/Companion3D/CyberTutorAvatar3D.tsx` là **Canvas 2D** (không phải WebGL), 15 viseme.
   `CompanionLiveOrb`: Idle → Listening → Thinking → Speaking.
2. **Ghi nhớ** (`StudioCognitive.tsx`): `MetacognitiveJournalCard`, `MemoryPalaceCard`,
   `SubconsciousInsightsCard`, `SocraticDiagnosticsCard`.
3. **Thử thách** (`StudioLabs.tsx`): `PvPArenaCard` + `PvPBattlefieldModal.tsx`, `DebateArenaCard`,
   `StemScratchpadCard` (chỉ nhận ra vài lỗi và đáp số 3 đề mẫu, đừng hứa kiểm hợp lệ tức thì),
   `ArticulatoryPhoneticsVisualizer` và `PronunciationHintsCard` (không điểm), `EchoShadowingCard` (3 pha, không
   điểm), `ScenarioHolodeckCard`.
4. **Kế hoạch** (`StudioProactive.tsx`): `CompanionDailyCards` (≤ 3 thẻ/ngày từ dữ liệu thật),
   `LifeSynthesisDashboard` (chỉ phép đếm), `NeuralMicroCurriculumCard`, cuối là `ActionCanvasBanner` (lối vào
   DUY NHẤT của `/action-canvas`).

**Đã GỠ, đừng dựng lại khi chưa có quyết định mới:** tab "Tổng kết" và bảng điểm 5 miền (điểm bịa; không thêm
điểm/%/xác suất vào khối đếm), thẻ "Studio Điều Phối Agent Tự Trị".
**CHƯA CÓ:** trình tạo ảnh chia sẻ "Story Canvas" (`ViralShareCardGenerator.tsx`).

## 2. Token & a11y

- Chữ, tiêu đề: **AAA** (≥ 7:1). Nút, control, icon: **AA** (≥ 4.5:1). Vùng chạm ≥ 44×44px.
- Nền/viền: `bg-zinc-950`, `bg-zinc-900`, `bg-zinc-900/80`, `border-zinc-800/700`. Chữ: `text-zinc-100/300/400`.
  Nhấn: `bg-accent-500`, `text-accent-400`, `border-accent-500/30`.
- **CẤM** hardcode hex trong component (trừ `text-[#fff]` cho nền cố định tối/nút bên thứ ba).

## 3. Đủ 5 trạng thái

1. **Empty:** lời chào + gợi ý bắt đầu.
2. **Loading:** skeleton đúng kích thước thật (CLS < 0.1).
3. **Loaded.**
4. **Error/Offline:** nguyên nhân + nút thử lại, đường lùi offline.
5. **Validation:** phản hồi tức thì khi nhập/thao tác.

## 4. Vi tương tác

- Nút/card: `hover:border-accent-500/50`, `active:scale-[0.98]`, `disabled:opacity-50
disabled:pointer-events-none`. Focus dùng viền mặc định của `index.css` (token `--focus-ring`, cổng
  `themeContrast.test.ts`); **đừng** tự đặt `ring-accent-500` (Blue sky/Nhi đồng chỉ 2,65–2,70:1).
- Chỉ transition đúng thuộc tính; không `transition-all` (số toàn kho chỉ được giảm:
  `apps/dhcb/src/pages/core/DesignSystem.design.test.ts`). Motion ngắt được, có `motion-reduce:`. Luật
  `:focus-visible` ngoài `@layer` giữ viền hiện tức thì.
- Nút: `buttonClass()` (`packages/core-ui/buttonStyles.ts`): `primary` (MỘT nút mỗi màn) · `secondary` · `outline`
  · `danger`; `ghost` chỉ cho nút dạng chữ. Không tự ghép nền `blue/rose/amber`. Tiêu đề:
  `packages/core-ui/cardStyles.ts` (tiêu đề mục lớn hơn tiêu đề thẻ). Hành động trong lưới thẻ đẩy xuống đáy
  (`flex flex-col` + `mt-auto`). Nội dung dài: `apps/dhcb/src/components/Disclosure.tsx`. Lựa chọn ngang nhau dùng
  `secondary`; nút nhiều dòng dùng `buttonVariantClass()`
  (mẫu `apps/dhcb/src/components/programming/LessonStartButton.tsx`).
- Nút chỉ có icon: `aria-label` + `title`.

## 5. Checklist thiết kế

Không tạo `DESIGN.md`; nguồn sự thật là `apps/dhcb/src/index.css`, `tailwind.config.js`,
`packages/core-ui/theme.ts`.

1. **Mood:** 3 theme (Blue sky mặc định · Xanh đêm · Nhi đồng), không trộn phong cách.
2. **Màu:** màu ngữ nghĩa mới đặt tên vai trò (`--c-success`…) trong `index.css`; xanh lá = đúng, đỏ = lỗi.
3. **Chữ:** h1 `text-2xl font-bold`, h2 `text-xl font-semibold`, thân `text-base`, phụ `text-sm/xs`.
4. **Component:** đủ biến thể (trạng thái + cỡ) ở một chỗ.
5. **Spacing:** thang Tailwind, không `px` tuỳ ý; card cách nhau ≥ `gap-4` mobile, `gap-6` desktop.
6. **Chiều sâu 3 cấp** bằng nền + viền (không shadow nặng): trang `bg-zinc-950` → thẻ `bg-zinc-900
border-zinc-800` → nổi `bg-zinc-900/95 border-zinc-700` + lớp phủ `bg-black/60`.
7. **Không** gradient loè, không du nhập phong cách ngoài 3 theme.
8. **Responsive:** mobile-first; `sm/md/lg/xl` mặc định; tab dưới → sidebar/topbar từ `md`; bảng rộng cuộn ngang
   hoặc rút cột.

## 9. Chống "UI do AI sinh"

(Đã cân nhắc `pbakaus/impeccable`: chỉ nhập tri thức, không cài; luật khác đã loại hoặc có cổng CI.)

### A. Luật

1. Dòng đọc ≤ ~75ch: văn xuôi dài có `max-w-prose` hoặc `max-w-[70ch]`.
2. Khoảng trên tiêu đề LỚN HƠN khoảng dưới.
3. Thân bài `leading-relaxed` (1.5–1.7).
4. **KHÔNG lồng thẻ trong thẻ**: tách bằng khoảng cách, đường kẻ, phân cấp chữ.

### B. Siết

5. Bóng/quầng màu chỉ khi mang nghĩa trạng thái (ghi âm, đang chọn, focus). Không thêm mới ngoài đó; chỗ cũ gỡ
   khi đụng tới.
6. `animate-pulse` chỉ cho skeleton và trạng thái sống thật của Companion.
7. 11px là SÀN, không phải mặc định: link/nút/nav/nhãn/ô bảng dùng `text-sm`.

### C. Kỹ thuật

8. Chỉ animate `transform`, `opacity` (và `grid-template-rows` khi mở/đóng).
9. Không thêm mới nhãn kicker/eyebrow HOA giãn chữ trên tiêu đề.

> **Đã chốt, đừng mở lại:** KHÔNG token hoá hết màu Tailwind gốc. Code mới dùng màu cố định làm màu chữ thì
> **kèm `theme-light:text-<họ>-800/900`** (`slate-700` · `blue/indigo/violet/purple-800` · còn lại `-900`); cổng
> `scripts/fixed-color-contrast-audit.test.ts`.

## 10. Thêm từ `Nutlope/hallmark` (không cài)

### A. Sáu luật (code MỚI và đang sửa; không mở đợt quét)

1. **Cấm `transition-all`**: dùng `transition-colors/transform/opacity` + `duration-200 ease-out`.
2. Không rải `hover:scale-*`: mỗi màn tối đa một cấp phần tử dùng scale, còn lại đổi viền/nền.
3. Mọi `transform`/`animation` có `motion-reduce:` ngay tại chỗ.
4. Focus ring hiện tức thì; ô nhập **không đổi `border-width`** giữa các trạng thái.
5. Ô nhập chừa sẵn chỗ dòng lỗi (`min-h-[1lh]` hoặc `invisible`, không `hidden`).
6. Không toast cho việc đã thấy bằng mắt; toast cho việc ngoài tầm nhìn và **mọi** lỗi.

### B. Khuôn báo cáo rà UI

Mỗi phát hiện 4 ô: **Lỗi** (dẫn số mục) · **Ở đâu** (`file:dòng`) · **Mức** · **Sửa** (một dòng). Xếp theo mức,
kết bằng `N critical · M major · K minor`.

- **critical:** chặn người dùng/phá cổng: rớt tương phản, nút icon thiếu `aria-label`, chạm < 44px, tràn ngang,
  mất focus, thiếu trạng thái lỗi.
- **major:** hardcode màu, thiếu 1 trong 5 trạng thái, animate gây layout, thiếu reduced-motion.
- **minor:** spacing/nhịp lệch, bóng trang trí, `text-[11px]` vô cớ.

## 11. Decision contract

`docs/ui-ux/decision-contract.json` định tuyến quyết định trước khi thiết kế, CI kiểm.

### A. Ưu tiên khi mâu thuẫn

1. Đúng nghiệp vụ/bảo mật/riêng tư/sư phạm. 2. Pattern đang chạy trong repo. 3. `packages/core-ui/theme.css` +
   Tailwind của app (nguồn token). 4. Profile `docs/ui-ux/apps/dhcb.md` / `hub.md`. 5. Skill này. 6. Nguồn ngoài:
   không được tự đổi token, navigation, icon, font, thanh toán hay quyền trạng thái người học.

### B. Query

Mỗi lượt một intent 2–5 từ + ràng buộc (`mobile voice latency`, `payment retry trust`, `kid quiz feedback`…).
Khớp signal trong contract; `must-have` luôn áp; nhiều concern thì tách lượt.

### C. Xác định trước khi chọn pattern

App (DHCB/Hub) · persona/việc · thiết bị/mạng · dạng thông tin · rủi ro chính (hiểu sai, nhầm thao tác, mất tiến
độ, quá tải giác quan, độ trễ, mất focus, mơ hồ thanh toán) · component gần nhất đã có.

### D. Override

Chỉ thêm ràng buộc: `docs/ui-ux/pages/<feature>.md` khi thật cần, ghi lý do nghiệp vụ, rule bị override, phạm vi,
ảnh hưởng a11y/hiệu năng, ngày review.

### E. Tư thế theo ngữ cảnh

- **Đọc/học:** dễ đọc hơn trang trí, progressive disclosure, giữ tập trung.
- **Voice:** trạng thái hiểu được khi tắt motion; người dùng luôn ngắt được.
- **Mobile/mạng yếu:** hiệu năng trước; trạng thái offline/retry/queued; tái ưu tiên thông tin.
- **Trẻ em:** target/chữ rõ, câu đơn giản, ít kích thích.
- **Gamification:** ăn mừng chỉ sau kết quả thật.
- **Thanh toán:** tổng tiền/trạng thái/khôi phục rõ; báo thành công chỉ khi server xác nhận; hành động huỷ tách
  khỏi nút chính.
- **Admin/dữ liệu:** dễ quét, `tabular-nums`.

### F. Form

`type`/`inputMode`/`autocomplete` đúng nghĩa · validate sau blur/submit · nhiều lỗi: tóm tắt focus được, link tới
trường, giữ lỗi inline · read-only khác disabled · draft/autosave chỉ khi spec cho phép.

### G. Điều hướng

Không trộn bottom nav/sidebar/tab cùng cấp · Back/deep-link giữ scroll/filter/draft · đổi route quan trọng thì
focus về heading chính · đích không dùng được thì nói lý do và bước tiếp.

### H. Biểu đồ

Có tiêu đề, đơn vị/khoảng thời gian, bảng/chữ thay thế, giá trị chính xác khi tương tác. Tránh pie nhiều mục, 3D,
hai trục; dữ liệu lớn thì gộp + drill-down.

### I. Kiểm chứng

`npm run check:ui-ux` · `npm run lint` · `npm run typecheck`; đổi hành vi/layout/navigation/auth/thanh toán/trạng
thái học thì chạy thêm E2E và axe.
