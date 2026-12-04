"""Package the same app for opening from disk; native grids use serve_atlas.py."""
import base64
import re
from pathlib import Path

DIST = Path(__file__).resolve().parent / "dist"
html = (DIST / "index.html").read_text(encoding="utf-8")
scripts = re.findall(r'<script defer src="([^"]+)"></script>', html)
html = re.sub(r'<script defer src="[^"]+"></script>', "", html)
style = (DIST / "style.css").read_text(encoding="utf-8-sig")
html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>{style}</style>")
embedded = []
for name in scripts:
    code = (DIST / name).read_text(encoding="utf-8-sig")
    if name == "map.js":
        terrain = base64.b64encode((DIST / "india-terrain.webp").read_bytes()).decode()
        code = code.replace('href:"india-terrain.webp"', f'href:"data:image/webp;base64,{terrain}"')
    if name == "data.js":
        snapshot = (DIST / "snapshot.json").read_text(encoding="utf-8")
        code = code.replace('request("snapshot.json")', f"Promise.resolve({snapshot})")
    embedded.append(f"<script>{code}</script>")
(DIST.parent.parent / "Mausam Atlas.html").write_text(
    html.replace("</body>", "".join(embedded) + "</body>"), encoding="utf-8"
)

