import { getAuthHeader } from '@core/authHeader'
import { useEffect, useState } from 'react'
import { usePageTitle } from '../../lib/usePageTitle'
import Layout from '../../components/Layout'
import { useToast } from '@core/ToastProvider'
import { ActionCanvasState, CanvasNode, CanvasViewport } from '@dhcb/core-contracts/actionCanvas'
import {
  fetchActionCanvas,
  saveActionCanvas,
  synthesizeGoalCanvas,
  exportCanvasMarkdown,
} from '../../lib/actionCanvasApi.js'
import InteractiveCanvasViewport from '../../components/ActionCanvas/InteractiveCanvasViewport'
import CanvasAiOrchestratorModal from '../../components/ActionCanvas/CanvasAiOrchestratorModal'
import CanvasExportModal from '../../components/ActionCanvas/CanvasExportModal'
import { PageShell } from '@core/PageShell'
import LoadError from '../../components/LoadError'
import {
  Sparkles,
  LayoutGrid,
  Download,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Save,
  Loader2,
} from 'lucide-react'
import { buttonClass } from '@core/buttonStyles'

export default function ActionCanvas() {
  usePageTitle('Kế hoạch hành động | Đồng Hành Cùng Bạn')
  const toast = useToast()
  const [canvas, setCanvas] = useState<ActionCanvasState | null>(null)
  const [loading, setLoading] = useState(true)
  // Lỗi tải canvas — tách khỏi trạng thái tải: trước đây lỗi chỉ hiện toast rồi để vòng quay
  // "Đang khởi tạo…" chạy mãi (CLAUDE.md §4.3: tải/rỗng/lỗi phải tách bạch).
  const [loadError, setLoadError] = useState(false)
  const [loadRevision, setLoadRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exportData, setExportData] = useState<{ markdown: string; title: string }>({
    markdown: '',
    title: '',
  })

  useEffect(() => {
    let mounted = true
    const loadCanvas = async () => {
      setLoading(true)
      setLoadError(false)
      try {
        const data = await fetchActionCanvas()
        if (mounted) {
          setCanvas(data)
        }
      } catch {
        if (mounted) {
          setLoadError(true)
        }
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }
    void loadCanvas()
    return () => {
      mounted = false
    }
  }, [loadRevision])

  const handleSave = async () => {
    if (!canvas || saving) return
    setSaving(true)
    try {
      await saveActionCanvas(canvas)
      toast.success('Đã lưu không gian làm việc!')
    } catch {
      toast.error('Lỗi khi lưu Canvas.')
    } finally {
      setSaving(false)
    }
  }

  // [changelog 0549] Đề xuất AI KHÔNG được lưu ở server — hộp thoại hiển thị cho người dùng xem/sửa.
  const handleRequestProposal = (goal: string) => synthesizeGoalCanvas(goal, canvas?.canvasId)

  // Thay sơ đồ đang có (đã có thẻ) phải hỏi trước — cả khi lưu đề xuất AI lẫn khi tự bắt đầu.
  const confirmReplace = () =>
    !canvas ||
    canvas.nodes.length === 0 ||
    window.confirm('Sơ đồ mới sẽ thay thế sơ đồ hiện tại. Tiếp tục?')

  // Người dùng đã xem/sửa đề xuất và bấm "Lưu vào sơ đồ": lưu qua nhánh lưu THƯỜNG (hợp đồng Zod
  // ở server). Trả `false` khi người dùng huỷ; NÉM lỗi khi lưu thất bại để hộp thoại giữ bản đã sửa.
  const handleAcceptProposal = async (proposal: ActionCanvasState): Promise<boolean> => {
    if (!confirmReplace()) return false
    try {
      const saved = await saveActionCanvas(proposal)
      setCanvas(saved)
      setSelectedNodeId(null)
      toast.success('Đã lưu sơ đồ. Bạn vẫn sửa, thêm, xoá thẻ được bất cứ lúc nào.')
      return true
    } catch (err) {
      toast.error('Chưa lưu được sơ đồ. Thử lại nhé.')
      throw err
    }
  }

  // Lối không dùng AI (hết lượt hoặc tự chọn): canvas chỉ có thẻ mục tiêu, chưa lưu — giống
  // "Thêm thẻ", người dùng tự thêm bước rồi bấm Lưu.
  const handleStartManual = (goal: string): boolean => {
    // Chưa tải xong canvas (đang tải/lỗi tải) thì chưa có canvasId/personId để dựng.
    if (!canvas || !confirmReplace()) return false
    const now = new Date().toISOString()
    const goalNode: CanvasNode = {
      id: crypto.randomUUID(),
      type: 'goal',
      title: goal.slice(0, 200),
      content: '',
      domain: 'general',
      // Góc trên-trái: nhìn thấy ngay cả ở màn 390px (x=350 nằm ngoài khung nhìn mobile).
      x: 40,
      y: 40,
      width: 260,
      height: 120,
      color: '#00f0ff',
      status: 'draft',
      tags: ['muc-tieu'],
      assignedTo: 'user',
      createdAt: now,
      updatedAt: now,
    }
    setCanvas({
      ...canvas,
      title: goal.slice(0, 200),
      nodes: [goalNode],
      edges: [],
      viewport: { zoom: 1.0, panX: 0, panY: 0 },
      lastEditedBy: 'user',
      updatedAt: now,
    })
    setSelectedNodeId(goalNode.id)
    toast.success('Đã tạo thẻ mục tiêu. Bấm "Thêm thẻ" cho từng bước, rồi bấm Lưu.')
    return true
  }

  const handleAutoLayout = async () => {
    if (!canvas) return
    try {
      const res = await fetch('/api/action-canvas?action=auto_layout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({}),
      })
      if (res.ok) {
        const data = await res.json()
        setCanvas(data.canvas)
        toast.success('Đã tự động căn chỉnh sơ đồ!')
      } else if (res.status === 404) {
        // Bố cục chạy trên bản ĐÃ LƯU ở server — sơ đồ chưa lưu thì báo rõ thay vì im lặng.
        toast.error('Hãy bấm Lưu sơ đồ trước khi tự động bố cục.')
      } else {
        toast.error('Lỗi khi tự động sắp xếp.')
      }
    } catch {
      toast.error('Lỗi khi tự động sắp xếp.')
    }
  }

  const handleExport = async () => {
    try {
      const data = await exportCanvasMarkdown()
      setExportData(data)
      setExportModalOpen(true)
    } catch {
      // Xuất từ bản ĐÃ LƯU ở server — chưa lưu thì server trả 404.
      toast.error('Chưa xuất được. Nếu bạn vừa tạo hoặc sửa sơ đồ, hãy bấm Lưu rồi thử lại.')
    }
  }

  const handleAddNode = () => {
    if (!canvas) return
    const now = new Date().toISOString()
    const newNode: CanvasNode = {
      // Hợp đồng bắt id là UUID — id kiểu 'node-<số>' cũ khiến thẻ thêm tay KHÔNG BAO GIỜ lưu
      // được (server trả 400). Đợt U5 đưa "Thêm thẻ" lên màn rỗng nên phải sửa cùng.
      id: crypto.randomUUID(),
      type: 'task',
      title: 'Nhiệm vụ mới',
      content: 'Nhấn để chỉnh sửa nội dung chi tiết...',
      domain: 'learning',
      x: 350 - canvas.viewport.panX,
      y: 200 - canvas.viewport.panY,
      width: 220,
      height: 120,
      color: '#38bdf8',
      status: 'in_progress',
      tags: [],
      assignedTo: 'user',
      createdAt: now,
      updatedAt: now,
    }

    setCanvas({
      ...canvas,
      nodes: [...canvas.nodes, newNode],
      updatedAt: now,
    })
    setSelectedNodeId(newNode.id)
    toast.success('Đã thêm thẻ nhiệm vụ mới!')
  }

  const handleUpdatePosition = (id: string, x: number, y: number) => {
    if (!canvas) return
    setCanvas({
      ...canvas,
      nodes: canvas.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
    })
  }

  const handleDeleteNode = (id: string) => {
    if (!canvas) return
    setCanvas({
      ...canvas,
      nodes: canvas.nodes.filter((n) => n.id !== id),
      edges: canvas.edges.filter((e) => e.sourceNodeId !== id && e.targetNodeId !== id),
    })
    setSelectedNodeId(null)
  }

  const handleUpdateViewport = (viewport: CanvasViewport) => {
    if (!canvas) return
    setCanvas({
      ...canvas,
      viewport,
    })
  }

  const zoomIn = () => {
    if (!canvas) return
    const zoom = Math.min(3.0, canvas.viewport.zoom + 0.15)
    setCanvas({ ...canvas, viewport: { ...canvas.viewport, zoom } })
  }

  const zoomOut = () => {
    if (!canvas) return
    const zoom = Math.max(0.3, canvas.viewport.zoom - 0.15)
    setCanvas({ ...canvas, viewport: { ...canvas.viewport, zoom } })
  }

  const resetView = () => {
    if (!canvas) return
    setCanvas({ ...canvas, viewport: { zoom: 1.0, panX: 0, panY: 0 } })
  }

  const ready = !loading && !loadError && canvas !== null

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex flex-col">
      <Layout back={true} title="Không gian làm việc trực quan (Action Canvas)" />

      {/* [2026-09-02, đợt 4 thiết kế lại desktop] width="standard"; giữ bố cục flex cột full-height. */}
      <PageShell width="standard" baseWidth="max-w-6xl" className="!pt-4 flex flex-1 flex-col">
        <h1 tabIndex={-1} className="sr-only focus:outline-none">
          Không Gian Làm Việc Trực Quan (Action Canvas)
        </h1>

        {/* [U10] Hai cụm nút con cũng phải `flex-wrap`: chỉ hàng ngoài xuống dòng thì cụm
            "zoom · Xuất Markdown · Lưu" vẫn là một khối liền dài ~380px → tràn ngang 76px ở 320px
            (WCAG 1.4.10 Reflow, audit 2026-09-30 mục 3). */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 bg-zinc-900/80 p-2.5 rounded-2xl border border-zinc-800/80 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="tap-44 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-500 text-[#09090b] hover:opacity-90 shadow-md transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Tạo sơ đồ từ mục tiêu
            </button>
            <button
              type="button"
              onClick={handleAddNode}
              disabled={!ready}
              className={buttonClass({ variant: 'outline', size: 'sm', className: 'tap-44' })}
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Thẻ
            </button>
            <button
              type="button"
              onClick={handleAutoLayout}
              disabled={!ready}
              className={buttonClass({ variant: 'outline', size: 'sm', className: 'tap-44' })}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-cyan-400 theme-light:text-cyan-800" />
              Tự động bố cục
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-zinc-950 rounded-xl border border-zinc-800 p-0.5">
              <button
                type="button"
                onClick={zoomOut}
                className="tap-44 flex items-center justify-center text-zinc-400 hover:text-zinc-200"
                title="Thu nhỏ"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[0.6875rem] font-mono text-zinc-400">
                {canvas ? Math.round(canvas.viewport.zoom * 100) : 100}%
              </span>
              <button
                type="button"
                onClick={zoomIn}
                className="tap-44 flex items-center justify-center text-zinc-400 hover:text-zinc-200"
                title="Phóng to"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetView}
                className="tap-44 flex items-center justify-center text-zinc-400 hover:text-zinc-200 border-l border-zinc-800"
                title="Đặt lại góc nhìn"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExport}
              className="tap-44 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-950/60 theme-light:bg-emerald-50 hover:bg-emerald-900/60 theme-light:hover:bg-emerald-100 text-emerald-300 theme-light:text-emerald-800 border border-emerald-700/40 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Markdown
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !ready}
              className={buttonClass({ variant: 'primary' })}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Lưu
            </button>
          </div>
        </div>

        {loading ? (
          <div
            role="status"
            className="flex flex-col items-center justify-center h-[500px] rounded-2xl border border-zinc-800 bg-zinc-900/40"
          >
            <Loader2 className="w-8 h-8 text-cyan-400 theme-light:text-cyan-800 animate-spin mb-2" />
            <span className="text-xs text-zinc-400">Đang tải kế hoạch hành động…</span>
          </div>
        ) : loadError || !canvas ? (
          <LoadError
            message="Chưa tải được kế hoạch hành động."
            onRetry={() => setLoadRevision((n) => n + 1)}
          />
        ) : canvas.nodes.length === 0 ? (
          // [audit M11, đợt U5] Người chưa có sơ đồ thấy HƯỚNG DẪN, không còn 4 thẻ dựng sẵn
          // trông như kế hoạch của chính mình.
          <section
            aria-labelledby="action-canvas-empty-heading"
            className="flex flex-col items-center justify-center text-center gap-3 min-h-[420px] rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/40 px-6 py-10"
          >
            <h2 id="action-canvas-empty-heading" className="text-base font-bold text-white">
              Chưa có sơ đồ nào
            </h2>
            <p className="max-w-md text-sm text-zinc-300 leading-relaxed">
              Sơ đồ giúp bạn chia một mục tiêu thành các bước: bài học cần luyện, việc cần làm trong
              Ghi chú và mốc tự đánh giá. Bắt đầu bằng một trong hai cách:
            </p>
            <ul className="max-w-md text-left text-sm text-zinc-300 leading-relaxed list-disc pl-5 space-y-1">
              <li>
                <strong className="text-white">Tạo sơ đồ từ mục tiêu</strong> — nhập mục tiêu, AI đề
                xuất các bước (dùng 1 lượt AI); bạn xem, sửa rồi mới lưu. Hết lượt hoặc không muốn
                dùng AI thì tự bắt đầu với thẻ mục tiêu.
              </li>
              <li>
                <strong className="text-white">Thêm thẻ</strong> — tự vẽ từng bước từ đầu.
              </li>
            </ul>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAiModalOpen(true)}
                className="tap-44 flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold bg-gradient-to-r from-cyan-500 to-blue-500 text-[#09090b] hover:opacity-90 transition"
              >
                <Sparkles className="w-4 h-4" />
                Tạo sơ đồ từ mục tiêu
              </button>
              <button
                type="button"
                onClick={handleAddNode}
                className={buttonClass({ variant: 'outline' })}
              >
                <Plus className="w-4 h-4" />
                Thêm thẻ
              </button>
            </div>
          </section>
        ) : (
          <InteractiveCanvasViewport
            nodes={canvas.nodes}
            edges={canvas.edges}
            viewport={canvas.viewport}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            onUpdateNodePosition={handleUpdatePosition}
            onDeleteNode={handleDeleteNode}
            onUpdateViewport={handleUpdateViewport}
          />
        )}
      </PageShell>

      <CanvasAiOrchestratorModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onRequestProposal={handleRequestProposal}
        onAcceptProposal={handleAcceptProposal}
        onStartManual={handleStartManual}
      />

      <CanvasExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        markdown={exportData.markdown}
        title={exportData.title}
      />
    </div>
  )
}
