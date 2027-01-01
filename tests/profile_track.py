"""Optional Chromium microbenchmark. Run from the project root with python tests/profile_track.py.
Three isolated contexts, 4x CPU throttle, 100 ms latency, 1.6 Mbps down, gzip level 6.
External requests use empty fixtures and SW is blocked. Home is DOM insertion, not paint.
Frame cost measures time in renderFrame, not GPU presentation or end-to-end latency.
"""
import gzip,threading,statistics,os,re
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
files={x.split('?')[0] for x in re.findall(r'"([^"]+)"',Path('sw.js').read_text().split('const manifest=[')[1].split('];')[0])}
packed={x:gzip.compress(Path(x).read_bytes(),6) for x in files}
print('shell bytes',sum(Path(x).stat().st_size for x in files),sum(map(len,packed.values())), 'five compressed',sum(len(v) for k,v in packed.items() if k.endswith('-data.js') or k=='archive-tracks.js'))
html=Path('index.html').read_text().replace('          renderFrame();\n\n          if (needsAnimationLoop())','''          const t0=performance.now();renderFrame();window.samples.push([t0,performance.now()-t0,segCount]);
          if (needsAnimationLoop())''')
assert 'window.samples.push' in html, 'Update the tick instrumentation for this renderer'
packed['index.html']=gzip.compress(html.encode(),6)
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
  p=b.new_page(viewport={'width':360,'height':800},device_scale_factor=2,service_workers='block',is_mobile=True,has_touch=True)
  p.on('pageerror',lambda e:print('error',e))
  c=p.context.new_cdp_session(p);c.send('Emulation.setCPUThrottlingRate',{'rate':4})
  c.send('Network.enable');c.send('Network.emulateNetworkConditions',dict(offline=False,latency=100,downloadThroughput=200000,uploadThroughput=100000))
  p.add_init_script("""window.samples=[];Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>2});new MutationObserver((_,o)=>{if(document.querySelector('.fia-spotlight')){window.firstHome=performance.now();o.disconnect()}}).observe(document,{subtree:true,childList:true})""")
  p.route('https://**',lambda r:r.fulfill(json={'MRData':{'RaceTable':{'Races':[]}}},headers={'Access-Control-Allow-Origin':'*'}) if 'api.jolpi.ca' in r.request.url else r.abort())
  p.goto(f'http://127.0.0.1:{s.server_port}/',wait_until='domcontentloaded')
  p.wait_for_function('window.firstHome>0')
  print('home_ms, FCP',p.evaluate('[firstHome,performance.getEntriesByName("first-contentful-paint")[0]?.startTime]'))
  p.locator('[data-open-calendar]').click();p.locator('[data-fia-history=portimao]').click()
  p.locator('.circuit-3d-canvas').scroll_into_view_if_needed();p.wait_for_function('samples.length>3')
  for phase in ['orbit','fixed']:
   if phase=='fixed':p.locator('[data-track3d-orbit]').click();p.wait_for_timeout(550)
   p.evaluate('samples=[]');p.wait_for_timeout(3500)
   rows=p.evaluate('samples');ts,d,n=zip(*rows)
   print(phase,'segments',n[0],'fps',round(1000*(len(ts)-1)/(ts[-1]-ts[0]),1),'render50/95_ms',round(statistics.median(d),2),round(sorted(d)[int(.95*len(d))],2))
   if not i:p.locator('.circuit-3d-stage').screenshot(path='/tmp/track-profile-'+phase+'.png')
  p.context.close()
