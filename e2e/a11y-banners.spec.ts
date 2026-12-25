// Ba dải nhắc (khách, gói sắp hết hạn, khuyến mãi sắp hết) ở mọi theme trên điện thoại nhỏ. Không vòng quét
// theo route nào làm chúng hiện ra (xem helpers/banners.ts). Chữ là nội dung nên đo ngưỡng AAA 7:1.
import { test, expect, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { contrastRatio, parseCssColor } from '../scripts/lib/contrast'
import type { ThemeName } from './helpers/auth'
import { BANNERS, openBanner, type BannerName } from './helpers/banners'
import { freezeAnimations, waitForStableDom } from './helpers/axe'

const THEMES: ThemeName[] = ['blue-sky', 'dark-blue', 'kid']
const NAMES = Object.keys(BANNERS) as BannerName[]

test.use({ viewport: { width: 360, height: 640 } })

/** Tương phản của chữ với nền thật: trộn mọi lớp nền trong suốt từ trong ra tới lớp đặc đầu tiên. */
async function contrast(el: Locator): Promise<number> {
  const { color, layers } = await el.evaluate((node) => {
    const layers: string[] = []
    for (let p: Element | null = node; p; p = p.parentElement)
      layers.push(getComputedStyle(p).backgroundColor)
    return { color: getComputedStyle(node).color, layers }
  })
  const read = (css: string) => {
    const alpha = /[,/]\s*([\d.]+)\s*\)$/.exec(/^rgba|\//.test(css) ? css : '')?.[1]
    const [r, g, b] = (css.match(/[\d.]+/g) ?? []).map(Number)
    const rgb = parseCssColor(css) ?? ([r ?? 0, g ?? 0, b ?? 0] as const)
    return { rgb, alpha: alpha === undefined ? 1 : Number(alpha) }
  }
  const stack = layers.map(read)
  const solid = stack.findIndex((l) => l.alpha === 1)
  expect(solid, `phải có một lớp nền đặc: ${layers.join(' | ')}`).toBeGreaterThanOrEqual(0)
  let under = stack[solid]!.rgb
  for (const { rgb, alpha } of stack.slice(0, solid).reverse()) {
    const mix = (i: 0 | 1 | 2) => rgb[i] * alpha + under[i] * (1 - alpha)
    under = [mix(0), mix(1), mix(2)]
  }
  return contrastRatio(read(color).rgb, under)
}

for (const theme of THEMES)
  for (const name of NAMES)
    test(`dải ${name}: đọc được, theme=${theme}`, async ({ page }, info) => {
      const banner = await openBanner(page, name, theme)
      await freezeAnimations(page)
      await waitForStableDom(page)
      await page.screenshot({ path: info.outputPath(`dai-${name}-${theme}.png`) })

      // Dải nổi mà nền trong suốt thì chữ của trang bên dưới lẫn vào chữ của dải.
      const look = await banner.evaluate((el) => {
        const { position, backgroundColor } = getComputedStyle(el)
        return { floating: position === 'fixed', translucent: /^rgba|\//.test(backgroundColor) }
      })
      expect.soft(look.floating && look.translucent, 'dải nổi phải có nền đặc').toBe(false)

      const text = banner.locator('p')
      const measured: Record<string, number> = { chữ: await contrast(text) }
      const action = text.locator('a, button')
      if (await action.count()) {
        measured['liên kết'] = await contrast(action)
        await action.hover()
        measured['liên kết khi rê chuột'] = await contrast(action)
      }
      const close = banner.getByRole('button', { name: 'Đóng thông báo' })
      const icon = { 'nút đóng': await contrast(close) }
      await close.hover()
      Object.assign(icon, { 'nút đóng khi rê chuột': await contrast(close) })
      for (const [what, ratio] of Object.entries(measured))
        expect.soft(ratio, `${what} là nội dung: AAA`).toBeGreaterThanOrEqual(7)
      for (const [what, ratio] of Object.entries(icon))
        expect.soft(ratio, `${what}: AA`).toBeGreaterThanOrEqual(4.5)

      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    })
