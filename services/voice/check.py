import audioop,http.client,io,socket,time,wave
class Local(http.client.HTTPConnection):
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX)
        self.sock.settimeout(70)
        self.sock.connect('/run/user/1000/dhcb-voice.sock')
def request(path,data=None,status=200):
    start=time.monotonic()
    with_conn=Local('localhost')
    try:
        with_conn.request('GET' if data is None else 'POST',path,data)
        res=with_conn.getresponse()
        output=res.read()
        print(path,res.status,len(output),round(time.monotonic()-start,3),flush=True)
        if res.status!=status:raise RuntimeError(path)
        return output
    finally:with_conn.close()
request('/health')
request('/tts/fr',b'test',404)
request('/stt/vi',b'bad',400)
request('/tts/vi',b'a'*201,400)
for lang,text in [('vi','Xin chào, hôm nay bạn có khỏe không?'),('en','Hello, how are you today?')]:
    wav=request('/tts/'+lang,text.encode())
    with wave.open(io.BytesIO(wav),'rb') as f:
        assert f.getnchannels()==1 and f.getsampwidth()==2
        pcm=audioop.ratecv(f.readframes(f.getnframes()),2,1,f.getframerate(),16000,None)[0]
        assert audioop.rms(pcm,2)>10
    result=request('/stt/'+lang,pcm).decode()
    print(lang,round(len(pcm)/32000,2),result,flush=True)
    assert result.strip()
