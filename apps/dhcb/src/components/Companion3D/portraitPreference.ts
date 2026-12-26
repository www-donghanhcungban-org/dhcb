import type { EmbodimentMode } from './AvatarEmbodimentSelector'
import { characters, type Character } from './portraits/characters'

export type Portrait = Character['name'] | 'Robot'
export type Preference = { mode: EmbodimentMode; portrait: Portrait }

export function suggestedPortrait(gender: unknown): Portrait {
  return gender === 'female' ? 'Hổ Phách' : gender === 'male' ? 'Bạch Kim' : 'Robot'
}

/** Giọng khi gọi trực tiếp, theo nhân vật đang chọn. Robot giữ giọng nữ như trước. */
export function portraitVoice(portrait: Portrait): 'male' | 'female' {
  return characters.find((c) => c.name === portrait)?.voice ?? 'female'
}

const key = (id: string) => 'dhcb:companion:portrait:v1:' + id

export function readPreference(
  id: string | undefined,
  gender: unknown,
  small: boolean,
): Preference {
  if (id) {
    try {
      const saved = JSON.parse(localStorage.getItem(key(id)) ?? 'null')
      if (['minimal', 'live_orb', '3d_cyber_avatar'].includes(saved?.mode)) {
        const portrait =
          saved.portrait === 'Robot' || characters.some((c) => c.name === saved.portrait)
            ? saved.portrait
            : suggestedPortrait(gender)
        return { mode: saved.mode, portrait }
      }
    } catch {
      /* Bộ nhớ bị chặn hoặc dữ liệu cũ hỏng. */
    }
  }
  const portrait = suggestedPortrait(gender)
  return { portrait, mode: small && portrait === 'Robot' ? 'minimal' : '3d_cyber_avatar' }
}

export function writePreference(id: string | undefined, { mode, portrait }: Preference) {
  if (!id) return false
  try {
    localStorage.setItem(key(id), JSON.stringify({ mode, portrait }))
    return true
  } catch {
    return false
  }
}
