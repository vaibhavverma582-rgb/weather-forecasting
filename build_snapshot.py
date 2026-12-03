"""Refresh the seven-day forecast and fit per-city, per-variable ensemble weights."""
import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import mean
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent / "dist"
CITIES = {
    "delhi": (28.58, 77.20), "mumbai": (19.08, 72.88),
    "chennai": (13.08, 80.27), "kolkata": (22.57, 88.36),
    "bengaluru": (12.97, 77.59), "hyderabad": (17.39, 78.49),
    "ahmedabad": (23.02, 72.57), "guwahati": (26.14, 91.74),
}
MODELS = {"GFS": "gfs_global", "ECMWF": "ecmwf_ifs025", "ICON": "icon_global"}
DAILY = {"temp": "temperature_2m_max", "low": "temperature_2m_min", "rain": "precipitation_sum", "wind": "wind_speed_10m_max"}
HOURLY = {"temp": "temperature_2m", "low": "temperature_2m", "rain": "precipitation", "wind": "wind_speed_10m"}
TODAY = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
START = TODAY - timedelta(days=36)
END = TODAY - timedelta(days=9)


def fetch(host, path, **params):
    params.update(latitude=",".join(str(lat) for lat, lon in CITIES.values()),
                  longitude=",".join(str(lon) for lat, lon in CITIES.values()),
                  timezone="Asia/Kolkata")
    url = f"https://{host}.open-meteo.com/v1/{path}?" + urlencode(params)
    with urlopen(url, timeout=90) as response:
        rows = json.load(response)
    return dict(zip(CITIES, rows, strict=True))


def daily_values(cube, key, metric):
    grouped = {}
    for stamp, value in zip(cube["time"], cube[key], strict=True):
        grouped.setdefault(stamp[:10], []).append(value)
    agg = {"rain": sum, "low": min}.get(metric, max)
    return {day: agg(values) for day, values in grouped.items()
            if len(values) == 24 and all(v is not None and math.isfinite(v) for v in values)}


def fit(metric, archive, prior):
    field = HOURLY[metric]
    reference = daily_values(archive, field, metric)
    series = [daily_values(prior, f"{field}_previous_day1_{model}", metric)
              for model in MODELS.values()]
    dates = sorted(set(reference).intersection(*series))
    if len(dates) < 14:
        return None
    rows = [(tuple(model[d] for model in series), reference[d]) for d in dates]
    split = len(rows) * 3 // 4
    train, test = rows[:split], rows[split:]
    candidates = [(a/20, b/20, (20-a-b)/20) for a in range(21) for b in range(21-a)]
    candidates.append((1/3, 1/3, 1/3))

    def estimate(values, weights):
        return sum(v*w for v, w in zip(values, weights))

    def objective(weights):
        mse = mean((estimate(v, weights)-y)**2 for v, y in train)
        return mse, sum((w-1/3)**2 for w in weights)

    weights = min(candidates, key=objective)
    model_mae = {name: round(mean(abs(v[i]-y) for v, y in test), 3)
                 for i, name in enumerate(MODELS)}
    return {"mae": round(mean(abs(estimate(v, weights)-y) for v, y in test), 3),
            "baselineMae": round(mean(abs(mean(v)-y) for v, y in test), 3),
            "n": len(test), "trainN": len(train), "weights": dict(zip(MODELS, weights)),
            "modelMae": model_mae, "trainStart": dates[0], "trainEnd": dates[split-1],
            "testStart": dates[split], "testEnd": dates[-1], "reference": "ERA5 reanalysis",
            "leadHours": 24}


def main():
    period = dict(start_date=START.isoformat(), end_date=END.isoformat())
    with ThreadPoolExecutor(max_workers=3) as pool:
        forecast = pool.submit(fetch, "api", "forecast", daily=",".join(DAILY.values()),
                               models=",".join(MODELS.values()), forecast_days=7)
        archive = pool.submit(fetch, "archive-api", "archive", hourly=",".join(dict.fromkeys(HOURLY.values())),
                              models="era5", **period)
        prior = pool.submit(fetch, "previous-runs-api", "forecast", **period,
                            models=",".join(MODELS.values()),
                            hourly=",".join(v+"_previous_day1" for v in dict.fromkeys(HOURLY.values())))
        forecasts, references, priors = forecast.result(), archive.result(), prior.result()
    snapshot = {}
    for city in CITIES:
        evaluation = {key: fit(key, references[city]["hourly"], priors[city]["hourly"])
                      for key in DAILY}
        daily = forecasts[city]["daily"]
        days = []
        for i, day in enumerate(daily["time"]):
            models = {name: {key: daily[f"{field}_{model}"][i] for key, field in DAILY.items()}
                      for name, model in MODELS.items()}
            totals = {}
            for key in DAILY:
                weights = (evaluation[key] or {}).get("weights", {})
                values = [(m[key], weights.get(name, 1)) for name, m in models.items()
                          if m[key] is not None]
                weight = sum(w for v, w in values)
                value = sum(v*w for v, w in values)/weight if weight else (
                    mean(v for v, w in values) if values else None)
                totals[key] = round(value, 1) if value is not None else None
            days.append(dict(date=day, models=models, **totals))
        snapshot[city] = dict(days=days, method="Calibrated blend" if any(evaluation.values())
                              else "Equal-weight blend", evaluation=evaluation,
                              source="Saved forecast", updated=datetime.now(timezone.utc).isoformat(),
                              provider="Open-Meteo", imd="Snapshot uses global models")
    output = ROOT / "snapshot.json"
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(snapshot, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    temporary.replace(output)
    print("Saved", len(snapshot), "cities,", len(days), "days from", daily["time"][0])
    for city, data in snapshot.items():
        print(city, {k: v["n"] if v else None for k, v in data["evaluation"].items()})


if __name__ == "__main__":
    main()
