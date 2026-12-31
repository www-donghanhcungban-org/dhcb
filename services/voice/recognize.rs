use std::{fs,io::{self,Read}};
fn main() -> Result<(),Box<dyn std::error::Error>>{
 let lang=std::env::args().nth(1).ok_or("language")?;
 if !matches!(lang.as_str(),"vi"|"en"){return Err("language".into())}
 let mut bytes=Vec::new();
 io::stdin().take(960001).read_to_end(&mut bytes)?;
 if bytes.len()<320 || bytes.len()>960000 || bytes.len()%2!=0{return Err("expected 16kHz mono PCM16LE, up to 30s".into())}
 let a=fs::read(format!("{lang}.tzf"))?;
 let v=fs::read("silero_vad.onnx")?;
 let mut m=tinyasr::Models::load(tinyasr::Files{asr:&a,vad:&v})?;
 m.set_threads(2);
 let mut s=tinyasr::Transcription::new(&m,&lang,tinyasr::DEFAULT_BEAM)?;
 let pcm:Vec<f32>=bytes.chunks_exact(2).map(|x|i16::from_le_bytes([x[0],x[1]]) as f32/32768.).collect();
 s.push(&pcm);s.finish();
 let mut out=String::new();
 for w in s.flatten(){if !w.join && !out.is_empty(){out.push(' ')}out.push_str(&w.text)}
 println!("{out}");Ok(())
}
