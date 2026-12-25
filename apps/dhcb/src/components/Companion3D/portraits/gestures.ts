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
  // Góc đưa khuỷu ra trước (+) hoặc sau (-), chỉ tư thế nghỉ toàn thân dùng.
  swing?: number
  // Góc xoay cẳng tay quanh trục của nó, giữ mặt ngoài hướng ra ngoài.
  roll?: number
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
    elevation: -0.08 + 0.54 * amount,
    tilt: 1.46 - 0.58 * amount,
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
    const start = from[key] ?? 0
    arm[key] = start + gain * ((to[key] ?? 0) - start)
  }
  return arm
}

// Nhịp cử chỉ riêng, không đổi đồng hồ phát tiếng hoặc mốc khẩu hình.
export function makeGestures({
  tempo = 1,
  leftHanded = false,
  reach = 1,
  nodScale = 1,
  wristBias = 0,
  waveRate = 11,
  supportDelay = 1.15,
} = {}) {
  let previous = -1,
    entered = 0,
    greeting = true,
    beat = 0,
    tilt = 0,
    pitch = 0,
    wave = 0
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
      beat = tilt = pitch = smile = quiet = wave = 0
      return { right, left, nod: 0, lean: 0, smile: 0, wave: { right: 0, left: 0 } }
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
        tilt: 0.13 + 0.36 * Math.sin(waveRate * age) * Math.min(1, age * 3, (1.65 - age) * 2.5),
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
      const strength = (0.44 + 0.3 * beat) * reach
      // Mời, giải thích bằng cả hai tay, nhấn một ý rồi thả lỏng.
      // Chỉ hạ tay theo khoảng lặng khi thực sự có tín hiệu âm lượng.
      const phrase = (age + 0.14 * Math.sin(age * 0.81)) % 10
      // Nhấn nhẹ theo âm tiết, dịch cổ tay sau nhịp mở khuỷu.
      nod = 0.026 * beat + 0.009 * Math.sin(age * 3.1)
      if (quiet < 0.65) {
        if (phrase < 4.3) {
          a = present(strength + 0.24 * side)
          if (phrase > supportDelay && phrase < 3.52) {
            const support = present(strength - 0.19 * side)
            b = { ...support, elevation: support.elevation - 0.16, tilt: support.tilt + 0.13 }
          }
        } else if (phrase < 6) {
          b = { ...present(strength), tilt: 0.24, curl: 1.14, indexCurl: 0.07, spread: 0.18 }
        } else if (phrase < 8.9) {
          b = present(strength - 0.24 * side)
          a = attentive
        }
        lean = -0.022 * side
        const ripple = Math.sin(age * 2.65 - 0.38)
        a = {
          ...a,
          twist: a.twist + 0.065 * ripple,
          curl: a.curl + 0.032 * Math.sin(age * 2.65 - 0.64),
        }
        b = { ...b, tilt: b.tilt + 0.042 * Math.sin(age * 2.13 + 0.72) }
      }
    } else {
      a = { ...rest, elevation: rest.elevation + 0.03 + 0.035 * Math.sin(1.59 * time) }
      b = { ...rest, elevation: rest.elevation - 0.03 + 0.028 * Math.sin(1.59 * time + 1) }
    }
    // Đổi đích từ chính tư thế đang vẽ khi ngắt lời, không xếp hàng động tác.
    // Khép các đốt nhẹ theo hơi thở, giữ ngón trỏ độc lập khi chỉ dẫn.
    if (phase === 'idle' && !greeting) {
      a = { ...a, curl: a.curl + 0.04 * Math.sin(1.59 * time - 0.32) }
      b = { ...b, curl: b.curl + 0.035 * Math.sin(1.59 * time + 0.61) }
    }
    const k = 1 - Math.exp(-dt * (greeting ? 10 : 9))
    // Áp dụng trước khi nội suy để chuyển trạng thái không bị giật.
    nod *= nodScale
    lean *= reach
    if (greeting || phase !== 'idle') {
      a = { ...a, twist: a.twist + wristBias, flare: a.flare * reach }
      b = { ...b, twist: b.twist + wristBias * 0.55, flare: b.flare * (0.5 + 0.5 * reach) }
    }
    targetRight = follow(targetRight, a, k)
    targetLeft = follow(targetLeft, b, k)
    // Vai khởi động trước, cổ tay và các ngón theo sau. Độ trễ tính theo giây.
    const wrist = 1 - Math.exp(-dt * 8)
    const fingers = 1 - Math.exp(-dt * 7)
    right = follow(right, targetRight, k, wrist, fingers)
    left = follow(left, targetLeft, k, wrist, fingers)
    // Khung toàn thân trộn tay chào với tư thế nghỉ riêng theo tỉ lệ này. Về đúng 0 khi xong.
    wave += ((greeting ? 1 : 0) - wave) * k
    if (!greeting && wave < 0.002) wave = 0
    smile += ((greeting ? 0.32 : 0) - smile) * k
    tilt += (lean - tilt) * k
    pitch += (nod - pitch) * k
    return leftHanded
      ? { right: left, left: right, nod: pitch, lean: -tilt, smile, wave: { right: 0, left: wave } }
      : { right, left, nod: pitch, lean: tilt, smile, wave: { right: wave, left: 0 } }
  }
}
export type Gesture = ReturnType<ReturnType<typeof makeGestures>>
