import { describe, expect, it } from 'vitest'
import { getProgrammingLevel, nhomUnitTheoTrack } from '../curriculum.js'
import { PROGRAMMING_SPECIALIZATIONS } from './registry.js'
import { groupUnitsBySpec, SPEC_NAMES } from './unitSpecs.js'

describe('unitSpecs', () => {
  it('tên hướng khớp registry', () => {
    expect(SPEC_NAMES).toEqual(
      Object.fromEntries(PROGRAMMING_SPECIALIZATIONS.map((s) => [s.id, s.name])),
    )
  })

  it('mọi chương chuyên sâu của P6 nằm trong đúng một nhóm', () => {
    const units = nhomUnitTheoTrack(getProgrammingLevel('p6')!.units).find(
      (n) => n.track.macDinh,
    )!.units
    const groups = groupUnitsBySpec(units)
    const grouped = groups.flatMap((g) => g.units.map((u) => u.id))
    expect([...grouped].sort()).toEqual(units.map((u) => u.id).sort())
    expect(groups.length).toBeGreaterThanOrEqual(14)
  })
})
