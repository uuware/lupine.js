let started = false;
/**
 * Development: the page reloads when the build changes (a WebSocket to /debug/client of the server). lupine.web starts it
 * by itself when NODE_ENV of the env file is development (bindRouter); calling it again does nothing.
 */
export const debugWatch = (_port?: number) => {
  if (started) return;
  started = true;
  let flag = 0;
  const connect = () => {
    console.log('Creating debug-watch socket');
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${location.host}/debug/client`);
    window.addEventListener('beforeunload', () => {
      socket.close();
    });
    socket.onopen = () => {
      socket.send(JSON.stringify({ message: 'get-flag' }));
    };
    socket.onmessage = (message) => {
      try {
        const jsonData = JSON.parse(message.data);
        console.log('Debug socket message:', jsonData);
        if (jsonData && jsonData.flag) {
          if (!flag) {
            flag = jsonData.flag;
          } else if (flag !== jsonData.flag) {
            document.location.reload();
          }
        }
      } catch {}
    };
    socket.onclose = () => {
      console.log('Debug socket close.');
      setTimeout(connect, 3000);
    };
  };
  connect();
};
