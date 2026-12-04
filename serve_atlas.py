"""Run the dashboard with a same-origin UCAR grid relay: python serve_atlas.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import urlopen


DATASETS = {"gfs25": "Global_0p25deg", "gfs50": "Global_0p5deg"}
ROOT = Path(__file__).resolve().parent / "dist"


class AtlasHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if not url.path.startswith("/grids/"):
            return super().do_GET()
        product = DATASETS.get(url.path.removeprefix("/grids/"))
        if (not product and url.path != "/grids/hycom") or len(url.query) > 2500:
            return self.send_error(400)
        target = f"https://thredds.ucar.edu/thredds/ncss/grid/grib/NCEP/GFS/{product}/Best?{url.query}"
        if url.path == "/grids/hycom":
            target = "https://ncss.hycom.org/thredds/ncss/grid/FMRC_ESPC-D-V02_ice/FMRC_ESPC-D-V02_ice_best.ncd?" + url.query
        try:
            with urlopen(target, timeout=30) as response:
                content = response.read(4_000_001)
            if len(content) > 4_000_000 or not content.startswith(b"CDF"):
                return self.send_error(502, "Invalid grid subset")
        except (HTTPError, URLError, TimeoutError) as exc:
            return self.send_error(502, "Forecast grid service unavailable")
        self.send_response(200)
        self.send_header("Content-Type", "application/x-netcdf")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "public, max-age=900")
        if self.headers.get("Origin") == "null":
            self.send_header("Access-Control-Allow-Origin", "null")
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    print("Mausam Atlas at http://127.0.0.1:8767", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8767), partial(AtlasHandler, directory=ROOT)).serve_forever()

