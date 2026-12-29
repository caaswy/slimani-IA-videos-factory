#!/usr/bin/env python3
"""Build a compact, rights-filtered NGA image search index from official CSV data."""
import csv
import gzip
import json
import os
import tempfile
import urllib.request
from pathlib import Path

BASE = "https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/main/data/"
OUTPUT = Path("services/api/src/media/data/nga-open-access-index.json.gz")

def download(name, target):
    request = urllib.request.Request(BASE + name, headers={"User-Agent": "SlimaniAIVideosFactory/1.0"})
    with urllib.request.urlopen(request, timeout=180) as response, open(target, "wb") as out:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)

def rows(path):
    with open(path, "r", encoding="utf-8-sig", newline="") as handle:
        yield from csv.DictReader(handle)

def main():
    with tempfile.TemporaryDirectory() as tmp:
        objects_path = os.path.join(tmp, "objects.csv")
        images_path = os.path.join(tmp, "published_images.csv")
        download("objects.csv", objects_path)
        download("published_images.csv", images_path)

        objects = {}
        for row in rows(objects_path):
            key = row.get("objectID", "")
            if key:
                objects[key] = {
                    "objectID": key,
                    "title": row.get("title", ""),
                    "displayDate": row.get("displayDate", ""),
                    "attribution": row.get("attribution", ""),
                    "medium": row.get("medium", ""),
                    "classification": row.get("classification", ""),
                    "accessionNum": row.get("accessionNum", ""),
                }

        index = []
        seen = set()
        for image in rows(images_path):
            if image.get("openaccess") != "1" or image.get("viewtype", "").lower() != "primary":
                continue
            object_id = image.get("depictstmsobjectid", "")
            obj = objects.get(object_id)
            iiif = (image.get("iiifURL") or "").rstrip("/")
            if not obj or not iiif or object_id in seen:
                continue
            # The source CSV marks Open Access images explicitly. Do not infer rights from CC0 data licensing.
            image_url = iiif + "/full/1600,/0/default.jpg"
            index.append({
                **obj,
                "uuid": image.get("uuid", ""),
                "imageUrl": image_url,
                "thumbnailUrl": image.get("iiifThumbURL") or image_url,
                "assistiveText": image.get("assistivetext", ""),
                "width": image.get("width", ""),
                "height": image.get("height", ""),
                "pageUrl": "https://www.nga.gov/content/ngaweb/collection/art-object-page." + object_id + ".html",
            })
            seen.add(object_id)

        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        with gzip.open(OUTPUT, "wt", encoding="utf-8", compresslevel=9) as handle:
            json.dump(index, handle, ensure_ascii=False, separators=(",", ":"))
        print(f"NGA_INDEX_BUILT records={len(index)} output={OUTPUT} bytes={OUTPUT.stat().st_size}")
        if len(index) < 1000:
            raise SystemExit("NGA_INDEX_TOO_SMALL")

if __name__ == "__main__":
    main()
