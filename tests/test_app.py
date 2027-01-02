"""Mobile regression tests. Requires Python playwright and Chromium.
Sporting data are deliberately mocked: do not publish these fixtures as real results.
Run from the project root: python tests/test_app.py
"""
import json, os, re, threading
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent.parent
# Fixed synthetic season keeps test fixtures independent of UTC/Kyiv year boundaries.
NOW=datetime(2027,6,15,12,tzinfo=timezone.utc)
YEAR=NOW.year
DATE=(NOW+timedelta(days=10)).date().isoformat()
PAST=(NOW-timedelta(days=10)).date().isoformat()
def race(round, cid, name, date, year=YEAR):
    return dict(season=str(year),round=str(round),raceName=name,date=date,time="14:00:00Z",
                Circuit=dict(circuitId=cid,circuitName=name+" Circuit",url="https://en.wikipedia.org/wiki/Test",Location=dict(country="Test country",locality="Test city",lat="1",long="2")),
                FirstPractice=dict(date=date,time="08:00:00Z"),
                Qualifying=dict(date=date,time="11:00:00Z"))
future=race(2,"miami","Miami test Grand Prix",DATE); past=race(1,"monaco","Monaco test Grand Prix",PAST)
past["Sprint"]=dict(date=PAST,time="10:00:00Z")
past["Results"]=[dict(position=str(i+1),Driver=dict(driverId=f"test_driver_{i+1}",givenName="Test",familyName=f"Driver {i+1}"),Constructor=dict(name="Team",constructorId="ferrari"),grid=str(i+1),points=str(max(0,25-i)),laps="50",status="Finished") for i in range(22)]
def races(items,year=YEAR):return {"MRData":{"RaceTable":{"season":str(year),"Races":items}}}
def stands(driver,year=YEAR):
    if driver:items=[dict(position=str(i+1),points=str(240-i*10),wins=str(i%2),Driver=dict(givenName="Test",familyName=f"Driver {i+1}"),Constructors=[dict(name="Test Team",constructorId="ferrari")]) for i in range(22)]
    else:items=[dict(position=str(i+1),points=str(220-i*15),wins="1",Constructor=dict(name=f"Test Team {i+1}",constructorId="mclaren")) for i in range(11)]
    return {"MRData":{"StandingsTable":{"StandingsLists":[{"season":str(year),"round":"1",("DriverStandings" if driver else "ConstructorStandings"):items}]}}}
def route_api(route):
    path=route.request.url.split("?")[0]; year=YEAR
    match=re.search(r"/f1/(\d{4})",path)
    if match:year=int(match[1])
    if "driverstandings" in path: data=stands(True,year)
    elif "constructorstandings" in path:data=stands(False,year)
    elif "/next.json" in path:data=races([future])
    elif "/last/results.json" in path:data=races([past],year)
    elif "/laps.json" in path:
        offset=int(parse_qs(urlparse(route.request.url).query).get("offset",["0"])[0])
        records=[(1,"test_driver_1","1","1:31.000"),(1,"test_driver_2","2","1:32.000"),(2,"test_driver_1","2","1:35.000"),(2,"test_driver_2","1","1:29.000"),(3,"test_driver_1","1","1:28.000"),(3,"test_driver_2","2","1:30.000")]
        grouped={}
        for n,d,pos,t in records[offset:offset+3]:
            grouped.setdefault(n,[]).append(dict(driverId=d,position=pos,time=t))
        data=races([dict(past,Laps=[dict(number=str(n),Timings=v) for n,v in grouped.items()])],year)
        data["MRData"].update(offset=str(offset),total=str(len(records)),limit="100")
    elif "/pitstops.json" in path:
        data=races([dict(past,PitStops=[dict(driverId="test_driver_1",lap="2",stop="1",duration="24.500")])],year)
        data["MRData"].update(offset="0",total="1",limit="100")
    elif "/qualifying.json" in path:data=races([dict(past,season=str(year),QualifyingResults=[dict(position="1",Driver=dict(givenName="Test",familyName="Driver Q"),Constructor=dict(name="Team",constructorId="ferrari"),Q1="1:22.111",Q2="1:21.111",Q3="1:20.111")])],year)
    elif "/sprint.json" in path:data=races([dict(past,season=str(year),SprintResults=past["Results"])],year)
    elif "/results.json" in path:
        data=races([dict(past,season=str(year))],year);data["MRData"].update(offset="0",total=str(len(past["Results"])),limit="100")
    else:data=races([dict(past,season=str(year)),dict(future,season=str(year))],year)
    route.fulfill(json=data,headers={"Access-Control-Allow-Origin":"*"})
def wiki(route):
    route.fulfill(json={"query":{"pages":[{"title":"Test","revisions":[{"slots":{"main":{"content":"| length_km = 5.412\n| turns = 19"}}}]}]}},headers={"Access-Control-Allow-Origin":"*"})
def finder_contract(browser,base):
    p=browser.new_page(service_workers="block",viewport={"width":320,"height":740},color_scheme="dark")
    p.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
    p.set_default_timeout(7500)
    errors=[];requests=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.route(re.compile(r"^https://"),lambda r:r.abort())
    p.route("https://api.jolpi.ca/**",lambda r:r.fulfill(json=races([]),headers={"Access-Control-Allow-Origin":"*"}))
    def dataset(route):
        file=route.request.url.split("/")[-1].split("?")[0]
        requests.append(file)
        if file=="paddock-data.js" and requests.count(file)==1:
            # The integrity check must prevent the wrong release from executing.
            return route.fulfill(body="window.RC_PADDOCK={bad:true}",content_type="application/javascript")
        route.continue_()
    p.route(re.compile(r"/(archive-tracks|paddock-data|analytics-data|intelligence-data)\.js"),dataset)
    p.goto(base)
    expect(p.locator(".fia-spotlight")).to_be_visible()
    l=p.locator
    p.keyboard.press("Control+k")
    field=l("#finder-query")
    expect(field).to_be_focused()
    field.fill("?!")
    expect(l("#finder-results [role=status]")).to_be_visible()
    field.fill("<img onerror=oops>")
    expect(l("#finder-results img, #finder-results [data-hit]")).to_have_count(0)
    field.fill("McLaren")
    expect(l("#finder-results section")).to_have_count(2)
    field.press("ArrowDown")
    expect(l(".finder-row").first).to_be_focused()
    p.keyboard.press("Escape")
    expect(l("#finder-open")).to_be_focused()
    l("#finder-open").click()
    field.fill("Monza")
    l("[data-more-kind=races]").click()
    assert l(".finder-row").count()>10
    assert not requests
    field.fill("Portimao 2027")
    field.press("Enter")
    expect(l("#calendar-items .fia-date")).to_have_count(1)
    l("#finder-open").click()
    field.fill("Айртон Сенна")
    field.press("Enter")
    expect(l("#finder-results [role=alert]")).to_be_visible()
    l("#finder-results [data-hit]").click()
    expect(l(".profile-hero")).to_contain_text("Senna")
    l("#finder-open").click()
    field.fill("Сільверстоун 1950")
    field.press("Enter")
    expect(l("#panel-detail .hero-title")).to_contain_text("British")
    for mode in ("terrain","plan","terrain"):
        if not l("[data-relief-switch]").count():
            l("#finder-open").click()
            field.fill("Circuit of the Americas")
            field.press("Enter")
        else:
            l("[data-relief-switch]").press("Enter")
        expect(l(".atlas-viewer [data-mode="+mode+"] canvas")).to_be_visible()
        expect(l("[data-height-marker]")).to_have_count(int(mode=="terrain"))
    l("#finder-open").click()
    field.fill("Zandvoort")
    field.press("Enter")
    expect(l(".atlas-viewer [data-mode=terrain]")).to_contain_text("AHN4")
    canvas=l(".atlas-viewer canvas")
    expect(canvas).to_have_attribute("tabindex","0")
    l(".atlas-viewer [data-track3d-pause]").click()
    for _ in range(5):canvas.press("+")
    expect(l(".atlas-viewer [data-track3d-orbit]")).to_have_attribute("aria-pressed","false")
    p.wait_for_timeout(450)
    canvas.evaluate("c=>window.beforePan=c.toDataURL()")
    canvas.press("ArrowRight")
    p.wait_for_function("document.querySelector('.atlas-viewer canvas').toDataURL()!==window.beforePan")
    canvas.press("ArrowLeft")
    p.wait_for_function("document.querySelector('.atlas-viewer canvas').toDataURL()===window.beforePan")
    canvas.press("Home")
    expect(l(".atlas-viewer [data-track3d-reset]")).to_have_attribute("aria-pressed","true")
    l("#atlas-layout").select_option("zandvoort-4")
    expect(l(".atlas-viewer [data-mode=plan]")).to_be_visible()
    expect(l("[data-relief-switch]")).to_have_count(0)
    assert not errors,errors
    p.close()

def dashboard_contract(browser,base):
    p=browser.new_page(viewport={"width":320,"height":740},service_workers="block")
    p.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
    p.set_default_timeout(6500)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.route(re.compile(r"^https://"),lambda r:r.abort())
    p.route("https://api.jolpi.ca/**",lambda r:r.fulfill(json=races([]),headers={"Access-Control-Allow-Origin":"*"}))
    p.add_init_script("""const send=window.fetch;
      const gate=new Promise(done=>window.allowSchedule=done);
      window.fetch=async(...args)=>{
        if(String(args[0]).includes('/2027.json'))await gate;
        if(String(args[0]).includes('/last/results'))await new Promise(()=>{});
        return send(...args);
      }""")
    p.goto(base)
    expect(p.locator('.fia-spotlight [data-pending=true]')).to_be_visible()
    expect(p.locator('#btnRefresh')).to_have_attribute('aria-busy','true')
    p.emulate_media(reduced_motion="reduce")
    expect(p.locator('#btnRefresh svg')).to_have_css('animation-name','none')
    for scheme in ['light','dark']:
        p.emulate_media(color_scheme=scheme)
        expect(p.locator("html")).to_have_attribute('data-theme',scheme)
        assert p.locator('[data-open-calendar]').evaluate(r'''el=>{
          const lum=c=>c.match(/\d+/g).slice(0,3).reduce((v,x,i)=>{
            const u=Number(x)/255;
            return v+[.2126,.7152,.0722][i]*(u<=.04045?u/12.92:((u+.055)/1.055)**2.4)
          },0);
          const style=getComputedStyle(el),a=lum(style.color),b=lum(style.backgroundColor);
          return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5
        }''')
    p.locator('#tab-about').click()
    p.locator('#language-select').select_option('uk')
    p.locator('#tab-next').click()
    expect(p.locator('.fia-spotlight time').first).to_have_text('14 березня')
    assert p.locator('.nav-btn').evaluate_all('''els=>els.length===4&&els.every(el=>{
      const box=el.getBoundingClientRect(),label=el.querySelector('span');
      return box.height>=44&&box.width>=44&&label.scrollWidth<=label.clientWidth+1
    })''')
    p.locator('[data-open-calendar]').click()
    expect(p.locator('#calendar-items .fia-date')).to_have_count(24)
    p.locator('#calendar-search').focus()
    y=p.evaluate("window.scrollTo({top:510,behavior:'instant'});window.scrollY")
    assert y>0
    p.evaluate("allowSchedule()")
    expect(p.locator('#panel-calendar [data-pending=false]')).to_be_visible()
    expect(p.locator('#calendar-search')).to_be_focused()
    assert abs(p.evaluate("window.scrollY")-y)<3
    expect(p.locator('.result-slot [role=status]')).to_have_count(1)
    p.reload()
    p.locator('[data-open-calendar]').click()
    p.locator('#calendar-year').select_option('2026')
    expect(p.locator('#calendar-items article').first).to_be_visible()
    p.evaluate("allowSchedule()")
    expect(p.locator('.fia-spotlight [data-pending=false]')).to_have_count(1)
    expect(p.locator('#calendar-year')).to_have_value('2026')
    expect(p.locator('#calendar-items article').first).to_be_visible()
    assert not errors,errors
    p.context.close()

def schedule_contract(browser,base):
    # Synthetic responses only. Never write fixtures to the application cache outside this context.
    page=browser.new_page(viewport={"width":320,"height":740},color_scheme="dark")
    page.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
    page.set_default_timeout(6000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    feed=[]
    def api(route):
        if "/2027.json" not in route.request.url:
            return route.fulfill(json=races([]),headers={"Access-Control-Allow-Origin":"*"})
        if feed is None:return route.abort()
        route.fulfill(json=races(feed),headers={"Access-Control-Allow-Origin":"*"})
    page.route(re.compile(r"^https://"),lambda r:r.abort())
    page.route("https://api.jolpi.ca/**",api)
    page.goto(base)
    expect(page.locator("#panel-next .fia-date")).to_have_count(1)
    def refresh():
        page.locator("#btnRefresh").click()
        expect(page.locator("#btnRefresh")).to_be_enabled()
    item=race(9,"algarve","Test A","2027-03-14")
    item.pop("FirstPractice")
    item.pop("Qualifying")
    item["time"]=None
    feed=[item]
    refresh()
    expect(page.locator("#panel-next .schedule-source")).to_contain_text("Неполное расписание")
    expect(page.locator("#panel-next [data-export-weekend]")).to_have_count(0)
    page.locator("#tab-calendar").click()
    expect(page.locator("#fia-extra-list .fia-date")).to_have_count(23)
    expect(page.locator("#fia-extra-list [data-fia-history=portimao]")).to_have_count(0)
    item["time"]="12:00:00Z"
    item["FirstPractice"]={"date":"2027-02-30","time":"12:00:00Z"}
    item["Qualifying"]={"date":"2027-03-13","time":"24:00:00Z"}
    refresh()
    expect(page.locator("#calendar-items .race-datetime")).to_contain_text("14:00")
    page.locator("#tab-next").click()
    expect(page.locator("#panel-next .countdown-wrap")).to_be_visible()
    page.context.set_offline(True)
    expect(page.locator("#panel-next .schedule-source.stale")).to_be_visible()
    expect(page.locator("#panel-next .countdown-wrap")).to_have_count(0)
    page.locator("#tab-calendar").click()
    expect(page.locator("#panel-calendar .schedule-source.stale")).to_be_visible()
    search=page.locator("#calendar-search")
    search.fill("Test")
    page.context.set_offline(False)
    expect(page.locator("#panel-calendar .schedule-source:not(.stale)")).to_be_visible()
    expect(search).to_be_focused()
    expect(search).to_have_value("Test")
    page.context.set_offline(True)
    expect(page.locator("#panel-calendar .schedule-source.stale")).to_be_visible()
    expect(search).to_be_focused()
    page.context.set_offline(False)
    expect(page.locator("#panel-calendar .schedule-source:not(.stale)")).to_be_visible()
    search.fill("")
    page.locator("#calendar-items article").click()
    export=page.locator("#panel-detail [data-export-weekend]")
    with page.expect_download() as dl:export.click()
    text=Path(dl.value.path()).read_text()
    uid=next(line for line in text.splitlines() if line.startswith("UID:"))
    assert text.count("BEGIN:VEVENT")==1 and "DTSTART:20270314T120000Z" in text
    item.update(round="10",date="2027-06-20",time="13:30:00Z",Circuit={"circuitId":"portimao","circuitName":"Test circuit"})
    refresh()
    expect(page.locator("#panel-detail .session-time").last).to_contain_text("16:30")
    assert page.locator("#panel-detail .session-time").last.evaluate("""el=>{
      const range=document.createRange();range.selectNodeContents(el);
      return range.getClientRects().length===1 && el.scrollWidth<=el.clientWidth+1
    }""")
    expect(page.locator("#panel-detail .schedule-alert")).to_contain_text("Расписание изменилось")
    with page.expect_download() as dl:export.click()
    text=Path(dl.value.path()).read_text()
    assert uid in text and "DTSTART:20270620T133000Z" in text and "20270314" not in text
    page.get_by_role("button",name="Назад",exact=True).click()
    expect(page.locator("#calendar-items .race-datetime")).to_contain_text("16:30")
    feed=None
    refresh()
    expect(page.locator("#panel-calendar .schedule-source.stale")).to_be_visible()
    page.locator("#tab-next").click()
    expect(page.locator("#panel-next .schedule-source.stale")).to_be_visible()
    expect(page.locator("#panel-next [data-export-weekend]")).to_have_count(0)
    expect(page.locator("#panel-next .countdown-wrap")).to_have_count(0)
    expect(page.locator("#panel-next .session-time")).to_have_count(0)
    page.screenshot(path="/tmp/f1-saved-schedule.png")
    feed=[item]
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(page.locator("#panel-next [data-export-weekend]")).to_have_count(1)
    expect(page.locator("#panel-next .schedule-source.stale")).to_have_count(0)
    feed=[item,dict(item,Circuit={"circuitId":"istanbul"})]
    refresh()
    expect(page.locator("#panel-next .fia-date")).to_have_count(1)
    feed=[]
    refresh()
    page.locator("#tab-calendar").click()
    expect(page.locator("#calendar-items .fia-date")).to_have_count(24)
    feed=[item]
    refresh()
    expect(page.locator("#calendar-items article")).to_have_count(1)
    page.set_viewport_size({"width":1440,"height":900})
    page.emulate_media(color_scheme="light")
    page.locator(".fia-extra summary").click()
    page.screenshot(path="/tmp/f1-mixed-schedule.png")
    feed=[race(i,"fixture_"+str(i),"Fixture "+str(i),"2027-07-"+str(i).zfill(2)) for i in range(1,25)]
    refresh()
    expect(page.locator("#calendar-items article")).to_have_count(24)
    expect(page.locator(".fia-extra")).to_have_count(0)
    for lang,label in (("en","Season schedule"),("uk","Розклад сезону"),("ru","Расписание сезона")):
        page.locator("#tab-about").click()
        page.locator("#language-select").select_option(lang)
        page.locator("#tab-calendar").click()
        expect(page.locator("#panel-calendar .schedule-source")).to_contain_text(label)
    page.screenshot(path="/tmp/f1-complete-schedule.png")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth") and not errors,errors
    page.close()
    print("PASS schedule sources, identity, Kyiv times, export, outage and recovery")

def event_contract(browser,base):
    # Use an isolated context with all external requests intercepted.
    p=browser.new_page(viewport={"width":320,"height":760},color_scheme="dark")
    p.set_default_timeout(7500)
    errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
    p.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
    item=race(9,"algarve","Fixture West","2027-06-20")
    old={"payload":races([item]),"time":1}
    first=dict(item,round="11",Circuit={"circuitId":"portimao","circuitName":"Fixture circuit"},date="2027-06-27")
    other=race(9,"portimao","Fixture East","2027-06-20")
    feed=[first,other]
    writes=[]
    def route(r):
        u=r.request.url
        if 'telegram-web-app.js' in u:
            return r.fulfill(body="window.Telegram={WebApp:{platform:'android',initData:'fixture-only',ready(){},expand(){},onEvent(){}}}",content_type="application/javascript")
        if 'api.jolpi.ca/' in u:
            return r.fulfill(json=races(feed if "/2027.json" in u else []),headers={"Access-Control-Allow-Origin":"*"})
        if '/api/reminders' in u:
            headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}
            if r.request.method=="OPTIONS":return r.fulfill(status=204,headers=headers)
            req=r.request.post_data_json
            if req['action']=='save':writes.append(req['data'])
            current=writes[-1] if writes else dict(lang="ru",lead=30,mode="all",results=False,people=[],favoriteOnly=True,races=["2027:9"])
            return r.fulfill(json={"reminders":current,"user":{"id":"222","name":"Test","canWrite":True}},headers=headers)
        return r.abort()
    p.route(re.compile(r"^https://"),route)
    p.add_init_script("""if(!localStorage.seeded){localStorage.seeded='1';localStorage.racecontrol_v2_favorites='["2027:9"]';
      localStorage.setItem('racecontrol_v2_api_https://api.jolpi.ca/ergast/f1/2027.json?limit=100',JSON.stringify(%s))}"""%json.dumps(old))
    p.goto(base)
    def show_feed():
        p.locator("#tab-paddock").click()
        p.locator('[data-paddock-mode="feed"]').click()
        expect(p.locator(".event-card")).to_have_count(1)
    def reload_schedule():
        p.locator("#tab-calendar").click()
        p.locator("#btnRefresh").click()
        expect(p.locator("#btnRefresh")).to_be_enabled()
    expect(p.locator("#panel-next .schedule-source")).to_be_visible()
    p.locator("#tab-calendar").click()
    expect(p.locator("#calendar-items article")).to_have_count(2)
    p.locator('[data-cal-filter="favorites"]').click()
    expect(p.locator("#calendar-items article")).to_have_count(1)
    expect(p.locator("#calendar-items article")).to_contain_text("Fixture West")
    show_feed()
    expect(p.locator(".event-card")).to_contain_text("R9 → R11")
    p.locator(".event-card").evaluate("card=>card.scrollIntoView({block:'center',behavior:'instant'})")
    p.screenshot(path="/tmp/f1-events-mobile.png")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert p.evaluate("JSON.parse(localStorage.racecontrol_v2_favorites)")==["2027:9"]
    p.locator("[data-event-settings]").click()
    p.locator('[data-account="rem-get"]').click()
    expect(p.locator(".event-summary")).to_contain_text("R11")
    expect(p.locator(".rem-review.needs-review")).to_contain_text("R9")
    for lang,width,title in [("en",1440,"Device favourites"),("uk",430,"Обране на пристрої"),("ru",320,"Избранное на устройстве")]:
        p.set_viewport_size({"width":width,"height":760})
        p.locator("#language-select").select_option(lang)
        p.locator("#theme-select").select_option("light" if lang=="en" else "dark")
        expect(p.locator(".rem-review")).to_contain_text(title)
        p.locator(".rem-review").evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        p.locator(".rem-review").screenshot(path=f"/tmp/rem-{lang}.png")
    p.locator('[data-account="rem-get"]').click()
    p.wait_for_function("!document.querySelector('[data-account=rem-save]').disabled")
    assert not writes
    p.locator('[data-account="rem-save"]').click()
    p.wait_for_function("!document.querySelector('[data-account=rem-save]').disabled")
    expect(p.locator(".rem-review.needs-review")).to_have_count(0)
    assert len(writes)==1 and writes[0]["races"]==["2027:11"] and "eventRefs" not in writes[0]
    feed=[other]
    reload_schedule();show_feed()
    expect(p.locator(".event-status")).to_have_text("Нет в расписании")
    expect(p.locator("[data-feed-open]")).to_have_count(0)
    p.locator("[data-event-settings]").click()
    p.locator('[data-account="rem-save"]').click()
    expect(p.locator(".account-error")).to_be_visible()
    assert len(writes)==1
    feed=[other,dict(first,cancelled=True)]
    reload_schedule();show_feed()
    expect(p.locator(".event-status")).to_have_text("Отмена подтверждена")
    feed=[first,other]
    reload_schedule();show_feed()
    p.locator("[data-event-update]").click()
    assert p.evaluate("JSON.parse(localStorage.racecontrol_v2_favorites)")==["2027:11"]
    assert p.evaluate("JSON.parse(localStorage.racecontrol_v2_event_rollback_v1).keys")==["2027:9"]
    p.reload()
    expect(p.locator("#panel-next .schedule-source")).to_be_visible()
    show_feed()
    expect(p.locator(".event-card")).to_contain_text("Fixture West")
    p.set_viewport_size({"width":1280,"height":840})
    for lang,label in (("uk","У розкладі"),("en","On the schedule")):
        p.locator("#tab-about").click()
        p.locator("#language-select").select_option(lang)
        p.locator("#theme-select").select_option("light")
        show_feed()
        expect(p.locator(".event-status")).to_have_text(label)
    p.screenshot(path="/tmp/f1-events-desktop.png")
    assert not errors and len(writes)==1,errors
    # An old key without a cached identity must never attach on the next launch.
    p.evaluate("""localStorage.removeItem('racecontrol_v2_event_bindings_v1');
       localStorage.removeItem('racecontrol_v2_api_https://api.jolpi.ca/ergast/f1/2027.json?limit=100')""")
    for attempt in range(2):
        p.reload()
        expect(p.locator("#panel-next .schedule-source")).to_be_visible()
        show_feed()
        expect(p.locator(".event-status")).to_have_text("Confirm the race")
    p.locator("[data-bind-favorite]").click()
    expect(p.locator(".event-status")).to_have_text("On the schedule")
    assert not errors and len(writes)==1
    p.close()
    print("PASS: isolated favourite migration, repeat venue, renumber, missing, cancellation, explicit reminder review and rollback copy")

def launch_contract(browser,base):
    # No worker here: measure document demand separately from install-time precaching.
    ctx=browser.new_context(service_workers="block",viewport={"width":320,"height":740})
    p=ctx.new_page()
    p.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
    p.set_default_timeout(7500)
    errors=[];requests=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.route(re.compile(r"^https://"),lambda r:r.abort())
    p.route("https://api.jolpi.ca/**",lambda r:r.fulfill(json=races([]),headers={"Access-Control-Allow-Origin":"*"}))
    def dataset(route):
        file=route.request.url.split("/")[-1].split("?")[0]
        requests.append(file)
        if file=="paddock-data.js" and requests.count(file)==1:
            # The integrity check must prevent the wrong release from executing.
            return route.fulfill(body="window.RC_PADDOCK={bad:true}",content_type="application/javascript")
        route.continue_()
    p.route(re.compile(r"/(archive-tracks|paddock-data|analytics-data|intelligence-data)\.js"),dataset)
    p.goto(base)
    expect(p.locator(".fia-spotlight")).to_be_visible()
    p.locator("[data-open-calendar]").click()
    expect(p.locator("#calendar-items .fia-date")).to_have_count(24)
    assert requests==[],requests
    p.locator("#tab-paddock").click()
    expect(p.locator("[data-paddock-retry]")).to_be_visible()
    assert p.evaluate("!window.RC_PADDOCK")
    p.locator("[data-paddock-retry]").click()
    expect(p.locator(".person-card").first).to_be_visible()
    p.locator("#tab-about").click()
    p.locator("#language-select").select_option("uk")
    p.locator("#theme-select").select_option("light")
    p.locator("#tab-paddock").click()
    expect(p.locator(".person-card").first).to_be_visible()
    assert requests==["paddock-data.js"]*2,requests
    p.locator("#tab-calendar").click()
    p.locator('[data-fia-history="portimao"]').click()
    expect(p.locator(".atlas-profile")).to_be_visible()
    assert sorted(requests[2:])==["analytics-data.js","archive-tracks.js"],requests
    p.locator("[data-atlas-back]").click()
    p.locator('[data-paddock-mode="studio"]').click()
    expect(p.locator("#intel-slot")).to_be_visible()
    assert requests[4:]==["intelligence-data.js"],requests
    assert not errors,errors
    ctx.close()
    print("PASS: deferred archive, integrity rejection, retry, reuse, direct circuit and analytics")

def chrome_installability(pw,base):
    # Full Chromium is installed by the existing CI workflow alongside headless shell.
    # Check the actual manifest and browser verdict independently of synthetic events.
    with pw.chromium.launch_persistent_context(user_data_dir="",channel="chromium",args=["--no-sandbox"]) as chrome:
        page=chrome.new_page()
        page.context.route(re.compile(r"^https://"),lambda route:route.abort())
        page.add_init_script("""window.prompts=0;addEventListener('beforeinstallprompt',()=>prompts++);
            const local=window.fetch.bind(window);
            window.fetch=(url,...args)=>new URL(url.url||url,location.href).origin===location.origin?local(url,...args):Promise.reject(new Error("offline fixture"))""")
        c=page.context.new_cdp_session(page)
        c.send("Page.enable")
        page.goto(base)
        page.wait_for_function("!!navigator.serviceWorker.controller",timeout=15000)
        manifest=c.send("Page.getAppManifest")
        assert not manifest["errors"] and manifest["url"]==base+"manifest.webmanifest",manifest
        errors=c.send("Page.getInstallabilityErrors")["installabilityErrors"]
        assert not errors,errors
        page.locator("#tab-about").click()
        page.wait_for_timeout(1800)
        offered=page.evaluate("window.prompts")
        if offered:
            expect(page.locator("#install-rc")).to_be_visible()
        print("PASS: full Chromium installability, native prompt events:",offered)


def pwa_contract(browser,base):
    """Local install lifecycle fixtures. Never open an OS prompt or contact a bot."""
    ios="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"
    for mode,width in [("browser",320),("ios",390),("telegram",430),("standalone",1440),("sdk-missing",360)]:
        opts={"user_agent":ios} if mode in ("ios","telegram","sdk-missing") else {}
        p=browser.new_page(viewport={"width":width,"height":800},**opts)
        p.set_default_timeout(12000)
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.add_init_script("""const local=window.fetch.bind(window);
          window.fetch=(url,...args)=>new URL(url.url||url,location.href).origin===location.origin?local(url,...args):Promise.reject(new Error('offline fixture'));
          window.calls=0;
          window.offer=()=>{
            const offer=new Event('beforeinstallprompt',{cancelable:true});
            offer.prompt=()=>{calls++};
            offer.userChoice=Promise.resolve({outcome:'dismissed'});
            return dispatchEvent(offer);
          };""")
        if mode=="standalone":
            p.add_init_script("""const media=window.matchMedia.bind(window);
                window.matchMedia=q=>q.includes('display-mode: standalone')?{matches:true}:media(q)""")
        # Match the exact SDK request even when a browser normalizes glob patterns.
        def external(route):
            if route.request.url.startswith(base):
                return route.continue_()
            if mode=="telegram" and route.request.url=="https://telegram.org/js/telegram-web-app.js":
                return route.fulfill(content_type="application/javascript",body="""
                    window.Telegram={WebApp:{platform:'ios',colorScheme:'dark',ready(){},expand(){},onEvent(){}}};
                """)
            return route.abort()
        p.context.route(re.compile(r"^https://"),external)
        p.goto(base+("#tgWebAppPlatform=ios" if mode in ("telegram","sdk-missing") else ""))
        print("Install fixture",mode,p.evaluate("[window.Telegram?.WebApp?.platform,location.hash,matchMedia('(display-mode: standalone)').matches]"))
        l=p.locator
        l("#tab-about").click()
        if mode=="browser":
            p.wait_for_function("!!navigator.serviceWorker.controller")
            manifest=p.evaluate("async()=> (await fetch(document.querySelector('link[rel=manifest]').href)).json()")
            assert manifest["scope"]==manifest["start_url"]==manifest["id"]=="./"
            assert manifest["display"]=="standalone" and manifest["name"]=="Race Control"
            assert {"192x192","512x512"}=={i["sizes"] for i in manifest["icons"]}
            assert p.evaluate("offer()") is False
            l("#language-select").select_option("uk")
            expect(l("#install-rc")).to_have_text("Установити Race Control")
            p.screenshot(path="/tmp/f1-web-install.png")
            l("#install-rc").press("Enter")
            expect(l("#web-install")).to_be_hidden()
            assert p.evaluate("calls")==1
            p.evaluate("offer();dispatchEvent(new Event('appinstalled'))")
            expect(l("#web-install")).to_be_hidden()
            p.context.set_offline(True)
            p.reload(wait_until="domcontentloaded")
            expect(l("#tab-next")).to_be_visible()
            assert p.evaluate("""async()=>{const m=await(await fetch('manifest.webmanifest')).json();
              for(const i of [...m.icons,{src:document.querySelector('link[rel=apple-touch-icon]').href,sizes:'180x180'}]){
                const b=await createImageBitmap(await(await fetch(i.src)).blob());
                if(b.width+'x'+b.height!==i.sizes)return false;
              }return true;}""")
        elif mode=="ios":
            l("#language-select").select_option("en")
            l("#theme-select").select_option("light")
            l("#web-install summary").click()
            expect(l("#web-install p")).to_contain_text("Share")
            p.screenshot(path="/tmp/f1-web-ios.png")
        else:
            assert p.evaluate("offer()") is True,mode
            expect(l("#web-install")).to_be_hidden()
            expect(l("#language-select")).to_be_visible()
            expect(l("#haptic-select")).to_be_visible(visible=mode=="telegram")
            assert p.evaluate("!!window.Telegram?.WebApp")== (mode=="telegram"),mode
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors,errors
        p.context.close()
    print("PASS: web manifest, cached icons, install event, iOS, standalone, embedded and missing SDK")

def continuity_contract(browser):
    """Two local shell revisions, one corrupt rollout, then a good update."""
    import base64, hashlib, subprocess, sys
    subprocess.run([sys.executable,"tools/seal_shell.py","--check"],check=True)
    phase="old"
    worker=(ROOT/"sw.js").read_text()
    current=(ROOT/"offline.js").read_bytes()
    version=re.search(rb'racecontrol-shell-[0-9.]+',current).group()
    initial=current.replace(version,b"racecontrol-shell-0.1")
    def digest(data):
        return base64.b64encode(hashlib.sha256(data).digest()).decode()
    class UpdateHandler(SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
        def do_GET(self):
            path=urlparse(self.path).path
            if path=="/sw.js":
                source=worker
                if phase=="old":
                    source=source.replace(version.decode(),"racecontrol-shell-0.1").replace(digest(current),digest(initial))
                if phase=="broken":source+="\n// incomplete rollout"
                data=source.encode()
            elif path=="/offline.js" and phase!="current":
                data=initial if phase=="old" else b"throw Error('corrupt shell')"
            else:return super().do_GET()
            self.send_response(200)
            self.send_header("Content-Type","application/javascript")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            self.wfile.write(data)
    server=ThreadingHTTPServer(("127.0.0.1",0),UpdateHandler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    p=browser.new_page(viewport={"width":320,"height":800},color_scheme="dark")
    p.set_default_timeout(15000)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.context.route(re.compile("^https://"),lambda route:route.abort())
    p.add_init_script("""const local=window.fetch.bind(window);
        window.fetch=(url,...args)=>new URL(url.url||url,location.href).origin===location.origin?local(url,...args):Promise.reject(Error('fixture'));
        window.activations=0;navigator.serviceWorker.addEventListener('controllerchange',()=>activations++);""")
    try:
        p.goto(f"http://127.0.0.1:{server.server_port}/")
        p.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")
        l=p.locator
        l("#tab-about").click()
        l("#language-select").select_option("uk")
        l("#tab-calendar").click()
        l("#calendar-year").select_option("1950")
        l("#calendar-search").fill("Mon")
        l('[data-cal-filter="past"]').click()
        p.evaluate("window.kept=true")
        def update():
            return p.evaluate("""async()=>{
              const reg=await navigator.serviceWorker.ready;
              const result=new Promise(resolve=>reg.addEventListener('updatefound',()=>{
                const next=reg.installing;
                next.addEventListener('statechange',()=>{
                  if(['redundant','activated'].includes(next.state))resolve(next.state);
                });
              },{once:true}));
              await reg.update();
              return result;
            }""")
        phase="broken"
        assert update()=="redundant"
        expect(l("#apply-shell")).to_be_hidden()
        assert p.evaluate("window.kept")
        phase="current"
        assert update()=="activated"
        expect(l("#apply-shell")).to_be_visible()
        assert p.evaluate("window.kept")
        p.context.set_offline(True)
        expect(l("#network-state")).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
        p.screenshot(path="/tmp/f1-61-update.png")
        for attempt in range(2):
            expect(l("#calendar-year")).to_have_value("1950")
            expect(l("#calendar-search")).to_have_value("Mon")
            expect(l('[data-cal-filter="past"]')).to_have_attribute("aria-pressed","true")
            if attempt==0:
                with p.expect_navigation(wait_until="domcontentloaded"):
                    l("#apply-shell").click()
        expect(l("#apply-shell")).to_be_hidden()
        expect(l(".nav-btn")).to_have_count(4)
        p.context.set_offline(False)
        expect(l("#network-state")).to_be_hidden()
        expect(l("#calendar-search")).to_have_value("Mon")
        assert not errors,errors
        print("PASS: rejected partial shell, live tab, explicit offline activation, calendar restoration and reconnect")
    finally:
        p.context.close()
        server.shutdown()
        server.server_close()

def main():
    os.chdir(ROOT)
    server=ThreadingHTTPServer(("127.0.0.1",0),SimpleHTTPRequestHandler);threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}/"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,args=["--no-sandbox"])
        if os.environ.get("GITHUB_ACTIONS")=="true":
            chrome_installability(pw,base)
        pwa_contract(browser,base)
        continuity_contract(browser)
        launch_contract(browser,base)
        event_contract(browser,base)
        finder_contract(browser,base)
        dashboard_contract(browser,base)
        schedule_contract(browser,base)
        context=browser.new_context(viewport={"width":360,"height":800},is_mobile=True,has_touch=True,device_scale_factor=2,color_scheme="dark")
        page=context.new_page();page.clock.set_fixed_time(NOW);errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.add_init_script("Object.defineProperty(navigator, 'hardwareConcurrency', {get:()=>2})")
        page.route("https://api.jolpi.ca/**",route_api);page.route("https://en.wikipedia.org/**",wiki)
        page.route("https://telegram.org/js/telegram-web-app.js",lambda route:route.fulfill(body=""))
        health_url="https://race-control-bot.alexonetapmachine.workers.dev/health"
        page.route(health_url,lambda route:route.fulfill(json={"service":"Race Control bot","version":"3.2","status":"ready","scheduler":"running"},headers={"Access-Control-Allow-Origin":"*"}))
        page.goto(base)
        expect(page.get_by_role("heading",name="Miami test Grand Prix")).to_be_visible()
        expect(page.get_by_text("Практика 1",exact=True)).to_be_hidden()
        expect(page.locator("#panel-next [data-bot-reminders]")).to_have_attribute("href","https://t.me/Formula_one_app_bot?start=reminders")
        expect(page.locator("#cd-days")).not_to_have_text("—")
        expect(page.locator("#cd-caption")).to_contain_text("Практика 1")
        assert page.evaluate("getComputedStyle(document.querySelector('.rc-skip-link')).clipPath === 'inset(50%)'")
        page.screenshot(path="/tmp/f1-mobile-home-viewport.png",animations="disabled")
        page.get_by_role("button",name="В избранное",exact=True).click()
        expect(page.get_by_role("button",name="В избранном",exact=True)).to_have_attribute("aria-pressed","true")
        page.locator("#panel-next .home-weekend summary").click()
        expect(page.get_by_text("Практика 1",exact=True)).to_be_visible()
        with page.expect_download() as dl:
            page.locator("#panel-next [data-export-weekend]").click()
        content=Path(dl.value.path()).read_text()
        assert "BEGIN:VCALENDAR" in content and "TRIGGER:-PT30M" in content
        page.screenshot(path="/tmp/f1-home.png",full_page=True)
        page.get_by_role("button",name="Открыть Гран-при").click()
        expect(page.locator("#panel-detail")).to_be_visible()
        expect(page.locator(".circuit-3d-canvas")).to_be_visible()
        expect(page.locator(".circuit-3d-canvas")).to_have_attribute("width",re.compile(r"^[1-9]\d+$"))
        stage=page.locator("#panel-detail .circuit-3d-canvas")
        expect(page.locator('#panel-detail [data-mode="plan"]')).to_be_visible()
        page.locator("[data-track3d-orbit]").click()
        page.wait_for_timeout(420)
        moving=stage.evaluate("c=>[c.width,c.clientWidth]")
        page.locator("[data-track3d-pause]").click()
        # Constrained orbit trades backing pixels for speed, then recovers
        # full detail at rest without moving the layout.
        still=stage.evaluate("c=>[c.width,c.clientWidth]")
        assert still[0]>moving[0] and still[1]==moving[1],(moving,still)
        expect(page.locator("[data-track3d-pause]")).to_have_attribute("aria-pressed","true")
        page.locator("[data-track3d-orbit]").click()
        expect(page.locator("[data-track3d-orbit]")).to_have_attribute("aria-pressed","false")
        # Resume with a fixed camera. Count cached road draws only on this canvas.
        stage=page.locator("#panel-detail .circuit-3d-canvas")
        stage.evaluate("""c=>{
            const ctx=c.getContext('2d'),draw=ctx.drawImage.bind(ctx);
            c.copies=0;
            ctx.drawImage=(...args)=>{c.copies++;return draw(...args)};
        }""")
        page.locator("[data-track3d-pause]").click()
        page.wait_for_function("document.querySelector('#panel-detail canvas.circuit-3d-canvas').copies>=2")
        page.locator("[data-track3d-pause]").click()
        stage.scroll_into_view_if_needed()
        box=stage.bounding_box()
        page.mouse.move(box["x"]+box["width"]/2,box["y"]+box["height"]/2)
        before_drag=stage.evaluate("c=>c.toDataURL()")
        page.mouse.down()
        page.mouse.move(box["x"]+box["width"]*.7,box["y"]+box["height"]*.4,steps=4)
        page.mouse.up()
        assert stage.evaluate("c=>c.toDataURL()")!=before_drag
        page.locator('[data-track3d-zoom="in"]').click()
        original_height=page.locator("#panel-detail .circuit-3d-stage").bounding_box()["height"]
        page.locator("#panel-detail [data-track3d-expand]").click()
        expect(page.locator(".track-dialog[open] .circuit-3d-canvas")).to_be_visible()
        assert page.locator(".track-dialog .circuit-3d-stage").bounding_box()["height"]>original_height
        page.screenshot(path="/tmp/f1-fullscreen.png")
        page.keyboard.press("Escape")
        expect(page.locator(".track-dialog")).to_have_count(0)
        expect(page.locator("#panel-detail .circuit-3d-canvas")).to_be_visible()

        page.locator("[data-jump-track]").press("Enter")
        expect(page.locator("#detail-wiki-slot")).to_be_focused()
        page.screenshot(path="/tmp/f1-detail.png",full_page=True)
        page.locator("#panel-detail .watch-fold summary").click()
        field=page.get_by_role("textbox",name="Моя ссылка на трансляцию")
        field.fill("javascript:alert(1)")
        page.get_by_role("button",name="Сохранить",exact=True).click()
        expect(page.locator("#panel-detail .watch-error")).to_contain_text("http")
        field.fill("https://example.org/watch")
        page.locator("#panel-detail [name=scope]").select_option("season")
        page.get_by_role("button",name="Сохранить",exact=True).click()
        expect(page.locator("#panel-detail .watch-link")).to_have_attribute("href","https://example.org/watch")
        page.get_by_role("button",name="Назад",exact=True).click()
        expect(page.locator("#panel-next")).to_be_visible()
        # Correct return from details opened through main screen, and access via calendar.
        page.get_by_role("tab",name="Календарь").click()
        expect(page.locator("#calendar-items article")).to_have_count(2)
        page.get_by_role("button",name="Избранное",exact=True).click()
        expect(page.locator("#calendar-items article")).to_have_count(1)
        expect(page.locator("#calendar-items article")).to_contain_text("Miami")
        page.get_by_role("button",name="Предстоящие").click()
        expect(page.locator("#calendar-items article")).to_have_count(1)
        page.get_by_role("button",name="Все",exact=True).click()
        search=page.get_by_role("searchbox",name="Поиск Гран-при")
        search.fill("Monaco")
        expect(page.locator("#calendar-items article")).to_have_count(1)
        page.locator("#calendar-items article").click()
        expect(page.locator("#panel-detail .watch-link")).to_have_attribute("href","https://example.org/watch")
        tabs=page.locator(".gp-pages [role=tab]")
        expect(tabs).to_have_count(3)
        tabs.first.press("ArrowLeft")
        expect(tabs.last).to_be_focused()
        tabs.last.press("Home")
        expect(tabs.first).to_be_focused()
        tabs.first.press("ArrowRight")
        expect(tabs.nth(1)).to_be_focused()
        expect(tabs.nth(1)).to_have_attribute("aria-selected","true")
        expect(page.locator(".gp-pages [tabindex='0']")).to_have_count(1)
        page.keyboard.press("Tab")
        expect(page.locator("#gp-results")).to_be_focused()
        expect(page.locator("#detail-results-slot .result-row")).to_have_count(22)
        # Race analysis is opt-in and joins timing records split across pages.
        page.locator("[data-race-analysis-jump]").click()
        expect(page.locator("[data-gp-page=analysis]")).to_be_focused()
        expect(page.locator("#gp-analysis")).to_be_visible()
        expect(page.locator("#gp-results")).to_be_hidden()
        expect(page.locator("#race-replay-slot .replay-table-row")).to_have_count(22)
        page.locator('[data-replay-action="load"]').click()
        expect(page.locator("[data-replay-lap-label]")).to_have_text("1 / 3",timeout=15000)
        expect(page.locator(".replay-order-row")).to_have_count(2)
        page.locator('[data-replay-action="next"]').click()
        expect(page.locator("[data-replay-lap-label]")).to_have_text("2 / 3")
        expect(page.locator(".replay-order-row").first).to_contain_text("Test Driver 2")
        expect(page.locator(".replay-order-row").first.locator(".replay-lap-change")).to_have_text("+1")
        expect(page.locator(".replay-order-row").nth(1).locator(".replay-lap-change")).to_have_text("−1")
        expect(page.locator(".replay-order-row").nth(1)).to_contain_text("PIT")
        page.locator('[data-replay-tab="pace"]').click()
        expect(page.locator(".replay-metrics")).to_contain_text("1:28.000")
        expect(page.locator(".replay-chart")).to_be_visible()
        page.locator('[data-replay-metric="delta"]').click()
        expect(page.locator(".replay-chart")).to_be_visible()
        page.locator("[data-replay-exclude]").check()
        expect(page.locator(".replay-metrics")).to_contain_text("1:31.000")
        page.locator('[data-replay-tab="pits"]').click()
        expect(page.locator(".replay-pit-values")).to_contain_text("24.500 s")
        expect(page.locator(".replay-pit-summary")).to_contain_text("24.500 s")
        expect(page.locator(".stop-plot rect")).to_have_count(1)
        expect(page.locator(".stop-peak")).to_contain_text("Круг 2")
        page.locator("#race-replay-slot .plot-data summary").press("Enter")
        expect(page.locator("#race-replay-slot .plot-data tbody th")).to_have_text("2")
        expect(page.locator(".replay-pit-track .pit-interval").first).to_be_visible()
        page.locator("[data-replay-pit-sort]").select_option("best")
        page.locator("[data-replay-pit-driver]").select_option("test_driver_1")
        expect(page.locator(".replay-pit-row")).to_have_count(1)
        page.screenshot(path="/tmp/f1-strategy-mobile.png",full_page=True)
        page.locator('[data-replay-tab="replay"]').click()
        page.locator('[data-replay-speed]').select_option("200")
        play=page.locator('[data-replay-action="play"]')
        play.scroll_into_view_if_needed()
        play.click()
        expect(page.locator("[data-replay-lap-label]")).to_have_text("3 / 3",timeout=5000)
        page.screenshot(path="/tmp/f1-replay.png",full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("Object.keys(localStorage).some(k=>k.startsWith('racecontrol_replay_v1_'))")
        page.locator("[data-gp-page=results]").click()
        page.get_by_role("button",name="Квалификация",exact=True).click()
        expect(page.locator("#session-results-slot")).to_contain_text("1:20.111")
        page.get_by_role("button",name="Спринт",exact=True).click()
        expect(page.locator("#session-results-slot .standing-row")).to_have_count(22)
        page.once("dialog", lambda dialog:dialog.accept())
        page.locator("[data-gp-page=overview]").click()
        page.locator("#panel-detail .watch-fold summary").click()
        page.get_by_role("button",name="Удалить",exact=True).click()
        expect(page.locator("#panel-detail .watch-link")).to_have_count(0)
        page.go_back();expect(page.locator("#panel-calendar")).to_be_visible()
        page.locator("#calendar-year").select_option("1985")
        expect(page.locator("#calendar-items article")).to_have_count(16)
        page.get_by_role("button",name="Подробнее о Brazilian Grand Prix").click()
        expect(page.locator("[data-track3d-id]")).to_have_attribute("data-track3d-id","jacarepagua-1")
        expect(page.locator("#detail-wiki-specs-slot")).to_contain_text("5.031")
        page.locator("[data-gp-page=results]").click()
        page.locator(".archive-fold summary").first.click()
        expect(page.locator("#archive-session")).to_be_visible()
        page.locator("#archive-session").select_option("grid")
        expect(page.locator("#archive-session-rows .archive-result").first).to_be_visible()
        page.locator("[data-gp-page=analysis]").click()
        expect(page.locator("#race-replay-slot .replay-table-row").first).to_be_visible()
        page.locator('[data-replay-tab="replay"]').click()
        expect(page.locator("#race-replay-slot")).to_contain_text("с 1996 года")
        expect(page.locator('[data-replay-action="load"]')).to_have_count(0)
        page.screenshot(path="/tmp/f1-historic.png",full_page=True)
        page.get_by_role("button",name="Назад",exact=True).click()
        expect(page.locator("#panel-calendar")).to_be_visible()
        page.screenshot(path="/tmp/f1-calendar.png",full_page=True)
        page.get_by_role("tab",name="Зачёты").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(22)
        page.get_by_role("button",name="Команды · 11").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(11)
        page.screenshot(path="/tmp/f1-standings.png",full_page=True)
        page.get_by_role("tab",name="Паддок").click()
        expect(page.locator(".person-card").first).to_be_visible()
        query=page.locator("#paddock-search")
        query.fill("Ferrari Hamilton")
        expect(page.locator("#paddock-list .person-card")).to_have_count(1)
        query.press("Enter")
        expect(page.locator("#paddock-list .person-card")).to_be_focused()
        query.fill("no-such-person-xyz")
        page.locator("[data-clear-catalog]").click()
        expect(query).to_be_focused()
        query.fill("Ferrari")
        expect(page.locator("#paddock-list")).to_contain_text("Leclerc")
        query.press("Escape")
        expect(query).to_have_value("")
        page.screenshot(path="/tmp/catalog-mobile.png")
        page.locator('[data-paddock-mode="teams"]').click()
        query.fill("Hamilton")
        expect(page.locator("#paddock-list")).to_contain_text("Ferrari")
        page.locator('[data-paddock-mode="drivers"]').click()
        page.locator("#paddock-year").select_option("1985")
        expect(page.locator("#paddock-list")).to_contain_text("Alain Prost")
        page.locator("#paddock-search").fill("Alain Prost")
        expect(page.locator(".person-card")).to_have_count(1)
        page.locator(".person-card").click()
        expect(page.get_by_role("heading",name="Alain Prost")).to_be_visible()
        page.locator("[data-follow]").click()
        expect(page.locator("[data-follow]")).to_have_attribute("aria-pressed","true")
        expect(page.locator(".profile-badge")).to_contain_text("1985")
        expect(page.locator(".win-share strong")).to_have_text("5 / 16 · 31.3%")
        expect(page.locator(".podium-share strong")).to_have_text("11 / 16 · 68.8%")
        for lang,label in (("en","Starts"),("uk","Стартів"),("ru","Стартов")):
            page.locator("#tab-about").click()
            page.locator("#language-select").select_option(lang)
            page.locator("#tab-paddock").click()
            expect(page.locator(".win-share")).to_contain_text(label)
        for width in (320,430,800,1280,1440):
            page.set_viewport_size({"width":width,"height":800})
            for theme in ("light","dark"):
                page.emulate_media(color_scheme=theme)
                expect(page.locator("html")).to_have_attribute("data-theme",theme)
                assert page.locator(".profile-hero").evaluate("""card => [card,...card.querySelectorAll('.profile-copy,.profile-actions,button')].every(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1)""")
        page.set_viewport_size({"width":360,"height":800})
        # 3.4: career history and exact round navigation.
        page.locator(".history-fold summary").click()
        expect(page.get_by_role("heading",name="История карьеры")).to_be_visible()
        page.locator(".rounds-fold summary").click()
        expect(page.get_by_role("heading",name="Результаты по этапам")).to_be_visible()
        expect(page.locator(".season-round .round-heading").first).to_contain_text("1985")
        page.screenshot(path="/tmp/f1-career.png",full_page=True)
        page.locator(".history-row[data-profile-year='1993']").click()
        expect(page.locator("#paddock-year")).to_have_value("1993")
        expect(page.locator(".history-row.current")).to_contain_text("1993")
        page.locator(".rounds-fold summary").click()
        page.locator(".round-heading").first.click()
        expect(page.locator("#panel-detail")).to_be_visible()
        page.get_by_role("button",name="Назад",exact=True).click()
        expect(page.get_by_role("heading",name="Alain Prost")).to_be_visible()
        page.get_by_role("button",name="Болиды",exact=True).click()
        page.locator("#paddock-year").select_option("1985")
        page.locator("#paddock-search").fill("MP4/2B")
        expect(page.locator(".car-card")).to_have_count(1)
        page.locator(".car-card").click()
        expect(page.get_by_role("heading",name="McLaren MP4/2B")).to_be_visible()
        expect(page.get_by_role("heading",name="История шасси")).to_be_visible()
        expect(page.locator("#profile-image")).to_be_hidden()  # No free photo in the fixture.
        expect(page.locator("#panel-paddock")).to_contain_text("Показатели конструктора за сезон, не конкретного шасси.")
        expect(page.locator(".win-share strong")).to_have_text("6 / 16 · 37.5%")
        page.screenshot(path="/tmp/f1-car.png",full_page=True)
        page.locator("#panel-paddock [data-profile-kind='teams'][data-profile='mclaren']").click()
        expect(page.get_by_role("heading",name="McLaren")).to_be_visible()
        expect(page.locator(".car-list")).to_contain_text("McLaren MP4/2B")
        expect(page.locator(".win-share strong")).to_have_text("6 / 16 · 37.5%")
        page.get_by_role("button",name="Пилоты",exact=True).click()
        page.locator("#paddock-all").check()
        expect(page.locator(".person-card")).to_have_count(40)
        page.locator("[data-paddock-more]").click()
        expect(page.locator(".person-card")).to_have_count(80)
        first_new=page.locator(".person-card").nth(40)
        expect(first_new).to_be_focused()
        previous_year=page.locator("#paddock-year").input_value()
        first_new.press("Enter")
        page.locator("[data-paddock-back]").click()
        expect(first_new).to_be_focused()
        expect(first_new).to_be_in_viewport()
        expect(page.locator("#paddock-year")).to_have_value(previous_year)
        page.locator("#paddock-search").fill("Lewis Hamilton")
        expect(page.locator(".person-card")).to_have_count(1)
        page.locator(".person-card").click()
        expect(page.get_by_role("heading",name="Lewis Hamilton")).to_be_visible()
        expect(page.locator("#paddock-year")).to_have_value("2026")
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width":360,"height":800})
        page.locator("#paddock-year").select_option("1985")
        page.get_by_role("button",name="Сравнение",exact=True).click()
        expect(page.locator(".points-chart")).to_be_visible()
        page.locator("#compare-0").select_option("alain-prost")
        assert page.locator("#compare-0").input_value()!=page.locator("#compare-1").input_value()
        page.locator("#analytics-chart").select_option("standing")
        expect(page.locator(".points-chart")).to_have_attribute("aria-label","Позиция в зачёте")
        expect(page.locator(".duel-row")).to_have_count(3)
        page.screenshot(path="/tmp/f1-compare.png",full_page=True)
        page.locator('[data-analysis-mode="teams"]').click()
        page.locator("#compare-0").select_option("mclaren")
        page.locator("#compare-1").select_option("ferrari")
        expect(page.get_by_role("heading",name="Сравнение конструкторов")).to_be_visible()
        expect(page.locator(".duel-row")).to_have_count(3)
        page.locator('[data-analysis-mode="mates"]').click()
        page.locator("#analysis-team").select_option("mclaren")
        page.locator("#analysis-pair").select_option("alain-prost|niki-lauda")
        page.locator("#analytics-chart").select_option("qualifying")
        expect(page.locator(".analytics-profile-pair")).to_contain_text("Niki Lauda")
        expect(page.locator(".points-chart")).to_have_attribute("aria-label","Квалификация")
        expect(page.get_by_role("heading",name="Итоги сезона")).to_have_count(0)
        page.screenshot(path="/tmp/f1-teammates.png",full_page=True)
        page.locator('[data-analysis-mode="records"]').click()
        page.locator("#record-metric").select_option("titles")
        expect(page.locator("#record-list .analytics-rank").first).to_contain_text("7")
        assert page.locator("#record-list .analytics-rank-pos").nth(0).inner_text()==page.locator("#record-list .analytics-rank-pos").nth(1).inner_text()=="1"
        page.screenshot(path="/tmp/f1-records.png",full_page=True)
        page.locator("#record-scope").select_option("season")
        page.locator("#record-metric").select_option("wins")
        expect(page.locator("#record-list .analytics-rank").first).to_contain_text("Alain Prost")
        page.locator("#paddock-year").select_option("1988")
        page.locator("#record-metric").select_option("points")
        expect(page.locator("#record-list .analytics-rank").first).to_contain_text("Ayrton Senna")
        expect(page.locator("#record-list .analytics-rank").nth(1)).to_contain_text("87")
        page.locator("#paddock-year").select_option("1985")
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width":360,"height":800})
        # 3.8 analytics studio: independent historical selections, official standings and paired timing.
        page.get_by_role("button",name="Аналитика",exact=True).click()
        page.locator('[data-intel-control="yearA"]').select_option("2024")
        page.locator('[data-intel-control="roundA"]').select_option("1")
        page.locator('[data-intel-control="yearB"]').select_option("2025")
        page.locator('[data-intel-control="roundB"]').select_option("4")
        expect(page.locator("#intel-result")).to_contain_text("Max Verstappen")
        expect(page.locator("#intel-result")).to_contain_text("57")
        expect(page.locator("#intel-result")).to_contain_text("Общие пилоты")
        page.screenshot(path="/tmp/f1-intel-races.png",full_page=True)
        page.locator('[data-intel-mode="champ"]').click()
        page.locator('[data-intel-control="champYear"]').select_option("1988")
        expect(page.locator(".intel-leader")).to_contain_text("Ayrton Senna")
        expect(page.locator(".intel-simple-table")).to_contain_text("87")
        page.locator("#intel-result .plot-data summary").press("Enter")
        expect(page.locator("#intel-result .plot-data tbody tr")).to_have_count(16)
        expect(page.locator("#intel-result .plot-data tr[aria-current] td").first).to_have_text("90")
        page.locator('[data-intel-control="champMetric"]').focus()
        page.locator('[data-intel-control="champMetric"]').select_option("gap")
        expect(page.locator('[data-intel-control="champMetric"]')).to_be_focused()
        expect(page.locator(".intel-chart")).to_have_attribute("aria-label","Отставание по очкам")
        page.locator('[data-intel-control="champRound"]').select_option("1")
        expect(page.locator(".intel-leader")).to_contain_text("Alain Prost")
        page.screenshot(path="/tmp/f1-intel-champ.png",full_page=True)
        page.locator('[data-intel-control="champKind"]').select_option("teams")
        expect(page.locator(".intel-leader")).to_contain_text("McLaren")
        expect(page.locator("#intel-result .plot-data tbody tr")).to_have_count(16)
        page.locator('[data-intel-control="champYear"]').select_option("1950")
        page.locator('[data-intel-control="champKind"]').select_option("teams")
        expect(page.locator("#intel-result")).to_contain_text("До 1958 года")
        page.locator('[data-intel-mode="mates"]').click()
        page.locator('[data-intel-control="matesYear"]').select_option("2024")
        expect(page.locator('[data-intel-control="matesTeam"]')).to_be_visible()
        page.locator('[data-intel-control="matesTeam"]').select_option("red-bull")
        expect(page.locator("#intel-result")).to_contain_text(re.compile("Sergio P[eé]rez"))
        expect(page.locator("#intel-result")).to_contain_text("Разница темпа")
        page.locator('[data-intel-mode="career"]').click()
        expect(page.locator(".intel-chart")).to_be_visible()
        page.locator('[data-intel-control="careerMetric"]').select_option("rank")
        page.locator('[data-intel-control="careerYear"]').select_option("2008")
        expect(page.locator(".intel-stats")).to_contain_text("P1")
        page.locator('[data-intel-mode="track"]').click()
        expect(page.locator("#intel-slot")).to_contain_text("Ferrari")
        expect(page.locator("#intel-slot")).to_contain_text("Monza")
        expect(page.locator(".intel-simple-table .intel-line").nth(1)).to_be_visible()
        page.screenshot(path="/tmp/f1-intel-track.png",full_page=True)
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width":360,"height":800})
        page.get_by_role("button",name="Мои",exact=True).click()
        expect(page.locator(".feed-card").first).to_be_visible()
        expect(page.locator("#panel-paddock")).to_contain_text("Избранные Гран-при")
        page.locator('[data-feed-filter="races"]').click()
        expect(page.locator("#panel-paddock")).to_contain_text("Избранные Гран-при")
        expect(page.locator(".feed-card")).to_have_count(0)
        page.locator('[data-feed-filter="all"]').click()
        # Circuit atlas is independent of the selected Paddock season.
        page.get_by_role("button",name="Трассы",exact=True).click()
        expect(page.locator(".atlas-circuit")).to_have_count(18)
        page.locator("[data-atlas-more]").click()
        expect(page.locator(".atlas-circuit")).to_have_count(36)
        expect(page.locator(".atlas-circuit").nth(18)).to_be_focused()
        page.locator("#atlas-year").select_option("2020")
        page.locator("#atlas-query").fill("Бахрейн")
        expect(page.locator(".atlas-circuit")).to_have_count(1)
        page.locator('[data-atlas-circuit="bahrain"]').click()
        expect(page.locator("#panel-paddock [data-track3d-id]")).to_have_attribute("data-track3d-id","bahrain-3")
        expect(page.locator("#panel-paddock .circuit-3d-canvas")).to_be_visible()
        expect(page.locator(".atlas-path summary")).to_be_visible()
        expect(page.locator(".paddock-tabs")).to_be_hidden()
        page.locator("[data-atlas-back]").click()
        expect(page.locator('[data-atlas-circuit="bahrain"]')).to_be_focused()
        page.keyboard.press("Enter")
        page.locator("#panel-paddock [data-track3d-expand]").click()
        expect(page.locator(".track-dialog[open] .circuit-3d-canvas")).to_be_visible()
        page.locator(".track-dialog [data-track3d-expand]").click()
        expect(page.locator("#panel-paddock .circuit-3d-canvas")).to_be_visible()

        page.locator("#atlas-layout").select_option("bahrain-1")
        page.locator("#atlas-event").select_option("2020:15")
        page.locator("#atlas-compare").select_option("bahrain-3")
        expect(page.locator(".atlas-comparison")).to_contain_text("5.412")
        expect(page.locator(".atlas-comparison")).to_contain_text("3.543")
        expect(page.locator(".atlas-deltas")).to_contain_text("-1.869")
        expect(page.get_by_role("heading",name="Статистика на трассе")).to_be_visible()
        expect(page.locator(".circuit-fastest")).to_be_visible()
        page.locator("#circuit-stat-scope").select_option("all")
        expect(page.locator(".circuit-fastest")).to_have_count(0)
        page.locator("#circuit-stat-kind").select_option("teams")
        page.locator("#circuit-stat-metric").select_option("podiums")
        expect(page.locator("#circuit-record-list .analytics-rank").first).to_be_visible()
        page.locator("#circuit-stat-scope").select_option("layout")
        expect(page.locator(".circuit-fastest")).to_be_visible()
        expect(page.locator("#panel-paddock [data-track3d-id]")).to_have_attribute("data-track3d-id","bahrain-1")
        page.screenshot(path="/tmp/f1-atlas.png",full_page=True)
        page.locator("#panel-paddock .hero-action[data-archive-open-round]").click()
        expect(page.locator("#panel-detail [data-track3d-id]")).to_have_attribute("data-track3d-id","bahrain-1")
        page.get_by_role("button",name="Назад",exact=True).click()
        expect(page.locator("#panel-paddock .circuit-3d-canvas")).to_be_visible()
        expect(page.locator("#atlas-event")).to_have_value("2020:15")
        page.locator("#panel-paddock .hero-action[data-archive-open-round]").click()
        page.locator("[data-open-atlas]").click()
        expect(page.locator("#atlas-event")).to_have_value("2020:15")
        expect(page.locator("#panel-paddock [data-track3d-id]")).to_have_attribute("data-track3d-id","bahrain-1")
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width":360,"height":800})

        page.get_by_role("button",name="Настройки",exact=True).click()
        page.locator("#pref-account > summary").click()
        expect(page.locator("#panel-about [data-bot-reminders]")).to_be_visible()
        expect(page.locator("[data-bot-health-label]")).to_have_text("Telegram-бот подключён")
        expect(page.locator("[data-bot-health-detail]")).to_have_text("Планировщик работает")
        page.unroute(health_url)
        page.route(health_url,lambda route:route.abort())
        page.locator("[data-bot-health-refresh]").click()
        expect(page.locator("[data-bot-health-label]")).to_have_text("Не удалось проверить сервер")
        page.unroute(health_url)
        page.route(health_url,lambda route:route.fulfill(json={"service":"Race Control bot","status":"ready","scheduler":"waiting"},headers={"Access-Control-Allow-Origin":"*"}))
        page.locator("[data-bot-health-refresh]").click()
        expect(page.locator("[data-bot-health-detail]")).to_have_text("Ожидается первый запуск планировщика")
        page.locator("#language-select").select_option("en")
        expect(page.locator("#panel-about [data-bot-reminders]")).to_have_text(re.compile("Telegram reminders"))
        expect(page.locator("[data-bot-health-label]")).to_have_text("Telegram bot connected")
        expect(page.get_by_role("tab",name="Paddock")).to_be_visible()
        page.locator("#language-select").select_option("uk")
        expect(page.get_by_role("tab",name="Заліки")).to_be_visible()
        page.locator("#language-select").select_option("ru")
        expect(page.get_by_role("tab",name="Зачёты")).to_be_visible()
        page.locator("#spoiler-select").select_option("on")
        page.get_by_role("tab",name="Зачёты").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(0)
        page.get_by_role("button",name="Показать результаты").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(11)
        page.get_by_role("tab",name="Паддок").click()
        if page.locator(".atlas-path summary").is_visible():
            page.locator(".atlas-path summary").click()
        page.get_by_role("button",name="Пилоты",exact=True).click()
        page.locator("#paddock-year").select_option("1985")
        page.locator("#panel-paddock [data-reveal]").click()
        page.locator("#paddock-search").fill("Alain Prost")
        page.locator(".person-card").click()
        page.locator(".history-fold summary").click()
        expect(page.locator(".history-row[data-profile-year='1993']")).to_contain_text("Статистика скрыта")
        expect(page.get_by_role("heading",name="Карьера",exact=True)).to_have_count(0)
        page.locator(".history-row[data-profile-year='1993']").click()
        expect(page.locator("#panel-paddock [data-reveal]")).to_be_visible()
        page.locator("#paddock-year").select_option("1985")
        page.get_by_role("button",name="Сравнение",exact=True).click()
        page.locator('[data-analysis-mode="records"]').click()
        page.locator("#record-scope").select_option("all")
        expect(page.locator('[data-reveal="analytics:all"]')).to_be_visible()
        expect(page.locator("#record-list")).to_have_count(0)
        page.locator("#record-scope").select_option("season")
        expect(page.locator("#record-list .analytics-rank").first).to_be_visible()
        page.get_by_role("button",name="Трассы",exact=True).click()
        page.locator('#atlas-query').fill("Бахрейн")
        page.locator('[data-atlas-circuit="bahrain"]').click()
        expect(page.locator('[data-reveal="analytics:circuit:bahrain"]')).to_be_visible()
        expect(page.locator("#circuit-record-list")).to_have_count(0)
        page.locator(".atlas-path summary").click()
        page.get_by_role("button",name="Аналитика",exact=True).click()
        page.locator('[data-intel-mode="champ"]').click()
        expect(page.locator('[data-reveal^="intel:champ:"]')).to_be_visible()
        expect(page.locator(".intel-chart")).to_have_count(0)
        page.get_by_role("button",name="Настройки",exact=True).click()
        page.locator("#theme-select").select_option("light")
        expect(page.locator("html")).to_have_attribute("data-theme","light")
        page.get_by_role("tab",name="Календарь").click()
        past_card=page.locator("#calendar-items .race-card.is-past").first
        expect(past_card).to_be_visible()
        expect(past_card).to_have_css("background-color","rgb(245, 247, 250)")
        page.screenshot(path="/tmp/f1-light.png",full_page=True,animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Persist preferences and exercise cached fallback on failed network.
        page.unroute("https://api.jolpi.ca/**")
        page.route("https://api.jolpi.ca/**",lambda route:route.abort())
        page.reload();expect(page.locator("html")).to_have_attribute("data-theme","light")
        expect(page.get_by_role("heading",name="Miami test Grand Prix")).to_be_visible()
        page.get_by_role("button",name="Обновить данные").click()
        expect(page.locator("#panel-next > .data-note")).to_contain_text("сохранённые данные")
        expect(page.locator("#panel-next .result-slot .data-note")).to_contain_text("сохранённые данные")
        assert not errors, errors
        print("PASS: mobile navigation, search, filters, seasons, full standings/results, 3D controls, watch links, settings, offline fallback")
        # Narrow viewport (no horizontal overflow).
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # An unavailable SDK and empty timing feed must still leave a usable date list.
        fallback=browser.new_page(viewport={"width":320,"height":720})
        contract_errors=[]
        fallback.on("pageerror",lambda e:contract_errors.append(str(e)))
        fallback.clock.set_fixed_time(datetime(2027,1,1,tzinfo=timezone.utc))
        fallback.route("https://telegram.org/**",lambda r:r.abort())
        fallback.route("https://api.jolpi.ca/**",lambda r:r.fulfill(json={"MRData":{"RaceTable":{"Races":[]}}},headers={"Access-Control-Allow-Origin":"*"}))
        fallback.goto(base)
        expect(fallback.locator("#panel-next .fia-date")).to_contain_text("Бахрейн")
        expect(fallback.locator("#panel-next [data-export-weekend]")).to_have_count(0)
        expect(fallback.locator(".fia-map svg")).to_have_count(1)
        expect(fallback.locator(".fia-spotlight time")).to_have_count(3)
        expect(fallback.locator(".fia-spotlight time").first).to_have_attribute("datetime","2027-03-14")
        expect(fallback.locator(".fia-spotlight #cd-days")).to_have_count(0)
        for lang,width,title in [("en",1440,"Up next"),("uk",430,"Далі в календарі"),("ru",320,"Далее в календаре")]:
            fallback.set_viewport_size({"width":width,"height":780})
            fallback.locator("#tab-about").click()
            fallback.locator("#language-select").select_option(lang)
            fallback.locator("#theme-select").select_option("light" if lang=="en" else "dark")
            fallback.locator("#tab-next").click()
            expect(fallback.locator(".fia-spotlight h3")).to_have_text(title)
            assert fallback.evaluate("document.documentElement.scrollWidth<=innerWidth")
            fallback.screenshot(path=f"/tmp/spot-{lang}.png")
        fallback.locator("[data-open-calendar]").focus()
        fallback.keyboard.press("Enter")
        expect(fallback.locator("#calendar-year option").first).to_have_attribute("value","2027")
        expect(fallback.locator('#calendar-year option[value="2028"]')).to_have_count(0)
        dates=fallback.locator("#calendar-items time")
        expect(dates).to_have_count(24)
        expect(fallback.locator('#calendar-items .calendar-month').first).to_have_text("март")
        fallback.locator('[data-calendar-jump]').press("Enter")
        expect(fallback.locator('#calendar-items [data-nearest]')).to_be_focused()
        fallback.locator('#calendar-search').fill('xyz000')
        expect(dates).to_have_count(0)
        expect(fallback.locator('#calendar-items .calendar-month')).to_have_count(0)
        fallback.locator('[data-calendar-reset]').press("Space")
        expect(fallback.locator('#calendar-search')).to_be_focused()
        expect(dates).to_have_count(24)
        values=dates.evaluate_all("els=>els.map(el=>el.dateTime)")
        assert values==sorted(set(values)) and values[8]=="2027-06-20" and values[16]=="2027-10-03"
        expect(fallback.locator("#panel-calendar .fia-source")).to_contain_text("Календарь FIA")
        for lang,label in (("en","FIA calendar"),("uk","Календар FIA"),("ru","Календарь FIA")):
            fallback.locator("#tab-about").click()
            fallback.locator("#language-select").select_option(lang)
            fallback.locator("#tab-calendar").click()
            expect(fallback.locator("#panel-calendar .fia-source")).to_contain_text(label)
            expect(dates).to_have_count(24)
        fallback.locator("#calendar-search").fill("portimao")
        expect(fallback.locator("#calendar-items .fia-date")).to_have_count(1)
        fallback.locator("#calendar-search").fill("Стамбул")
        expect(fallback.locator("#calendar-items")).to_contain_text("Istanbul Park")
        assert fallback.evaluate("document.documentElement.scrollWidth<=innerWidth")
        fallback.locator("#calendar-items [data-fia-history]").click()
        expect(fallback.locator("#panel-paddock [data-track3d-id]")).to_have_attribute("data-track3d-id","istanbul-1")
        fallback.locator("#tab-calendar").click()
        fallback.locator("#calendar-search").fill("Portugal")
        fallback.locator("#calendar-items [data-fia-history]").click()
        expect(fallback.locator("#panel-paddock [data-track3d-id]")).to_have_attribute("data-track3d-id","portimao-1")
        expect(fallback.locator("#atlas-layout")).to_be_hidden()
        fallback.locator("#tab-about").click()
        fallback.locator("#language-select").select_option("uk")
        fallback.locator("#tab-calendar").click()
        fallback.locator("#calendar-year").select_option("2026")
        fallback.locator("#calendar-search").fill("")
        origin=fallback.locator("#calendar-items article").nth(16)
        origin.evaluate("el=>{el.scrollIntoView({block:'center'});el.focus()}")
        saved_y=fallback.evaluate("scrollY")
        origin.press("Enter")
        expect(fallback.locator("#panel-detail .hero-title")).to_be_visible()
        expect(fallback.locator("[data-detail-back]")).to_be_focused()
        fallback.keyboard.press("Enter")
        expect(origin).to_be_focused()
        fallback.wait_for_function("y=>Math.abs(scrollY-y)<5",arg=saved_y)
        fallback.locator("#calendar-items article").first.click()
        expect(fallback.locator("#headerSub")).to_contain_text("2026")
        expect(fallback.locator(".gp-heading .track-preview svg")).to_have_count(1)
        expect(fallback.locator(".weekend .session-day")).to_have_count(3)
        expect(fallback.locator(".weekend time[datetime]")).to_have_count(5)
        expect(fallback.locator(".weekend .session-time").first).to_have_text("03:30")
        assert fallback.locator(".weekend .session-time").evaluate_all("""els=>els.every(el=>{
          const range=document.createRange();range.selectNodeContents(el);
          return range.getClientRects().length===1 && el.scrollWidth<=el.clientWidth+1
        })""")
        assert fallback.locator("#tab-about").bounding_box()["width"]>=44
        fallback.locator(".weekend").scroll_into_view_if_needed()
        fallback.screenshot(path="/tmp/f1-weekend-uk.png")
        fallback.close()
        # Signed Telegram launch fixture, with fake profile/reminder API (no real credentials).
        signed=browser.new_context(viewport={"width":360,"height":800},is_mobile=True,has_touch=True)
        account_page=signed.new_page();account_errors=[];account_page.on("pageerror",lambda e:account_errors.append(str(e)))
        account_page.clock.set_fixed_time(NOW)
        account_page.route("https://api.jolpi.ca/**",route_api)
        account_page.route("https://en.wikipedia.org/**",wiki)
        account_page.route("https://telegram.org/js/telegram-web-app.js",lambda r:r.fulfill(body="""
          window.handlers={};
          window.Telegram={WebApp:{
            initData:'signed-test-fixture',platform:'android',colorScheme:'dark',
            safeAreaInset:{top:24,bottom:10},contentSafeAreaInset:{top:44},
            ready(){},expand(){},onEvent(name,fn){handlers[name]=fn},
            BackButton:{onClick(fn){handlers.back=fn},show(){window.backShown=true},hide(){window.backShown=false}}
          }};
          Object.defineProperties(navigator,{
            canShare:{value:({files})=>files[0].type==="text/calendar"},
            share:{value:async({files})=>{window.sharedCalendar=await files[0].text()}}
          });
        """,content_type="application/javascript"))

        account_page.route(health_url,lambda r:r.fulfill(json={"service":"Race Control bot","version":"3.6","status":"ready","scheduler":"running"},headers={"Access-Control-Allow-Origin":"*"}))
        cloud={"revision":0,"data":None}; notification={"value":None}; traffic=[]
        def account_route(r):
            headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}
            if r.request.method=="OPTIONS":r.fulfill(status=204,headers=headers);return
            body=r.request.post_data_json;assert body["initData"]=="signed-test-fixture";traffic.append(body["action"])
            user={"id":"555","name":"Test Profile","canWrite":True}
            if r.request.url.endswith("/profile"):
                if body["action"]=="save":
                    assert body["revision"]==cloud["revision"]
                    cloud.update(revision=cloud["revision"]+1,data=body["data"])
                elif body["action"]=="delete":cloud.update(revision=cloud["revision"]+1,data=None)
                r.fulfill(json={"profile":cloud,"user":user},headers=headers)
            else:
                if body["action"]=="save":notification["value"]=body["data"]
                elif body["action"]=="disable":notification["value"]=None
                r.fulfill(json={"reminders":notification["value"],"user":user},headers=headers)
        account_page.route("https://race-control-bot.alexonetapmachine.workers.dev/api/**",account_route)
        account_page.goto(base)
        assert account_page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--tg-safe-top')")=="68px"
        account_page.evaluate("Telegram.WebApp.contentSafeAreaInset.top=0;handlers.contentSafeAreaChanged()")
        assert account_page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--tg-safe-top')")=="24px"
        account_page.locator("#tab-about").click()
        assert account_page.evaluate("window.backShown")
        account_page.evaluate("handlers.back()")
        expect(account_page.locator("#panel-next")).to_be_visible()
        expect(account_page.locator("#tab-about")).to_be_focused()
        account_page.locator("#panel-next .home-weekend summary").click()
        account_page.locator("#panel-next [data-export-weekend]").click()
        account_page.wait_for_function("window.sharedCalendar?.includes('BEGIN:VCALENDAR')")
        assert "signed-test-fixture" not in account_page.evaluate("window.sharedCalendar")
        account_page.get_by_role("button",name="Открыть Гран-при").click()
        account_page.locator("#finder-open").click()
        account_page.evaluate("handlers.back()")
        expect(account_page.locator("#finder")).not_to_be_visible()
        expect(account_page.locator("#panel-detail")).to_be_visible()
        account_page.locator("#panel-detail [data-track3d-expand]").click()
        assert account_page.evaluate("window.backShown")
        account_page.evaluate("handlers.back()")
        expect(account_page.locator(".track-dialog")).to_have_count(0)
        expect(account_page.locator("#panel-detail")).to_be_visible()
        account_page.evaluate("handlers.back()")
        expect(account_page.locator("#panel-next")).to_be_visible()
        assert not account_page.evaluate("window.backShown")
        account_page.locator("#tab-paddock").click()
        account_page.locator(".person-card").first.click()
        expect(account_page.locator(".profile-hero")).to_be_visible()
        assert account_page.evaluate("window.backShown")
        account_page.evaluate("handlers.back()")
        expect(account_page.locator("#paddock-list")).to_be_visible()
        assert not account_page.evaluate("window.backShown")
        assert not contract_errors,contract_errors
        account_page.get_by_role("button",name="Настройки",exact=True).click()
        account_page.locator("#pref-account > summary").click()
        expect(account_page.locator("#account-slot")).to_contain_text("Локальный режим")
        assert not traffic, traffic
        account_page.locator('[data-account="connect"]').click()
        expect(account_page.locator("#account-slot")).to_contain_text("Синхронизация включена")
        expect(account_page.locator("#account-slot")).to_contain_text("Test Profile")
        account_page.locator("#theme-select").select_option("light")
        account_page.wait_for_function("JSON.parse(localStorage.getItem('racecontrol_v2_sync_meta')).base.prefs.theme === 'light'")
        assert cloud["data"]["prefs"]["theme"]=="light"
        account_page.locator('[data-account="rem-get"]').click()
        expect(account_page.locator("#rc-rem-lead")).to_be_visible()
        account_page.locator("#rc-rem-lead").select_option("60")
        account_page.locator('[data-account="rem-save"]').click()
        expect(account_page.locator("#account-slot")).to_contain_text("Подписка активна")
        assert notification["value"]["lead"]==60
        account_page.screenshot(path="/tmp/f1-profile.png",full_page=True)
        assert account_page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        account_page.locator('[data-account="rem-review"]').click()
        expect(account_page.locator('[data-account="rem-cancel"]')).to_be_focused()
        account_page.locator('[data-account="rem-cancel"]').click()
        assert notification["value"]["lead"]==60
        account_page.locator('[data-account="rem-review"]').click()
        account_page.locator('[data-account="rem-disable"]').click()
        expect(account_page.locator("#account-slot")).to_contain_text("Подписка выключена")
        account_page.locator('[data-account="delete"]').click()
        expect(account_page.locator('[data-account="delete"]')).to_have_text("Подтвердить удаление")
        account_page.locator('[data-account="delete"]').click()
        expect(account_page.locator("#account-slot")).to_contain_text("Облачная копия удалена.")
        assert cloud["data"] is None and not account_errors, account_errors
        assert account_page.evaluate("localStorage.getItem('racecontrol_v2_sync_meta') === null")
        assert account_page.evaluate("JSON.parse(localStorage.getItem('racecontrol_v2_prefs')).theme === 'light'")
        print("PASS: signed Telegram profile opt-in, automatic sync, reminder settings, deletion and mobile layout")
        offline=browser.new_context(viewport={"width":360,"height":800},is_mobile=True,has_touch=True)
        offline_page=offline.new_page();offline_errors=[];offline_page.on("pageerror",lambda e:offline_errors.append(str(e)))
        offline_page.clock.set_fixed_time(NOW)
        offline_page.route("https://api.jolpi.ca/**",route_api)
        offline_page.route("https://en.wikipedia.org/**",wiki)
        offline_page.route("https://telegram.org/js/telegram-web-app.js",lambda r:r.fulfill(body=""))
        offline_page.route(health_url,lambda r:r.fulfill(json={"service":"Race Control bot","status":"ready","scheduler":"running"},headers={"Access-Control-Allow-Origin":"*"}))
        offline_page.goto(base)
        offline_page.get_by_role("button",name="Настройки",exact=True).click()
        expect(offline_page.locator("#offline-slot")).to_contain_text("Оболочка приложения сохранена",timeout=40000)
        offline_page.locator("#pref-storage > summary").click()
        offline_page.locator("#offline-year").select_option("1950")
        offline_page.locator('[data-offline-action="save"]').click()
        expect(offline_page.locator("#offline-slot")).to_contain_text("Сезон сохранён на устройстве.")
        assert offline_page.evaluate("RaceArchive.savedSeasons().then(x=>x.includes(1950))")
        offline_page.screenshot(path="/tmp/f1-offline.png",full_page=True)
        offline.set_offline(True)
        offline_page.reload(wait_until="domcontentloaded")
        expect(offline_page.get_by_role("tab",name="Паддок")).to_be_visible(timeout=20000)
        assert offline_page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--rc-shell').trim() === '1472px'")
        assert offline_page.evaluate("RaceArchive.season(1950).then(x=>Object.keys(x.rounds).length===7)")
        offline_page.locator("#tab-calendar").click()
        offline_page.locator("#calendar-year").select_option("1950")
        expect(offline_page.locator("#calendar-items article.is-past")).to_have_count(7)
        expect(offline_page.locator("#calendar-items .calendar-month").first).to_be_visible()
        expect(offline_page.locator("[data-calendar-jump]")).to_be_hidden()
        offline_page.get_by_role("tab",name="Паддок").click()
        expect(offline_page.locator("#paddock-year")).to_be_visible()
        offline_page.locator("#paddock-year").select_option("1950")
        expect(offline_page.locator(".person-card").first).to_be_visible()
        offline_page.locator('[data-paddock-mode="circuits"]').click()
        expect(offline_page.locator(".atlas-circuit").first).to_be_visible()
        offline_page.locator('[data-paddock-mode="studio"]').click()
        expect(offline_page.locator("#intel-slot")).to_be_visible()
        offline_page.locator('[data-intel-mode="champ"]').click()
        offline_page.locator('[data-intel-control="champYear"]').select_option("1950")
        expect(offline_page.locator('#intel-result .plot-data tbody tr')).to_have_count(7)
        offline.set_offline(False)
        offline_page.get_by_role("button",name="Настройки",exact=True).click()
        offline_page.locator("#pref-storage > summary").click()
        offline_page.locator("#offline-slot details summary").click()
        offline_page.locator('[data-offline-action="remove"][data-year="1950"]').click()
        expect(offline_page.locator("#offline-slot")).to_contain_text("Сезон удалён из офлайн-хранилища.")
        assert not offline_page.evaluate("RaceArchive.savedSeasons().then(x=>x.includes(1950))")
        assert not offline_errors,offline_errors
        print("PASS: 3.8 analytics, favorites, offline service worker shell and saved archive with network disabled")
        desktop=browser.new_context(viewport={"width":1440,"height":960},color_scheme="dark",device_scale_factor=1)
        desk=desktop.new_page();desktop_errors=[];desk.on("pageerror",lambda e:desktop_errors.append(str(e)));desk.clock.set_fixed_time(NOW)
        desk.route("https://api.jolpi.ca/**",route_api);desk.route("https://en.wikipedia.org/**",wiki)
        desk.route("https://telegram.org/js/telegram-web-app.js",lambda route:route.fulfill(body=""))
        desk.route(health_url,lambda route:route.fulfill(json={"service":"Race Control bot","status":"ready","scheduler":"running"},headers={"Access-Control-Allow-Origin":"*"}))
        desk.goto(base)
        expect(desk.get_by_role("heading",name="Miami test Grand Prix")).to_be_visible()
        expect(desk.locator("html")).to_have_attribute("data-theme","dark")
        assert desk.evaluate("getComputedStyle(document.querySelector('.nav')).position === 'sticky'")
        assert desk.locator(".content").bounding_box()["width"]>900
        assert desk.locator(".home-rail").bounding_box()["x"]>desk.locator(".home-main").bounding_box()["x"]
        assert desk.evaluate("document.documentElement.scrollWidth<=innerWidth")
        desk.screenshot(path="/tmp/f1-desktop-home.png",animations="disabled")
        desk.get_by_role("tab",name="Гонка").focus()
        desk.keyboard.press("ArrowRight")
        expect(desk.get_by_role("tab",name="Календарь")).to_be_focused()
        expect(desk.locator("#calendar-items .race-card").first).to_be_visible()
        assert desk.locator("#calendar-items .race-card").nth(1).bounding_box()["x"]>desk.locator("#calendar-items .race-card").first.bounding_box()["x"]
        desk.locator("#calendar-year").select_option("2024")
        expect(desk.locator("#calendar-items .race-card")).to_have_count(24)
        desk.screenshot(path="/tmp/f1-desktop-calendar.png",animations="disabled")
        desk.locator("#calendar-year").select_option(str(YEAR))
        expect(desk.locator("#calendar-items .race-card")).to_have_count(2)
        desk.locator("#calendar-items .race-card").first.click()
        expect(desk.locator("#panel-detail .circuit-3d-canvas")).to_be_visible()
        assert desk.locator(".detail-rail").bounding_box()["x"]>desk.locator(".detail-main").bounding_box()["x"]
        desk.screenshot(path="/tmp/f1-desktop-detail.png",animations="disabled")
        desk.get_by_role("tab",name="Паддок").click()
        expect(desk.locator(".person-card").first).to_be_visible()
        expect(desk.locator("[data-paddock-open]")).to_have_count(8)
        desk.locator("[data-more-season]").press("Enter")
        ninth=desk.locator("[data-paddock-open]").nth(8)
        expect(ninth).to_be_focused()
        ninth.press("Enter")
        desk.locator("[data-paddock-back]").click()
        expect(ninth).to_be_focused()
        desk.get_by_role("button",name="Трассы",exact=True).click()
        expect(desk.locator(".atlas-circuit").first).to_be_visible()
        assert desk.locator(".atlas-circuit").nth(1).bounding_box()["x"]>desk.locator(".atlas-circuit").first.bounding_box()["x"]
        desk.screenshot(path="/tmp/f1-desktop-atlas.png",animations="disabled")
        desk.get_by_role("button",name="Аналитика",exact=True).click()
        desk.locator('[data-intel-mode="champ"]').click()
        expect(desk.locator(".intel-chart")).to_be_visible()
        desk.screenshot(path="/tmp/f1-desktop-analytics.png",full_page=True,animations="disabled")
        desk.get_by_role("button",name="Настройки",exact=True).click()
        desk.emulate_media(color_scheme="light")
        expect(desk.locator("html")).to_have_attribute("data-theme","light")
        desk.screenshot(path="/tmp/f1-desktop-light.png",animations="disabled")
        for width in [1024,800,430,320]:
            desk.set_viewport_size({"width":width,"height":900})
            expect(desk.locator("#theme-select")).to_be_visible()
            assert desk.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
            assert desk.evaluate("getComputedStyle(document.querySelector('.nav')).position === 'fixed'"),width
            desk.get_by_role("tab",name="Календарь").click()
            expect(desk.locator("#calendar-items .race-card").first).to_be_visible()
            assert desk.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
            if width==800:
                desk.locator("#calendar-year").select_option("2024")
                expect(desk.locator("#calendar-items .race-card")).to_have_count(24)
                expect(desk.locator("#calendar-items .race-card.is-past").first).to_have_css("background-color","rgb(245, 247, 250)")
                desk.screenshot(path="/tmp/f1-tablet-calendar.png",animations="disabled")
            desk.get_by_role("button",name="Настройки",exact=True).click()
        assert not desktop_errors,desktop_errors
        print("PASS: desktop sidebar, expanded dashboard, two-column race detail, tablet and phone breakpoints, keyboard navigation and system theme")
        desktop.close()
        browser.close()
    server.shutdown()
if __name__=="__main__":main()
