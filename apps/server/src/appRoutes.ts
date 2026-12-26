// appRoutes.ts — Những đường dẫn app CÓ THẬT, để máy chủ trả 404 cho phần còn lại.
//
// VÌ SAO: app một trang trả index.html cho mọi địa chỉ, nên địa chỉ bịa vẫn ra 200 ("soft 404") và
// bị công cụ tìm kiếm lập chỉ mục. Trình duyệt vẫn nhận HTML, app tự đưa người dùng về trang chủ.
//
// Sổ này chép theo <Routes> trong apps/dhcb/src/App.tsx (server không import được mã app);
// apps/dhcb/src/lib/appRoutesServer.test.ts canh hai bên khớp nhau.

const ENGLISH = '/goc-hoc-tap/english'
const PROGRAMMING = '/goc-hoc-tap/programming'

// `:x` = đúng một đoạn bất kỳ; `*` ở cuối = mọi phần còn lại (kể cả không có).
const ROUTES = [
  '/',
  '/action-canvas',
  '/admin-s',
  '/ban-be',
  '/ban-dong-hanh',
  '/ban-dong-hanh/ky-uc',
  '/bat-dau',
  '/bat-dau/doi-song',
  '/cai-dat',
  '/dieu-khoan',
  '/dong-gop',
  '/quyen-rieng-tu',
  '/ghi-chu',
  '/ghi-chu/kanban',
  '/gioi-thieu',
  '/ket-ban/:code',
  '/learn-vietnamese',
  '/lich-su-hoc',
  '/login',
  '/luyen-tap',
  '/nang-cap',
  '/nhiem-vu',
  '/nhom-di-chung',
  '/nhom-di-chung/:code',
  '/onboarding',
  '/placement',
  '/reset-password',
  '/tien-do',
  '/tin-nhan',
  '/trang-ca-nhan',
  '/ung-dung-thuc-te',
  '/uu-dai',
  '/uu-dai/:id',
  '/welcome',

  '/goc-hoc-tap',
  '/goc-hoc-tap/on-tap',
  // Chỉ hai môn còn lại; môn đã gỡ thì 404 là đúng.
  ...['english', 'programming'].flatMap((subject) =>
    ['', '/on-tap', '/bai-hoc', '/bai-hoc/:lesson'].map((s) => `/goc-hoc-tap/${subject}${s}`),
  ),

  ...[
    'bai-hoc',
    'cau-thong-dung',
    'lo-trinh',
    'lo-trinh/:level',
    'luyen-nghe',
    'luyen-noi',
    'luyen-viet',
    'on-thi',
    'so-tay-loi-sai',
    'thu-thach',
    'tro-truyen',
    'truyen',
    'truyen/:id',
    'tu-dien',
    'tu-dien/:word',
  ].map((s) => `${ENGLISH}/${s}`),

  ...[
    'bac/:level',
    'bai-hoc/:lesson',
    'chay-thu',
    'du-an',
    'gioi-thieu',
    'huong',
    'huong/:spec',
    'huong/:spec/:stage',
    'khoa-hoc/:course',
    'lo-trinh/:path',
    'lo-trinh/:path/chan-doan',
    'lo-trinh/:path/chang/:stage',
    'on-tap',
  ].map((s) => `${PROGRAMMING}/${s}`),

  // URL cũ đã phát hành — app chuyển hướng phía trình duyệt, không được 404.
  '/agent-ban-dong-hanh',
  '/applied-knowledge',
  '/companion',
  '/dong-hanh',
  '/mo-phong',
  '/phong-luyen-tap',
  '/profile',
  '/programming',
  '/simulators',
  '/workspace',
  // Trụ Công việc cũ → Ghi chú.
  '/cong-viec',
  '/cong-viec-cua-toi',
  '/cong-viec-cuoc-song',
  '/hoc-cong-viec',
  '/work',
  '/work/kanban',
  // Các trụ đã gỡ → trang chủ.
  '/su-nghiep-khoi-nghiep',
  '/su-nghiep',
  '/su-nghiep-cua-toi',
  '/hoc-su-nghiep',
  '/career',
  '/career/interview',
  '/khoi-nghiep',
  '/toi-khoi-nghiep',
  '/hoc-khoi-nghiep',
  '/startup',
  '/startup/canvas',
  '/cuoc-song',
  '/cuoc-song-cua-toi',
  '/hoc-cuoc-song',
  '/life',
  '/life/wheel',
  '/life/wheel-of-life',
  '/life-graph',
  // Tiền tố cũ của môn Anh, Góc học tập và Lập trình (nhận mọi độ sâu).
  ...[
    '/bai-hoc',
    '/cau-thong-dung',
    '/lap-trinh',
    '/lo-trinh-hoc',
    '/luyen-nghe',
    '/luyen-noi',
    '/luyen-viet',
    '/on-thi',
    '/so-tay-loi-sai',
    '/thu-thach',
    '/tro-truyen',
    '/truyen-song-ngu',
    '/tu-dien',
    '/tu-vung',
    '/hoc-tieng-anh',
    '/tieng-anh',
    '/english',
    '/mon-hoc',
    '/subjects',
    '/phong-hoc',
    '/hoc-mon-hoc',
  ].map((prefix) => `${prefix}/*`),
]

const PATTERNS = ROUTES.map((route) => route.split('/').filter(Boolean))

function matches(pattern: string[], segments: string[]): boolean {
  const open = pattern[pattern.length - 1] === '*'
  const fixed = open ? pattern.length - 1 : pattern.length
  if (open ? segments.length < fixed : segments.length !== fixed) return false
  return pattern.slice(0, fixed).every((part, i) => part.startsWith(':') || part === segments[i])
}

/** So khớp như React Router: không phân biệt hoa thường, bỏ qua dấu `/` thừa ở cuối. */
export function isKnownAppPath(pathname: string): boolean {
  const segments = pathname.toLowerCase().split('/').filter(Boolean)
  return PATTERNS.some((pattern) => matches(pattern, segments))
}
