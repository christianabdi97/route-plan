#!/usr/bin/env python3 -I
"""Build data/chargers.json (Java + Bali EV charging sites) from OCM (+ PLN/Mendeley if present).
Stdlib only. OCM key is read from ~/.ocm_key at runtime. Usage: build_chargers.py [--offline]
PLN/Mendeley files, if ever available, are expected as raw/pln_stations.json (list of
{name,lat,lon,operator,address,province,maxDcKw,maxAcKw,connectors}); absent => OCM only."""
import json, os, re, sys, math, urllib.request, difflib
from datetime import datetime, timezone

HOME = os.path.expanduser("~")
RAW = "/home/claude/phase0/raw"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "chargers.json")
OCM_CACHE = os.path.join(RAW, "ocm_poi.json")

def in_area(lat, lon):
    java = -8.9 <= lat <= -5.8 and 105.1 <= lon <= 114.6
    bali = -8.95 <= lat <= -8.0 and 114.4 <= lon <= 115.8
    return java or bali

def fetch_ocm(offline):
    if not offline:
        key = open(os.path.join(HOME, ".ocm_key")).read().strip()
        url = ("https://api.openchargemap.io/v3/poi?key=%s&countrycode=ID&maxresults=10000"
               "&compact=false&verbose=false" % key)
        req = urllib.request.Request(url, headers={"User-Agent": "route-plan-data/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
        os.makedirs(RAW, exist_ok=True)
        open(OCM_CACHE, "wb").write(data)
    return json.load(open(OCM_CACHE))

PROV = {"jakarta": "DKI Jakarta", "dki jakarta": "DKI Jakarta", "jawa barat": "Jawa Barat",
        "jawa tengah": "Jawa Tengah", "jawa timur": "Jawa Timur", "banten": "Banten",
        "bali": "Bali", "daerah istimewa yogyakarta": "DI Yogyakarta", "yogyakarta": "DI Yogyakarta",
        "di yogyakarta": "DI Yogyakarta"}
def province(raw, lat, lon):
    k = (raw or "").strip().lower()
    if k in PROV: return PROV[k]
    return "Bali" if lon >= 114.4 else ""

def parse_price(s):
    if not s: return None
    m = re.search(r"(\d[\d.,]*)", s)
    if not m: return None
    v = m.group(1).replace(",", "")
    try: v = float(v)
    except ValueError: return None
    if v == 0: return 0
    if v < 100: return None
    return int(round(v))

REST = re.compile(r"rest\s*area|\bkm\s*\d+", re.I)

def from_ocm(x):
    st = (x.get("StatusType") or {}).get("Title")
    if st in ("Not Operational", "Planned For Future Date", "Removed (Duplicate Listing)"): return None
    a = x["AddressInfo"]
    lat, lon = a.get("Latitude"), a.get("Longitude")
    if lat is None or lon is None or not in_area(lat, lon): return None
    conns, maxdc, maxac, ccs2, t2 = {}, None, None, False, False
    for c in x.get("Connections") or []:
        ct = ((c.get("ConnectionType") or {}).get("Title") or "Unknown").strip()
        cur = ((c.get("CurrentType") or {}).get("Title") or "")
        kw = c.get("PowerKW")
        kw = round(kw, 1) if isinstance(kw, (int, float)) and kw > 0 else None
        qty = c.get("Quantity") or 1
        if ct.startswith("CCS"):
            ctype, dc = "CCS2", True
        elif ct.startswith("Type 2"):
            ctype, dc = "Type2", False
        elif ct.startswith("CHAdeMO"):
            ctype, dc = "CHAdeMO", True
        elif ct.startswith("GB"):
            ctype, dc = "GBT", cur == "DC" or "DC" in ct
        else:
            ctype, dc = ct, cur == "DC"
        key = (ctype, kw)
        conns[key] = max(conns.get(key, 0), qty)
        if dc:
            if kw: maxdc = max(maxdc or 0, kw)
            if ctype == "CCS2": ccs2 = True
        elif ctype == "Type2":
            t2 = True
            if kw: maxac = max(maxac or 0, kw)
    name = (a.get("Title") or "").strip()
    addr = ", ".join(p.strip().strip(",") for p in (a.get("AddressLine1"), a.get("AddressLine2"), a.get("Town")) if p and p.strip().strip(","))
    com = " ".join(filter(None, [x.get("GeneralComments"), a.get("AccessComments")]))
    hours = "24 jam" if re.search(r"24\s*(jam|hours?|/7)", com, re.I) else None
    lv = x.get("DateLastVerified")
    return {"id": "ocm-%s" % x["ID"], "name": name, "lat": round(lat, 5), "lon": round(lon, 5),
            "operator": ((x.get("OperatorInfo") or {}).get("Title") or "").replace("(Unknown Operator)", "").strip(),
            "address": addr, "province": province(a.get("StateOrProvince"), lat, lon),
            "maxDcKw": maxdc, "dcCcs2": ccs2, "maxAcKw": maxac, "acType2": t2,
            "connectors": [{"type": k[0], "kw": k[1], "count": n} for k, n in sorted(conns.items(), key=lambda i: (i[0][0], i[0][1] or 0))],
            "pricePerKwh": parse_price(x.get("UsageCost")), "hours": hours, "sources": ["ocm"],
            "lastVerified": lv[:10] if lv else None,
            "restArea": bool(REST.search(name + " " + addr))}

def load_pln():
    p = os.path.join(RAW, "pln_stations.json")
    if not os.path.exists(p): return []
    out = []
    for i, r in enumerate(json.load(open(p))):
        if not in_area(r["lat"], r["lon"]): continue
        r = dict(r); r.setdefault("id", "pln-%d" % i); r["sources"] = ["pln"]
        r.setdefault("pricePerKwh", None); r.setdefault("hours", None); r.setdefault("lastVerified", None)
        r["restArea"] = bool(REST.search((r.get("name") or "") + " " + (r.get("address") or "")))
        out.append(r)
    return out

def hav(a, b):
    R = 6371000.0
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dl = math.radians(b["lon"] - a["lon"]); dp = p2 - p1
    h = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*R*math.asin(math.sqrt(h))

STOP = {"spklu", "pln", "charging", "station", "ev", "stasiun", "the", "charger", "dan", "di", "by"}
def toks(n): return {t for t in re.findall(r"[a-z0-9]+", n.lower()) if t not in STOP}
def similar(a, b):
    na, nb = a["name"].lower(), b["name"].lower()
    if not na or not nb: return False
    if difflib.SequenceMatcher(None, na, nb).ratio() >= 0.6: return True
    ta, tb = toks(a["name"]), toks(b["name"])
    return bool(ta and tb and len(ta & tb) / min(len(ta), len(tb)) >= 0.5)

def cluster(recs):
    par = list(range(len(recs)))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    grid = {}
    for i, r in enumerate(recs):
        grid.setdefault((int(r["lat"] / 0.002), int(r["lon"] / 0.002)), []).append(i)
    for i, r in enumerate(recs):
        gx, gy = int(r["lat"] / 0.002), int(r["lon"] / 0.002)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx+dx, gy+dy), []):
                    if j <= i: continue
                    d = hav(r, recs[j])
                    if d <= 40 or (d <= 150 and similar(r, recs[j])):
                        par[f(i)] = f(j)
    groups = {}
    for i in range(len(recs)): groups.setdefault(f(i), []).append(recs[i])
    return list(groups.values())

def merge(g):
    # PLN preferred for power/connectors; OCM for verification/cost
    g = sorted(g, key=lambda r: (r["sources"][0] != "pln", -(r["maxDcKw"] or 0), r["id"]))
    b = dict(g[0]); b["sources"] = sorted({s for r in g for s in r["sources"]})
    conns = {}
    for r in g:
        for c in r["connectors"]:
            k = (c["type"], c["kw"]); conns[k] = max(conns.get(k, 0), c["count"])
    b["connectors"] = [{"type": k[0], "kw": k[1], "count": n} for k, n in sorted(conns.items(), key=lambda i: (i[0][0], i[0][1] or 0))]
    dcs = [r["maxDcKw"] for r in g if r["maxDcKw"]]; acs = [r["maxAcKw"] for r in g if r["maxAcKw"]]
    b["maxDcKw"] = max(dcs) if dcs else None; b["maxAcKw"] = max(acs) if acs else None
    b["dcCcs2"] = any(r["dcCcs2"] for r in g); b["acType2"] = any(r["acType2"] for r in g)
    b["restArea"] = any(r["restArea"] for r in g)
    for k in ("operator", "address", "province", "hours"):
        if not b.get(k): b[k] = next((r[k] for r in g if r.get(k)), b.get(k) or ("" if k != "hours" else None))
    if b.get("pricePerKwh") is None:
        b["pricePerKwh"] = next((r["pricePerKwh"] for r in g if r.get("pricePerKwh") is not None), None)
    lvs = [r["lastVerified"] for r in g if r.get("lastVerified")]
    b["lastVerified"] = max(lvs) if lvs else None
    return b

def main():
    offline = "--offline" in sys.argv
    ocm = [r for r in (from_ocm(x) for x in fetch_ocm(offline)) if r]
    pln = load_pln()
    sites = [merge(g) for g in cluster(pln + ocm)]
    lab = [s for s in sites if s["province"]]
    for s in sites:  # fill missing province from nearest labelled site (<=5 km) else leave blank
        if not s["province"]:
            n = min(lab, key=lambda o: hav(s, o))
            if hav(s, n) <= 5000: s["province"] = n["province"]
    sites.sort(key=lambda s: (s["lat"], s["lon"]))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(sites, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
    print("ocm=%d pln=%d merged=%d" % (len(ocm), len(pln), len(sites)))

if __name__ == "__main__":
    main()
