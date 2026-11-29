import csv
import io
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
PART1_DIR = DATA_DIR / "HAM10000_images_part_1"
PART2_DIR = DATA_DIR / "HAM10000_images_part_2"

METADATA_URL = "https://dataverse.harvard.edu/api/access/datafile/4338392"
IMAGE_BASE_URL = "https://isic-archive.s3.us-east-1.amazonaws.com/images"


def download_single(item):
    idx, row, img_id_idx, total, half = item
    img_id = row[img_id_idx].strip('"')
    target_dir = PART1_DIR if idx < half else PART2_DIR
    target_path = target_dir / f"{img_id}.jpg"

    if target_path.is_file() and target_path.stat().st_size > 1000:
        return True

    img_url = f"{IMAGE_BASE_URL}/{img_id}.jpg"
    try:
        req = urllib.request.Request(img_url, headers={"User-Agent": "SkinGuard-Downloader"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
            with open(target_path, "wb") as f:
                f.write(data)
        return True
    except Exception as e:
        print(f"[!] Error on {img_id}: {e}")
        return False


def main(sample_size=200):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PART1_DIR.mkdir(parents=True, exist_ok=True)
    PART2_DIR.mkdir(parents=True, exist_ok=True)

    meta_csv = DATA_DIR / "HAM10000_metadata.csv"
    if not meta_csv.is_file():
        print("[*] Downloading metadata from Harvard Dataverse...")
        req = urllib.request.Request(METADATA_URL, headers={"User-Agent": "SkinGuard-Downloader"})
        with urllib.request.urlopen(req) as resp:
            content = resp.read().decode("utf-8")
        rows = list(csv.reader(content.strip().splitlines(), delimiter="\t"))
        with open(meta_csv, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerows(rows)
    else:
        with open(meta_csv, "r", encoding="utf-8") as f:
            rows = list(csv.reader(f))

    header = rows[0]
    img_id_idx = header.index("image_id")
    dx_idx = header.index("dx")
    data_rows = rows[1:]

    class_buckets = {}
    for r in data_rows:
        dx = r[dx_idx].strip('"')
        class_buckets.setdefault(dx, []).append(r)

    selected_rows = []
    per_class = max(15, sample_size // len(class_buckets))
    for dx, bucket in class_buckets.items():
        selected_rows.extend(bucket[:per_class])

    for r in data_rows:
        if len(selected_rows) >= sample_size:
            break
        if r not in selected_rows:
            selected_rows.append(r)

    selected_rows = selected_rows[:sample_size]
    half = len(selected_rows) // 2

    tasks = [
        (i, r, img_id_idx, len(selected_rows), half)
        for i, r in enumerate(selected_rows)
    ]

    print(f"[*] Downloading {len(selected_rows)} authentic images across 10 threads...")
    with ThreadPoolExecutor(max_workers=10) as executor:
        futures = [executor.submit(download_single, t) for t in tasks]
        done = 0
        for f in as_completed(futures):
            if f.result():
                done += 1
            if done % 40 == 0:
                print(f"    Progress: {done}/{len(selected_rows)} images downloaded")

    p1 = len(list(PART1_DIR.glob("*.jpg")))
    p2 = len(list(PART2_DIR.glob("*.jpg")))
    print(f"\n[✓] Finished: {p1} images in part_1, {p2} in part_2 (Total: {p1 + p2})")


if __name__ == "__main__":
    main(sample_size=200)
