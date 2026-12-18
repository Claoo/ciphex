"""Serve only the local graphics probe and its public module dependencies."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import unquote, urlsplit
import argparse

ROOT=Path(__file__).resolve().parents[2]
ALLOWED_DIRS=[ROOT/'design/board-probe',ROOT/'ranked/public/presentation']
ALLOWED_FILES=[ROOT/'ranked/public/rules.mjs',ROOT/'ranked/public/maps.mjs']

class Handler(SimpleHTTPRequestHandler):
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.json':'application/json'}
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT),**kwargs)
    def do_GET(self):
        path=(ROOT/unquote(urlsplit(self.path).path).lstrip('/')).resolve()
        if path not in ALLOWED_FILES and not any(path.is_relative_to(base) for base in ALLOWED_DIRS):
            self.send_error(404);return
        super().do_GET()
    def do_HEAD(self):
        path=(ROOT/unquote(urlsplit(self.path).path).lstrip('/')).resolve()
        if path not in ALLOWED_FILES and not any(path.is_relative_to(base) for base in ALLOWED_DIRS):
            self.send_error(404);return
        super().do_HEAD()
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        super().end_headers()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8799);args=parser.parse_args()
    print(f'http://127.0.0.1:{args.port}/design/board-probe/',flush=True)
    ThreadingHTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
