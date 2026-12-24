"""Run with Python 3.9+. No dependencies."""
import os, webbrowser, http.client, pathlib, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class App(BaseHTTPRequestHandler):
    def reply(self, status, data, kind='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', kind+'; charset=utf-8')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Mosaic-Stream','1')
        self.send_header('X-Mosaic-Completions','1')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get('Host') != host:
            return self.send_error(403)
        if self.command=='GET' and self.path=='/':
            return self.reply(200,pathlib.Path(__file__).with_name('index.html').read_bytes(),'text/html')
        if (self.command,self.path) not in [('GET','/v1/models'),('POST','/v1/chat/completions'),
                                            ('POST','/v1/completions')]:
            return self.send_error(404)
        if self.command=='POST' and (self.headers.get('Origin')!='http://'+host or self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        conn=http.client.HTTPConnection('127.0.0.1',1234,timeout=180)
        streaming=False
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<=size<=150000: return self.send_error(413)
            headers={'Content-Type':'application/json'}
            if os.getenv('LM_API_TOKEN'): headers['Authorization']='Bearer '+os.environ['LM_API_TOKEN']
            conn.request(self.command,self.path,self.rfile.read(size),headers)
            response=conn.getresponse()
            if response.status==200 and response.headers.get_content_type()=='text/event-stream':
                streaming=True
                self.reply(200,b'', 'text/event-stream')
                remaining=4000000
                while remaining:
                    chunk=response.read1(min(16384,remaining))
                    if not chunk: break
                    self.wfile.write(chunk)
                    remaining-=len(chunk)
                return
            self.reply(response.status,response.read(4000000))
        except (OSError,ValueError,http.client.HTTPException) as e:
            if not streaming:
                self.reply(502,json.dumps({'error':{'message':str(e)}}).encode())
        finally: conn.close()
    do_POST=do_GET

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',8765),App)
    host='127.0.0.1:'+str(server.server_port)
    print('Mosaic running at http://'+host,flush=True)
    webbrowser.open('http://'+host)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
