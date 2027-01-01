"""Rebuild terrain from the project root with Python, rasterio and numpy.
Run with downloaded DTM and DSM paths (in that order) from these WCS requests:
https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=dtm_05m&SUBSET=x(97100,98350)&SUBSET=y(488700,489800)&FORMAT=image/tiff
https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=dsm_05m&SUBSET=x(97250,97350)&SUBSET=y(489080,489190)&FORMAT=image/tiff

AHN4, 0.5 m, CC0. Service metadata and flight date (April 2020):
https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&request=GetCapabilities
https://services.arcgis.com/nSZVuSZjHpEZZbRo/ArcGIS/rest/services/Inwinning_AHN/FeatureServer/9/453
DTM TIFF SHA256 bac37526514efed5132503d7c791985b93b803b979c3709e7713bc52815545ac
The rebuilt layout was driven in March 2020. Only zandvoort-5 is eligible.
https://www.formula1.com/en/latest/article/must-see-max-verstappen-testestsan-f1-car-on-zandvoorts-new-banking.7ACWF4MPKPgZRg5jtuWmNN
Independent range check (8.9 m): https://raceexperiences.com/wp-content/uploads/2024/08/Circuit-Guide-Zandvoort-2024.pdf
OSM-derived profile © OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright
This is a ground estimate along the simplified OSM line. No banking or surveyed asphalt.
"""
import json
import sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.warp import transform

track = json.loads(Path("tracks.json").read_text())["zandvoort"]
p = np.array(track["points"]) - .5
assert np.array_equal(p[0], p[-1]) and np.ptp(p[:, 0]) == 1
b = track["bbox"]
lat = (b["max_lat"] + b["min_lat"]) / 2
lon = (b["max_lon"] + b["min_lon"]) / 2
span = b["max_lon"] - b["min_lon"]
s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
u = np.arange(520) * s[-1] / 520
x, y = transform(4326, 28992, lon + np.interp(u, s, p[:, 0])*span,
                 lat - np.interp(u, s, p[:, 1])*span*np.cos(np.radians(lat)))
length = np.hypot(np.diff(np.r_[x, x[0]]), np.diff(np.r_[y, y[0]])).sum()
assert 4230 < length < 4270 and abs(length / s[-1] - 973.49) < .1

with rasterio.open(sys.argv[1]) as dtm:
    assert dtm.crs.to_epsg() == 28992 and dtm.res == (.5, .5)
    z = dtm.read(1)[rasterio.transform.rowcol(dtm.transform, x, y)].astype(float)
    assert np.flatnonzero(z == dtm.nodata).tolist() == [453]
with rasterio.open(sys.argv[2]) as dsm:
    assert dsm.crs.to_epsg() == 28992 and dsm.res == (.5, .5)
    surface = np.array(list(dsm.sample(zip(x[450:457], y[450:457]))))[:, 0]
    # Reject overhead structures and discontinuities. Never extrapolate.
    assert np.max(np.abs(np.delete(surface-z[450:457], 3))) < .05
    assert z[454] < surface[3] < z[452]
    z[453] = surface[3]
assert abs(np.ptp(z)-8.9) < .2 and np.max(abs(z-np.roll(z, 1))) < .85
print(json.dumps(np.rint(z*100).astype(int).tolist(), separators=(',', ':')))
