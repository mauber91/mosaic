"""Run with Python 3.9+. No dependencies."""
import os, webbrowser, http.client, pathlib, json, re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent
SCRIPTS = {'/planner.js', '/vendor/vega.min.js', '/vendor/vega-lite.min.js'}

def request_origin(local_host, request_host):
    if request_host == local_host:
        return 'http://' + local_host
    tailscale_host = os.getenv('MOSAIC_TAILSCALE_HOST', '').lower().rstrip('.')
    if (re.fullmatch(r'(?:[a-z0-9][a-z0-9-]*\.){2,}ts\.net', tailscale_host)
            and request_host == tailscale_host):
        return 'https://' + tailscale_host
    return None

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
        origin = request_origin(host, self.headers.get('Host', '').lower())
        if origin is None:
            return self.send_error(403)
        if self.command=='GET' and self.path=='/':
            return self.reply(200,(ROOT / 'index.html').read_bytes(),'text/html')
        if self.command=='GET' and self.path in SCRIPTS:
            return self.reply(200,(ROOT / self.path[1:]).read_bytes(),'text/javascript; charset=utf-8')
        if (self.command,self.path) not in [('GET','/v1/models'),('GET','/api/v1/models'),
                                            ('POST','/v1/chat/completions'),('POST','/v1/completions'),
                                            ('POST','/v1/systemone'),('POST','/v1/decisions')]:
            return self.send_error(404)
        if self.command=='POST' and (self.headers.get('Origin')!=origin or self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        timeout = 2 if self.path in ('/api/v1/models', '/v1/systemone') else 180
        mobius = self.path == '/v1/decisions'
        port = int(os.getenv('MOSAIC_MOBIUS_PORT', '8100')) if mobius else 1234
        conn=http.client.HTTPConnection('127.0.0.1',port,timeout=5 if mobius else timeout)
        streaming=False
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<=size<=150000: return self.send_error(413)
            headers={'Content-Type':'application/json'}
            if not mobius and os.getenv('LM_API_TOKEN'): headers['Authorization']='Bearer '+os.environ['LM_API_TOKEN']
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
    if not (ROOT / 'planner.js').is_file():
        sys.exit('Build Mosaic first with npm ci and npm run build.')
    server=ThreadingHTTPServer(('127.0.0.1',8765),App)
    host='127.0.0.1:'+str(server.server_port)
    print('Mosaic running at http://'+host,flush=True)
    if '--no-browser' not in sys.argv:
        webbrowser.open('http://'+host)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
