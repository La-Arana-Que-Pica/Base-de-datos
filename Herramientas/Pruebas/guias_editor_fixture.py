"""Disposable local editor for browser QA."""
import tempfile,argparse
from pathlib import Path
from test_guias_editor import fixture,Application,Handler,ThreadingHTTPServer
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8782);args=p.parse_args()
 with tempfile.TemporaryDirectory(prefix='guias-browser-') as directory:
  root=fixture(Path(directory)/'site',browser=True);server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler);server.app=Application(root)
  print('Fixture aislado: http://127.0.0.1:'+str(server.server_port)+'/admin/',flush=True)
  try:server.serve_forever()
  except KeyboardInterrupt:pass
  finally:server.server_close()
