"""Mobile regression tests. Requires Python playwright and Chromium.
Sporting data are deliberately mocked: do not publish these fixtures as real results.
Run from the project root: python tests/test_app.py
"""
import json, os, re, threading
from datetime import datetime, timezone, timedelta
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent.parent
YEAR=datetime.now(timezone.utc).year
DATE=(datetime.now(timezone.utc)+timedelta(days=10)).date().isoformat()
PAST=(datetime.now(timezone.utc)-timedelta(days=10)).date().isoformat()
def race(round, cid, name, date, year=YEAR):
    return dict(season=str(year),round=str(round),raceName=name,date=date,time="14:00:00Z",
                Circuit=dict(circuitId=cid,circuitName=name+" Circuit",url="https://en.wikipedia.org/wiki/Test",Location=dict(country="Test country",locality="Test city",lat="1",long="2")),
                FirstPractice=dict(date=date,time="08:00:00Z"),
                Qualifying=dict(date=date,time="11:00:00Z"))
future=race(2,"miami","Miami test Grand Prix",DATE); past=race(1,"monaco","Monaco test Grand Prix",PAST)
past["Sprint"]=dict(date=PAST,time="10:00:00Z")
past["Results"]=[dict(position=str(i+1),Driver=dict(givenName="Test",familyName=f"Driver {i+1}"),Constructor=dict(name="Team",constructorId="ferrari"),points=str(max(0,25-i)),laps="50",status="Finished") for i in range(22)]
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
    elif "/qualifying.json" in path:data=races([dict(past,season=str(year),QualifyingResults=[dict(position="1",Driver=dict(givenName="Test",familyName="Driver Q"),Constructor=dict(name="Team",constructorId="ferrari"),Q1="1:22.111",Q2="1:21.111",Q3="1:20.111")])],year)
    elif "/sprint.json" in path:data=races([dict(past,season=str(year),SprintResults=past["Results"])],year)
    elif "/results.json" in path:data=races([dict(past,season=str(year))],year)
    else:data=races([dict(past,season=str(year)),dict(future,season=str(year))],year)
    route.fulfill(json=data,headers={"Access-Control-Allow-Origin":"*"})
def wiki(route):
    route.fulfill(json={"query":{"pages":[{"title":"Test","revisions":[{"slots":{"main":{"content":"| length_km = 5.412\n| turns = 19"}}}]}]}},headers={"Access-Control-Allow-Origin":"*"})
def main():
    os.chdir(ROOT)
    server=ThreadingHTTPServer(("127.0.0.1",0),SimpleHTTPRequestHandler);threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}/"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,args=["--no-sandbox"])
        context=browser.new_context(viewport={"width":360,"height":800},is_mobile=True,has_touch=True,device_scale_factor=2)
        page=context.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.route("https://api.jolpi.ca/**",route_api);page.route("https://en.wikipedia.org/**",wiki)
        page.route("https://telegram.org/js/telegram-web-app.js",lambda route:route.fulfill(body=""))
        page.goto(base)
        expect(page.get_by_role("heading",name="Miami test Grand Prix")).to_be_visible()
        expect(page.get_by_text("Практика 1",exact=True)).to_be_visible()
        expect(page.locator("#cd-days")).not_to_have_text("—")
        expect(page.locator("#cd-caption")).to_contain_text("Практика 1")
        page.get_by_role("button",name="В избранное",exact=True).click()
        expect(page.get_by_role("button",name="В избранном",exact=True)).to_have_attribute("aria-pressed","true")
        with page.expect_download() as dl:
            page.locator("#panel-next [data-export-weekend]").click()
        content=Path(dl.value.path()).read_text()
        assert "BEGIN:VCALENDAR" in content and "TRIGGER:-PT30M" in content
        page.screenshot(path="/tmp/f1-home.png",full_page=True)
        page.get_by_role("button",name="Открыть Гран-при").click()
        expect(page.locator("#panel-detail")).to_be_visible()
        expect(page.locator(".circuit-3d-canvas")).to_be_visible()
        expect(page.locator(".circuit-3d-canvas")).to_have_attribute("width",re.compile(r"^[1-9]\d+$"))
        page.locator("[data-track3d-pause]").click()
        expect(page.locator("[data-track3d-pause]")).to_have_attribute("aria-pressed","true")
        page.locator('[data-track3d-zoom="in"]').click()
        page.screenshot(path="/tmp/f1-detail.png",full_page=True)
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
        expect(page.locator("#detail-results-slot .result-row")).to_have_count(22)
        page.get_by_role("button",name="Квалификация",exact=True).click()
        expect(page.locator("#session-results-slot")).to_contain_text("1:20.111")
        page.get_by_role("button",name="Спринт",exact=True).click()
        expect(page.locator("#session-results-slot .standing-row")).to_have_count(22)
        page.once("dialog", lambda dialog:dialog.accept())
        page.get_by_role("button",name="Удалить",exact=True).click()
        expect(page.locator("#panel-detail .watch-link")).to_have_count(0)
        page.go_back();expect(page.locator("#panel-calendar")).to_be_visible()
        page.locator("#calendar-year").select_option("1985")
        expect(page.locator("#calendar-items article")).to_have_count(16)
        page.get_by_role("button",name="Подробнее о Brazilian Grand Prix").click()
        expect(page.locator("[data-track3d-id]")).to_have_attribute("data-track3d-id","jacarepagua-1")
        expect(page.locator("#detail-wiki-specs-slot")).to_contain_text("5.031")
        expect(page.locator("#archive-session")).to_be_visible()
        page.locator("#archive-session").select_option("grid")
        expect(page.locator("#archive-session-rows .archive-result").first).to_be_visible()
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
        page.locator("#paddock-year").select_option("1985")
        expect(page.locator("#paddock-list")).to_contain_text("Alain Prost")
        page.locator("#paddock-search").fill("Alain Prost")
        expect(page.locator(".person-card")).to_have_count(1)
        page.locator(".person-card").click()
        expect(page.get_by_role("heading",name="Alain Prost")).to_be_visible()
        page.locator("[data-follow]").click()
        expect(page.locator("[data-follow]")).to_have_attribute("aria-pressed","true")
        page.get_by_role("button",name="Сравнение",exact=True).click()
        expect(page.locator(".points-chart")).to_be_visible()
        page.locator("#compare-0").select_option("alain-prost")
        assert page.locator("#compare-0").input_value()!=page.locator("#compare-1").input_value()
        page.screenshot(path="/tmp/f1-compare.png",full_page=True)
        page.get_by_role("button",name="Мои",exact=True).click()
        expect(page.locator(".feed-card").first).to_be_visible()
        page.get_by_role("tab",name="Настройки").click()
        page.locator("#language-select").select_option("en")
        expect(page.get_by_role("tab",name="Paddock")).to_be_visible()
        page.locator("#language-select").select_option("uk")
        expect(page.get_by_role("tab",name="Заліки")).to_be_visible()
        page.locator("#language-select").select_option("ru")
        expect(page.get_by_role("tab",name="Зачёты")).to_be_visible()
        page.get_by_role("tab",name="Настройки").click()
        page.locator("#spoiler-select").select_option("on")
        page.get_by_role("tab",name="Зачёты").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(0)
        page.get_by_role("button",name="Показать результаты").click()
        expect(page.locator("#panel-standings .standing-row")).to_have_count(11)
        page.get_by_role("tab",name="Настройки").click()
        page.locator("#theme-select").select_option("light")
        expect(page.locator("html")).to_have_attribute("data-theme","light")
        page.get_by_role("tab",name="Календарь").click()
        page.screenshot(path="/tmp/f1-light.png",full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Persist preferences and exercise cached fallback on failed network.
        page.unroute("https://api.jolpi.ca/**")
        page.route("https://api.jolpi.ca/**",lambda route:route.abort())
        page.reload();expect(page.locator("html")).to_have_attribute("data-theme","light")
        expect(page.get_by_role("heading",name="Miami test Grand Prix")).to_be_visible()
        page.get_by_role("button",name="Обновить данные").click()
        expect(page.locator("#panel-next .data-note")).to_contain_text("сохранённые данные")
        assert not errors, errors
        print("PASS: mobile navigation, search, filters, seasons, full standings/results, 3D controls, watch links, settings, offline fallback")
        # Narrow viewport (no horizontal overflow).
        page.set_viewport_size({"width":320,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        browser.close()
    server.shutdown()
if __name__=="__main__":main()
