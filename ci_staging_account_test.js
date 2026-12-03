const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync('staging-account.js', 'utf8');

function fixture(hash, replies) {
  const requests = [];
  const nodes = new Map();
  const document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, {
        hidden: true, value: '', textContent: '', button: {},
        querySelector() { return this.button; },
        addEventListener(_, callback) { this.submit = () => callback({ preventDefault() {} }); },
        reset() {},
      });
      return nodes.get(id);
    },
  };
  const get = id => document.getElementById(id);
  get('new-password').value = get('repeat-password').value = 'synthetic-password';
  get('recover-email').value = 'control@example.invalid';
  let cleaned;
  vm.runInNewContext(script, {
    document, URLSearchParams, encodeURIComponent,
    location: { hash, pathname: '/acceso', origin: 'https://staging.example.invalid' },
    history: { replaceState(_, __, path) { cleaned = path; } },
    authConfig: { origin: 'https://auth.example.invalid', key: 'sb_publishable_test' },
    async fetch(url, init) {
      requests.push({ url, ...init, body: JSON.parse(init.body) });
      const [status, body] = replies.shift();
      return { status, ok: status >= 200 && status < 300, async json() { return body; } };
    },
  });
  return { get, requests, cleaned };
}

(async () => {
  const token = 'synthetic_token_without_real_access';
  const invite = fixture('#type=invite&token_hash=' + token, [
    [200, { access_token: 'synthetic-session' }], [422], [200],
  ]);
  assert.equal(invite.cleaned, '/acceso');
  assert.equal(invite.requests.length, 0);
  await invite.get('set-password').submit();
  await invite.get('set-password').submit();
  assert.deepEqual(invite.requests.map(req => req.method), ['POST', 'PUT', 'PUT']);
  assert.equal(invite.requests[0].body.type, 'invite');
  assert.equal(invite.requests[1].headers.Authorization, 'Bearer synthetic-session');
  assert.equal(invite.requests[1].body.password, 'synthetic-password');
  assert.match(invite.get('account-status').textContent, /Contraseña guardada/);

  const recovery = fixture('#type=recovery&token_hash=' + token, [
    [200, { access_token: 'synthetic-recovery-session' }], [200],
  ]);
  await recovery.get('set-password').submit();
  assert.equal(recovery.requests[0].body.type, 'recovery');
  assert.match(recovery.get('account-status').textContent, /Contraseña guardada/);

  const expired = fixture('#type=recovery&token_hash=' + token, [[403]]);
  await expired.get('set-password').submit();
  assert.equal(expired.requests.length, 1);
  assert.equal(expired.get('set-password').hidden, true);
  assert.equal(expired.get('recover').hidden, false);
  const invalid = fixture('#type=signup&token_hash=' + token, [[200]]);
  assert.equal(invalid.get('set-password').hidden, true);
  await invalid.get('recover').submit();
  assert.match(invalid.requests[0].url, /\/recover\?redirect_to=/);
  assert.equal(invalid.requests[0].body.email, 'control@example.invalid');
  console.log('PASS Staging: invitación, reintento sin consumir de nuevo el enlace, enlace expirado y solicitud de recuperación.');
})().catch(error => { console.error(error); process.exitCode = 1; });
