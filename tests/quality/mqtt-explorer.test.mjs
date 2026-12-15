import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { MqttExplorer, mqttTopic } from '../../src/modules/host/mqtt-explorer.ts';

function fixture(running = true) {
  const calls = [];
  const host = new MqttExplorer(
    () => running,
    (name, args, target) => {
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill() {
          this.emit('close', null);
          return true;
        },
      });
      calls.push({ name, args, target, child });
      if (name === 'mosquitto_pub') child.stdin.on('finish', () => child.emit('close', 0));
      return child;
    },
  );
  return { host, calls };
}
const content = JSON.stringify;
test('topic filters and publish topics are validated', () => {
  assert.equal(mqttTopic('growclip/+/state', true), 'growclip/+/state');
  assert.equal(mqttTopic('#', true), '#');
  for (const value of ['a/#/b', 'a+', 'a/#x', '$share/group/#', 'a\n'])
    assert.throws(() => mqttTopic(value, true));
  for (const value of ['#', 'a/+', '']) assert.throws(() => mqttTopic(value));
});
test('subscription is explicit, bounded and scoped to one session', async () => {
  const { host, calls } = fixture();
  const s = await host.apply('subscribe', content({ filter: '#', qos: 1 }));
  assert.equal(s.state, 'listening');
  assert.deepEqual(calls[0].args, ['-t', '#', '-q', '1', '-F', '%j', '-W', '1800']);
  await assert.rejects(host.apply('subscribe', content({ filter: '#', qos: 0 })));
  assert.throws(() => host.read('foreign'));
  for (let i = 0; i < 105; i++)
    calls[0].child.stdout.write(
      JSON.stringify({ topic: 'demo/state', payload: String(i), qos: 1, retain: 0 }) + '\n',
    );
  const view = host.read(s.id);
  assert.equal(view.messages.length, 100);
  assert.equal(view.messages[0].payload, '5');
  assert.equal(view.dropped, 5);
  await host.apply('stop', content({ id: s.id }));
  assert.equal(host.read(s.id).state, 'closed');
});
test('publish only sends explicit payload using stdin and never while broker unverified', async () => {
  const offline = fixture(false);
  await assert.rejects(
    offline.host.apply(
      'publish',
      content({ topic: 'demo/cmd', payload: 'ON', qos: 0, retain: false }),
    ),
  );
  assert.equal(offline.calls.length, 0);
  const { host, calls } = fixture();
  const receipt = await host.apply(
    'publish',
    content({ topic: 'demo/cmd', payload: '{"state":"ON"}', qos: 1, retain: false }),
  );
  assert.deepEqual(receipt, {
    version: 1,
    published: true,
    topic: 'demo/cmd',
    qos: 1,
    retain: false,
  });
  assert.deepEqual(calls[0].args, ['-t', 'demo/cmd', '-q', '1', '-s']);
  await assert.rejects(
    host.apply(
      'publish',
      content({ topic: 'demo/cmd', payload: 'x', qos: 0, retain: false, host: 'remote' }),
    ),
  );
  assert.equal(calls.length, 1);
});

test('external LAN broker works independently of the local service and binds the session target', async () => {
  const { host, calls } = fixture(false);
  const target = { host: '192.168.0.50', port: 1883 };
  const s = await host.apply('subscribe', content({ filter: 'growclip/#', qos: 1, target }));
  assert.deepEqual(s.target, target);
  assert.deepEqual(calls[0].target, target);
  host.closeLocal();
  assert.equal(host.read(s.id).state, 'listening');
  await assert.rejects(
    host.apply(
      'publish',
      content({
        topic: 'demo/cmd',
        payload: 'ON',
        qos: 1,
        retain: false,
        target: { host: '192.168.0.51', port: 1883 },
      }),
    ),
  );
  const p = await host.apply(
    'publish',
    content({ topic: 'demo/cmd', payload: 'ON', qos: 1, retain: false, target }),
  );
  assert.deepEqual(p.target, target);
  assert.deepEqual(calls[1].target, target);
  await host.apply('stop', content({ id: s.id }));
  assert.equal(host.read(s.id).state, 'closed');
});
test('external target is exact, private numeric IPv4 only, no arbitrary arguments', async () => {
  const { host, calls } = fixture(false);
  for (const target of [
    null,
    { host: '8.8.8.8', port: 1883 },
    { host: 'localhost', port: 1883 },
    { host: '127.0.0.1', port: 1883 },
    { host: '192.168.0.255', port: 1883 },
    { host: '192.168.0.10', port: 80 },
    { host: '192.168.0.10', port: 1883, extra: true },
    { host: '192.168.0.10', port: '1883' },
    { host: '192.168.0.10 -t #', port: 1883 },
  ]) {
    await assert.rejects(host.apply('subscribe', content({ filter: '#', qos: 0, target })));
    await assert.rejects(
      host.apply(
        'publish',
        content({ topic: 'demo/cmd', payload: 'x', qos: 0, retain: false, target }),
      ),
    );
  }
  assert.equal(calls.length, 0);
});
