import { createSignal, onCleanup, onMount } from 'lupine.core';
import { Show } from 'lupine.web';
import { adminCall, AdminPage, bytes, Button, Card, createLoad, duration, KeyValues, Meter } from './ui/admin-ui';

const percent = (used: number, total: number) => (total ? Math.round((used / total) * 100) : 0);

/** numbers of the process that answers and of the host, refreshed every 5 seconds */
export const AdminPerformancePage = () => {
  const data = createLoad(() => adminCall('/server/status'));
  const [details, setDetails] = createSignal('');
  const showDetails = async () => {
    const json = await adminCall('/performance/data');
    setDetails(JSON.stringify(json.results, null, 2));
  };
  onMount(() => {
    const timer = setInterval(() => !document.hidden && data.reload(), 5000);
    onCleanup(() => clearInterval(timer));
  });
  const rows = (d: any): [string, any][] => [
    ['App', `${d.app} · ${d.env || '-'}`],
    ['Process', `pid ${d.pid}, parent ${d.ppid}, up ${duration(d.uptime)}`],
    ['Requests', `${d.requests} in work`],
    [
      'CPU',
      <>
        <Meter percent={d.cpu} /> {d.cpu} %
      </>,
    ],
    ['Event loop delay', `mean ${d.eventLoop.mean} ms · p99 ${d.eventLoop.p99} ms · max ${d.eventLoop.max} ms`],
    [
      'Memory',
      `rss ${bytes(d.memory.rss)} · heap ${bytes(d.memory.heapUsed)} / ${bytes(d.memory.heapTotal)} · external ${bytes(
        d.memory.external
      )}`,
    ],
    ['Host', `${d.hostname} · ${d.platform} · up ${duration(d.hostUptime)}`],
    ['Load', `${d.load.map((n: number) => n.toFixed(2)).join(' / ')} (${d.cpus} CPUs)`],
    [
      'Host memory',
      <>
        <Meter percent={percent(d.totalMem - d.freeMem, d.totalMem)} /> {bytes(d.totalMem - d.freeMem)} of{' '}
        {bytes(d.totalMem)}
      </>,
    ],
    [
      'Disk',
      d.disk ? (
        <>
          <Meter percent={percent(d.disk.total - d.disk.free, d.disk.total)} /> {bytes(d.disk.free)} free of{' '}
          {bytes(d.disk.total)}
        </>
      ) : (
        '-'
      ),
    ],
    ['Node', d.node],
    ['Database', d.db],
  ];
  return (
    <AdminPage>
      <Card title='Status' actions={<Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />}>
        {() => data() && <KeyValues rows={rows(data())} />}
      </Card>
      <Card title='Details' actions={<Button onClick={showDetails}>Load</Button>}>
        <Show when={details}>
          <pre class='adm-log'>{details}</pre>
        </Show>
      </Card>
    </AdminPage>
  );
};
