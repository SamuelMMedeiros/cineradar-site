import argparse
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path


def fetch_json(url: str, payload: dict | None = None, timeout: int = 15) -> dict | None:
    headers = {"User-Agent": "CineRadar-Bot/1.0", "Accept": "application/json"}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def enrich_anilist(title: str) -> dict | None:
    query = """
    query ($search: String) {
      Media(search: $search, type: ANIME) {
        description(asHtml: false)
        genres
        seasonYear
        coverImage { large }
      }
    }
    """
    res = fetch_json("https://graphql.anilist.co", {"query": query, "variables": {"search": title}})
    media = (res or {}).get("data", {}).get("Media")
    if not media:
        return None
    desc = (media.get("description") or "").replace("<br>", " ").strip()
    return {
        "sinopse": desc,
        "generos": media.get("genres") or [],
        "ano": media.get("seasonYear") or "",
        "poster": (media.get("coverImage") or {}).get("large") or "",
    }


def enrich_tmdb(title: str, kind: str, api_key: str) -> dict | None:
    endpoint = "movie" if kind == "filme" else "tv"
    qs = urllib.parse.urlencode({"api_key": api_key, "language": "pt-BR", "query": title})
    res = fetch_json(f"https://api.themoviedb.org/3/search/{endpoint}?{qs}")
    results = (res or {}).get("results") or []
    if not results:
        return None
    top = results[0]
    poster_path = top.get("poster_path") or ""
    date_val = top.get("release_date") or top.get("first_air_date") or ""
    return {
        "sinopse": top.get("overview") or "",
        "ano": date_val[:4],
        "poster": f"https://image.tmdb.org/t/p/w500{poster_path}" if poster_path else "",
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-dir", required=True)
    args = parser.parse_args()

    cat_path = Path(args.repo_dir) / "data" / "catalogo.json"
    if not cat_path.exists():
        return

    raw = json.loads(cat_path.read_text(encoding="utf-8"))
    items = raw if isinstance(raw, list) else raw.get("itens") or raw.get("items") or []
    tmdb_key = os.getenv("TMDB_API_KEY", "").strip()

    for item in items:
        kind = str(item.get("tipo", "")).lower()
        title = str(item.get("titulo", "")).strip()
        if not title:
            continue

        meta = None
        if kind == "anime" and (not item.get("sinopse") or not item.get("poster")):
            meta = enrich_anilist(title)
            time.sleep(0.7)
        elif kind in {"filme", "serie"} and tmdb_key and (not item.get("sinopse") or not item.get("poster")):
            meta = enrich_tmdb(title, kind, tmdb_key)
            time.sleep(0.25)

        if meta:
            if not item.get("sinopse") and meta.get("sinopse"):
                item["sinopse"] = meta["sinopse"]
            if not item.get("generos") and meta.get("generos"):
                item["generos"] = meta["generos"]
            if not item.get("ano") and meta.get("ano"):
                item["ano"] = meta["ano"]
            if meta.get("poster"):
                item["poster"] = meta["poster"]

    tmp_path = cat_path.with_suffix(".json.tmp")
    payload = items if isinstance(raw, list) else {**raw, "itens": items}
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp_path.replace(cat_path)


if __name__ == "__main__":
    main()
