import { useId, useState } from 'react'
import { Bot, Check, ChevronDown } from 'lucide-react'
import type { Portrait } from './portraitPreference'
import { characters } from './portraits/characters'

const options = [null, ...characters] as const
const rowSize = 5

export default function PortraitPicker({
  portrait,
  onChoose,
}: {
  portrait: Portrait
  onChoose: (value: Portrait) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const selected = options.findIndex((item) => (item?.name ?? 'Robot') === portrait)
  const start = Math.floor(Math.max(0, selected) / rowSize) * rowSize
  const visible = expanded ? options : options.slice(start, start + rowSize)
  return (
    <div className="@container min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="text-sm font-semibold text-content">{portrait}</span>
        <button
          type="button"
          className="flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-semibold text-content hover:bg-surface-raised"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Thu gọn' : 'Xem tất cả (' + options.length + ')'}
          <ChevronDown size={16} aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
        </button>
      </div>
      <div
        id={listId}
        role="group"
        aria-label="Chọn chân dung"
        className="grid grid-cols-2 gap-1.5 @min-[12rem]:grid-cols-3 @min-[17rem]:grid-cols-5"
      >
        {visible.map((item) => {
          const name = item?.name ?? 'Robot'
          const active = name === portrait
          return (
            <button
              type="button"
              key={name}
              aria-pressed={active}
              className={`relative flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-xs font-semibold [overflow-wrap:anywhere] ${active ? 'border-cyan-500 bg-cyan-500/15 text-content' : 'border-line-subtle bg-surface-card text-content-secondary hover:bg-surface-raised'}`}
              onClick={() => onChoose(name)}
            >
              {item ? (
                <img
                  src={item.thumbnail}
                  alt=""
                  className="aspect-square w-10 max-w-full rounded-full object-cover"
                />
              ) : (
                <span className="grid aspect-square w-10 max-w-full place-items-center rounded-full bg-surface-raised">
                  <Bot size={22} aria-hidden="true" />
                </span>
              )}
              <span className="max-w-full">{name}</span>
              {active && (
                <span className="absolute top-1 right-1 rounded-full bg-cyan-300 p-0.5 text-slate-950">
                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
