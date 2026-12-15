// Mốc khẩu hình tính bằng mili giây, đồng hồ chuyển động dùng giây.
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))
const ease = (x) => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
const blend = (a, b, k) => a + (b - a) * k
const channels = [
  'jawOpen',
  'mouthFunnel',
  'mouthStretch',
  'mouthPress',
  'mouthLowerLipBite',
  'tongueUp',
  'dentalLift',
]
const visemes = {
  REST: [0],
  PP: [0, 0, 0, 0.88],
  FF: [0.115, 0, 0.12, 0, 0.92, 0, 0.24],
  AA: [0.92, 0.02, 0.1],
  OO: [0.51, 0.94],
  EE: [0.39, 0, 0.86],
  R: [0.31, 0.55],
  L: [0.3, 0, 0.25, 0, 0, 0.98],
  SS: [0.19, 0.04, 0.48, 0, 0, 0.28],
  SH: [0.23, 0.48, 0.02, 0, 0, 0.5],
  UH: [0.47, 0.1, 0.05],
  EH: [0.58, 0, 0.54],
  IH: [0.29, 0.01, 0.33],
  UW: [0.22, 1, 0],
  ER: [0.35, 0.38, 0, 0, 0, 0.28],
  TH: [0.24, 0, 0.25, 0, 0, 0.91, 0.64],
  DD: [0.17, 0, 0.18, 0, 0, 0.76, 0.19],
  KK: [0.32, 0.06, 0.1, 0, 0, 0.09],
}
function upperBound(cues, ms) {
  let a = 0,
    b = cues.length
  while (a < b) {
    const i = (a + b) >>> 1
    if (cues[i].startMs <= ms) a = i + 1
    else b = i
  }
  return a
}
function cueAt(cues, ms) {
  const f = cues[upperBound(cues, ms) - 1]
  if (f && ms < f.endMs && Object.hasOwn(visemes, f.shape)) return f.shape
  return f && ms < f.endMs && Object.hasOwn(visemes, f.viseme) ? f.viseme : 'REST'
}
function mouthAt(cues, ms) {
  // Short, asymmetric overlap between phonemes. The next phone starts to shape
  // the lips slightly ahead of the sound. No integration drift after seek.
  const weights = {}
  for (const [dt, alpha] of [
    [-30, 0.08],
    [-12, 0.19],
    [5, 0.36],
    [23, 0.23],
    [42, 0.14],
  ]) {
    const v = visemes[cueAt(cues, ms + dt)]
    v.forEach((x, i) => (weights[channels[i]] = (weights[channels[i]] || 0) + alpha * x))
  }
  // Hai môi phải chạm nhau ở /p b m/ kể cả khi hai nguyên âm kề bên còn mở.
  // Tính trước khi lọc, áp ràng buộc sau khi lọc để không mất phụ âm ngắn.
  let seal = 0
  for (let i = Math.max(0, upperBound(cues, ms - 12) - 1); i < cues.length; i++) {
    const f = cues[i]
    if (f.startMs > ms + 48) break
    if (f.viseme === 'PP' && f.endMs > f.startMs)
      seal = Math.max(seal, ease((ms - f.startMs + 48) / 53) * ease((f.endMs - ms + 12) / 22))
  }
  weights.seal = seal
  return weights
}
function amplitudeShape(rms, low, middle, high, sibilant) {
  // Continuous audio-only estimate. This is not a phoneme recognizer.
  const level = clamp((20 * Math.log10(rms + 1e-7) + 48) / 32)
  if (!level) return { jawOpen: 0 }
  const total = low + middle + high + sibilant + 1e-6
  const round = clamp((low / total - 0.39) * 1.86)
  const spread = clamp((high / total - 0.11) * 2.7)
  const hiss = clamp((sibilant / total - 0.27) * 2.6)
  return {
    jawOpen: level * (0.93 - 0.24 * round - 0.54 * hiss),
    mouthFunnel: round * level * 0.75,
    mouthStretch: spread * level * 0.81,
    mouthLowerLipBite: hiss * 0.38 * level,
  }
}
const moods = {
  natural: [0.2, 0, 0.06, 0, 0, 0, 0],
  speaking: [0.31, 0, 0.11, 0, 0, 0.005, 0.003],
  happy: [0.9, 0, 0.37, 0, 0, 0.033, 0.018],
  focus: [0.0, 0, 0, 0.77, 0, -0.016, -0.027],
  surprise: [0.02, 0, 0.94, 0, 0.82, -0.026, 0.033],
  empathy: [0.14, 0.04, 0.22, 0.1, 0, 0.054, -0.016],
}
function makeMotion(random = Math.random) {
  let blinkStart = 1.24,
    saccade = 1.6,
    gazeX = 0,
    gazeY = 0,
    eyeX = 0,
    eyeY = 0
  let stress = 0,
    headBeat = 0,
    quiet = 0,
    lastBlink = 0,
    lastBeat = -1,
    lastLevel = 0
  let time = -1,
    pose = moods.natural.slice(),
    last = {},
    followX = 0,
    followY = 0
  const blink = (now) => {
    blinkStart = now
  }
  function tick(
    now,
    { emotion = 'natural', mouth = {}, look = [0, 0], reduced = false, talking = false } = {},
  ) {
    const dt = time < 0 ? 0.2 : clamp(now - time, 0.001, 0.12)
    time = now
    const exp = moods[emotion] || moods.natural,
      k = 1 - Math.exp(-dt * 6.5)
    pose = pose.map((v, i) => blend(v, exp[i], k))
    const [smile, frown, brow, knit, wide, tilt, nod] = pose
    const level = talking && !reduced ? (mouth.energy ?? mouth.jawOpen ?? 0) : 0
    const attack = talking && !reduced ? (mouth.onset ?? Math.max(0, level - lastLevel)) : 0
    lastLevel = level
    if (attack > 0.23 && now - lastBeat > 0.39) {
      stress = clamp(attack * 1.18)
      lastBeat = now
    }
    headBeat = blend(headBeat, stress, 1 - Math.exp(-dt * 10))
    stress *= Math.exp(-dt * 5.8)
    quiet = level < 0.09 ? quiet + dt : 0
    // Ưu tiên chớp mắt lúc ngừng câu, không chớp liên tục theo từng âm tiết.
    if (talking && quiet > 0.14 && quiet - dt <= 0.14 && now - lastBlink > 2.2 && now < blinkStart)
      blinkStart = now
    const age = now - blinkStart
    if (age >= 0 && age < 0.24) lastBlink = now
    let close = age < 0 ? 0 : age < 0.073 ? ease(age / 0.073) : 1 - ease((age - 0.106) / 0.122)
    if (age > 0.24) blinkStart = now + 2.35 + random() * 3.4
    if (now > saccade) {
      saccade = now + 1.1 + random() * 2.5
      gazeX = (random() - 0.5) * 0.65
      gazeY = (random() - 0.5) * 0.51
    }
    const energy = reduced ? 0 : 1
    followX = blend(followX, clamp(look[0], -1, 1) * energy, k)
    followY = blend(followY, clamp(look[1], -1, 1) * energy, k)
    eyeX = blend(eyeX, 0.49 * followX + energy * gazeX, 1 - Math.exp(-dt * 23))
    eyeY = blend(eyeY, 0.55 * followY + energy * gazeY, 1 - Math.exp(-dt * 23))
    close *= energy
    const weights = {}
    for (const ch of channels) {
      const goal = clamp(mouth[ch] || 0)
      weights[ch] = blend(last[ch] || 0, goal, 1 - Math.exp(-dt * (goal > 0 ? 42 : 34)))
      if (weights[ch] < 0.001) weights[ch] = 0
    }
    last = { ...weights }
    const seal = clamp(mouth.seal || 0)
    if (seal > 0) {
      for (const key of ['jawOpen', 'mouthStretch', 'mouthFunnel', 'mouthLowerLipBite'])
        weights[key] *= 1 - seal
      weights.mouthPress = Math.max(weights.mouthPress, 0.86 * seal)
    }
    const accent = weights.jawOpen
    const pulse = energy * Math.sin(now * 1.87)
    Object.assign(weights, {
      eyeBlinkLeft: close,
      eyeBlinkRight: close,
      mouthSmile: clamp(
        (smile + headBeat * 0.16 + pulse * 0.025) *
          (1 - weights.mouthFunnel * 0.79) *
          (1 - weights.mouthPress * 0.7) *
          (1 - weights.mouthLowerLipBite * 0.5),
      ),
      mouthFrown: frown * (1 - weights.mouthFunnel * 0.38),
      browUp: clamp(brow + accent * 0.09 + pulse * 0.03 + stress * 0.31),
      browKnit: knit,
      eyeWide: wide * (1 - close),
      lookLeft: clamp(eyeX),
      lookRight: clamp(-eyeX),
      lookUp: clamp(eyeY),
      lookDown: clamp(-eyeY),
    })
    if (!talking && wide > 0.003) weights.jawOpen = clamp(weights.jawOpen + wide * 0.34)
    const breathe = Math.sin(now * 1.59)
    return {
      weights,
      yaw: 0.037 * followX + energy * (0.017 * Math.sin(now * 0.86) + 0.006 * Math.sin(now * 1.7)),
      pitch:
        0.026 * followY +
        nod +
        energy * (breathe * 0.008 - 0.012 * close + headBeat * 0.047 - stress * 0.021),
      roll: tilt + energy * (0.011 * Math.sin(now * 0.95) + 0.005 * Math.sin(now * 1.75)),
      breath: energy * 3.4 * breathe,
      drift: energy * 3.6 * Math.sin(now * 0.8),
    }
  }
  return { tick, blink }
}
export { makeMotion, visemes, moods, cueAt, mouthAt, amplitudeShape }
