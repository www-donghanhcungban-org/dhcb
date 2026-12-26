// specializations/unitSpecs.ts — chương P6 thuộc hướng nào, kèm TÊN hướng.
//
// Trang bậc chỉ cần tên hướng để chia nhóm 225 chương; import `registry.ts` ở đó sẽ kéo theo toàn
// bộ dữ liệu 14 hướng (~48 kB gzip). Test canh tên ở đây khớp registry.
import type { ProgrammingUnit } from '../curriculum.js'
import { SPEC_STAGE_UNITS } from './stageUnits.js'
import type { SpecializationId } from './types.js'

export const SPEC_NAMES: Record<SpecializationId, string> = {
  web: 'Lập trình Web',
  mobile: 'Ứng dụng di động',
  backend: 'Backend & Hệ phân tán',
  data: 'Dữ liệu & Phân tích',
  ai: 'Trí tuệ nhân tạo & Học máy',
  devops: 'DevOps, Cloud & SRE',
  security: 'An toàn thông tin',
  systems: 'Lập trình hệ thống',
  game: 'Lập trình Game',
  embedded: 'Nhúng & IoT',
  desktop: 'Ứng dụng Desktop & Công cụ',
  architecture: 'Kiến trúc hệ thống & Đặc tả cho AI thi hành',
  algo: 'Thuật toán & Giải quyết vấn đề',
  mathforcode: 'Toán học cho Lập trình',
}

const SPEC_IDS = Object.keys(SPEC_NAMES) as SpecializationId[]

// Chương dùng chung nhiều hướng thì tính vào hướng khai trước.
const unitToSpec = new Map<string, SpecializationId>()
for (const [stageId, unitIds] of Object.entries(SPEC_STAGE_UNITS)) {
  const spec = SPEC_IDS.find((id) => stageId.startsWith(`${id}-s`))
  if (!spec) continue // chặng riêng của lộ trình (vd `principal-s1`)
  for (const unitId of unitIds) if (!unitToSpec.has(unitId)) unitToSpec.set(unitId, spec)
}

export interface SpecUnitGroup {
  id: SpecializationId | 'khac'
  title: string
  units: ProgrammingUnit[]
}

/** Chia chương theo hướng, giữ thứ tự; chương không thuộc hướng nào vào nhóm cuối. */
export function groupUnitsBySpec(units: ProgrammingUnit[]): SpecUnitGroup[] {
  const groups: SpecUnitGroup[] = SPEC_IDS.map((id) => ({
    id,
    title: SPEC_NAMES[id],
    units: units.filter((u) => unitToSpec.get(u.id) === id),
  }))
  groups.push({
    id: 'khac',
    title: 'Chương dùng cho lộ trình riêng',
    units: units.filter((u) => !unitToSpec.has(u.id)),
  })
  return groups.filter((g) => g.units.length > 0)
}
