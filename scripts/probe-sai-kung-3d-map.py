#!/usr/bin/env python3
"""Probe Lands Department's public individualised 3D Visualisation Map GLTF download."""
from __future__ import annotations
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

INDEX_QUERY = "https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1671676915450_88604/FeatureServer/0/query"
TARGET_SHEET = "8-SW-11D"
REPORT = Path("reports/sai-kung-3d-visualisation-probe.json")
USER_AGENT = "FLYLE-SaiKung-Official3DMapProbe/1.0"

def safe_official_download_url(url: str, sheet: str) -> bool:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or parsed.hostname != "download.map.gov.hk":
        return False
    expected_prefix = f"/api/3d-zip/GLTF/{sheet}.zip"
    return parsed.path == expected_prefix

def query_sheet(sheet: str) -> dict:
    params = {
        "where": f"SHEETNO='{sheet}'",
        "outFields": "OBJECTID,SHEETNO,REVISIONDATE,Format_glTF",
        "returnGeometry": "false",
        "returnDistinctValues": "false",
        "f": "json",
    }
    url = INDEX_QUERY + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=45) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if payload.get("error"):
        raise RuntimeError("Official 3D map index returned an API error: " + json.dumps(payload["error"]))
    features = payload.get("features") or []
    for feature in features:
        attrs = feature.get("attributes") or {}
        if str(attrs.get("SHEETNO", "")).upper() == sheet.upper():
            url = attrs.get("Format_glTF") or attrs.get("FORMAT_GLTF") or attrs.get("Format_GLTF")
            if not url:
                raise RuntimeError("The official index row exists but has no GLTF URL.")
            if not safe_official_download_url(url, sheet):
                raise RuntimeError("The returned GLTF URL did not match the official download host/path.")
            return {
                "sheet": sheet,
                "objectid": attrs.get("OBJECTID"),
                "revision_date": attrs.get("REVISIONDATE"),
                "gltf_url": url,
            }
    raise RuntimeError(f"Official 3D Visualisation Map index contains no row for {sheet}.")

def probe_download(url: str) -> dict:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/zip", "Range": "bytes=0-63"}
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            sample = response.read(64)
            return {
                "status": response.status,
                "content_type": response.headers.get("Content-Type"),
                "content_length": response.headers.get("Content-Length"),
                "content_range": response.headers.get("Content-Range"),
                "content_disposition": response.headers.get("Content-Disposition"),
                "bytes_sampled": len(sample),
                "signature_hex": sample[:8].hex(),
                "looks_like_zip": sample[:2] == b"PK",
                "final_url_host": urllib.parse.urlsplit(response.geturl()).hostname,
            }
    except urllib.error.HTTPError as exc:
        return {"status": exc.code, "error": exc.read(1200).decode("utf-8", "replace")}
    except Exception as exc:
        return {"status": None, "error": repr(exc)}

def main() -> int:
    report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "publisher": "Lands Department, HKSAR",
        "dataset": "3D Visualisation Map (Individualised models), GLTF",
        "target_sheet": TARGET_SHEET,
        "status": "running",
    }
    try:
        row = query_sheet(TARGET_SHEET)
        report["index_record"] = {k:v for k,v in row.items() if k != "gltf_url"}
        report["download_url"] = row["gltf_url"]
        report["download_probe"] = probe_download(row["gltf_url"])
        probe = report["download_probe"]
        if probe.get("looks_like_zip"):
            report["status"] = "download_endpoint_verified"
        else:
            report["status"] = "index_verified_download_probe_incomplete"
    except Exception as exc:
        report["status"] = "failed"
        report["error"] = repr(exc)
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["status"] in {"download_endpoint_verified", "index_verified_download_probe_incomplete"} else 1

if __name__ == "__main__":
    sys.exit(main())
