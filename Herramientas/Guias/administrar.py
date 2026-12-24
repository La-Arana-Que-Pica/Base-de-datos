"""Editor visual local de Guías LAqP. Python estándar; sin publicación remota."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs,unquote
from urllib.request import urlopen
import argparse,json,mimetypes,secrets,threading,webbrowser,sys
from workspace import Application,ROOT,load,save,plan,publish
WEB=Path(__file__).parent/'web'
class Handler(BaseHTTPRequestHandler):
    server_version='GuiasLAqPLocal/1'
    def log_message(self,*args):pass
    @property
    def app(self):return self.server.app
    def allowed_host(self):
        return self.headers.get('Host','') in {'127.0.0.1:'+str(self.server.server_port),'localhost:'+str(self.server.server_port)}
    def json_response(self,value,status=200):
        data=json.dumps(value,ensure_ascii=False).encode('utf-8');self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(data)
    def error(self,message,status=400):self.json_response({'error':str(message)},status)
    def authenticated(self):
        if not self.allowed_host():return False
        if not secrets.compare_digest(self.headers.get('X-Guias-Token',''),self.app.token):return False
        origin=self.headers.get('Origin')
        return not origin or origin in {'http://127.0.0.1:'+str(self.server.server_port),'http://localhost:'+str(self.server.server_port)}
    def do_GET(self):
        if not self.allowed_host():return self.error('Host no permitido.',403)
        url=urlsplit(self.path);route=unquote(url.path)
        try:
            if route.startswith('/api/'):
                if not self.authenticated():return self.error('Acceso local no autorizado.',403)
                with self.app.lock:
                    if route=='/api/state':return self.json_response(self.app.info())
                    if route=='/api/assets':return self.json_response(self.app.assets(parse_qs(url.query).get('q',[''])[0],parse_qs(url.query).get('kind',['all'])[0]))
                    if route=='/api/backups':return self.json_response(self.app.backups())
                return self.error('Acción inexistente.',404)
            if route in {'/','/admin','/admin/'}:
                text=(WEB/'index.html').read_text(encoding='utf-8').replace('{{TOKEN}}',self.app.token)
                return self.serve_bytes(text.encode(),'text/html; charset=utf-8',admin=True)
            if route.startswith('/admin/'):
                name=route.removeprefix('/admin/')
                if name not in {'admin.js','admin.css'}:return self.error('Archivo no disponible.',404)
                p=WEB/name;return self.serve_bytes(p.read_bytes(),mimetypes.guess_type(p)[0] or 'text/plain',admin=True)
            # Never serve private source files, backups, tools or credentials through the preview.
            relative=route.lstrip('/')
            if '..' in relative.split('/') or '\\' in relative:return self.error('Ruta no permitida.',403)
            first=relative.split('/')[0]
            if first not in {'assets','img','css','js','database','option-files','download','guides','guia'} and not (relative.endswith('.html') and '/' not in relative):return self.error('Archivo no disponible.',404)
            if route.endswith('/'):relative+='index.html'
            candidates=[]
            if self.app.preview:candidates.append(self.app.preview/relative)
            candidates.append(self.app.root/relative)
            if relative.startswith('assets/guias-editor/'):candidates.append(self.app.root/'Herramientas/Recursos/Guias/archivos'/Path(relative).name)
            p=next((p for p in candidates if p.is_file() and (p.resolve().is_relative_to(self.app.root) or self.app.preview and p.resolve().is_relative_to(self.app.preview.resolve()))),None)
            if not p or p.suffix.lower() not in {'.html','.css','.js','.json','.csv','.png','.jpg','.jpeg','.webp','.svg','.gif','.avif','.woff','.woff2','.ico','.zip','.pdf','.txt'}:return self.error('Archivo no disponible.',404)
            return self.serve_bytes(p.read_bytes(),(mimetypes.guess_type(p)[0] or 'application/octet-stream')+('; charset=utf-8' if p.suffix in {'.html','.css','.js','.json','.csv'} else ''))
        except (ValueError,OSError) as ex:self.error(ex)
    def serve_bytes(self,data,typ,admin=False):
        self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('X-Robots-Tag','noindex, nofollow')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://img.youtube.com https://i.ytimg.com; font-src 'self'; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'")
        self.end_headers();self.wfile.write(data)
    def do_POST(self):
        if not self.authenticated():return self.error('Acceso local no autorizado.',403)
        try:
            route=urlsplit(self.path).path
            length=int(self.headers.get('Content-Length','0'))
            if route=='/api/upload-file':
                return self.json_response(self.app.upload(self.rfile,length,unquote(self.headers.get('X-File-Name','archivo'))))
            if self.headers.get('Content-Type','').split(';')[0]!='application/json':return self.error('Se necesita JSON.',415)
            if not 0<length<32*1024*1024:return self.error('Solicitud demasiado grande.',413)
            body=json.loads(self.rfile.read(length))
            with self.app.lock:
                if route=='/api/export':return self.json_response(self.app.export(body['guide']))
                if route=='/api/import/review':return self.json_response(self.app.review_import(body['content'],body.get('revision')))
                if route=='/api/import/confirm':return self.json_response(self.app.confirm_import(body['review_id'],body.get('mode','new'),body.get('confirm_replace',False)))
                if route=='/api/import/cancel':
                    self.app.import_reviews.pop(body.get('review_id'),None);return self.json_response({'cancelled':True})
                if route=='/api/save':return self.json_response({'model':save(body['model'],body.get('revision'),self.app.root)})
                if route=='/api/preview':return self.json_response(self.app.preview_model(body['model'],body.get('focus')))
                if route=='/api/plan':return self.json_response(plan(body['model'],self.app.root))
                if route=='/api/generate':
                    result,files=publish(body.get('revision'),self.app.root);return self.json_response({'model':result,'files':files,'message':'Archivos locales generados. No se hizo commit, push ni despliegue.'})
                if route=='/api/restore':return self.json_response({'model':self.app.restore(body['id'])})
                if route=='/api/shutdown':
                    self.json_response({'message':'Editor cerrado.'});threading.Thread(target=self.server.shutdown,daemon=True).start();return
                return self.error('Acción inexistente.',404)
        except (ValueError,KeyError,TypeError,OSError,RecursionError) as ex:self.error(str(ex),409 if 'cambió' in str(ex) else 400)

def main():
    parser=argparse.ArgumentParser(description='Editor visual de Guías LAqP')
    parser.add_argument('--root',type=Path,default=ROOT);parser.add_argument('--port',type=int,default=8781);parser.add_argument('--no-open',action='store_true');args=parser.parse_args()
    address='http://127.0.0.1:'+str(args.port)+'/admin/'
    if not args.no_open:
        try:
            with urlopen(address,timeout=1) as response:existing=response.read().decode()
            if 'guias-token' in existing:webbrowser.open(address);return
        except OSError:pass
    try:app=Application(args.root);server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    except (OSError,ValueError) as ex:print('No se pudo abrir el editor:',ex);return 1
    server.app=app
    print('Guías LAqP — editor local\n'+address+'\nGuardar no genera la web. No publica en GitHub.',flush=True)
    if not args.no_open:webbrowser.open(address)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=='__main__':raise SystemExit(main())
