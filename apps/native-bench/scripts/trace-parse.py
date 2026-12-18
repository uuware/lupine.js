# Where the time of one thread goes, from an Android atrace text file: for each slice (DrawFrame, prepareTree,
# flush commands, eglSwapBuffers, ...) its own time and its total time, in ms per second of the trace.
#   adb shell atrace -o /data/local/tmp/t.txt -t 6 -a <package> gfx view sched
#   adb pull /data/local/tmp/t.txt
#   python3 apps/native-bench/scripts/trace-parse.py t.txt [thread=RenderThread | a thread id | the pid for main] [top=30]
import collections, re, sys

path = sys.argv[1]
thread = sys.argv[2] if len(sys.argv) > 2 else 'RenderThread'
top = int(sys.argv[3]) if len(sys.argv) > 3 else 30
pat = re.compile(r'^\s*(.+?)-(\d+)\s+\(\s*(\d+)\)\s+\[\d+\]\s+\S+\s+([\d.]+): tracing_mark_write: ([BE])\|?(\d+)?\|?(.*)$')
stacks = collections.defaultdict(list)
total = collections.Counter(); own = collections.Counter(); count = collections.Counter()
frames = 0; first = last = None
for line in open(path, errors='ignore'):
    m = pat.match(line)
    if not m: continue
    name_thread, tid, pid, ts, be, _, name = m.groups()
    if not name_thread.strip().endswith(thread) and thread != tid: continue
    ts = float(ts) * 1000
    first = first or ts; last = ts
    st = stacks[tid]
    if be == 'B':
        st.append([name.strip(), ts, 0.0])
    elif st:
        n, t0, child = st.pop()
        d = ts - t0
        total[n] += d; own[n] += d - child; count[n] += 1
        if st: st[-1][2] += d
        if n.startswith('DrawFrame'): frames += 1
span = (last - first) / 1000 if first else 0
if not span: sys.exit(f'nothing of {thread} in {path}')
print(f'{thread}: {span:.1f} s, frames (DrawFrame*): {frames / span:.1f} a second')
print('own ms a second, times a second, total ms a second, slice')
for n, v in own.most_common(top):
    print(f'  {v / span:7.2f}  {count[n] / span:7.1f}  {total[n] / span:7.2f}  {n[:90]}')
