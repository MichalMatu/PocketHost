import http from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Assigned PORT required');
const page = readFileSync(new URL('./index.html', import.meta.url));

http
  .createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/__pockethost/ready') {
      response.setHeader('X-PocketHost-Ready', process.env.POCKETHOST_READINESS_NONCE ?? '');
      response.end('ready');
    } else if (request.method === 'GET' && request.url === '/') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(page);
    } else {
      response.writeHead(404).end();
    }
  })
  .listen(port, '127.0.0.1');
