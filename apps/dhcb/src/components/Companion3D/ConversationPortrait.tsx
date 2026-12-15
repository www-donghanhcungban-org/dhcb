import type { Portrait } from './portraitPreference'
import type { CompanionVoiceState } from '../CompanionStudios/studioTypes'
import CyberTutorAvatar3D from './CyberTutorAvatar3D'
import TalkingPortrait from './portraits/TalkingPortrait'
import { characters } from './portraits/characters'

export default function ConversationPortrait({
  state,
  thinking,
  portrait,
  onChoose,
}: {
  state: CompanionVoiceState
  thinking: boolean
  portrait: Portrait
  onChoose: (value: Portrait) => void
}) {
  const choice = characters.find((c) => c.name === portrait) ?? null
  const speaking = state === 'speaking'
  const robot = (
    <CyberTutorAvatar3D
      isSpeaking={speaking}
      isListening={state === 'recording'}
      isThinking={thinking || state === 'thinking' || state === 'transcribing'}
      currentSpeechAmplitude={speaking ? 0.75 : 0}
      currentIpaPhoneme={speaking ? 'aa' : 'sil'}
    />
  )
  return (
    <div className="space-y-2">
      {choice ? (
        <TalkingPortrait
          key={choice.name}
          character={choice}
          state={state}
          thinking={thinking}
          fallback={robot}
        />
      ) : (
        robot
      )}
      <div
        role="group"
        aria-label="Chọn chân dung"
        className="grid grid-cols-5 gap-1 max-[18rem]:grid-cols-2"
      >
        {[null, ...characters].map((item) => (
          <button
            type="button"
            key={item?.name ?? 'robot'}
            aria-pressed={choice === item}
            onClick={() => onChoose(item?.name ?? 'Robot')}
            className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-0.5 py-1.5 text-xs font-semibold sm:flex-row sm:gap-2 ${choice === item ? 'border-cyan-500/60 bg-cyan-500/15 text-content' : 'border-line-subtle bg-surface-card text-content-secondary hover:bg-surface-raised'}`}
          >
            {item && <img src={item.thumbnail} alt="" className="h-7 w-7 rounded-full" />}
            {item?.name ?? 'Robot'}
          </button>
        ))}
      </div>
    </div>
  )
}
