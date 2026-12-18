#!/bin/sh
# How much CPU an Android app takes: % of one core for the whole app and its busiest threads (main, RenderThread, ...),
# over some seconds, from /proc of the phone. For an app as it is (a release build), not only the bench.
#   apps/native-bench/scripts/app-cpu.sh <package> [seconds=10] [serial]
# The app must be running and in front; let it settle a few seconds first. 100 = one core.
PKG=$1; S=${2:-10}; SERIAL=${3:-$ANDROID_SERIAL}
[ -z "$PKG" ] && { echo "usage: app-cpu.sh <package> [seconds] [serial]"; exit 1; }
adb_() { if [ -n "$SERIAL" ]; then adb -s "$SERIAL" "$@"; else adb "$@"; fi; }
PID=$(adb_ shell pidof "$PKG" | tr -d '\r')
[ -z "$PID" ] && { echo "$PKG is not running"; exit 1; }
snap() { adb_ shell "cat /proc/$PID/stat; for f in /proc/$PID/task/*/stat; do cat \$f; done" 2>/dev/null; }
A=$(snap); sleep "$S"; B=$(snap)
python3 - "$S" "$A" "$B" <<'PY'
import sys, re
def parse(text):
    out = {}
    for i, l in enumerate(text.strip().split('\n')):
        m = re.match(r'(\d+) \((.*)\) (.*)', l.strip())
        if not m: continue
        f = m.group(3).split()
        out['TOTAL' if i == 0 else m.group(1) + ' ' + m.group(2)] = int(f[11]) + int(f[12])  # utime + stime, 10 ms ticks
    return out
s = float(sys.argv[1]); a = parse(sys.argv[2]); b = parse(sys.argv[3])
d = {k: b[k] - a.get(k, 0) for k in b}
pct = lambda t: round(t / s, 1)
print('total', pct(d.pop('TOTAL')))
for k, v in sorted(d.items(), key=lambda x: -x[1])[:6]: print(' ', k, pct(v))
PY
