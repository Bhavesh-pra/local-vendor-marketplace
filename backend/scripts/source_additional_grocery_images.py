"""Fetch product photos from Wikimedia Commons and retain full attribution metadata."""
raise SystemExit("Disabled: this legacy image downloader writes into persistent backend/uploads. Use the reviewed Supabase Storage staging workflow instead.")

import json
import pathlib
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOG = ROOT / "docs/product/grocery-demo-catalog-addition.json"
IMAGE_DIR = ROOT / "backend/uploads/products/grocery-demo"
MANIFEST = ROOT / "docs/product/grocery-image-attribution.json"
USER_AGENT = "HariOmKiranaStore/1.0 (local demo catalog image sourcing)"

catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
sources = [
    "Aleppo soap 01.jpg",
    "EXQUISITE HANDCRAFTED SOAP ENRICHED WITH VITAMIN E AND GLYCERIN.jpg",
    "Handmade soap cropped and simplified.jpg",
    "A bar of soap.jpg",
    "Blue liquid soap in a plastic dispenser 1.jpg",
    "Whole Cumin Seeds.jpg",
    "Coriander Powder.jpg",
    "Garam Masala 1.jpg",
    "BrownMustardSeed.JPG",
    "Homemade Pepper powder.JPG",
    "Potato-Chips.jpg",
    "Kerala banana chips Upperi varuthath.jpg",
    "Roasted peanuts in a bowl.jpg",
    "Sev 2013-12-01 16-57.jpg",
    "Cofresh Bombay Mix.jpg",
]


def fetch(url, attempts=5):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                return response.read()
        except Exception:
            if attempt == attempts - 1:
                raise
            time.sleep(3 * (attempt + 1))


if len(sources) != len(catalog["products"]):
    raise SystemExit("Source list and catalog must have the same number of entries.")

params = urllib.parse.urlencode({
    "action": "query",
    "format": "json",
    "titles": "|".join(f"File:{name}" for name in sources),
    "prop": "imageinfo",
    "iiprop": "url|extmetadata",
    "iiurlwidth": 600,
})
pages = json.loads(fetch(f"https://commons.wikimedia.org/w/api.php?{params}"))["query"]["pages"]
page_by_name = {page["title"][5:]: page for page in pages.values() if page.get("imageinfo")}
missing = [name for name in sources if name not in page_by_name]
if missing:
    raise SystemExit("Wikimedia file lookup failed: " + ", ".join(missing))

IMAGE_DIR.mkdir(parents=True, exist_ok=True)
old_manifest = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else []
manifest = [row for row in old_manifest if not 10016 <= int(row.get("product_id", 0)) <= 10030]

for offset, (item, source_name) in enumerate(zip(catalog["products"], sources)):
    info = page_by_name[source_name]["imageinfo"][0]
    metadata = info.get("extmetadata", {})
    license_name = metadata.get("LicenseShortName", {}).get("value", "")
    license_url = metadata.get("LicenseUrl", {}).get("value", "")
    restrictions = metadata.get("Restrictions", {}).get("value", "")
    if not license_name or restrictions:
        raise SystemExit(f"No usable license metadata for {source_name}: {license_name!r} {restrictions!r}")

    target = IMAGE_DIR / item["image"]
    if not target.exists():
        image_url = info.get("thumburl", info["url"])
        target.write_bytes(fetch(image_url))
    if target.stat().st_size < 5000:
        raise SystemExit(f"Image file is unexpectedly small: {target}")

    manifest.append({
        "product_id": 10016 + offset,
        "file": target.relative_to(ROOT).as_posix(),
        "source": info["descriptionurl"],
        "metadata": metadata,
    })
    print(f"Saved {target.name} ({target.stat().st_size:,} bytes, {license_name})", flush=True)
    time.sleep(1)

MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
