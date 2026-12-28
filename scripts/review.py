"""Read the Personal API on a hosted runner. Only a sealed report leaves memory."""
import json
import math
import os
import re
import ssl
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from http.client import HTTPSConnection, HTTPException
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from nacl.public import PublicKey, SealedBox

RECIPIENT = PublicKey(bytes.fromhex("53ff6760e00bf8ff67ab3c4566c221b961a4e47fbdad3b7319d949d43a21944b"))
ZONE = ZoneInfo("Asia/Jerusalem")
TOKEN = "/personalapitoken-service/personal-api/personal-api-key/token"
ACTIVITIES = "/activitylist-service/activities/search/activities"
TLS = ssl.create_default_context()


class Problem(Exception):
    """Only fixed diagnostics, never URLs, headers or response bodies."""


def request(path, auth, deadline):
    for attempt in range(2):
        left = deadline - time.monotonic()
        if left < 0.5:
            raise Problem("time budget exceeded")
        conn = HTTPSConnection("personal.connectapi.garmin.com", timeout=min(9, left), context=TLS)
        try:
            conn.request("POST" if path == TOKEN else "GET", path,
                         headers={"Authorization": auth, "Accept": "*/*"})
            res = conn.getresponse()
            if res.status == 200:
                raw = res.read(8_000_001)
                if len(raw) > 8_000_000:
                    raise Problem("oversized response")
                if path == TOKEN:
                    token = raw.strip()
                    if not re.fullmatch(rb"[\w-]+\.[\w-]+\.[\w-]+", token):
                        raise Problem("invalid token response")
                    return "Bearer " + token.decode("ascii")
                try:
                    return json.loads(raw)
                except (ValueError, RecursionError):
                    raise Problem("invalid JSON") from None
            if res.status not in (408, 500, 502, 503, 504) or attempt:
                raise Problem(f"HTTP {res.status}")
        except ssl.SSLError:
            raise Problem("TLS connection failed") from None
        except (OSError, HTTPException):
            if attempt:
                raise Problem("connection failed or timed out") from None
        finally:
            conn.close()
        time.sleep(0.6)


def number(x, low=0, high=1e9):
    if type(x) in (int, float) and low <= x <= high and math.isfinite(x):
        return x
    return None


def obj(x):
    if not isinstance(x, dict):
        raise Problem("unexpected record")
    return x


def optional(row, field):
    value = row.get(field)
    return {} if value is None else obj(value)


def rows(x):
    if not isinstance(x, list) or any(not isinstance(y, dict) for y in x):
        raise Problem("unexpected list")
    return x


def day_of(x):
    if isinstance(x, dict):
        x = x.get("localDate")
    if isinstance(x, str) and re.match(r"^\d{4}-\d\d-\d\d(?:[ T]|$)", x):
        try:
            return date.fromisoformat(x[:10])
        except ValueError:
            pass
    raise Problem("missing or invalid local date")


def activities(get, start, end):
    seen, runs, pilates = set(), [], set()
    for offset in range(0, 1000, 100):
        args = urlencode(dict(start=offset, limit=100, startDate=start, endDate=end))
        page = rows(get(ACTIVITIES + "?" + args))
        if len(page) > 100:
            raise Problem("invalid activity page")
        for a in page:
            kind = obj(a.get("activityType")).get("typeKey")
            if not isinstance(kind, str) or not kind:
                raise Problem("missing activity type")
            kind = kind.lower()
            general = kind in ("other", "fitness_equipment", "cardio", "cardio_training",
                               "indoor_cardio", "indoor_cardio_training", "strength_training",
                               "training", "yoga", "flexibility")
            is_class = "pilates" in kind.split("_") or (general and re.search(
                r"(?<![^\W_])(?:pilates|פילא?טיס)(?![^\W_])", str(a.get("activityName", "")), re.I))
            if not is_class and not {"run", "running"}.intersection(kind.split("_")):
                continue
            day = day_of(a.get("startTimeLocal"))
            if not start <= day <= end:
                continue
            ident = a.get("activityId")
            if type(ident) not in (str, int) or not ident or str(ident) in seen:
                raise Problem("missing or duplicate activity identifier")
            seen.add(str(ident))
            if is_class:
                if day.weekday() in (2, 6):
                    pilates.add(str(day))
                continue
            meters, sec = number(a.get("distance"), 0.01), number(a.get("duration"), 0.01)
            if not meters or not sec:
                raise Problem("incomplete running distance or time")
            runs.append(dict(day=str(day), meters=math.floor(meters + .5), seconds=sec,
                             hr=number(a.get("averageHR"), 1, 255), maxHR=number(a.get("maxHR"), 1, 255),
                             ascent=number(a.get("elevationGain")), load=number(a.get("activityTrainingLoad")),
                             aerobic=number(a.get("aerobicTrainingEffect"), 0, 5),
                             anaerobic=number(a.get("anaerobicTrainingEffect"), 0, 5),
                             ltBpm=number(a.get("lactateThresholdBpm"), 1, 255)))
        if len(page) < 100:
            return dict(runs=sorted(runs, key=lambda r: r["day"]), pilates=sorted(pilates))
    raise Problem("pagination incomplete")


def health(kind, body, start, end):
    if kind == "hrv":
        body = obj(body).get("hrvSummaries")
    elif kind == "wellness":
        body = obj(body).get("data")
    result = {}
    for row in rows(body):
        if kind == "vo2":
            row = optional(row, "generic")
            if not row:
                continue
        day = day_of(row.get("calendarDate"))
        if not start <= day <= end:
            continue
        if str(day) in result:
            raise Problem("duplicate daily measurement")
        if kind == "hrv":
            b = optional(row, "baseline")
            status = row.get("status")
            values = dict(night=number(row.get("lastNightAvg"), 1), week=number(row.get("weeklyAvg"), 1),
                          low=number(b.get("balancedLow"), 1), high=number(b.get("balancedUpper"), 1),
                          status=status if status in ("BALANCED", "UNBALANCED", "LOW", "POOR") else None)
        elif kind == "sleep":
            scores = optional(row, "sleepScores")
            overall = optional(scores, "overall") or optional(scores, "OVERALL")
            values = dict(seconds=number(row.get("sleepTimeSeconds"), 1, 86400),
                          score=number(overall.get("value"), 0, 100),
                          needMinutes=number(optional(row, "sleepNeed").get("actual"), 1, 1440))
        elif kind == "wellness":
            if row.get("includesWellnessData") is False:
                continue
            values = dict(restHR=number(optional(row, "heartRate").get("restingValue"), 1, 255),
                          stress=number(optional(row, "stress").get("avgLevel"), 0, 100),
                          battery=number(optional(row, "bodyBattery").get("latestValue"), 0, 100))
        elif kind == "vo2":
            values = dict(vo2=number(row.get("vo2MaxValue"), 1, 120))
        else:
            raise Problem("unknown measurement")
        result[str(day)] = values
    return result


def collect(get, today):
    first = today - timedelta(days=27)
    week = today - timedelta(days=6)
    fortnight = today - timedelta(days=13)
    query = urlencode(dict(startDate=week, endDate=today))
    sources = {
        "hrv": (f"/hrv-service/hrv/daily/{fortnight}/{today}", fortnight),
        "sleep": ("/sleep-service/sleep/dailySleepSummariesByDate?" + query, week),
        "wellness": ("/usersummary-service/v2/dailysummaries?" + query, week),
        "vo2": (f"/metrics-service/metrics/maxmet/daily/{week}/{today}", week),
    }
    data, gaps = {}, {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = {pool.submit(activities, get, first, today): "activities"}
        jobs.update({pool.submit(get, path): k for k, (path, _) in sources.items()})
        for future in as_completed(jobs):
            k = jobs[future]
            try:
                raw = future.result()
                data[k] = raw if k == "activities" else health(k, raw, sources[k][1], today)
            except Problem as exc:
                gaps[k] = str(exc)
    for k, (_, start) in sources.items():
        if k not in data:
            continue
        records = data[k]
        expected = (today - start).days + 1
        if k == "vo2":
            if not records.get(str(today), {}).get("vo2"):
                gaps[k] = "no estimate today; check latest dated estimate"
        elif len(records) != expected or any(None in r.values() for r in records.values()):
            gaps[k] = "incomplete days or fields; compare with Connect"
    a = data.get("activities")
    if a is not None:
        recent = [r for r in a["runs"] if r["day"] == str(today)]
        if not recent:
            gaps["today"] = "no recorded run in API; verify in Connect"
        elif any(r[v] is None for r in recent for v in ("hr", "maxHR", "ascent", "load", "aerobic", "anaerobic")):
            gaps["today"] = "missing activity metrics"
        if today.weekday() in (2, 6) and str(today) not in a["pilates"]:
            gaps["pilates"] = "verify scheduled class in Connect"
    return {"asOf": str(today), "from": str(first), "data": data, "gaps": gaps}


def seal(report, recipient):
    # A fixed size also hides the number of activities and missing records.
    payload = json.dumps(report, separators=(",", ":"), allow_nan=False).encode()
    if len(payload) > 32768:
        raise Problem("report too large")
    return SealedBox(recipient).encrypt(payload.ljust(32768))


def main():
    now = datetime.now(ZONE)
    if now.date() > date(2027, 2, 26):
        raise Problem("plan ended")
    started = time.monotonic()
    deadline = started + 35
    key = os.environ.pop("GARMIN_API_KEY", "")
    if not re.fullmatch(r"[!-~]{12,8192}", key):
        raise Problem("invalid key format")
    bearer = request(TOKEN, "ApiKey " + key, deadline)
    report = collect(lambda path: request(path, bearer, deadline), now.date())
    report.update(readAt=now.isoformat(timespec="seconds"), elapsedSec=round(time.monotonic() - started, 3),
                  run=int(os.environ["GITHUB_RUN_ID"]), attempt=int(os.environ["GITHUB_RUN_ATTEMPT"]))
    encrypted = seal(report, RECIPIENT)
    with (Path(os.environ["RUNNER_TEMP"]) / "review.sealed").open("xb") as out:
        out.write(encrypted)


if __name__ == "__main__":
    main()
