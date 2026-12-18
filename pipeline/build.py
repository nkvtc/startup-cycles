"""Build the startup-cycles report data.

    python pipeline/build.py            # use cached raw files, download any that are missing
    python pipeline/build.py --refresh  # download every source again, then rebuild

Reads pipeline/config.json, caches raw downloads under data/raw/, and writes:
    data/manifest.json        where each raw file came from, when, and its SHA-256
    data/processed/*.csv      every series the charts use, as plain tables
    site/data.js              the same series, loaded by site/index.html

The build is deterministic: the same raw files always give the same outputs.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "pipeline" / "config.json").read_text(encoding="utf-8"))
MANIFEST_PATH = ROOT / "data" / "manifest.json"
PROCESSED = ROOT / "data" / "processed"
SITE_DATA = ROOT / "site" / "data.js"


# ---------------------------------------------------------------- fetch

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_all(refresh: bool) -> dict:
    manifest = {}
    if MANIFEST_PATH.exists():
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    for key, src in CONFIG["sources"].items():
        path = ROOT / src["path"]
        if refresh or not path.exists():
            print(f"download  {key:9s} {src['url']}")
            path.parent.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(src["url"], headers={"User-Agent": CONFIG["user_agent"]})
            with urllib.request.urlopen(req, timeout=120) as resp:
                body = resp.read()
            path.write_bytes(body)
            previous = manifest.get(key)
            if previous and previous.get("sha256") != sha256(path):
                print(f"note      {key:9s} source has changed since the snapshot of {previous.get('fetched_at')}")
            manifest[key] = {
                "url": src["url"],
                "path": src["path"],
                "credit": src["credit"],
                "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "bytes": len(body),
                "sha256": sha256(path),
            }
        else:
            print(f"cached    {key:9s} {src['path']}")
            entry = manifest.setdefault(key, {
                "url": src["url"], "path": src["path"], "credit": src["credit"],
                "fetched_at": None, "bytes": path.stat().st_size, "sha256": sha256(path),
            })
            if entry["sha256"] != sha256(path):
                sys.exit(f"{src['path']} no longer matches data/manifest.json; run with --refresh")
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


# ---------------------------------------------------------------- helpers

def pct(part: float, whole: float) -> float:
    return round(100.0 * part / whole, 2) if whole else 0.0


def month_add(ym: str, n: int) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    idx = y * 12 + (m - 1) + n
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


def write_csv(name: str, header: list, rows: list) -> None:
    PROCESSED.mkdir(parents=True, exist_ok=True)
    with (PROCESSED / name).open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


# ---------------------------------------------------------------- YC

def load_yc() -> list:
    raw = json.loads((ROOT / CONFIG["sources"]["yc"]["path"]).read_text(encoding="utf-8"))
    out = []
    for c in raw:
        m = re.search(r"(\d{4})", c.get("batch") or "")
        if not m:
            continue
        out.append({
            "year": int(m.group(1)),
            "batch": c["batch"],
            "industry": c.get("industry") or "Unspecified",
            "subindustry": c.get("subindustry") or "",
            "status": c.get("status") or "Unspecified",
            "tags": set(c.get("tags") or []),
            "text": f"{c.get('one_liner') or ''} {c.get('long_description') or ''}".lower(),
        })
    return out


def in_theme(company: dict, theme: dict, pattern) -> bool:
    if company["tags"] & set(theme.get("tags", [])):
        return True
    if company["industry"] in theme.get("industries", []):
        return True
    if company["subindustry"] in theme.get("subindustries", []):
        return True
    return bool(pattern and pattern.search(company["text"]))


def build_yc(companies: list) -> dict:
    by_year = defaultdict(list)
    for c in companies:
        by_year[c["year"]].append(c)

    # A cohort year is complete once a later year has companies in it and it is
    # not the last year in the directory (the last one is still being filled in).
    all_years = sorted(by_year)
    last_year = all_years[-1]
    batches_last = Counter(c["batch"] for c in by_year[last_year])
    years = [y for y in all_years if y != last_year]
    partial = {"year": last_year, "n": len(by_year[last_year]), "batches": dict(batches_last)}

    cohorts = []
    for y in years:
        batches = Counter(c["batch"] for c in by_year[y])
        cohorts.append({"year": y, "n": len(by_year[y]), "batches": len(batches)})
    write_csv("yc_cohorts.csv", ["year", "companies", "batches"],
              [[c["year"], c["n"], c["batches"]] for c in cohorts])

    # Industry mix (YC's own top-level industry label; nearly every company has one)
    groups = CONFIG["industry_groups"] + ["Other"]
    ind_years = [y for y in years if y >= CONFIG["share_first_year"]]
    ind_series = {g: {"name": g, "share": [], "count": []} for g in groups}
    for y in ind_years:
        cnt = Counter(c["industry"] if c["industry"] in CONFIG["industry_groups"] else "Other"
                      for c in by_year[y])
        n = len(by_year[y])
        for g in groups:
            ind_series[g]["count"].append(cnt[g])
            ind_series[g]["share"].append(pct(cnt[g], n))
    write_csv("yc_industry_mix.csv", ["year", "industry", "companies", "share_pct"],
              [[y, g, ind_series[g]["count"][i], ind_series[g]["share"][i]]
               for i, y in enumerate(ind_years) for g in groups])

    # Themes: a company counts toward a theme if a tag, industry or description keyword matches
    theme_rows = []
    for theme in CONFIG["themes"]:
        pattern = re.compile(theme["keywords"]) if theme.get("keywords") else None
        counts, shares = [], []
        for y in ind_years:
            k = sum(1 for c in by_year[y] if in_theme(c, theme, pattern))
            counts.append(k)
            shares.append(pct(k, len(by_year[y])))
        peak_i = max(range(len(shares)), key=lambda i: shares[i])
        theme_rows.append({
            "id": theme["id"], "label": theme["label"],
            "share": shares, "count": counts,
            "peakYear": ind_years[peak_i], "peakShare": shares[peak_i],
        })
    write_csv("yc_theme_share.csv", ["year", "theme", "companies", "share_pct"],
              [[y, t["label"], t["count"][i], t["share"][i]]
               for t in theme_rows for i, y in enumerate(ind_years)])

    # Outcomes by cohort year
    statuses = ["Acquired", "Public", "Active", "Inactive"]
    out_series = {s: {"name": s, "share": [], "count": []} for s in statuses}
    for y in ind_years:
        cnt = Counter(c["status"] for c in by_year[y])
        n = sum(cnt[s] for s in statuses)
        for s in statuses:
            out_series[s]["count"].append(cnt[s])
            out_series[s]["share"].append(pct(cnt[s], n))
    write_csv("yc_outcomes.csv", ["year", "status", "companies", "share_pct"],
              [[y, s, out_series[s]["count"][i], out_series[s]["share"][i]]
               for i, y in enumerate(ind_years) for s in statuses])

    return {
        "cohorts": cohorts,
        "partialCohort": partial,
        "industries": {"years": ind_years, "series": [ind_series[g] for g in groups]},
        "themes": {"years": ind_years, "rows": theme_rows},
        "outcomes": {"years": ind_years, "series": [out_series[s] for s in statuses]},
        "totalCompanies": len(companies),
    }


# ---------------------------------------------------------------- IPOs

def build_ipo() -> dict:
    wb = openpyxl.load_workbook(ROOT / CONFIG["sources"]["ipo"]["path"], data_only=True, read_only=True)
    ws = wb.worksheets[0]
    monthly = []  # (ym, first_day_return_pct, gross, net)
    for row in ws.iter_rows(values_only=True):
        month, yy = row[0], row[1]
        if not isinstance(month, (int, float)) or not isinstance(yy, (int, float)):
            continue
        year = int(yy) + (1900 if int(yy) >= 60 else 2000)
        ret, gross, net = row[2], row[3], row[4]
        if not isinstance(gross, (int, float)):
            continue  # month not reported yet
        monthly.append((
            f"{year:04d}-{int(month):02d}",
            float(ret) if isinstance(ret, (int, float)) else None,
            int(gross),
            int(net) if isinstance(net, (int, float)) else None,
        ))
    write_csv("ipo_monthly.csv", ["month", "avg_first_day_return_pct", "gross_ipos", "net_ipos"],
              [[m, r if r is not None else "", g, n if n is not None else ""] for m, r, g, n in monthly])

    # Trailing-12-month count of "net" IPOs (operating companies; excludes SPACs,
    # closed-end funds, penny stocks...) and their count-weighted first-day return.
    first = CONFIG["macro_first_month"]
    months, t12, ret12 = [], [], []
    for i, (ym, _, _, _) in enumerate(monthly):
        if ym < first or i < 11:
            continue
        window = monthly[i - 11:i + 1]
        if any(w[3] is None for w in window):
            continue
        n = sum(w[3] for w in window)
        weighted = sum(w[1] * w[3] for w in window if w[1] is not None)
        months.append(ym)
        t12.append(n)
        ret12.append(round(weighted / n, 1) if n else None)
    write_csv("ipo_trailing_12m.csv", ["month", "net_ipos_trailing_12m", "avg_first_day_return_pct_trailing_12m"],
              [[m, a, b if b is not None else ""] for m, a, b in zip(months, t12, ret12)])
    return {"months": months, "t12": t12, "ret12": ret12}


# ---------------------------------------------------------------- FRED

def read_fred(key: str) -> list:
    rows = []
    with (ROOT / CONFIG["sources"][key]["path"]).open(encoding="utf-8") as f:
        reader = csv.reader(f)
        next(reader)
        for date, value in reader:
            try:
                rows.append((date[:7], float(value)))
            except ValueError:
                continue  # FRED marks missing observations with "."
    return rows


def build_rates() -> dict:
    rows = [(m, v) for m, v in read_fred("fedfunds") if m >= CONFIG["macro_first_month"]]
    write_csv("fed_funds.csv", ["month", "fed_funds_pct"], rows)
    return {"months": [m for m, _ in rows], "value": [v for _, v in rows]}


def build_runs() -> dict:
    series = dict(read_fred("nasdaq"))
    last_month = max(series)
    runs, table = [], []
    for run in CONFIG["market_runs"]:
        end = run["end"] or last_month
        base = series[run["start"]]
        values, ym, k = [], run["start"], 0
        while ym <= end and ym in series:
            idx = round(100.0 * series[ym] / base, 1)
            values.append(idx)
            table.append([run["label"], ym, k, idx])
            k += 1
            ym = month_add(ym, 1)
        runs.append({
            "id": run["id"], "label": run["label"], "anchor": run["anchor"],
            "start": run["start"], "end": month_add(run["start"], len(values) - 1),
            "open": run["end"] is None, "values": values,
        })
    write_csv("nasdaq_runs_indexed.csv", ["run", "month", "months_since_start", "index_start_100"], table)
    return {"runs": runs, "lastMonth": last_month}


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--refresh", action="store_true", help="download every source again")
    args = ap.parse_args()

    manifest = fetch_all(args.refresh)
    yc = build_yc(load_yc())
    report = {
        "sources": manifest,
        "yc": yc,
        "ipo": build_ipo(),
        "rates": build_rates(),
        "market": build_runs(),
    }
    SITE_DATA.parent.mkdir(parents=True, exist_ok=True)
    SITE_DATA.write_text(
        "// Generated by pipeline/build.py. Do not edit by hand.\n"
        "window.REPORT = " + json.dumps(report, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"wrote     {SITE_DATA.relative_to(ROOT)}  and {len(list(PROCESSED.glob('*.csv')))} CSVs in data/processed/")


if __name__ == "__main__":
    main()
