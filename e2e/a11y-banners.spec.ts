// Ba dải nhắc (khách, gói sắp hết hạn, khuyến mãi sắp hết) ở mọi theme trên điện thoại nhỏ. Không vòng quét
// theo route nào làm chúng hiện ra (xem helpers/banners.ts). Chữ là nội dung nên đo ngưỡng AAA 7:1.
import { test, expect, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { contrastRatio } from '../scripts/lib/contrast'
import type { ThemeName } from './helpers/auth'
import { BANNERS, openBanner, type BannerName } from './helpers/banners'
import { freezeAnimations, waitForStableDom } from './helpers/axe'

const THEMES: ThemeName[] = ['blue-sky', 'dark-blue', 'kid']
const NAMES = Object.keys(BANNERS) as BannerName[]

test.use({ viewport: { width: 360, height: 640 } })

/**
 * Tương phản của chữ với nền thật. Trình duyệt trả màu ở nhiều hệ (rgb, oklab…) nên không tự đọc chuỗi: tô mọi
 * lớp nền từ ngoài vào trong rồi tới chữ lên canvas và đọc điểm ảnh.
 */
async function contrast(el: Locator): Promise<number> {
  const { under, text } = await el.evaluate((node) => {
    const pen = document.createElement('canvas').getContext('2d')!
    const paint = (color: string) => {
      if (!CSS.supports('color', color)) throw new Error(`Không đọc được màu ${color}`)
      pen.fillStyle = color
      pen.fillRect(0, 0, 1, 1)
      return [...pen.getImageData(0, 0, 1, 1).data] as [number, number, number, number]
    }
    const layers: string[] = []
    for (let p: Element | null = node; p; p = p.parentElement)
      layers.unshift(getComputedStyle(p).backgroundColor)
    const under = layers.map(paint).at(-1)!
    if (under[3] !== 255) throw new Error(`Không có lớp nền đặc: ${layers.join(' | ')}`)
    return { under, text: paint(getComputedStyle(node).color) }
  })
  const [r, g, b] = text
  return contrastRatio([r, g, b], [under[0], under[1], under[2]])
}

test('đối chứng: nền trong suốt pha ở oklab được trộn đúng, thiếu nền đặc thì báo', async ({
  page,
}) => {
  await page.setContent(
    '<body style="background:#000"><p style="color:#000;background:color-mix(in oklab, #fff 50%, transparent)">x</p>',
  )
  // Trắng 50% trên đen là xám 128; chữ đen trên đó đạt 5,3:1.
  expect(await contrast(page.locator('p'))).toBeCloseTo(5.32, 1)
  await page.setContent('<p style="background:rgb(0 0 0 / 0.5)">x</p>')
  await expect(contrast(page.locator('p'))).rejects.toThrow(/nền đặc/)
})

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
