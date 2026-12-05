import { channel } from 'node:diagnostics_channel';
import { performance } from 'node:perf_hooks';

const monotonicNow = () => performance.now();

const observed = new WeakSet();

function payloadBytes(chunk, encoding) {
  if (typeof chunk === 'string')
    return Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : undefined);
  return ArrayBuffer.isView(chunk) ? chunk.byteLength : 0;
}

/**
 * Observe only a finished HTTP response; no request-body listener, no buffering,
 * no socket interception. Bytes are response payload, excluding headers/framing.
 * HEAD and no-body status responses count as zero bytes.
 */
export function observeTrafficResponse(
  request,
  response,
  record,
  clock = Date.now,
  durationClock = monotonicNow,
) {
  if (observed.has(response) || typeof record !== 'function') return;
  observed.add(response);
  const originalWrite = response.write;
  const originalEnd = response.end;
  const route = request.url;
  const started = durationClock();
  let bytes = 0;
  let ending = false;
  function add(chunk, encoding) {
    try {
      bytes += payloadBytes(chunk, encoding);
    } catch {
      // Invalid app arguments are left to the original Node implementation.
    }
  }
  response.write = function (...args) {
    const before = bytes;
    if (!ending) add(args[0], args[1]);
    try {
      return Reflect.apply(originalWrite, this, args);
    } catch (error) {
      bytes = before;
      throw error;
    }
  };
  response.end = function (...args) {
    const before = bytes;
    const wasEnding = ending;
    if (!ending) add(args[0], args[1]);
    ending = true;
    try {
      return Reflect.apply(originalEnd, this, args);
    } catch (error) {
      bytes = before;
      ending = wasEnding;
      throw error;
    }
  };
  response.once('finish', () => {
    try {
      const status = response.statusCode;
      const noBody = request.method === 'HEAD' || status < 200 || status === 204 || status === 304;
      const durationUs = Math.round((durationClock() - started) * 1000);
      record({ at: clock(), status, bytes: noBody ? 0 : bytes, path: route, durationUs });
    } catch {
      // Collection must never change application response or process outcome.
    }
  });
}

/** Node Hosting hooks the native HTTP lifecycle only in its own launched process. */
export function subscribeTrafficHttp(port, record, clock = Date.now, durationClock = monotonicNow) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof record !== 'function')
    throw new Error('Invalid analytics HTTP scope');
  const requests = channel('http.server.request.start');
  const listener = ({ request, response }) => {
    try {
      if (
        request.socket.localPort !== port ||
        request.url?.split('?', 1)[0] === '/__pockethost/ready'
      )
        return;
      observeTrafficResponse(request, response, record, clock, durationClock);
    } catch {
      // Unsupported or foreign HTTP response: leave application unchanged.
    }
  };
  requests.subscribe(listener);
  return () => requests.unsubscribe(listener);
}
