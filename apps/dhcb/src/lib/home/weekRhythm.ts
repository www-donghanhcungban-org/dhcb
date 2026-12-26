// apps/dhcb/src/lib/home/weekRhythm.ts — Hàm THUẦN dựng dữ liệu cho `WeekRhythm` (P1-5).
//
// Đặc tả: docs/specs/2026-09-17-redesign-trang-chu-thi-hanh.md §P1-5 (lệnh 7).
//
// "Tuần này N/7 ngày" đếm SỐ NGÀY CÓ HỌC — không phải phần trăm, không phải so mục tiêu
// tuần (mục tiêu tuần vẫn ở `/tien-do`, xem `weeklyGoal.ts`). Chấm "done" chỉ vẽ khi
// `DayActivity.active` THẬT (không vẽ ✓ giả) — cùng nguyên tắc với `WeeklyGoalCelebration`.
import type { DayActivity } from '../stats'

export type DayDot = 'done' | 'missed' | 'today-pending' | 'future'

export interface WeekRhythmModel {
  dots: DayDot[] // luôn length 7, index 0 = T2
  daysDone: number // 0..7
  latestBadge?: { id: string; label: string }
  visible: boolean // false = không render gì
}

export interface BuildWeekRhythmInput {
  weekDays: DayActivity[] // getWeekDays(uid): T2 → hôm nay (đã trôi qua, kể cả hôm nay)
  todayIndex: number // 0..6 — vị trí hôm nay trong tuần (0 = T2)
  streak: number
  latestBadge: { id: string; label: string } | null
}

export function buildWeekRhythm(input: BuildWeekRhythmInput): WeekRhythmModel {
  const { weekDays, todayIndex, streak, latestBadge } = input

  const dots: DayDot[] = []
  for (let i = 0; i < 7; i++) {
    if (i < todayIndex) {
      // Ngày đã qua (trước hôm nay): có trong weekDays nếu app đã ghi nhận.
      dots.push(weekDays[i]?.active ? 'done' : 'missed')
    } else if (i === todayIndex) {
      dots.push(weekDays[i]?.active ? 'done' : 'today-pending')
    } else {
      dots.push('future')
    }
  }

  const daysDone = dots.filter((d) => d === 'done').length
  const weekEmpty = daysDone === 0
  const visible = !(weekEmpty && streak === 0)

  return {
    dots,
    daysDone,
    latestBadge: latestBadge ?? undefined,
    visible,
  }
}
