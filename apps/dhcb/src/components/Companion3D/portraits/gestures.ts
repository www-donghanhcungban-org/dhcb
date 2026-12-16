import type { CompanionVoiceState } from '../../CompanionStudios/studioTypes'

// Góc theo radian. Hai nửa cơ thể dùng cùng hệ trục, phản chiếu tại vai.
export interface ArmPose {
  flare: number
  inward: number
  elevation: number
  tilt: number
  depth: number
  twist: number
  spread: number
  curl: number
  indexCurl: number
}

const rest: ArmPose = {
  flare: 0.19,
  inward: 0.44,
  elevation: -0.14,
  tilt: 1.85,
  depth: 0.62,
  twist: 2.78,
  spread: 0.25,
  curl: 0.32,
  indexCurl: 0.22,
}
const attentive = {
  ...rest,
  inward: 0.61,
  elevation: 0.36,
  tilt: 1.05,
  depth: 0.48,
}
const pondering = {
  ...rest,
  flare: 0.08,
  inward: 0.92,
  elevation: 0.99,
  tilt: 0.68,
  depth: 0.23,
  twist: 2.65,
  curl: 0.96,
  indexCurl: 0.09,
}

function present(amount: number): ArmPose {
  return {
    flare: 0.17 + amount * 0.17,
    inward: 0.27 - amount * 0.28,
    elevation: 0.16 + 0.51 * amount,
    tilt: 1.23 - 0.66 * amount,
    depth: 0.56 - 0.38 * amount,
    twist: 1.21 - 0.78 * amount,
    spread: 0.45 + 0.4 * amount,
    curl: 0.37 - amount * 0.22,
    indexCurl: 0.12,
  }
}

function follow(from: ArmPose, to: ArmPose, speed: number, wrist = speed, fingers = speed) {
  const arm = { ...from }
  for (const key of Object.keys(arm) as (keyof ArmPose)[]) {
    const gain =
      key === 'spread' || key === 'curl' || key === 'indexCurl'
        ? fingers
        : key === 'twist' || key === 'depth' || key === 'tilt'
          ? wrist
          : speed
    arm[key] += gain * (to[key] - from[key])
  }
  return arm
}

// Nhịp cử chỉ riêng, không đổi đồng hồ phát tiếng hoặc mốc khẩu hình.
export function makeGestures({ tempo = 1, leftHanded = false } = {}) {
  let previous = -1,
    entered = 0,
    greeting = true,
    beat = 0,
    tilt = 0,
    pitch = 0
  let quiet = 0,
    smile = 0
  let lastPhase: CompanionVoiceState = 'idle'
  let right = rest,
    left = rest,
    targetRight = rest,
    targetLeft = rest
  return (
    time: number,
    phase: CompanionVoiceState,
    onset = 0,
    reduced = false,
    energy?: number,
  ) => {
    if (reduced) {
      greeting = false
      right = left = targetRight = targetLeft = rest
      beat = tilt = pitch = smile = quiet = 0
      return { right, left, nod: 0, lean: 0, smile: 0 }
    }
    const dt = previous < 0 ? 0 : Math.min(0.1, Math.max(0, time - previous))
    if (phase !== lastPhase || previous < 0) {
      entered = time
      lastPhase = phase
      quiet = beat = 0
    }
    previous = time
    const age = (time - entered) * tempo
    if (phase !== 'idle' || age > 1.65) greeting = false
    let a = rest,
      b = rest,
      nod = 0,
      lean = 0
    if (greeting) {
      a = {
        flare: 0.55,
        inward: -0.08,
        elevation: 1.25,
        tilt: 0.13 + 0.36 * Math.sin(11 * age) * Math.min(1, age * 3, (1.65 - age) * 2.5),
        depth: 0.09,
        twist: 0.12,
        spread: 1,
        curl: 0.06,
        indexCurl: 0.04,
      }
      lean = -0.02
    } else if (phase === 'recording') {
      a = { ...attentive, elevation: attentive.elevation + 0.021 * Math.sin(age * 1.58) }
      lean = 0.035 + 0.008 * Math.sin(age * 1.14)
      // Gật đón lời một lần khi micro mở.
      nod = -0.085 * Math.exp(-(((age - 0.46) / 0.19) ** 2))
    } else if (phase === 'thinking' || phase === 'transcribing') {
      a = { ...pondering, indexCurl: pondering.indexCurl + 0.04 * Math.sin(age * 2.3) }
      lean = -0.032
    } else if (phase === 'speaking') {
      // Nhấn theo âm thanh, đổi tay theo cụm lời. Vẫn cử động nhẹ với Web Speech.
      quiet = energy !== undefined && energy < 0.09 ? quiet + dt : 0
      beat = Math.max(beat * Math.exp(-dt * 4), Math.min(1, onset))
      const side = Math.sin(1.85 * age + 0.45 + 0.24 * Math.sin(age * 0.77))
      const strength = 0.44 + 0.3 * beat
      // Mời, giải thích bằng cả hai tay, nhấn một ý rồi thả lỏng.
      // Chỉ hạ tay theo khoảng lặng khi thực sự có tín hiệu âm lượng.
      const phrase = age % 10
      if (quiet < 0.65) {
        if (phrase < 4.3) {
          a = present(strength + 0.24 * side)
          if (phrase > 1.15) b = present(strength - 0.24 * side)
        } else if (phrase < 6) {
          b = { ...present(strength), tilt: 0.24, curl: 1.14, indexCurl: 0.07, spread: 0.18 }
        } else if (phrase < 8.9) {
          b = present(strength - 0.24 * side)
          a = attentive
        }
        lean = -0.022 * side
      }
    } else {
      a = { ...rest, elevation: rest.elevation + 0.03 + 0.035 * Math.sin(1.59 * time) }
      b = { ...rest, elevation: rest.elevation - 0.03 + 0.028 * Math.sin(1.59 * time + 1) }
    }
    // Đổi đích từ chính tư thế đang vẽ khi ngắt lời, không xếp hàng động tác.
    const k = 1 - Math.exp(-dt * 10)
    targetRight = follow(targetRight, a, k)
    targetLeft = follow(targetLeft, b, k)
    // Vai khởi động trước, cổ tay và các ngón theo sau. Độ trễ tính theo giây.
    const wrist = 1 - Math.exp(-dt * 8)
    const fingers = 1 - Math.exp(-dt * 7)
    right = follow(right, targetRight, k, wrist, fingers)
    left = follow(left, targetLeft, k, wrist, fingers)
    smile += ((greeting ? 0.32 : 0) - smile) * k
    tilt += (lean - tilt) * k
    pitch += (nod - pitch) * k
    return leftHanded
      ? { right: left, left: right, nod: pitch, lean: -tilt, smile }
      : { right, left, nod: pitch, lean: tilt, smile }
  }
}
export type Gesture = ReturnType<ReturnType<typeof makeGestures>>
