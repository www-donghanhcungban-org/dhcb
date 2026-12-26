// Đóng vai mở cho mọi tài khoản (docs/specs/2026-12-26-mien-phi-va-dong-gop.md AC-2).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RolePlayToolbar } from './RolePlayToolbar'

const ve = (enabled: boolean) =>
  renderToStaticMarkup(
    <RolePlayToolbar
      isA
      enabled={enabled}
      canRecord
      rolePlay={null}
      rolePicker
      setRolePicker={() => {}}
      speakerName={(role) => (role === 'A' ? 'An' : 'Bình')}
      startRolePlay={async () => {}}
      stopRolePlay={() => {}}
    />,
  )

describe('RolePlayToolbar', () => {
  it('hiện chọn vai, không ổ khoá hay lời mời nâng cấp', () => {
    const html = ve(true)
    expect(html).toContain('Đóng vai')
    expect(html).toContain('An')
    expect(html).toContain('Bình')
    expect(html).not.toMatch(/VIP|Nâng cấp/)
  })

  it('admin tắt tính năng → không có nút nào', () => {
    expect(ve(false)).toBe('')
  })
})
