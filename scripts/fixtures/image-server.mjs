import http from 'node:http';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';
const pending = new Set();
let released = false;
let available = true;
let moderationScore = 0.01;
let moderationAvailable = true;
const image = (response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ data: [{ b64_json: png }] }));
};

http.createServer(async (request, response) => {
  if (request.url?.startsWith('/control/moderation/')) {
    const mode=request.url.split('/').at(-1);
    moderationAvailable=mode!=='unavailable';
    moderationScore=mode==='block'?0.99:mode==='review'?0.5:0.01;
    response.end('{}'); return;
  }
  if (request.url === '/classify') {
    for await (const chunk of request) { void chunk; }
    if (!moderationAvailable) {response.writeHead(503); response.end('{}'); return;}
    response.end(JSON.stringify({valid_image:true,nsfw_score:moderationScore})); return;
  }
  if (request.url === '/control/unavailable') { available = false; response.end('{}'); return; }
  if (request.url === '/control/available') { available = true; response.end('{}'); return; }
  if (request.url === '/control/release') {
    released = true;
    for (const held of pending) image(held);
    pending.clear();
    response.end('{}');
    return;
  }
  if (request.url === '/control/reset') { released = false; response.end('{}'); return; }
  if (request.url === '/v1/models') {
    response.end(JSON.stringify({ data: available ? [{ id: 'sd-cpp-local' }] : [] }));
    return;
  }
  if (request.url !== '/v1/images/generations') { response.writeHead(404); response.end(); return; }
  if (!available) { response.writeHead(503); response.end('no model loaded'); return; }
  let raw = '';
  for await (const chunk of request) raw += chunk;
  const body = JSON.parse(raw);
  if (body.n !== 1 || body.size !== '512x512' || body.output_format !== 'png') {
    response.writeHead(400);
    response.end('invalid adapter request');
    return;
  }
  if (body.prompt.includes('fixture-fail')) { response.writeHead(503); response.end('fixture failure'); return; }
  if (body.prompt.includes('fixture-hold') && !released) {
    pending.add(response);
    response.on('close', () => pending.delete(response));
    return;
  }
  image(response);
}).listen(1234, '0.0.0.0');