import os,socket,subprocess,tempfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler
from socketserver import UnixStreamServer

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,code,data=b'',kind='text/plain; charset=utf-8'):
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path=='/health': return self.reply(200,b'ok')
        self.reply(404)
    def do_POST(self):
        if self.path not in ('/tts/vi','/tts/en','/stt/vi','/stt/en'): return self.reply(404)
        lang=self.path[-2:]
        tts=self.path.startswith('/tts/')
        if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length',[]))!=1: return self.reply(400)
        try:
            n=int(self.headers['Content-Length'])
            if n<1 or n>(800 if tts else 960000): return self.reply(413)
            data=self.rfile.read(n)
            if len(data)!=n: return self.reply(400)
            if tts:
                text=' '.join(data.decode().split())
                if not text or len(text)>200 or not text.isprintable(): return self.reply(400)
                with tempfile.TemporaryDirectory(dir='/run/user/1000') as tmp:
                    dst=Path(tmp)/'voice.wav'
                    cmd=['./dtts','--model','student-f16.gguf','--voice',lang+'.npy','--g2p-dict','sea_g2p.bin','--text-file','/dev/stdin','--out',str(dst),'--threads','2','--max-seconds','20','--quiet']
                    subprocess.run(cmd,input=text.encode(),capture_output=True,check=True,timeout=60)
                    out=dst.read_bytes()
                    if not 44<len(out)<=8000000 or out[:4]!=b'RIFF':return self.reply(502)
                return self.reply(200,out,'audio/wav')
            if n<320 or n%2:return self.reply(400)
            result=subprocess.run(['./recognize',lang],input=data,capture_output=True,check=True,timeout=45)
            self.reply(200,result.stdout.strip())
        except ValueError:self.reply(400)
        except subprocess.TimeoutExpired:self.reply(504)
        except (OSError,subprocess.CalledProcessError):self.reply(502)

class Local(UnixStreamServer):
    def get_request(self):
        conn,addr=super().get_request()
        conn.settimeout(5)
        return conn,('localhost',0)
    def handle_error(self,request,client_address):pass

if os.environ.get('LISTEN_PID')!=str(os.getpid()) or os.environ.get('LISTEN_FDS')!='1':
    raise SystemExit(1)
with Local(None,Handler,bind_and_activate=False) as server:
    server.socket.close()
    server.socket=socket.socket(fileno=3)
    server.serve_forever()
