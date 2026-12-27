const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const http = require('node:http');
const path = require('node:path');

test('le serveur limite les ressources à l’interface et ne charge pas le tableur', async t => {
  const local = http.createServer();
  local.listen(0, '127.0.0.1');
  await once(local, 'listening');
  const port = local.address().port;
  await new Promise(resolve => local.close(resolve));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { PORT: String(port), APP_PASSWORD: 'test' }
  });
  t.after(() => child.kill());
  await once(child.stdout, 'data');
  const read = route => fetch('http://127.0.0.1:' + port + route);
  const html = await (await read('/')).text();
  assert.ok(html.includes('id="quickMilkTime"'));
  assert.ok(!html.includes('seed.js'));
  for (const route of ['/styles.css?v=3', '/app.js?v=3', '/icon-192.png', '/manifest.webmanifest']) {
    assert.equal((await read(route)).status, 200);
  }
  for (const route of ['/seed.js', '/non-defini', '/README.md', '/server.js', '/test/model.test.js']) {
    assert.equal((await read(route)).status, 404);
  }
});
