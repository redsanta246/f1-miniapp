#!/usr/bin/env python3
"""Build verified fallback circuit geometry from bundled MIT-licensed GeoJSON.
Source: https://github.com/bacinger/f1-circuits (fda4a2f).
Coordinates are transformed to local metres, then normalized for the renderer.
"""
import json, math
from pathlib import Path
from fetch_tracks import normalize_points, simplify_to_range, save_tracks

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'tools' / 'geojson'
MAPPING = {'monaco':'mc-1929','red_bull_ring':'at-1969','miami':'us-2022',
           'madring':'es-2026','bahrain':'bh-2002','jeddah':'sa-2021','imola':'it-1953'}

def main():
    tracks = json.loads((ROOT/'tracks.json').read_text())
    for cid, name in MAPPING.items():
        feature = json.loads((SOURCE/(name+'.geojson')).read_text())['features'][0]
        geom = feature['geometry']
        assert geom['type'] == 'LineString'
        coords = geom['coordinates']
        assert len(coords) > 40 and coords[0] == coords[-1], cid
        lat0 = sum(x[1] for x in coords)/len(coords)
        xs = [x[0] for x in coords]; ys = [x[1] for x in coords]
        # Relative coordinates avoid large-value cancellation.
        p = [((lon-xs[0])*111195*math.cos(math.radians(lat0)),(lat-ys[0])*111195) for lon,lat in coords]
        km = sum(math.dist(a,b) for a,b in zip(p,p[1:]))/1000
        ref = feature['properties']['length']/1000
        if abs(km/ref-1) > .03:
            raise ValueError(f'{cid}: length mismatch {km:.3f} vs {ref:.3f}')
        pts = normalize_points(simplify_to_range(p))
        tracks[cid] = dict(points=pts,count=len(pts),points_count=len(pts),length_km=round(km,3),
                           reference_km=ref,bbox=dict(min_lat=min(ys),max_lat=max(ys),min_lon=min(xs),max_lon=max(xs)),
                           closed=True,source='geojson',
                           source_url=f'https://github.com/bacinger/f1-circuits/blob/fda4a2f74728fa033c81ba8d3b628966a4a095d2/circuits/{name}.geojson')
        print(f'{cid:16} {km:.3f} km / source reference {ref:.3f} km; {len(pts)} points')
    save_tracks(ROOT/'tracks.json',tracks)

if __name__ == '__main__':
    main()
