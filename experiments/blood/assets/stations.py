"""Convert a downloaded OurAirports airports.csv into an optional offline index."""
import csv
import re
import sys
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit("Usage: python3 assets/stations.py airports.csv > stations.csv")
points = {}
duplicates = set()
with Path(sys.argv[1]).open(encoding="utf-8-sig", newline="") as f:
    for row in csv.DictReader(f):
        code = row["icao_code"]
        if row["type"] == "closed" or not re.fullmatch("[A-Z0-9]{4}", code):
            continue
        lat = float(row["latitude_deg"])
        lon = float(row["longitude_deg"])
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            if code in points:
                duplicates.add(code)
            points[code] = (lat, lon)

for code in sorted(points.keys() - duplicates):
    print(f"{code},{points[code][0]:.5f},{points[code][1]:.5f}")
