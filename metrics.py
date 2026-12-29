"""Read aggregate counters only. No usernames, process lists or GPU writes."""

import json
import os
import shutil
import subprocess
import time
import ssl
from pathlib import Path


def cpu():
    x = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(x), x[3] + x[4]


def snapshot():
    t, idle = cpu()
    disks = []
    for mount in ("/", "/data"):
        if os.path.isdir(mount):
            u = shutil.disk_usage(mount)
            disks.append(dict(path=mount, total=u.total, used=u.used, free=u.free))
    mem = {
        a.split(":")[0]: int(a.split()[1]) * 1024
        for a in Path("/proc/meminfo").read_text().splitlines()
        if a.startswith(("MemAvailable:", "MemTotal:"))
    }
    gpus = []

    def number(n):
        try:
            return int(float(n))
        except ValueError:
            return None

    try:
        report = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=6,
            stderr=subprocess.DEVNULL,
        )
        for line in report.splitlines():
            i, name, util, used, total, temp, power = map(str.strip, line.split(","))
            gpus.append(
                dict(
                    id=int(i),
                    name=name,
                    util=number(util),
                    used=number(used),
                    total=number(total),
                    temp=number(temp),
                    power=number(power),
                )
            )
    except (OSError, ValueError, subprocess.SubprocessError):
        gpus = []
    time.sleep(0.4)
    t2, idle2 = cpu()
    return dict(
        cpu=round(100 * (1 - (idle2 - idle) / max(t2 - t, 1)), 1),
        mem=mem["MemTotal"],
        free=mem["MemAvailable"],
        disks=disks,
        gpus=gpus,
        stamp=int(time.time()),
    )


def serve():
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import threading

    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain("monitor.crt", "monitor.key")

    class Local(HTTPServer):
        def verify_request(self, request, addr):
            return addr[0] == os.environ["METRICS_CLIENT"]

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            self.request.settimeout(4)
            self.request = ctx.wrap_socket(self.request, server_side=True)
            super().setup()

        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path != "/metrics":
                return self.send_error(404)
            body = json.dumps(current[0]).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    current = [snapshot()]

    def poll():
        while True:
            time.sleep(15)
            try:
                current[0] = snapshot()
            except Exception:
                continue

    threading.Thread(target=poll, daemon=True).start()
    Local((os.environ["METRICS_BIND"], 18769), Handler).serve_forever()


def collect():
    import urllib.request

    target = Path("resources.json")
    state = json.loads(target.read_text()) if target.exists() else {}
    remote = os.environ.get("METRICS_URL")
    if remote and not remote.startswith("https://"):
        raise ValueError("HTTPS required")
    ctx = ssl.create_default_context(cafile=os.environ.get("METRICS_CA"))
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=ctx)
    )
    while True:
        for host in ("A100", "A6000") if remote else ("A100",):
            try:
                if host == "A100":
                    record = snapshot()
                else:
                    with opener.open(remote, timeout=7) as response:
                        record = json.load(response)
                assert isinstance(record["gpus"], list) and "disks" in record
                previous = state.get(host, {})
                samples = previous.get("samples", [])
                if record["stamp"] != previous.get("stamp"):
                    values = [g["util"] for g in record["gpus"] if g["util"] != None]
                    samples.append(
                        [
                            record["stamp"],
                            round(sum(values) / len(values), 1) if values else None,
                        ]
                    )
                state[host] = dict(
                    record,
                    samples=samples[-60:],
                    received=int(time.time()),
                    failed=False,
                )
            except Exception as exc:
                print(host, type(exc).__name__, flush=True)
                state.setdefault(host, {})["failed"] = True
        tmp = target.with_suffix(".tmp")
        tmp.write_text(json.dumps(state))
        tmp.replace(target)
        time.sleep(15)


if __name__ == "__main__":
    import sys

    if sys.argv[1] == "serve":
        serve()
    else:
        collect()
