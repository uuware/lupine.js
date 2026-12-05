import { serverAddress } from '../server';

// The notes are kept by the API of this app (apps/native-demo/api, /api/notes); the address of the server: ../server.ts.
export { serverAddress, setServerAddress } from '../server';
export interface Note {
  id: number;
  text: string;
  created_at: string;
}

const call = async <T>(path: string, body?: object): Promise<T> => {
  const response = await fetch(`${serverAddress()}/api/notes${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const json = await response.json();
  if (json.status !== 'ok') throw new Error(json.message || `${response.status}`);
  return json as T;
};

export const notesApi = {
  list: async () => (await call<{ notes: Note[] }>('')).notes,
  add: async (text: string) => (await call<{ note: Note }>('/add', { text })).note,
  remove: async (id: number) => void (await call('/delete', { id })),
};
