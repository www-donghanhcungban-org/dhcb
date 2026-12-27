// seoContent.ts — MỘT sổ cho mọi trang công khai cần được tìm thấy: tiêu đề, mô tả, liên kết con.
// Máy chủ (seoPages.ts) và trình sinh sitemap.xml cùng đọc sổ này nên hai bên không lệch nhau.
// Mô tả lấy từ CHÍNH dữ liệu nội dung (hook bài học, can-do của khoá…), không viết thêm lời hứa.
//
// Đường dẫn phải khớp apps/dhcb/src/lib/programmingRoutes.ts — seoContent.test.ts canh.

import { buildSlugSegment } from '@dhcb/core-learner/outline/slug'
import { SHORT_COURSES } from '@dhcb/subject-programming/courses/registry'
import { PROGRAMMING_LEVELS } from '@dhcb/subject-programming/curriculum'
import { LEARNING_PATHS } from '@dhcb/subject-programming/learningPaths/registry'
import { PROGRAMMING_LESSONS } from '@dhcb/subject-programming/lessons'
import { PROGRAMMING_SPECIALIZATIONS } from '@dhcb/subject-programming/specializations/registry'

export const ENGLISH = '/goc-hoc-tap/english'
export const PROGRAMMING = '/goc-hoc-tap/programming'

export interface SeoPage {
  path: string
  title: string
  description: string
  /** Liên kết con cho bot không chạy JavaScript đi tiếp. */
  links?: { path: string; title: string }[]
}

export interface StorySummary {
  id: string
  titleEn: string
  titleVi: string
  level?: string
}

/** Khoá tra cứu: bỏ phần mô tả `--…` của từng đoạn để URL cũ/thiếu slug vẫn ra đúng trang. */
export function pageKey(pathname: string): string {
  return pathname.replace(/\/+$/, '').replace(/--[^/]*/g, '') || '/'
}

/** Gộp khoảng trắng và cắt ở ranh giới từ — mô tả kết quả tìm kiếm chỉ hiện chừng 160 ký tự. */
export function clip(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${space > 0 ? cut.slice(0, space) : cut}…`
}

const page = (
  path: string,
  title: string,
  description: string,
  links?: SeoPage['links'],
): SeoPage => ({ path, title, description: clip(description), links })

const link = (p: SeoPage) => ({ path: p.path, title: p.title })

function programmingPages(): SeoPage[] {
  const lessons = PROGRAMMING_LESSONS.map((l) =>
    page(`${PROGRAMMING}/bai-hoc/${buildSlugSegment(l.id, l.title)}`, l.title, l.hook),
  )
  const lessonById = new Map(PROGRAMMING_LESSONS.map((l, i) => [l.id, lessons[i]!]))
  const lessonLinks = (ids: string[]) =>
    ids.flatMap((id) => {
      const found = lessonById.get(id)
      return found ? [link(found)] : []
    })

  const levels = PROGRAMMING_LEVELS.map((level) => {
    const units = new Set(level.units.map((u) => u.id))
    return page(
      `${PROGRAMMING}/bac/${buildSlugSegment(level.id, level.name)}`,
      `Lập trình bậc ${level.id.toUpperCase()}: ${level.name}`,
      level.canDo,
      lessonLinks(PROGRAMMING_LESSONS.filter((l) => units.has(l.unitId)).map((l) => l.id)),
    )
  })

  const courses = SHORT_COURSES.map((course) =>
    page(
      `${PROGRAMMING}/khoa-hoc/${buildSlugSegment(course.id, course.title)}`,
      `Khoá ${course.title}`,
      course.canDo,
      lessonLinks(course.chapters.flatMap((c) => c.lessonIds)),
    ),
  )

  const specs: SeoPage[] = []
  const stages: SeoPage[] = []
  for (const spec of PROGRAMMING_SPECIALIZATIONS) {
    const specPath = `${PROGRAMMING}/huong/${buildSlugSegment(spec.id, spec.name)}`
    const own = spec.stages.map((stage) =>
      page(
        `${specPath}/${buildSlugSegment(stage.id, stage.name)}`,
        `${spec.name} — ${stage.name}`,
        stage.canDo,
      ),
    )
    stages.push(...own)
    specs.push(page(specPath, `Hướng ${spec.name}`, spec.tagline, own.map(link)))
  }

  const paths = LEARNING_PATHS.map((path) =>
    page(
      `${PROGRAMMING}/lo-trinh/${buildSlugSegment(path.id, path.title)}`,
      `Lộ trình ${path.title}`,
      path.tagline,
    ),
  )

  return [
    page(
      PROGRAMMING,
      'Học lập trình từ số 0',
      'Lộ trình từ nhập môn tư duy (P1) tới P6 và các hướng chuyên sâu; viết và chạy code ngay trên trình duyệt, AI góp ý bằng tiếng Việt.',
      [...levels, ...courses, ...specs, ...paths].map(link),
    ),
    page(
      `${PROGRAMMING}/gioi-thieu`,
      'Giới thiệu môn Lập trình',
      'Môn Lập trình của Đồng Hành Cùng Bạn gồm những bậc nào, học ra làm được gì và bắt đầu từ đâu.',
    ),
    page(
      `${PROGRAMMING}/huong`,
      'Các hướng lập trình chuyên sâu',
      'Chọn hướng chuyên sâu sau khi vững nền: mỗi hướng gồm bốn chặng có dự án.',
      specs.map(link),
    ),
    page(
      `${PROGRAMMING}/chay-thu`,
      'Chạy thử code trên trình duyệt',
      'Viết và chạy code ngay trên trình duyệt, không cần cài đặt.',
    ),
    ...levels,
    ...courses,
    ...specs,
    ...stages,
    ...paths,
    ...lessons,
  ]
}

function englishPages(stories: StorySummary[]): SeoPage[] {
  const storyPages = stories.map((s) =>
    page(
      `${ENGLISH}/truyen/${buildSlugSegment(s.id, s.titleEn)}`,
      `${s.titleEn} — truyện song ngữ Anh Việt`,
      `Đọc và nghe truyện "${s.titleEn}" (${s.titleVi}) song ngữ Anh – Việt${s.level ? `, trình độ ${s.level}` : ''}.`,
    ),
  )
  const sections = [
    page(
      `${ENGLISH}/lo-trinh`,
      'Lộ trình tiếng Anh CEFR A1–C2',
      'Học tiếng Anh theo sáu bậc CEFR: A1, A2, B1, B2, C1, C2.',
    ),
    page(
      `${ENGLISH}/tro-truyen`,
      'Trò chuyện tiếng Anh với gia sư AI',
      'Hội thoại tiếng Anh, sửa lỗi kèm giải thích tiếng Việt, chấm điểm kiểu IELTS Speaking cuối phiên.',
    ),
    page(
      `${ENGLISH}/luyen-noi`,
      'Luyện nói tiếng Anh song ngữ',
      'Bạn nói, AI trả lời bằng giọng tiếng Anh chuẩn và sửa lỗi bằng giọng tiếng Việt.',
    ),
    page(
      `${ENGLISH}/luyen-viet`,
      'Luyện viết tiếng Anh và chấm điểm',
      'AI chấm bài viết kiểu IELTS, chỉ lỗi và ước lượng band.',
    ),
    page(`${ENGLISH}/luyen-nghe`, 'Luyện nghe tiếng Anh', 'Bài nghe tiếng Anh theo trình độ.'),
    page(
      `${ENGLISH}/tu-dien`,
      'Từ điển Anh – Việt kèm phát âm',
      'Tra từ Anh – Việt có phiên âm, phát âm, trình độ CEFR và ví dụ song ngữ.',
    ),
    page(
      `${ENGLISH}/bai-hoc`,
      'Bài học ngữ pháp và từ vựng tiếng Anh',
      'Bài học ngữ pháp và từ vựng tiếng Anh theo trình độ.',
    ),
    page(
      `${ENGLISH}/cau-thong-dung`,
      'Câu tiếng Anh thông dụng',
      'Mẫu câu giao tiếp tiếng Anh hằng ngày.',
    ),
    page(
      `${ENGLISH}/truyen`,
      'Truyện song ngữ Anh – Việt',
      'Đọc và nghe truyện song ngữ Anh – Việt theo trình độ.',
      storyPages.map(link),
    ),
  ]
  const cefr = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((level) =>
    page(
      `${ENGLISH}/lo-trinh/${level}`,
      `Lộ trình tiếng Anh bậc ${level}`,
      `Học tiếng Anh bậc ${level} theo khung CEFR: từ vựng, ngữ pháp và hội thoại của bậc này.`,
    ),
  )
  sections[0]!.links = cefr.map(link)
  return [
    page(
      ENGLISH,
      'Học tiếng Anh với gia sư AI',
      'Lộ trình CEFR A1–C2, luyện nói, viết, nghe và từ điển. AI sửa lỗi và giải thích bằng tiếng Việt.',
      sections.map(link),
    ),
    ...sections,
    ...cefr,
    ...storyPages,
  ]
}

/** Mọi trang công khai (trừ từ điển — sitemap riêng), theo khoá `pageKey`. */
export function buildSeoPages(stories: StorySummary[]): Map<string, SeoPage> {
  const pages = [
    page(
      '/quyen-rieng-tu',
      'Chính sách quyền riêng tư',
      'Dữ liệu Đồng Hành Cùng Bạn thu thập, cách sử dụng, thời gian lưu giữ và quyền của bạn.',
    ),
    page(
      '/dieu-khoan',
      'Điều khoản sử dụng',
      'Điều kiện tạo tài khoản, cách sử dụng dịch vụ và giới hạn sử dụng AI trên Đồng Hành Cùng Bạn.',
    ),
    page(
      '/goc-hoc-tap',
      'Góc học tập',
      'Các môn học của Đồng Hành Cùng Bạn: Tiếng Anh và Lập trình.',
      [
        { path: ENGLISH, title: 'Tiếng Anh' },
        { path: PROGRAMMING, title: 'Lập trình' },
      ],
    ),
    page(
      '/bat-dau',
      'Bắt đầu theo điều bạn muốn làm',
      'Chọn việc muốn làm trước, không cần tài khoản.',
    ),
    page(
      '/gioi-thieu',
      'Giới thiệu ứng dụng',
      'Các tính năng và cách Đồng Hành Cùng Bạn hỗ trợ việc học.',
    ),
    page(
      '/dong-gop',
      'Đóng góp vì cộng đồng',
      'Đồng Hành Cùng Bạn miễn phí cho mọi người học. Cùng góp sức duy trì và phát triển dự án.',
    ),
    page(
      '/welcome',
      'Nói tiếng Anh với AI — sửa lỗi bằng giọng Việt',
      'Nói tiếng Anh với AI — sai chỗ nào, được giảng lại bằng tiếng Việt. Hội thoại giọng Anh chuẩn.',
    ),
    page(
      '/learn-vietnamese',
      'Learn Vietnamese by Speaking with AI',
      'Practice real Vietnamese conversation with an AI tutor. Mistakes are explained back to you in English, in a real Vietnamese voice.',
    ),
    ...englishPages(stories),
    ...programmingPages(),
  ]
  return new Map(pages.map((p) => [pageKey(p.path), p]))
}

// Trang cần đăng nhập hoặc chỉ có ý nghĩa với một người — không đưa vào kết quả tìm kiếm.
const PRIVATE_PREFIXES = [
  '/login',
  '/reset-password',
  '/trang-ca-nhan',
  '/nang-cap',
  '/ban-dong-hanh',
  '/ban-be',
  '/ket-ban',
  '/nhom-di-chung',
  '/tin-nhan',
  '/ghi-chu',
  '/goc-hoc-tap/on-tap',
  `${ENGLISH}/on-thi`,
  `${ENGLISH}/so-tay-loi-sai`,
  `${ENGLISH}/thu-thach`,
  '/action-canvas',
  '/lich-su-hoc',
  '/tien-do',
  '/cai-dat',
  '/nhiem-vu',
  '/onboarding',
  '/placement',
  '/bat-dau/doi-song',
  '/admin-s',
]

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}
