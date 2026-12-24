import assert from 'node:assert/strict';
import test from 'node:test';
import net from 'node:net';
import http from 'node:http';
import { once } from 'node:events';
import { createGateway } from '../../src/modules/host/lan-gateway.mjs';

async function listen(server, bind) {
  server.listen(0, bind);
  await once(server, 'listening');
  return server.address().port;
}

function requestUpgrade(
  bind,
  port,
  {
    route = '/',
    protocol = 'vite-hmr',
    origin = 'same',
    upgrade = 'websocket',
    method = 'GET',
  } = {},
) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: bind, port });
    let text = '';
    socket.setTimeout(2500, () => {
      socket.destroy();
      reject(new Error('Synthetic upgrade timed out'));
    });
    socket.once('error', reject);
    socket.once('connect', () => {
      socket.write(
        [
          method + ' ' + route + ' HTTP/1.1',
          'Host: ' + bind + ':' + port,
          'Connection: Upgrade',
          'Upgrade: ' + upgrade,
          'Sec-WebSocket-Version: 13',
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
          ...(origin === null
            ? []
            : ['Origin: ' + (origin === 'same' ? 'http://' + bind + ':' + port : origin)]),
          ...(protocol === null ? [] : ['Sec-WebSocket-Protocol: ' + protocol]),
          'X-PocketHost-Lan-Proxy: forged',
          'X-PocketHost-Local-Admin-Proxy: forged',
          '',
          '',
        ].join('\r\n'),
      );
    });
    socket.on('data', (chunk) => {
      text += String(chunk);
      if (text.includes('\r\n\r\n')) {
        const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1]);
        socket.destroy();
        resolve(status);
      }
    });
    socket.once('end', () => {
      if (!text.includes('\r\n\r\n')) reject(new Error('Upgrade closed without a response'));
    });
  });
}

test('admin gateway upgrades only same-origin terminal or named Vite browser transports', async (t) => {
  const received = [];
  const peers = new Set();
  const upstream = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });
  upstream.on('upgrade', (req, socket) => {
    peers.add(socket);
    socket.once('close', () => peers.delete(socket));
    received.push({ url: req.url, headers: req.headers });
    socket.end(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
  });
  const upstreamPort = await listen(upstream, '127.0.0.1');
  const gateways = [];
  t.after(async () => {
    for (const socket of peers) socket.destroy();
    for (const server of gateways) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
  });
  for (const [bind, localAdmin] of [
    ['127.0.0.1', false],
    ['127.0.0.2', true],
  ]) {
    const gateway = createGateway({
      bind,
      mask: '255.0.0.0',
      admin: true,
      port: 0,
      testUpstreamPort: upstreamPort,
      localAdmin,
    });
    gateways.push(gateway);
    const port = await listen(gateway, bind);
    const positive = [
      { route: '/?token=synthetic-fixture', protocol: 'vite-hmr' },
      { route: '/', protocol: 'vite-ping' },
      { route: '/terminal/ws', protocol: 'tty' },
    ];
    for (const options of positive) {
      const prior = received.length;
      assert.equal(await requestUpgrade(bind, port, options), 101);
      assert.equal(received.length, prior + 1);
      const peer = received.at(-1);
      assert.equal(peer.url, options.route);
      assert.equal(peer.headers.host, '127.0.0.1:' + upstreamPort);
      assert.equal(peer.headers.origin, 'http://127.0.0.1:' + upstreamPort);
      assert.equal(peer.headers['x-pockethost-local-admin-proxy'], localAdmin ? '1' : undefined);
      assert.equal(peer.headers['x-pockethost-lan-proxy'], localAdmin ? undefined : '1');
    }
    const before = received.length;
    for (const options of [
      { route: '/api/v1/sites' },
      { route: '/', protocol: 'unrelated' },
      { route: '/', protocol: null },
      { route: '/terminal/../ws', protocol: 'tty' },
      { route: '/terminal/%2e%2e/ws', protocol: 'tty' },
      { route: '/terminal/ws', origin: null, protocol: 'tty' },
      { route: '/terminal/ws', origin: 'http://foreign.invalid', protocol: 'tty' },
      { route: '/?token=synthetic-fixture', origin: null },
      { route: '/', upgrade: 'h2c' },
      { route: '/', method: 'POST' },
    ])
      assert.equal(await requestUpgrade(bind, port, options), 403, JSON.stringify(options));
    assert.equal(received.length, before, 'unadmitted traffic reached synthetic upstream');
  }
  const site = createGateway({
    bind: '127.0.0.1',
    mask: '255.0.0.0',
    admin: false,
    port: 0,
    testUpstreamPort: upstreamPort,
  });
  gateways.push(site);
  const sitePort = await listen(site, '127.0.0.1');
  const before = received.length;
  assert.equal(
    await requestUpgrade('127.0.0.1', sitePort, { route: '/terminal/ws', protocol: 'tty' }),
    403,
  );
  assert.equal(received.length, before);
});
