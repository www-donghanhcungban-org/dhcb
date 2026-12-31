// Đọc văn bản thường trú (ví dụ trong kho donglao-tts): nạp mô hình một lần.
// Yêu cầu: [u8 ngôn ngữ 0=vi 1=en][u32 LE độ dài][UTF-8]
// Trả lời: [u8 0=được 1=lỗi][u32 LE độ dài][WAV PCM16 mono]
use donglaotts::{Engine, Frontend, Params, Request, Voice, SAMPLE_RATE};
use std::io::{self, Read, Write};

const MAX_SECONDS: usize = 20;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let threads: usize = std::env::args().nth(1).and_then(|v| v.parse().ok()).unwrap_or(2);
    let engine = Engine::open("student-f16.gguf".as_ref(), threads)?;
    let voices = [Voice::read_npy("vi.npy".as_ref())?, Voice::read_npy("en.npy".as_ref())?];
    let frontend = Frontend::open("sea_g2p.bin".as_ref())?;
    let mut params = engine.defaults();
    params.max_seconds = MAX_SECONDS as _;
    let (mut input, mut output) = (io::stdin().lock(), io::stdout().lock());
    loop {
        let mut head = [0u8; 5];
        if input.read_exact(&mut head).is_err() {
            return Ok(());
        }
        let lang = head[0] as usize;
        let len = u32::from_le_bytes([head[1], head[2], head[3], head[4]]) as usize;
        if lang > 1 || !(1..=800).contains(&len) {
            return Err("bad frame".into());
        }
        let mut bytes = vec![0u8; len];
        input.read_exact(&mut bytes)?;
        let text = String::from_utf8(bytes)?;
        let (code, data) = match speak(&engine, &frontend, &voices[lang], &params, &text) {
            Ok(wav) => (0u8, wav),
            Err(e) => (1u8, e.into_bytes()),
        };
        output.write_all(&[code])?;
        output.write_all(&(data.len() as u32).to_le_bytes())?;
        output.write_all(&data)?;
        output.flush()?;
    }
}

fn speak(
    engine: &Engine,
    frontend: &Frontend,
    voice: &Voice,
    params: &Params,
    text: &str,
) -> Result<Vec<u8>, String> {
    let chunks = donglaotts::split_chunks(text, 180);
    let mut audio: Vec<f32> = Vec::new();
    for (i, ((chunk, end), seed)) in chunks.iter().zip(params.seed..).enumerate() {
        let tokens = engine.tokens(&frontend.phonemize(chunk));
        let request = Request { tokens: &tokens, voice, params: Params { seed, ..params.clone() } };
        audio.extend(engine.synthesize(&request).map_err(|e| e.to_string())?.0);
        if i + 1 < chunks.len() {
            audio.resize(audio.len() + end.pause_ms() * SAMPLE_RATE / 1000, 0.0);
        }
        if audio.len() > MAX_SECONDS * SAMPLE_RATE {
            return Err("too long".into());
        }
    }
    let size = (audio.len() * 2) as u32;
    let mut wav = Vec::with_capacity(44 + size as usize);
    wav.extend(b"RIFF");
    wav.extend((36 + size).to_le_bytes());
    wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
    wav.extend((SAMPLE_RATE as u32).to_le_bytes());
    wav.extend((SAMPLE_RATE as u32 * 2).to_le_bytes());
    wav.extend(b"\x02\0\x10\0data");
    wav.extend(size.to_le_bytes());
    wav.extend(audio.iter().flat_map(|s| ((s.clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes()));
    Ok(wav)
}
