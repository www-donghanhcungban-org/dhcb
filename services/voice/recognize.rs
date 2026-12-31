// Nhận dạng thường trú (ví dụ trong kho tinyasr): nạp mô hình một lần, phục vụ qua stdin/stdout.
// Yêu cầu: [u8 ngôn ngữ 0=vi 1=en][u32 LE độ dài][PCM16LE mono 16 kHz, tối đa 30 giây]
// Trả lời: [u8 0=được 1=lỗi][u32 LE độ dài][UTF-8]
use std::{
    fs,
    io::{self, Read, Write},
};

const LANGS: [&str; 2] = ["vi", "en"];

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let threads: usize = std::env::args().nth(1).and_then(|v| v.parse().ok()).unwrap_or(2);
    let vad = fs::read("silero_vad.onnx")?;
    let asr = [fs::read("vi.tzf")?, fs::read("en.tzf")?];
    let mut models = Vec::new();
    for a in &asr {
        let mut m = tinyasr::Models::load(tinyasr::Files { asr: a, vad: &vad })?;
        m.set_threads(threads);
        models.push(m);
    }
    let (mut input, mut output) = (io::stdin().lock(), io::stdout().lock());
    loop {
        let mut head = [0u8; 5];
        if input.read_exact(&mut head).is_err() {
            return Ok(());
        }
        let lang = head[0] as usize;
        let len = u32::from_le_bytes([head[1], head[2], head[3], head[4]]) as usize;
        if lang >= LANGS.len() || !(320..=960_000).contains(&len) || len % 2 != 0 {
            return Err("bad frame".into());
        }
        let mut bytes = vec![0u8; len];
        input.read_exact(&mut bytes)?;
        let (code, text) = match transcribe(&models[lang], LANGS[lang], &bytes) {
            Ok(text) => (0u8, text),
            Err(e) => (1u8, e),
        };
        output.write_all(&[code])?;
        output.write_all(&(text.len() as u32).to_le_bytes())?;
        output.write_all(text.as_bytes())?;
        output.flush()?;
    }
}

fn transcribe(models: &tinyasr::Models, lang: &str, bytes: &[u8]) -> Result<String, String> {
    let mut session = tinyasr::Transcription::new(models, lang, tinyasr::DEFAULT_BEAM)
        .map_err(|e| e.to_string())?;
    let pcm: Vec<f32> = bytes
        .chunks_exact(2)
        .map(|x| i16::from_le_bytes([x[0], x[1]]) as f32 / 32768.)
        .collect();
    session.push(&pcm);
    session.finish();
    let mut out = String::new();
    for word in session.flatten() {
        if !word.join && !out.is_empty() {
            out.push(' ')
        }
        out.push_str(&word.text)
    }
    Ok(out)
}
