#!/usr/bin/env python3
"""Build Race Control's compact archive from F1DB CSV v2026.23.0 and CC BY 4.0 SVG paths.
Usage: python tools/build_archive.py /path/to/extracted/f1db-csv
The source paths and circuit mapping are stored in tools/historical-circuits.json.
Do not substitute modern circuit geometry for a historical layout.
"""
import csv, json, math, re, sys, collections, gzip
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
SOURCE=ROOT/'tools/historical-circuits.json'
OUT=ROOT/'archive'
OUT.mkdir(exist_ok=True)
def dump(path, obj, js=None):
    raw=json.dumps(obj, ensure_ascii=False, separators=(',',':'))
    path.write_text(('window.'+js+'='+raw+';\n') if js else raw+'\n',encoding='utf-8')
def yrs(s):
    result=[]
    for a in s.split(','):
        b=list(map(int,a.split('-')));result.extend(range(b[0],b[-1]+1))
    return result
def poly(path):
    # Input source uses absolute M/L/C/Z only; reject unknown commands.
    ts=re.findall(r'[A-Za-z]|[-+]?(?:\d*\.\d+|\d+)',path)
    loops=[]; pts=[]; cur=(0.,0.); i=0
    def point():
        nonlocal i
        p=(float(ts[i]),float(ts[i+1]));i+=2;return p
    while i<len(ts):
        cmd=ts[i];i+=1
        if cmd=='M':
            if pts: raise ValueError('open path')
            cur=point();pts=[cur]
        elif cmd=='L':
            cur=point();pts.append(cur)
        elif cmd=='C':
            a,b,c=point(),point(),point()
            p=cur
            length=math.dist(p,a)+math.dist(a,b)+math.dist(b,c)
            n=max(4,min(100,math.ceil(length/1.5)))
            for k in range(1,n+1):
                t=k/n;u=1-t
                pts.append(tuple(u**3*p[j]+3*u*u*t*a[j]+3*u*t*t*b[j]+t**3*c[j] for j in (0,1)))
            cur=c
        elif cmd=='Z':
            if math.dist(pts[0],pts[-1])>.001:pts.append(pts[0])
            loops.append(pts);pts=[]
        else:raise ValueError(f'Unsupported SVG command: {cmd}')
    if pts:raise ValueError('unclosed SVG')
    return loops
def resample(p,n):
    a=[0.]
    for x,y in zip(p,p[1:]):a.append(a[-1]+math.dist(x,y))
    if a[-1]<=0:raise ValueError('degenerate')
    j=0;out=[]
    for i in range(n):
        d=a[-1]*i/n
        while j<len(a)-2 and a[j+1]<d:j+=1
        t=(d-a[j])/max(1e-9,a[j+1]-a[j])
        out.append(tuple(p[j][k]+t*(p[j+1][k]-p[j][k]) for k in (0,1)))
    return out
def length(p):return sum(math.dist(x,y) for x,y in zip(p,p[1:]))
def join_loops(loops):
    # The source represents crossover layouts as two closed contours.
    # For figure-eight/banked combined variants, join near their closest
    # crossing and orient the second loop to avoid a U-turn at the join.
    loops=sorted(loops,key=length,reverse=True)
    whole=resample(loops[0],max(128,math.ceil(length(loops[0])/3)))
    for sub in loops[1:]:
        if length(sub)<length(loops[0])*.045:continue # tiny disconnected tracing artifact
        other=resample(sub,max(80,math.ceil(length(sub)/3)))
        dist,i,j=min((math.dist(p,q),i,j) for i,p in enumerate(whole) for j,q in enumerate(other))
        if dist>12:raise ValueError(f'nonconnected source loops: {dist}')
        # Choose traversal that preserves approach/departure as well as possible.
        def unit(a,b):
            d=max(math.dist(a,b),1e-9);return ((b[0]-a[0])/d,(b[1]-a[1])/d)
        def dot(a,b):return a[0]*b[0]+a[1]*b[1]
        before=unit(whole[(i-1)%len(whole)],whole[i]);after=unit(whole[i],whole[(i+1)%len(whole)])
        fwd=dot(before,unit(other[j],other[(j+1)%len(other)]))+dot(unit(other[(j-1)%len(other)],other[j]),after)
        rev=dot(before,unit(other[j],other[(j-1)%len(other)]))+dot(unit(other[(j+1)%len(other)],other[j]),after)
        step=1 if fwd>=rev else -1
        whole=whole[:i+1]+[other[(j+step*k)%len(other)] for k in range(len(other)+1)]+whole[i:]
    return whole+[whole[0]]
src=json.loads(SOURCE.read_text())
layouts={}; by_year={}; aliases=src['aliases']
for circuit in src['circuits']:
    cid=circuit['id'];by_year[cid]={}
    for row in circuit['layouts']:
        lid=row['layoutId'];loops=poly(src['paths'][lid]);p=join_loops(loops)
        xs,ys=zip(*p);span=max(max(xs)-min(xs),max(ys)-min(ys))
        cx=(min(xs)+max(xs))/2;cy=(min(ys)+max(ys))/2
        n=min(400,max(120,round(length(p)/span*65)))
        points=[[round(.5+(x-cx)/span*.94,4),round(.5+(y-cy)/span*.94,4)] for x,y in resample(p,n)]
        points.append(points[0])
        layouts[lid]={'points':points,'closed':True,'source':'archive','layout':lid,'seasons':row['seasons'],'multi':len(loops)>1}
        for year in yrs(row['seasons']):
            by_year[cid].setdefault(str(year),[]).append(lid)
dump(ROOT/'archive-tracks.js',{'layouts':layouts,'seasons':by_year,'aliases':aliases},'F1_HISTORICAL')
if len(sys.argv)<2:print(f'{len(layouts)} historical layouts built');sys.exit(0)
DATA=Path(sys.argv[1])
def read(name):
    with (DATA/('f1db-'+name+'.csv')).open(encoding='utf-8',newline='') as f:return list(csv.DictReader(f))
def num(x):
    try:return int(x)
    except (ValueError,TypeError):
        try:return float(x)
        except (ValueError,TypeError):return None
def compact(row,keys):return [num(row[k]) if k in NUM else row[k] or None for k in keys]
NUM=set('positionNumber positionDisplayOrder laps points lap stop gridPositionNumber positionsGained gapLaps pitStops totalRaceStarts totalRaceWins totalPodiums totalPoints totalChampionshipWins totalPolePositions totalFastestLaps bestChampionshipPosition totalRaceEntries totalSprintRaceWins'.split())
countries={r['id']:r['name'] for r in read('countries')}
circuits={}
reverse={v:k for k,v in aliases.items() if k in src['ergast']}
for r in read('circuits'):
    cid=r['id']; erg=src['ergast'].get(reverse.get(cid),{})
    circuits[cid]={'id':reverse.get(cid,cid),'name':r['fullName'],'locality':r['placeName'],'country':countries.get(r['countryId'],r['countryId']),'lat':r['latitude'],'long':r['longitude'],'url':erg.get('url','')}
gps={r['id']:r['fullName'] for r in read('grands-prix')}
events={}; seasons=collections.defaultdict(lambda:{'rounds':{},'drivers':{},'teams':{},'lineups':{},'cars':{}})
sessions={'preQualifying':'PreQualifying','freePractice1':'FirstPractice','freePractice2':'SecondPractice','freePractice3':'ThirdPractice','freePractice4':'FourthPractice','qualifying1':'Qualifying1','qualifying2':'Qualifying2','qualifying':'Qualifying','sprintQualifying':'SprintQualifying','sprintRace':'Sprint','warmingUp':'WarmUp'}
for r in read('races'):
    y,rd=r['year'],r['round'];lid=r['circuitLayoutId'];cid=r['circuitId']
    assert lid in by_year[cid][y],(y,rd,cid,lid)
    e={'name':gps[r['grandPrixId']],'official':r['officialName'],'date':r['date'],'time':(r['time']+':00Z') if r['time'] else None,'circuit':cid,'layout':lid,'length':num(r['courseLength']),'turns':num(r['turns']),'laps':num(r['laps']),'distance':num(r['distance']),'scheduledLaps':num(r['scheduledLaps']),'scheduledDistance':num(r['scheduledDistance']),'direction':r['direction'],'type':r['circuitType'],'format':r['qualifyingFormat'],'sessions':{}}
    for prefix,key in sessions.items():
        if r[prefix+'Date']:e['sessions'][key]={'date':r[prefix+'Date'],'time':r[prefix+'Time']+':00Z' if r[prefix+'Time'] else None}
    events.setdefault(y,{})[rd]=e;seasons[y]['rounds'][rd]={}
# Preserve positions as text (including DNS, DNQ, DSQ) and source values.
base=['positionText','driverId','constructorId','driverNumber']
racekeys=base+['gridPositionText','laps','points','time','gap','gapLaps','reasonRetired','positionsGained','pitStops','sharedCar']
timed=base+['time','gap','laps']
schemas={
'race':('race-results',racekeys),'sprint':('sprint-race-results',racekeys),
'qualifying':('qualifying-results',base+['time','q1','q2','q3','gap','laps']),
'sprintQualifying':('sprint-qualifying-results',base+['time','q1','q2','q3','gap','laps']),
'q1':('qualifying-1-results',timed),'q2':('qualifying-2-results',timed),
'pre':('pre-qualifying-results',timed),'fp1':('free-practice-1-results',timed),
'fp2':('free-practice-2-results',timed),'fp3':('free-practice-3-results',timed),'fp4':('free-practice-4-results',timed),
'warmup':('warming-up-results',timed),
'grid':('starting-grid-positions',base+['time','gridPenalty']),
'sprintGrid':('sprint-starting-grid-positions',base+['time','gridPenalty']),
'fastest':('fastest-laps',base+['lap','time','gap']),
'pit':('pit-stops',base+['stop','lap','time']),
'ds':('driver-standings',['positionText','driverId','points']),
'cs':('constructor-standings',['positionText','constructorId','points'])
}
for label,(file,keys) in schemas.items():
    for r in read('races-'+file):
        entry=seasons[r['year']]['rounds'][r['round']]
        entry.setdefault(label,[]).append(compact(r,keys))
driverstats=['positionText','totalRaceStarts','totalRaceWins','totalPodiums','totalPoints','totalPolePositions','totalFastestLaps','totalSprintRaceWins']
teamstats=['positionText','totalRaceStarts','totalRaceWins','totalPodiums','totalPoints','totalPolePositions','totalFastestLaps','totalSprintRaceWins']
for r in read('seasons-drivers'):seasons[r['year']]['drivers'][r['driverId']]=compact(r,driverstats)
for r in read('seasons-constructors'):seasons[r['year']]['teams'][r['constructorId']]=compact(r,teamstats)
for r in read('seasons-entrants-drivers'):
    if r['testDriver']=='true':continue
    a=seasons[r['year']]['lineups'].setdefault(r['constructorId'],[])
    if r['driverId'] not in a:a.append(r['driverId'])
chassis={r['id']:r['fullName'] for r in read('chassis')}
for r in read('seasons-entrants-chassis'):
    a=seasons[r['year']]['cars'].setdefault(r['constructorId'],[])
    car=chassis.get(r['chassisId'],r['chassisId'])
    if car not in a:a.append(car)
for r in read('seasons-driver-standings'):
    seasons[r['year']].setdefault('ds',[]).append(compact(r,['positionText','driverId','points']))
for r in read('seasons-constructor-standings'):
    seasons[r['year']].setdefault('cs',[]).append(compact(r,['positionText','constructorId','points']))
for year,data in seasons.items():
    if year in events:
        raw=(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf-8')
        (OUT/(year+'.json.gz')).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
drivers={}
teams={}
career=['totalRaceStarts','totalRaceWins','totalPodiums','totalPolePositions','totalFastestLaps','totalChampionshipWins','totalPoints','totalRaceEntries']
for r in read('drivers'):
    drivers[r['id']]={'name':r['name'],'first':r['firstName'],'last':r['lastName'],'abbr':r['abbreviation'],'number':r['permanentNumber'],'birth':r['dateOfBirth'],'country':countries.get(r['nationalityCountryId'],r['nationalityCountryId']),'career':compact(r,career)}
for r in read('constructors'):
    teams[r['id']]={'name':r['name'],'full':r['fullName'],'country':countries.get(r['countryId'],r['countryId']),'career':compact(r,career)}
dump(ROOT/'archive-data.js',{'version':'2026.23.0','asOf':'2026-12-06','circuits':circuits,'events':events,'drivers':drivers,'teams':teams,'schemas':{k:v[1] for k,v in schemas.items()},'careerFields':career},'F1_ARCHIVE')
print(f'{sum(map(len,events.values()))} GPs, {len(circuits)} circuits, {len(layouts)} layouts, {len(drivers)} drivers, {len(teams)} teams, {len(events)} seasons')
