import { Bot, Radio, Sparkles } from 'lucide-react'
export type EmbodimentMode = '3d_cyber_avatar' | 'live_orb' | 'minimal'
interface AvatarEmbodimentSelectorProps {
  currentMode: EmbodimentMode
  onModeChange: (mode: EmbodimentMode) => void
}
const modes = [
  { id: '3d_cyber_avatar', label: 'Nhân vật 3D', short: 'Nhân vật', icon: Bot },
  { id: 'live_orb', label: 'Quả cầu âm thanh', short: 'Quả cầu', icon: Radio },
  { id: 'minimal', label: 'Gọn nhẹ', short: 'Gọn nhẹ', icon: Sparkles },
] as const
export default function AvatarEmbodimentSelector({
  currentMode,
  onModeChange,
}: AvatarEmbodimentSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Hình đại diện"
      className="flex w-full items-stretch gap-1 rounded-2xl border border-line-subtle bg-surface-card p-1 max-[18rem]:flex-wrap sm:w-auto"
    >
      {modes.map(({ id, label, short, icon: Icon }) => {
        const active = id === currentMode
        return (
          <button
            type="button"
            key={id}
            aria-pressed={active}
            aria-label={label}
            onClick={() => onModeChange(id)}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl border px-1 text-xs font-semibold transition-colors sm:flex-none sm:gap-2 sm:px-4 ${active ? 'border-cyan-500/60 bg-cyan-500/15 text-content' : 'border-transparent text-content-secondary hover:bg-surface-raised'}`}
          >
            <Icon size={16} aria-hidden="true" className="shrink-0" />
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
