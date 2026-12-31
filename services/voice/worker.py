import os
import select
import socket
import struct
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingMixIn, UnixStreamServer

LANGS = {'vi': 0, 'en': 1}
MAX_REPLY = 8_000_000


class Engine:
    """Một tiến trình mô hình thường trú, mỗi lúc một lượt. Hỏng hoặc quá giờ thì khởi động lại."""

    def __init__(self, program, timeout, threads):
        self.program, self.timeout, self.threads = program, timeout, threads
        self.lock = threading.Lock()
        self.process = None
        self.start()

    def start(self):
        self.process = subprocess.Popen(
            [self.program, str(self.threads)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, bufsize=0)

    def stop(self):
        if self.process:
            self.process.kill()
            self.process.wait()
            self.process.stdin.close()
            self.process.stdout.close()
            self.process = None

    def read(self, size, deadline):
        data = bytearray()
        while len(data) < size:
            left = deadline - time.monotonic()
            if left <= 0 or not select.select([self.process.stdout], [], [], left)[0]:
                raise TimeoutError
            chunk = self.process.stdout.read(size - len(data))
            if not chunk:
                raise OSError('engine closed')
            data += chunk
        return bytes(data)

    def call(self, lang, payload):
        """Trả về (được, dữ liệu). Ném TimeoutError/OSError khi tiến trình không dùng được."""
        deadline = time.monotonic() + self.timeout
        if not self.lock.acquire(timeout=self.timeout):
            raise TimeoutError
        try:
            if self.process is None or self.process.poll() is not None:
                self.stop()
                self.start()
            try:
                frame = memoryview(struct.pack('<BI', lang, len(payload)) + payload)
                while frame:
                    frame = frame[self.process.stdin.write(frame):]
                code, size = struct.unpack('<BI', self.read(5, deadline))
                if size > MAX_REPLY:
                    raise OSError('reply too large')
                return code == 0, self.read(size, deadline)
            except (OSError, TimeoutError):
                self.stop()
                raise
        finally:
            self.lock.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, data=b'', kind='text/plain; charset=utf-8'):
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == '/health':
            return self.reply(200, b'ok')
        self.reply(404)

    def do_POST(self):
        if self.path not in ('/tts/vi', '/tts/en', '/stt/vi', '/stt/en'):
            return self.reply(404)
        lang = LANGS[self.path[-2:]]
        tts = self.path.startswith('/tts/')
        if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', [])) != 1:
            return self.reply(400)
        try:
            n = int(self.headers['Content-Length'])
            if n < 1 or n > (800 if tts else 960000):
                return self.reply(413)
            data = self.rfile.read(n)
            if len(data) != n:
                return self.reply(400)
            if tts:
                text = ' '.join(data.decode().split())
                if not text or len(text) > 200 or not text.isprintable():
                    return self.reply(400)
                data = text.encode()
            elif n < 320 or n % 2:
                return self.reply(400)
            ok, out = self.server.engines['tts' if tts else 'stt'].call(lang, data)
            if not ok or (tts and out[:4] != b'RIFF'):
                return self.reply(502)
            self.reply(200, out, 'audio/wav' if tts else 'text/plain; charset=utf-8')
        except ValueError:
            self.reply(400)
        except TimeoutError:
            self.reply(504)
        except OSError:
            self.reply(502)


class Local(ThreadingMixIn, UnixStreamServer):
    daemon_threads = True

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Trần số kết nối đang xử lý: TasksMax của systemd có hạn.
        self.slots = threading.BoundedSemaphore(8)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            return self.shutdown_request(request)
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def get_request(self):
        conn, _ = super().get_request()
        conn.settimeout(5)
        return conn, ('localhost', 0)

    def handle_error(self, request, client_address):
        pass


if os.environ.get('LISTEN_PID') != str(os.getpid()) or os.environ.get('LISTEN_FDS') != '1':
    raise SystemExit(1)
with Local(None, Handler, bind_and_activate=False) as server:
    server.socket.close()
    server.socket = socket.socket(fileno=3)
    # Đọc văn bản gần như không nhanh hơn khi thêm luồng, để một lõi cho nhận dạng.
    server.engines = {'stt': Engine('./recognize', 45, 2), 'tts': Engine('./speak', 60, 1)}
    server.serve_forever()
