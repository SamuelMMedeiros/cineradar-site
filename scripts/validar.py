import json
from pathlib import Path

path = Path("data/catalogo.json")
if not path.exists():
    raise SystemExit("data/catalogo.json nao encontrado")
data = json.loads(path.read_text(encoding="utf-8"))
items = data if isinstance(data, list) else data.get("itens") or data.get("items") or []
assert isinstance(items, list), "Catalogo deve ser lista"
print(f"OK: {len(items)} itens validados")
