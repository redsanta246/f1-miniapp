"""Rebuild the Austin terrain samples from the project root. Optional: rasterio, numpy.
Source: https://www.sciencebase.gov/catalog/item/5ead008782cefae35a25239f
Data available from U.S. Geological Survey, National Geospatial Program.
https://www.usgs.gov/faqs/are-there-any-costs-or-restrictions-usage-data-downloaded-national-map
OSM-derived profile, © OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright
This approximates ground, not surveyed asphalt or banking. No API calls at runtime.
"""
import json
from pathlib import Path
import numpy as np
import rasterio
from rasterio.warp import transform

URL = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/TX_Central_B1_2017/TIFF/USGS_one_meter_x63y334_TX_Central_B1_2017.tif'
track = json.loads(Path('tracks.json').read_text())['americas']
b = track['bbox']
lat = (b['min_lat'] + b['max_lat']) / 2
lon = (b['min_lon'] + b['max_lon']) / 2
span = b['max_lon'] - b['min_lon']
# Inverse of fetch_tracks.normalize_points. The simplified extrema and
# midpoint latitude introduce horizontal uncertainty, as does the OSM line.
p = np.array(track['points']) - .5
assert np.allclose(p[0], p[-1]) and np.ptp(p[:, 0]) == 1
s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
u = np.arange(520) * s[-1] / 520
x, y = transform(4326, 26914, lon + np.interp(u, s, p[:, 0])*span,
                 lat - np.interp(u, s, p[:, 1])*span*np.cos(np.radians(lat)))
length = np.hypot(np.diff(np.r_[x, x[0]]), np.diff(np.r_[y, y[0]])).sum()
assert 5450 < length < 5530
with rasterio.open('/vsicurl/' + URL) as dem:
    assert dem.crs.to_epsg() == 26914 and dem.res == (1, 1)
    win = rasterio.windows.from_bounds(630400, 3333800, 632700, 3335200, dem.transform).round_offsets().round_lengths()
    data = dem.read(1, window=win)
    rows, cols = rasterio.transform.rowcol(dem.window_transform(win), x, y)
    z = data[rows, cols].astype(float)
assert 150 < z.min() < 153 and 180 < z.max() < 183
assert np.abs(np.diff(np.r_[z, z[0]])).max() < 2.1
print(json.dumps(np.rint(z * 10).astype(int).tolist(), separators=(',', ':')))
