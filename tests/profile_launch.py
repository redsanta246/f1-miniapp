"""Run from the repository root. Gzip loopback, mocked external traffic, real service worker.
Metrics: time to FIA card insertion in ms, completed same-origin page resources,
encodedBodySize and transferSize in bytes. Background SW precaching is separate.
"""
import gzip,threading,os,re
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
files={x.split('?')[0] for x in re.findall(r'"([^"]+)"',Path('sw.js').read_text().split('const manifest=[')[1].split('];')[0])}
packed={x:gzip.compress(Path(x).read_bytes(),6) for x in files}
print('shell bytes',sum(Path(x).stat().st_size for x in files),sum(map(len,packed.values())), 'five compressed',sum(len(v) for k,v in packed.items() if k.endswith('-data.js') or k=='archive-tracks.js'))
packed['sw.js']=gzip.compress(Path('sw.js').read_bytes(),6)
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  key=self.path.split('?')[0].strip('/') or 'index.html'
  if key not in packed:return self.send_error(404)
  self.send_response(200);self.send_header('Content-Encoding','gzip');self.send_header('Content-Type',self.guess_type(key)+'; charset=utf-8');self.send_header('Content-Length',str(len(packed[key])));self.end_headers();self.wfile.write(packed[key])
s=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox'])
 for i in range(3):
  p=b.new_page(viewport={'width':360,'height':800},device_scale_factor=2,is_mobile=True,has_touch=True)
  p.on('pageerror',lambda e:print('error',e))
  c=p.context.new_cdp_session(p);c.send('Emulation.setCPUThrottlingRate',{'rate':4})
  c.send('Network.enable');c.send('Network.emulateNetworkConditions',dict(offline=False,latency=100,downloadThroughput=200000,uploadThroughput=100000))
  p.add_init_script("""Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>2});new MutationObserver((_,o)=>{if(document.querySelector('.fia-spotlight')){window.firstHome=performance.now();o.disconnect()}}).observe(document,{subtree:true,childList:true})""")
  p.route('https://**',lambda r:r.fulfill(json={'MRData':{'RaceTable':{'Races':[]}}},headers={'Access-Control-Allow-Origin':'*'}) if 'api.jolpi.ca' in r.request.url else r.abort())
  if os.getenv("SLOW_JOLPICA"):p.add_init_script("""const send=window.fetch;window.fetch=async(...args)=>{
    if(navigator.onLine&&String(args[0]).includes("api.jolpi.ca"))await new Promise(r=>setTimeout(r,1800));
    return send(...args);
  }""")
  p.goto(f'http://127.0.0.1:{s.server_port}/',wait_until='domcontentloaded')
  p.wait_for_function('window.firstHome>0')
  def metrics(label):
   print(label,p.evaluate("""()=>{
    const req=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].filter(r=>r.name.startsWith(location.origin)&&r.responseEnd<=firstHome);
    return [Math.round(firstHome),req.length,req.reduce((n,r)=>n+r.encodedBodySize,0),req.reduce((n,r)=>n+r.transferSize,0)]
   }"""))
  metrics("cold")
  p.locator("[data-open-calendar]").click()
  assert p.locator('#calendar-items .fia-date').count()==24
  p.wait_for_function("!!navigator.serviceWorker.controller")
  p.context.set_offline(True)
  p.reload(wait_until="domcontentloaded")
  p.wait_for_function("window.firstHome>0")
  metrics("offline")
  p.locator("[data-open-calendar]").click()
  p.locator("[data-fia-history=portimao]").click()
  p.locator(".atlas-profile").wait_for()
  p.context.close()
