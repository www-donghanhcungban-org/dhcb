// Test WebMCP: (1) công cụ chỉ ĐỌC + ĐIỀU HƯỚNG và chặn đầu vào xấu; (2) component chỉ đăng ký khi
// trình duyệt có WebMCP, đăng ký đúng một lần và gỡ khi rời cây.
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WebMcpTools from '../components/WebMcpTools'
import {
  buildWebMcpTools,
  getModelContext,
  registerWebMcpTools,
  WEBMCP_PAGES,
  type WebMcpContext,
  type WebMcpTool,
} from './webMcp'

// Bọc getModelContext bằng spy (giữ nguyên hành vi thật): component chỉ gọi nó sau khi nạp động
// lib/webMcp, nên "không gọi" chứng minh được là không nạp/đăng ký gì khi trình duyệt thiếu WebMCP
// — assert `getModelContext() === null` đơn thuần luôn đúng dù component hỏng (AUD-TEST-003).
vi.mock('./webMcp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./webMcp')>()
  return { ...actual, getModelContext: vi.fn(actual.getModelContext) }
})

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

function tool(tools: WebMcpTool[], name: string): WebMcpTool {
  const t = tools.find((x) => x.name === name)
  if (!t) throw new Error(`thiếu công cụ ${name}`)
  return t
}

describe('buildWebMcpTools', () => {
  it('đủ 4 công cụ, mỗi cái có name/description/inputSchema object và khai chỉ-đọc', () => {
    const tools = buildWebMcpTools(() => {})
    expect(tools.map((t) => t.name)).toEqual([
      'list_subjects',
      'open_subject',
      'open_page',
      'lookup_word',
    ])
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(20)
      expect(t.inputSchema.type).toBe('object')
      expect(t.annotations?.readOnlyHint).toBe(true)
    }
  })

  it('list_subjects trả môn THẬT của sổ môn học, không điều hướng', async () => {
    const navigate = vi.fn()
    const res = await tool(buildWebMcpTools(navigate), 'list_subjects').execute({})
    const subjects = JSON.parse(res.content[0]!.text) as { id: string; path: string }[]
    expect(subjects.map((s) => s.id)).toEqual(
      expect.arrayContaining(['english', 'programming', 'mathematics']),
    )
    expect(subjects.find((s) => s.id === 'english')?.path).toBe('/goc-hoc-tap/english')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('open_subject: mã hợp lệ → điều hướng đúng; mã lạ/độc hại → lỗi, KHÔNG điều hướng', async () => {
    const navigate = vi.fn()
    const open = tool(buildWebMcpTools(navigate), 'open_subject')
    await open.execute({ subject_id: 'physics' })
    expect(navigate).toHaveBeenLastCalledWith('/goc-hoc-tap/physics')

    navigate.mockClear()
    for (const bad of ['../../admin', 'physics/../x', 'toString', '', 42, undefined]) {
      const res = await open.execute({ subject_id: bad })
      expect(res.isError, String(bad)).toBe(true)
    }
    expect(navigate).not.toHaveBeenCalled()
  })

  it('open_page: chỉ nhận khoá trong bảng cứng, không nhận đường dẫn tự do', async () => {
    const navigate = vi.fn()
    const open = tool(buildWebMcpTools(navigate), 'open_page')
    await open.execute({ page: 'review' })
    expect(navigate).toHaveBeenLastCalledWith(WEBMCP_PAGES.review.path)

    navigate.mockClear()
    for (const bad of ['/admin', 'https://evil.example', 'javascript:alert(1)', 'admin']) {
      expect((await open.execute({ page: bad })).isError, bad).toBe(true)
    }
    expect(navigate).not.toHaveBeenCalled()
  })

  it('mọi trang trong bảng là route công khai, không có /admin hay /api', () => {
    for (const { path } of Object.values(WEBMCP_PAGES)) {
      expect(path.startsWith('/')).toBe(true)
      expect(path).not.toMatch(/admin|\/api/)
    }
  })

  it('lookup_word: chuẩn hoá chữ thường + mã hoá URL; chặn ký tự đổi được đường dẫn', async () => {
    const navigate = vi.fn()
    const lookup = tool(buildWebMcpTools(navigate), 'lookup_word')
    await lookup.execute({ word: '  Improve ' })
    expect(navigate).toHaveBeenLastCalledWith('/goc-hoc-tap/english/tu-dien/improve')
    await lookup.execute({ word: 'ice cream' })
    expect(navigate).toHaveBeenLastCalledWith('/goc-hoc-tap/english/tu-dien/ice%20cream')

    navigate.mockClear()
    for (const bad of ['../admin', 'a/b', 'a?x=1', 'a#b', '', ' ', '1abc', 'x'.repeat(61), 7]) {
      expect((await lookup.execute({ word: bad })).isError, String(bad)).toBe(true)
    }
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('getModelContext', () => {
  const ctx: WebMcpContext = { registerTool: vi.fn() }

  it('ưu tiên document.modelContext, lùi về navigator.modelContext, không có → null', () => {
    const doc = { modelContext: ctx } as unknown as Document
    const nav = { modelContext: { registerTool: vi.fn() } } as unknown as Navigator
    expect(getModelContext(doc, nav)).toBe(ctx)
    expect(getModelContext({} as Document, nav)).toBe(nav.modelContext)
    expect(getModelContext({} as Document, {} as Navigator)).toBeNull()
  })

  it('modelContext thiếu registerTool (polyfill hỏng) → coi như không có', () => {
    const doc = { modelContext: {} } as unknown as Document
    expect(getModelContext(doc, {} as Navigator)).toBeNull()
  })
})

describe('registerWebMcpTools', () => {
  it('đăng ký đủ công cụ kèm signal; chịu được cả bản trả Promise lẫn void', () => {
    const calls: { name: string; signal?: AbortSignal }[] = []
    const ctx: WebMcpContext = {
      registerTool: (t, o) => {
        calls.push({ name: t.name, signal: o?.signal })
        return calls.length % 2 === 0 ? Promise.resolve() : undefined
      },
    }
    const controller = new AbortController()
    expect(registerWebMcpTools(ctx, () => {}, controller.signal)).toBe(4)
    expect(calls).toHaveLength(4)
    expect(calls.every((c) => c.signal === controller.signal)).toBe(true)
  })

  it('một công cụ ném lỗi (đồng bộ hoặc Promise reject) không cản các công cụ còn lại', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const seen: string[] = []
    const ctx: WebMcpContext = {
      registerTool: (t) => {
        seen.push(t.name)
        if (t.name === 'list_subjects') throw new Error('đồng bộ')
        if (t.name === 'open_subject') return Promise.reject(new Error('bất đồng bộ'))
        return undefined
      },
    }
    registerWebMcpTools(ctx, () => {}, new AbortController().signal)
    await Promise.resolve()
    await Promise.resolve()
    expect(seen).toHaveLength(4)
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})

describe('<WebMcpTools />', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    vi.mocked(getModelContext).mockClear()
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    Reflect.deleteProperty(document, 'modelContext')
    Reflect.deleteProperty(navigator, 'modelContext')
  })

  const flush = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

  function Where() {
    return <span data-testid="where">{useLocation().pathname}</span>
  }

  it('không có WebMCP → không đăng ký, không lỗi', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await act(async () => {
      root.render(
        <MemoryRouter>
          <WebMcpTools />
        </MemoryRouter>,
      )
    })
    await flush()
    // Không nạp động, không hỏi ngữ cảnh, không cảnh báo: trình duyệt thường không tốn gì.
    expect(vi.mocked(getModelContext)).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('modelContext có nhưng thiếu registerTool → coi như không có WebMCP', async () => {
    Reflect.set(document, 'modelContext', {})
    await act(async () => {
      root.render(
        <MemoryRouter>
          <WebMcpTools />
        </MemoryRouter>,
      )
    })
    await flush()
    expect(vi.mocked(getModelContext)).not.toHaveBeenCalled()
  })

  it('WebMCP nằm trên navigator (không phải document) vẫn được đăng ký', async () => {
    const names: string[] = []
    Reflect.set(navigator, 'modelContext', {
      registerTool: (tool: WebMcpTool) => {
        names.push(tool.name)
        return Promise.resolve()
      },
    })
    await act(async () => {
      root.render(
        <MemoryRouter>
          <WebMcpTools />
        </MemoryRouter>,
      )
    })
    await flush()
    expect(vi.mocked(getModelContext)).toHaveBeenCalled()
    expect(names).toEqual(['list_subjects', 'open_subject', 'open_page', 'lookup_word'])
  })

  it('có WebMCP → đăng ký ĐÚNG MỘT bộ kể cả StrictMode; công cụ điều hướng được; rời cây thì abort', async () => {
    const registered: { tool: WebMcpTool; signal?: AbortSignal }[] = []
    Reflect.set(document, 'modelContext', {
      registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => {
        registered.push({ tool, signal: options?.signal })
        return Promise.resolve()
      },
    })

    await act(async () => {
      root.render(
        <StrictMode>
          <MemoryRouter>
            <WebMcpTools />
            <Where />
          </MemoryRouter>
        </StrictMode>,
      )
    })
    await flush()

    // StrictMode chạy effect 2 lần: lần đầu bị abort trước khi nạp xong → chỉ còn MỘT bộ sống.
    const live = registered.filter((r) => !r.signal?.aborted)
    expect(live.map((r) => r.tool.name)).toEqual([
      'list_subjects',
      'open_subject',
      'open_page',
      'lookup_word',
    ])

    await act(async () => {
      await live
        .find((r) => r.tool.name === 'open_subject')!
        .tool.execute({ subject_id: 'chemistry' })
    })
    expect(host.querySelector('[data-testid="where"]')?.textContent).toBe('/goc-hoc-tap/chemistry')

    act(() => root.unmount())
    expect(live.every((r) => r.signal?.aborted)).toBe(true)
    root = createRoot(host) // cho afterEach unmount hợp lệ
  })
})
