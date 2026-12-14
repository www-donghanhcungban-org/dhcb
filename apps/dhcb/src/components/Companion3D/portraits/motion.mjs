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
}
function cueAt(cues, ms) {
  let a = 0,
    b = cues.length
  while (a < b) {
    const i = (a + b) >>> 1
    if (cues[i].startMs <= ms) a = i + 1
    else b = i
  }
  const f = cues[a - 1]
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
  happy: [0.9, 0, 0.37, 0, 0, 0.033, 0.018],
  focus: [0.0, 0, 0, 0.77, 0, -0.016, -0.027],
  surprise: [0.02, 0, 0.94, 0, 0.82, -0.026, 0.033],
  empathy: [0.04, 0.44, 0.35, 0.29, 0, 0.054, -0.016],
}
function makeMotion(random = Math.random) {
  let blinkStart = 1.24,
    saccade = 1.6,
    gazeX = 0,
    gazeY = 0,
    eyeX = 0,
    eyeY = 0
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
    const age = now - blinkStart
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
    last = weights
    const accent = weights.jawOpen
    const pulse = energy * Math.sin(now * 1.87)
    Object.assign(weights, {
      eyeBlinkLeft: close,
      eyeBlinkRight: close,
      mouthSmile: clamp(
        smile * (1 - weights.mouthFunnel * 0.49) * (1 - weights.mouthPress * 0.4) + pulse * 0.029,
      ),
      mouthFrown: frown * (1 - weights.mouthFunnel * 0.38),
      browUp: clamp(brow + accent * 0.17 + pulse * 0.03),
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
      pitch: 0.026 * followY + nod + energy * (breathe * 0.008 - 0.012 * close + accent * 0.018),
      roll: tilt + energy * (0.011 * Math.sin(now * 0.95) + 0.005 * Math.sin(now * 1.75)),
      breath: energy * 3.4 * breathe,
      drift: energy * 3.6 * Math.sin(now * 0.8),
    }
  }
  return { tick, blink }
}
export { makeMotion, visemes, moods, cueAt, mouthAt, amplitudeShape }
