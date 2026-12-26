"""수퍼차저 목록 갱신: supercharge.info 공개 목록에서 한국의 운영 중인 곳만 골라 supercharger.json을 다시 쓴다.

미리보기(저장 안 함): python3 teslago/도구/supercharger_update.py
저장:                 python3 teslago/도구/supercharger_update.py --save

- 좌표가 같은 곳은 기존 addr, place, hw를 그대로 쓴다. 새 좌표만 OpenStreetMap에서 주소를 찾는다.
- 새 충전소의 place는 비워 둔다. 앱이 영어 이름으로 대신 보여준다.
- 한국의 운영 중인 곳이 50곳 미만이면 저장하지 않고 멈춘다.
"""
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

SITES_URL = "https://supercharge.info/service/supercharge/allSites"
ADDR_URL = "https://nominatim.openstreetmap.org/reverse"
HEADERS = {"User-Agent": "supercharger-list-updater/1.0", "Accept": "application/json"}
FILE = Path(__file__).resolve().parent.parent / "supercharger.json"
MIN_SITES = 50
HIGHWAY = re.compile(r"고속도로|휴게소|Rest Area|Expressway", re.I)


class Stop(Exception):
    """저장하지 않고 멈춘다."""


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60) as r:
        return json.load(r)


def korean_address(r):
    """Nominatim의 '좁은 곳, …, 대한민국'을 '시도 시군구 … 도로 번호'로 뒤집는다. 가게 이름과 우편번호는 뺀다."""
    parts = [p.strip() for p in r["display_name"].split(",")]
    if r.get("name") and parts[0] == r["name"] and r.get("category") != "highway":
        parts = parts[1:]
    return " ".join(p for p in reversed(parts) if p != "대한민국" and not re.fullmatch(r"\d{5}", p))


def find_address(lat, lng):
    q = urllib.parse.urlencode({"lat": lat, "lon": lng, "format": "jsonv2", "accept-language": "ko", "zoom": 18})
    for wait in (1.1, 3, 10):  # Nominatim 이용 규칙: 1초에 1번까지. 일시 오류(5xx 이상)만 다시 묻는다.
        time.sleep(wait)
        try:
            return korean_address(get_json(f"{ADDR_URL}?{q}"))
        except urllib.error.HTTPError as e:
            if e.code < 500:
                raise
            error = e
    raise error


def build(raws, old, lookup, now):
    raws = [r for r in raws if r["status"] == "OPEN" and r["address"]["country"] == "South Korea"]
    if len(raws) < MIN_SITES:
        raise Stop(f"한국의 운영 중인 곳이 {len(raws)}곳뿐이라 저장하지 않고 멈춥니다.")
    by_id = {s["id"]: s for s in old["sites"]}
    by_spot = {(s["lat"], s["lng"]): s for s in old["sites"]}
    sites = []
    for r in raws:
        sid, en = str(r["id"]), r["name"]
        lat, lng = round(float(r["gps"]["latitude"]), 6), round(float(r["gps"]["longitude"]), 6)
        same, prev = by_spot.get((lat, lng)), by_id.get(sid)
        addr = same["addr"] if same else ""
        if not addr:
            try:
                addr = lookup(lat, lng)
            except (OSError, ValueError, KeyError) as e:
                if prev and prev["addr"]:
                    raise Stop(f"좌표가 바뀐 {sid} {en}의 주소를 찾지 못해 멈춥니다: {e}")
                print(f"주소를 찾지 못해 비워 둠: {sid} {en} ({e})", file=sys.stderr)
        place = (prev or {}).get("place") or (same or {}).get("place") or ""
        hw = same["hw"] if same else bool(HIGHWAY.search(f"{en} {place} {addr}"))
        sites.append({"id": sid, "en": en, "place": place, "addr": addr, "lat": lat, "lng": lng,
                      "stalls": int(r.get("stallCount") or 0), "kw": int(r.get("powerKilowatt") or 0), "hw": hw})
    order = {s["id"]: i for i, s in enumerate(old["sites"])}
    sites.sort(key=lambda s: (s["addr"], order.get(s["id"], len(order)), int(s["id"])))
    return {"updated": now, "source": "supercharge.info", "count": len(sites), "sites": sites}


def diff(old, new):
    a, b = ({s["id"]: s for s in d["sites"]} for d in (old, new))
    changed = [(a[i], b[i]) for i in b if i in a and a[i] != b[i]]
    return [b[i] for i in b if i not in a], [a[i] for i in a if i not in b], changed


def dump(doc):
    return json.dumps(doc, ensure_ascii=False, indent=0).replace("\n", "\r\n").encode("utf-8")


def run(path, fetch, lookup, save):
    old = json.loads(path.read_text(encoding="utf-8"))
    now = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M")
    new = build(fetch(), old, lookup, now)
    added, removed, changed = diff(old, new)
    print(f"{old['count']}곳 → {new['count']}곳 · 추가 {len(added)} · 삭제 {len(removed)} · 변경 {len(changed)}")
    for mark, rows in (("+", added), ("-", removed)):
        for s in rows:
            print(f"{mark} {s['id']} {s['en']} | {s['addr']} | {s['stalls']}기 {s['kw']}kW")
    for a, b in changed:
        print(f"* {b['id']} {b['en']} | " + ", ".join(f"{k}: {a[k]} → {b[k]}" for k in b if a[k] != b[k]))
    if save:
        path.write_bytes(dump(new))
    print("저장했습니다." if save else "미리보기라 저장하지 않았습니다.")


if __name__ == "__main__":
    try:
        run(FILE, lambda: get_json(SITES_URL), find_address, "--save" in sys.argv[1:])
    except (Stop, OSError) as e:
        sys.exit(f"멈춤: {e}")
