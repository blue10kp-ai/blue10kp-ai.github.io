"""가짜 자료 시험: python3 teslago/도구/test_supercharger_update.py (네트워크를 쓰지 않는다)"""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError

import supercharger_update as su

REAL = Path(__file__).resolve().parent.parent / "supercharger.json"


def raw(site):
    """supercharger.json의 한 곳을 supercharge.info 모양으로 되돌린다."""
    return {"id": int(site["id"]), "name": site["en"], "status": "OPEN",
            "address": {"country": "South Korea"},
            "gps": {"latitude": site["lat"], "longitude": site["lng"]},
            "stallCount": site["stalls"], "powerKilowatt": site["kw"]}


def new_raw(i=99999, name="Testcity, South Korea - New", lat=36.5, lng=127.5, **kw):
    return {**raw({"id": i, "en": name, "lat": lat, "lng": lng, "stalls": 8, "kw": 250}), **kw}


class UpdateTest(unittest.TestCase):
    def setUp(self):
        self.old = json.loads(REAL.read_text(encoding="utf-8"))
        self.raws = [raw(s) for s in self.old["sites"]]
        self.calls = []

    def lookup(self, lat, lng):
        self.calls.append((lat, lng))
        return "충청북도 시험시 시험로 1"

    def build(self, raws):
        return su.build(raws, self.old, self.lookup, "2027-01-01 07:00")

    def test_same_source_keeps_everything(self):
        doc = self.build(self.raws[::-1])
        self.assertEqual(doc["sites"], self.old["sites"])
        self.assertEqual(self.calls, [])
        self.assertEqual(su.diff(self.old, doc), ([], [], []))

    def test_source_coordinates_are_rounded_to_6_digits(self):
        self.raws[0]["gps"]["latitude"] += 0.0000001
        self.assertEqual(self.build(self.raws)["sites"], self.old["sites"])
        self.assertEqual(self.calls, [])

    def test_file_format_is_unchanged(self):
        self.assertEqual(su.dump(self.old), REAL.read_bytes())

    def test_lookup_retries_temporary_failure_only(self):
        def reply(*codes):
            codes = list(codes)

            def get(url):
                self.calls.append(url)
                if codes:
                    raise HTTPError(url, codes.pop(0), "", {}, None)
                return {"name": "", "display_name": "시험로, 시험시, 대한민국"}
            return get
        with mock.patch.object(su.time, "sleep"):
            with mock.patch.object(su, "get_json", reply(629, 503)):
                self.assertEqual(su.find_address(36.5, 127.5), "시험시 시험로")
            self.assertEqual(len(self.calls), 3)
            with mock.patch.object(su, "get_json", reply(429)), self.assertRaises(HTTPError):
                su.find_address(36.5, 127.5)
            self.assertEqual(len(self.calls), 4)

    def test_only_korea_open(self):
        extra = [new_raw(1, status="CONSTRUCTION"), new_raw(2, address={"country": "Japan"})]
        self.assertEqual(self.build(self.raws + extra)["count"], len(self.raws))

    def test_new_site(self):
        doc = self.build(self.raws + [new_raw()])
        site = next(s for s in doc["sites"] if s["id"] == "99999")
        self.assertEqual(list(site), list(self.old["sites"][0]))
        self.assertEqual((site["addr"], site["place"], site["hw"]), ("충청북도 시험시 시험로 1", "", False))
        self.assertEqual(self.calls, [(36.5, 127.5)])
        self.assertEqual(doc["count"], len(doc["sites"]))

    def test_new_site_on_highway(self):
        doc = self.build(self.raws + [new_raw(name="X, South Korea - Y Rest Area")])
        self.assertTrue(next(s for s in doc["sites"] if s["id"] == "99999")["hw"])

    def test_moved_site_keeps_place_and_looks_up_again(self):
        old = next(s for s in self.old["sites"] if s["place"])
        next(r for r in self.raws if str(r["id"]) == old["id"])["gps"]["latitude"] += 0.01
        site = next(s for s in self.build(self.raws)["sites"] if s["id"] == old["id"])
        self.assertEqual(site["place"], old["place"])
        self.assertEqual(site["addr"], "충청북도 시험시 시험로 1")
        self.assertEqual(len(self.calls), 1)

    def test_new_id_at_same_spot_reuses_address_and_place(self):
        old = next(s for s in self.old["sites"] if s["place"])
        next(r for r in self.raws if str(r["id"]) == old["id"])["id"] = 99999
        site = next(s for s in self.build(self.raws)["sites"] if s["id"] == "99999")
        self.assertEqual((site["addr"], site["place"]), (old["addr"], old["place"]))
        self.assertEqual(self.calls, [])

    def test_failed_lookup_leaves_empty_and_retries_next_time(self):
        def fail(lat, lng):
            raise OSError("연결 안 됨")
        raws = self.raws + [new_raw()]
        doc = su.build(raws, self.old, fail, "2027-01-01 07:00")
        self.assertEqual(doc["sites"][0]["addr"], "")
        su.build(raws, doc, self.lookup, "2027-02-01 07:00")
        self.assertEqual(len(self.calls), 1)

    def test_moved_site_stops_when_lookup_fails(self):
        def fail(lat, lng):
            raise OSError("연결 안 됨")
        self.raws[0]["gps"]["latitude"] += 0.0001
        with self.assertRaises(su.Stop):
            su.build(self.raws, self.old, fail, "2027-01-01 07:00")

    def test_under_50_stops_without_saving(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "supercharger.json"
            path.write_bytes(REAL.read_bytes())
            with self.assertRaises(su.Stop):
                su.run(path, lambda: self.raws[:49], self.lookup, save=True)
            self.assertEqual(path.read_bytes(), REAL.read_bytes())

    def test_save_and_preview(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "supercharger.json"
            path.write_bytes(REAL.read_bytes())
            su.run(path, lambda: self.raws[1:] + [new_raw()], self.lookup, save=False)
            self.assertEqual(path.read_bytes(), REAL.read_bytes())
            su.run(path, lambda: self.raws[1:] + [new_raw()], self.lookup, save=True)
            doc = json.loads(path.read_text(encoding="utf-8"))
            added, removed, changed = su.diff(self.old, doc)
            self.assertEqual(([s["id"] for s in added], [s["id"] for s in removed], changed),
                             (["99999"], [self.old["sites"][0]["id"]], []))

    def test_korean_address(self):
        self.assertEqual(su.korean_address({
            "name": "혼밥대장", "category": "amenity",
            "display_name": "혼밥대장, 10, 도청로, 광교신도시, 영통구, 수원시, 경기도, 16508, 대한민국"}),
            "경기도 수원시 영통구 광교신도시 도청로 10")
        self.assertEqual(su.korean_address({
            "name": "금평로", "category": "highway",
            "display_name": "금평로, 구정면, 강릉시, 강원특별자치도, 25565, 대한민국"}),
            "강원특별자치도 강릉시 구정면 금평로")


if __name__ == "__main__":
    unittest.main()
