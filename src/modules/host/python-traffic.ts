import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkedDirectory } from './node-runit-storage.ts';
import { observeTrafficResponse } from './traffic-http.mjs';
import { createTrafficRecorder, trafficProcessIdentity } from './traffic-store.mjs';
import { readOwnedTraffic } from './traffic-runtime.ts';

type Recorder = NonNullable<ReturnType<typeof createTrafficRecorder>>;
const collectors = new Map<string, Recorder>();

function location(folder: string) {
  const id = path.basename(folder);
  if (!/^python-[a-f0-9]{32}$/.test(id)) throw new RangeError('Invalid Python traffic project');
  checkedDirectory(folder);
  return { id, root: path.join(folder, '.traffic-v1') };
}

/** Called only after the LAN origin has resolved the exact owned running target.
 * The existing response observer counts finished HTTP responses without buffering.
 */
export function observePythonTraffic(
  folder: string,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { id, root } = location(folder);
  let recorder = collectors.get(folder);
  if (!recorder) {
    recorder = createTrafficRecorder(root, id) ?? undefined;
    if (!recorder) return;
    collectors.set(folder, recorder);
  }
  observeTrafficResponse(request, response, recorder.record);
}

/** The collector belongs to the LAN gateway process, not to the Python PID.
 * An inactive or unverified listener can only expose historical aggregates.
 */
export function readPythonTraffic(folder: string, url: string, listening: boolean) {
  const { id, root } = location(folder);
  return readOwnedTraffic(id, url, listening ? trafficProcessIdentity() : null, root);
}

export async function closePythonTraffic(folder: string) {
  const recorder = collectors.get(folder);
  if (!recorder) return;
  await recorder.close();
  if (collectors.get(folder) === recorder) collectors.delete(folder);
}

export async function closePythonTrafficPool(projectRoot: string) {
  await Promise.all(
    [...collectors.keys()]
      .filter((folder) => path.dirname(folder) === projectRoot)
      .map(closePythonTraffic),
  );
}
