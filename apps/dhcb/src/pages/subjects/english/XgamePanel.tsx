import { Button } from '@core/Button'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../context/useAuth'
import type { StoryMeta } from '../../../data/stories'
import { unlockAudio } from '../../../lib/sharedAudio'
import { getAllowedVoices } from '../../../lib/voiceTiers'
import { connectGame, pagesOrigin } from '../../../lib/xgameVoice'

const messages = {
  idle: 'Chưa kết nối',
  connecting: 'Đang chờ thẻ game…',
  connected: 'Đã kết nối. Chọn một câu trong game để nghe.',
  closed: 'Đã ngắt kết nối.',
  blocked: 'Trình duyệt đã chặn thẻ game. Hãy cho phép mở cửa sổ rồi thử lại.',
  timeout: 'Game chưa phản hồi. Kiểm tra mạng và mở lại từ đây.',
}

export default function XgamePanel({ stories, id }: { stories: StoryMeta[]; id: string | null }) {
  const { user } = useAuth()
  const story = stories.find((item) => item.id === id)
  if (!story || !user)
    return (
      <p role="status" className="p-4">
        Không tìm thấy truyện. Hãy chọn lại truyện trong X-gaming.
      </p>
    )
  return (
    <Session
      key={[user.id, user.plan, user.planExpiresAt, id].join(':')}
      story={story}
      stories={stories}
      plan={user.plan}
      expires={user.planExpiresAt}
    />
  )
}

function Session({
  story,
  stories,
  plan,
  expires,
}: {
  story: StoryMeta
  stories: StoryMeta[]
  plan: 'vip' | 'free'
  expires?: string | null
}) {
  const [state, setState] = useState<keyof typeof messages>('idle')
  const disconnect = useRef<(() => void) | null>(null)
  useEffect(() => () => disconnect.current?.(), [])
  const active = state === 'connecting' || state === 'connected'
  function allowed() {
    return getAllowedVoices(expires && Date.parse(expires) <= Date.now() ? 'free' : plan)
  }
  function launch() {
    unlockAudio()
    const child = window.open(
      pagesOrigin + '/X-gaming/?dhcb=1#truyen/' + encodeURIComponent(story.id),
      '_blank',
    )
    if (!child) {
      setState('blocked')
      return
    }
    setState('connecting')
    disconnect.current = connectGame(
      child,
      new Map(stories.map((s) => [s.id, s.lineCount])),
      allowed,
      setState,
    )
  }
  return (
    <section
      aria-labelledby="game-voice"
      className="mb-6 rounded-2xl border border-accent-500/40 bg-accent-500/10 p-5 space-y-3"
    >
      <h2 id="game-voice" className="text-lg font-bold">
        Đọc theo vai cùng X-gaming
      </h2>
      <p className="font-medium">
        {story.titleVi} · {story.titleEn}
      </p>
      <p className="text-sm leading-relaxed">
        Giữ thẻ này mở để nghe giọng DHCB. Khi bạn bấm nghe một câu trong game, DHCB có thể trừ lượt
        theo gói hiện tại. Ngắt kết nối để dừng đọc và tiếp tục chơi bằng giọng trên máy.
      </p>
      <Button onClick={active ? () => disconnect.current?.() : launch}>
        {active ? 'Ngắt kết nối' : 'Mở X-gaming'}
      </Button>
      <p role="status" className="text-sm">
        {messages[state]}
      </p>
    </section>
  )
}
