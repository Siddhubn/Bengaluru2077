"""Lay out the generated atlas JSON files for the repository's Pages root."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("generated",type=Path)
parser.add_argument("--output",type=Path,default=Path("atlas"))
args=parser.parse_args()
manifest=json.loads((args.generated/"atlas.json").read_text())
args.output.mkdir(parents=True,exist_ok=True)
digest=hashlib.sha256()
for tile in manifest["tiles"]:
    before=Path(tile["url"]).name
    after="tile-"+before+".gz"
    payload=(args.generated/before).read_bytes()
    digest.update(payload)
    (args.output/after).write_bytes(gzip.compress(payload,mtime=0))
    tile["url"]=after
manifest["version"]=digest.hexdigest()[:16]
(args.output/"atlas-data.json").write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":"))+"\n")

# Progressive boot: the full place index is not needed to display the first map.
layout={**manifest,"places":[p for p in manifest["places"] if p.get("featured") or p.get("category")=="metro"]}
(args.output/"atlas-layout.json").write_text(json.dumps(layout,ensure_ascii=False,separators=(",",":"))+"\n")
