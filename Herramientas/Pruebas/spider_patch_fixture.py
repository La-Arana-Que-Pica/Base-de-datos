"""Run the visual editor against a disposable project copy for browser tests."""
from pathlib import Path
import argparse,tempfile
from test_spider_patch import fixture
from administrar import Application, Handler, ThreadingHTTPServer
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8777);args=parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='spider-browser-') as tmp:
        root=fixture(Path(tmp)/'site');server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler);server.app=Application(root)
        print('Fixture aislado en http://127.0.0.1:'+str(server.server_port)+'/admin/',flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
        finally:server.server_close()
