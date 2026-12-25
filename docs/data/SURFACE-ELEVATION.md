# Optional Bengaluru surface elevation

The separate surface.json grid is resampled from the public [Copernicus DEM GLO-30 2021 release](https://registry.opendata.aws/copernicus-dem/). It is a **digital surface model**, not a surveyed bare-earth terrain model or satellite imagery; urban structures and vegetation can influence the source. Source nominal 30 m; this atlas grid averages to ~293 m. Heights are rounded to whole metres with EGM2008 orthometric datum.

Display the attribution exactly as recorded in surface.json when rendering this layer. Keep it legally separate from the ODbL vector files. [Data and terms](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM).

## Rebuild

Download these two public GeoTIFFs:

- [N12° E077°](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N12_00_E077_00_DEM/Copernicus_DSM_COG_10_N12_00_E077_00_DEM.tif), SHA-256 a58736cc901e3baca38721d0dd4b1048bf2a67328592e93420c7413d5012ae02.
- [N13° E077°](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N13_00_E077_00_DEM/Copernicus_DSM_COG_10_N13_00_E077_00_DEM.tif), SHA-256 3bacdbc63c1a0b95f570893578ed4a6b93c9e5ed2d6783f9caf6fc5bdd43c1f1.

With GDAL and its Python bindings, run:

    gdalbuildvrt -overwrite glo30.vrt glo30-12.tif glo30-13.tif
    gdal_translate -projwin 77.449 13.233 77.791 12.811 -outsize 128 160 -r average glo30.vrt terrain.tif
    python scripts/atlas/prepare-elevation.py terrain.tif atlas/surface.json

The 128 × 160 grid is row-major from north-west, each value representing the center of a cell. The validated raster had 100% data and a range of 721 to 970 m.

