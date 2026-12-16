import PortraitPicker from './PortraitPicker'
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
      <PortraitPicker portrait={portrait} onChoose={onChoose} />
    </div>
  )
}
