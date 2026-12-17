// navTree — CÂY điều hướng dùng chung: mỗi mục điều hướng có thể có mục con ĐÓNG/MỞ được.
//
// Vì sao có file này: trước đây sidebar là danh sách PHẲNG, nên muốn vào môn Toán phải đi
// hai chặng (bấm "Góc học tập" → chờ trang danh sách tải → bấm thẻ môn). Các môn học là nơi
// người dùng ở lâu nhất, mà lại nằm sâu nhất. Nay mục cha mở ra ngay trong thanh điều hướng.
//
// Dữ liệu để RIÊNG khỏi component (DesktopSidebar.tsx) vì hai lý do: cây này còn dùng cho
// thanh điều hướng khác khi cần, và phần logic đóng/mở là hàm thuần nên test được mà không
// phải dựng React.
import {
  BookMarked,
  BookOpen,
  BookText,
  Code2,
  Dumbbell,
  Headphones,
  Languages,
  Mic,
  MessagesSquare,
  NotebookPen,
  PenLine,
  Quote,
  Route as RouteIcon,
  Swords,
  type LucideIcon,
} from 'lucide-react'
import { ENGLISH_PATHS, underPrefix } from './navPaths'
import { PROGRAMMING_PREFIX } from './programmingRoutes'
import {
  duongDanBaiHocAnh,
  duongDanCauThongDung,
  duongDanLuyenNghe,
  duongDanLuyenNoi,
  duongDanLuyenViet,
  duongDanLoTrinh,
  duongDanOnThi,
  duongDanSoTayLoiSai,
  duongDanThuThach,
  duongDanTroTruyen,
  duongDanTruyen,
  duongDanTuDien,
} from './englishRoutes'

/** Một mục CON trong nhóm đóng/mở được. */
export interface NavChild {
  /** Nhãn hiển thị. */
  label: string
  icon: LucideIcon
  /** Đường dẫn trong app. Bỏ trống khi dùng `subjectId` (trụ Học tập có thể ở origin khác). */
  to?: string
  /** Id môn học — render bằng <SubjectsLink>, xem lib/subjectsHost.ts. */
  subjectId?: string
  /** Tiền tố đường dẫn làm mục con này sáng. */
  paths: readonly string[]
  /**
   * Cặp `khoá=giá trị` trên query string mà mục con này cần THÊM để sáng (vd `lop=9`). Dùng cho
   * các mục "theo lớp": chúng chung một đường dẫn, không có query thì cả dãy lớp cùng sáng và cùng
   * mang `aria-current="page"` — trình đọc màn hình báo 8 "trang hiện tại" một lúc.
   */
  query?: readonly [string, string]
  /**
   * Mục con CẤP 2 (mở/đóng được). [Slice 02] Công cụ của môn Tiếng Anh nằm dưới mục "Tiếng Anh"
   * trong nhóm Góc học tập — quyết định chủ dự án 2026-09-15: "di chuyển, không xoá".
   */
  children?: readonly NavChild[]
}

/**
 * Công cụ của môn Tiếng Anh — cấp 2 dưới mục "Tiếng Anh" trong nhóm Góc học tập.
 *
 * [Slice 03] Đủ 12 công cụ có trang riêng, theo THỨ TỰ LUỒNG HỌC (lộ trình → bài → 4 kỹ năng →
 * tra cứu → ôn → thử thách). Trước đây 6 công cụ trong số này nằm dưới "Luyện tập" (đa môn) —
 * sai ngữ nghĩa và làm đứng ở /tro-truyen sáng nhầm "Luyện tập". Không đưa /placement (một lần),
 * /cai-dat (cài đặt môn) và /tu-vung/:word (trang con Từ điển) lên sidebar — chúng ở trang tổng
 * quan/breadcrumb. Xem docs/specs/2026-09-15-goc-hoc-tap-03-04-*.md §2.1.
 */
export const ENGLISH_CHILDREN: NavChild[] = [
  { label: 'Lộ trình CEFR', icon: RouteIcon, to: duongDanLoTrinh(), paths: [duongDanLoTrinh()] },
  {
    label: 'Bài hội thoại mẫu',
    icon: BookOpen,
    to: duongDanBaiHocAnh(),
    paths: [duongDanBaiHocAnh()],
  },
  {
    label: 'Trò chuyện',
    icon: MessagesSquare,
    to: duongDanTroTruyen(),
    paths: [duongDanTroTruyen()],
  },
  { label: 'Luyện nói', icon: Mic, to: duongDanLuyenNoi(), paths: [duongDanLuyenNoi()] },
  { label: 'Luyện viết', icon: PenLine, to: duongDanLuyenViet(), paths: [duongDanLuyenViet()] },
  { label: 'Luyện nghe', icon: Headphones, to: duongDanLuyenNghe(), paths: [duongDanLuyenNghe()] },
  { label: 'Từ điển', icon: BookMarked, to: duongDanTuDien(), paths: [duongDanTuDien()] },
  {
    label: 'Câu thông dụng',
    icon: Quote,
    to: duongDanCauThongDung(),
    paths: [duongDanCauThongDung()],
  },
  {
    label: 'Truyện song ngữ',
    icon: BookText,
    to: duongDanTruyen(),
    paths: [duongDanTruyen()],
  },
  {
    label: 'Sổ tay lỗi sai',
    icon: NotebookPen,
    to: duongDanSoTayLoiSai(),
    paths: [duongDanSoTayLoiSai()],
  },
  { label: 'Ôn thi', icon: Dumbbell, to: duongDanOnThi(), paths: [duongDanOnThi()] },
  { label: 'Thử thách', icon: Swords, to: duongDanThuThach(), paths: [duongDanThuThach()] },
]

/** Mục con của "Góc học tập" — hai môn đang mở. */
export const SUBJECT_CHILDREN: NavChild[] = [
  {
    label: 'Tiếng Anh',
    icon: Languages,
    subjectId: 'english',
    paths: ENGLISH_PATHS,
    children: ENGLISH_CHILDREN,
  },
  {
    label: 'Lập trình',
    icon: Code2,
    subjectId: 'programming',
    paths: [PROGRAMMING_PREFIX, '/lap-trinh'],
  },
]

const STORAGE_KEY = 'ui_sidebar_groups'

/** Nhóm nào đang MỞ (đọc từ localStorage). Hỏng/không đọc được → coi như chưa có nhóm nào. */
export function readOpenGroups(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string')
  } catch {
    // localStorage bị chặn hoặc JSON hỏng: mở mặc định, không làm vỡ trang.
    return []
  }
}

export function writeOpenGroups(ids: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // Không lưu được thì vẫn đóng/mở được trong phiên hiện tại — chỉ mất tính ghi nhớ.
  }
}

/** Bật/tắt một nhóm trong danh sách đang mở (hàm THUẦN — dễ test, không đụng storage). */
export function toggleGroup(open: readonly string[], id: string): string[] {
  return open.includes(id) ? open.filter((x) => x !== id) : [...open, id]
}

/**
 * Nhóm có mục con nào khớp đường dẫn hiện tại không.
 *
 * Dùng để TỰ MỞ nhóm chứa trang đang xem: người dùng phải thấy mình đang đứng ở đâu trong
 * cây, kể cả khi vào thẳng bằng URL.
 */
export function groupContainsPath(children: readonly NavChild[], pathname: string): boolean {
  return children.some(
    (c) =>
      c.paths.some((p) => underPrefix(pathname, p)) ||
      (c.children ? groupContainsPath(c.children, pathname) : false),
  )
}

/** Mục con này (hoặc một mục cấp 2 của nó) có khớp đường dẫn hiện tại không. Mục có `query`
 *  phải khớp thêm tham số đó trên `search` (`location.search`, có hoặc không có dấu `?`). */
export function childIsActive(child: NavChild, pathname: string, search = ''): boolean {
  if (!child.paths.some((p) => underPrefix(pathname, p))) return false
  if (!child.query) return true
  const [khoa, giaTri] = child.query
  return new URLSearchParams(search).get(khoa) === giaTri
}
