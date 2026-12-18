#!/usr/bin/env python3
"""Export an already-cropped GDAL raster as a compact surface elevation JSON."""
import json
import sys
from osgeo import gdal
from pathlib import Path

SOURCE = "https://registry.opendata.aws/copernicus-dem/"
NOTICE = ("Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence "
    "and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.")

def export(path: str):
    ds = gdal.Open(path)
    x,dx,_,y,_,dy = ds.GetGeoTransform()
    w,h=ds.RasterXSize,ds.RasterYSize
    b=ds.GetRasterBand(1)
    vals=[int(round(v))
          for row in b.ReadAsArray().tolist() for v in row]
    if any(not 500 <= val <= 1200 for val in vals):
        raise ValueError("Unexpected elevation or missing data in crop")
    return dict(
        source=SOURCE, attribution=NOTICE, type="digital surface model", unit="m", verticalDatum="EGM2008",
        sampleOrder="northwest row-major; sample at pixel centers",
        bbox=[round(y+dy*h,8),round(x,8),round(y,8),round(x+dx*w,8)],width=w,height=h,
        metres=vals,minimum=min(vals),maximum=max(vals),
    )

if __name__ == "__main__":
    out = Path(sys.argv[2])
    out.write_text(json.dumps(export(sys.argv[1]),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
