#!/usr/bin/env python3
"""SP2's measurement again, for Gate B (app/st4-speed-check only, never merged; docs/spikes/SP2.md). Installs the APK, then for each Lab state: cold starts by its link,
the probe's line read from logcat, `am start`'s TotalTime beside it; p50, p75, p95; the APK's and
its bundle's sizes; the app's memory after Home; the probe's network check. JSON and Markdown in
--out, the Markdown also printed and added to the job's summary."""

import argparse
import json
import os
import re
import statistics
import subprocess
import sys
import time
import zipfile

PACKAGE = "com.monbro.app"
STATES = ["B04-prix-du-jour", "B11-plusieurs-prix", "B28-mes-paiements", "M08-longue-liste", "M18-vue-d-ensemble"]
WARMUP = 2
RUNS = 20
WAIT = 40
LINE = re.compile(r"SP2 (\S+) (.*)")


def adb(*args, check=True, timeout=120):
    result = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=timeout)
    if check and result.returncode != 0:
        raise SystemExit(f"adb {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def fields(text):
    return {k: v for k, v in (pair.split("=", 1) for pair in text.split() if "=" in pair)}


EPOCH = re.compile(r"^\s*(\d+\.\d+)\s")


def wait_for(prefix, deadline):
    """The probe's line for `prefix`, with the wall time from the system's START line for the app
    to the probe's line, both from logcat's own clock (`-v epoch`)."""
    while time.monotonic() < deadline:
        out = adb("logcat", "-d", "-v", "epoch", check=False)
        started = None
        for line in out.splitlines():
            stamp = EPOCH.match(line)
            if "START u0" in line and PACKAGE in line and stamp:
                started = float(stamp.group(1))
            m = LINE.search(line)
            if m and m.group(1) == prefix and "ReactNativeJS" in line:
                found = fields(m.group(2))
                if started is not None and stamp:
                    found["wall"] = str(round((float(stamp.group(1)) - started) * 1000))
                return found, out
        time.sleep(0.25)
    return None, adb("logcat", "-d", check=False)[-20000:]


def drop_caches(rooted):
    if rooted:
        adb("shell", "sync; echo 3 > /proc/sys/vm/drop_caches", check=False)


def start(link):
    adb("shell", "am", "force-stop", PACKAGE)
    adb("logcat", "-c", check=False)
    out = adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", f"'{link}'", PACKAGE)
    m = re.search(r"TotalTime:\s*(\d+)", out)
    return int(m.group(1)) if m else -1


def sh(cmd):
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    print(f"+ {cmd} -> {result.returncode} {result.stderr.strip()}")
    return result.returncode == 0


def iface():
    out = subprocess.run(["ip", "route", "show", "default"], capture_output=True, text=True).stdout.split()
    return out[out.index("dev") + 1] if "dev" in out else "eth0"


def throttle(on, delay="125ms", rate="1500kbit"):
    """The runner's own link shaped both ways with netem (the emulator's traffic leaves through it):
    `delay` each way, so twice that a round trip, and `rate`. adb stays on loopback, unshaped. The
    inbound side goes through ifb0, redirected from whichever ingress qdisc the runner already has
    (run 48125280653 found one: adding another failed with "Exclusivity flag on")."""
    dev = iface()
    if on:
        sh(f"tc qdisc show dev {dev}")
        existing = subprocess.run(["tc", "qdisc", "show", "dev", dev], capture_output=True, text=True).stdout
        ok = sh("sudo modprobe ifb numifbs=1") and sh("sudo ip link set dev ifb0 up")
        ok = ok and sh(f"sudo tc qdisc add dev {dev} root netem delay {delay} rate {rate}")
        redirect = "protocol all matchall action mirred egress redirect dev ifb0"
        if "clsact" in existing:
            ok = ok and sh(f"sudo tc filter add dev {dev} ingress {redirect}")
        else:
            if "ingress ffff:" not in existing:
                ok = ok and sh(f"sudo tc qdisc add dev {dev} handle ffff: ingress")
            ok = ok and sh(f"sudo tc filter add dev {dev} parent ffff: {redirect}")
        ok = ok and sh(f"sudo tc qdisc add dev ifb0 root netem delay {delay} rate {rate}")
        sh(f"tc qdisc show dev {dev}")
        sh("tc qdisc show dev ifb0")
        return ok
    sh(f"sudo tc qdisc del dev {dev} root")
    sh("sudo tc qdisc del dev ifb0 root")
    return False


def pct(values, p):
    ordered = sorted(values)
    if not ordered:
        return None
    k = (len(ordered) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(ordered) - 1)
    return round(ordered[lo] + (ordered[hi] - ordered[lo]) * (k - lo))


def measure(state, rooted, out):
    rows, failures = [], []
    for i in range(WARMUP + RUNS):
        # Stop the app before dropping the caches: the kernel keeps the pages a live process maps,
        # so dropping them under the last start's process left the app's files cached (runs 1 to 3).
        adb("shell", "am", "force-stop", PACKAGE)
        drop_caches(rooted)
        cached = re.search(r"^Cached:\s*(\d+)", adb("shell", "cat", "/proc/meminfo", check=False), re.M)
        time.sleep(1)
        total = start(f"monbro://lab/{state}")
        found, log = wait_for(state, time.monotonic() + WAIT)
        if found is None:
            failures.append(i)
            with open(os.path.join(out, f"{state}-{i}-logcat.txt"), "w", encoding="utf-8") as f:
                f.write(log)
            continue
        if i >= WARMUP:
            row = {k: int(v) if re.fullmatch(r"-?\d+", v) else v for k, v in found.items()}
            row["total_time"] = total
            row["cached_kb"] = int(cached.group(1)) if cached else -1
            rows.append(row)
    summary = {"state": state, "runs": len(rows), "failures": failures, "rows": rows}
    for key in ["wall", "useful", "painted", "runtime", "bundle", "end", "total_time"]:
        values = [r[key] for r in rows if isinstance(r.get(key), int) and r[key] >= 0]
        if values:
            summary[key] = {"p50": pct(values, 0.5), "p75": pct(values, 0.75), "p95": pct(values, 0.95),
                            "min": min(values), "max": max(values), "mean": round(statistics.mean(values))}
    summary["resources"] = sorted({r.get("resources") for r in rows}, key=str)
    return summary


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--label", required=True)
    parser.add_argument("--throttle", action="store_true")
    args = parser.parse_args()
    out = os.path.join(args.out, args.label)
    os.makedirs(out, exist_ok=True)
    adb("wait-for-device")
    adb("root", check=False)
    time.sleep(3)
    adb("wait-for-device")
    rooted = adb("shell", "id", "-u", check=False).strip() == "0"
    adb("install", "-r", args.apk, timeout=600)
    with zipfile.ZipFile(args.apk) as apk:
        bundle = next((i.file_size for i in apk.infolist() if i.filename == "assets/index.android.bundle"), -1)
    device = {
        "model": adb("shell", "getprop", "ro.product.model").strip(),
        "sdk": adb("shell", "getprop", "ro.build.version.sdk").strip(),
        "cores": adb("shell", "nproc", check=False).strip(),
        "memtotal": adb("shell", "grep", "MemTotal", "/proc/meminfo", check=False).strip(),
        "rooted_drop_caches": rooted,
        "avd": [line.strip() for path in [os.path.expanduser("~/.android/avd/test.avd/config.ini")]
                if os.path.exists(path) for line in open(path) if line.startswith(("hw.ramSize", "hw.cpu.ncore"))],
    }
    results = {"label": args.label, "device": device, "apk_bytes": os.path.getsize(args.apk),
               "bundle_bytes": bundle, "states": []}
    results["throttled"] = throttle(True) if args.throttle else False
    for state in STATES:
        results["states"].append(measure(state, rooted, out))
        if state == STATES[0]:
            mem = adb("shell", "dumpsys", "meminfo", PACKAGE, check=False)
            m = re.search(r"TOTAL PSS:\s*(\d+)", mem) or re.search(r"TOTAL\s+(\d+)", mem)
            results["home_pss_kb"] = int(m.group(1)) if m else -1
            with open(os.path.join(out, "meminfo.txt"), "w", encoding="utf-8") as f:
                f.write(mem)
    if args.throttle:
        throttle(False)
    with open(os.path.join(out, "results.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    lines = [f"## SP2: {args.label}", "", f"Device: {json.dumps(device)}",
             f"APK {results['apk_bytes']} bytes; bundle {bundle} bytes; Home's total PSS {results['home_pss_kb']} kB", "",
             f"Throttled (netem on the runner's link): {results['throttled']}", "",
             "| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |",
             "|---|---|---|---|---|---|---|"]
    for s in results["states"]:
        u = s.get("useful", {})
        w = s.get("wall", {})
        lines.append(f"| {s['state']} | {s['runs']} (failed {len(s['failures'])}) | {w.get('p50')}/{w.get('p75')}/{w.get('p95')} | "
                     f"{u.get('p50')}/{u.get('p75')}/{u.get('p95')} | {s.get('painted', {}).get('p75')} | "
                     f"{s.get('total_time', {}).get('p75')} | {s['resources']} |")
    for s in results["states"]:
        lines += ["", f"Raw rows, {s['state']}:"] + [json.dumps(r, sort_keys=True) for r in s["rows"]]
    text = "\n".join(lines)
    print(text)
    with open(os.path.join(out, "results.md"), "w", encoding="utf-8") as f:
        f.write(text)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    sys.exit(main())
