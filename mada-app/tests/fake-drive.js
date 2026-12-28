// خادم يقلّد ما نستعمله من Drive API v3، مع أعطال تُطلب عبر /_fault?cut=N&e500=N&e401=N&quota=1
const http = require('http'), files = new Map(), sessions = new Map(); let seq = 0, fault = {};
const send = (r, code, body, h = {}) => { r.writeHead(code, { 'Content-Type': 'application/json', ...h }); r.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const add = (meta, body, mime) => { const id = 'f' + (++seq); files.set(id, { ...meta, id, mimeType: mime ?? meta.mimeType, body, createdTime: seq }); return { id }; };
const server = http.createServer((q, r) => { const parts = [];
  q.on('error', () => {}); q.on('data', (d) => { parts.push(d); });
  const u = new URL(q.url, 'http://x'), cutting = q.method === 'PUT' && fault.cut > 0 && +(q.headers['content-length'] ?? 0) > 0;
  if (cutting) { fault.cut--; const s = sessions.get(u.pathname), at = +/bytes (\d+)-/.exec(q.headers['content-range'])[1]; let got = Buffer.alloc(0);
    q.on('data', (d) => { got = Buffer.concat([got, d]); if (got.length >= Math.min(262144, +q.headers['content-length']) && !q.socket.destroyed) { if (at === s.body.length) s.body = Buffer.concat([s.body, got.subarray(0, 262144)]); q.socket.destroy(); } }); return; }
  q.on('end', () => { const body = Buffer.concat(parts), p = u.pathname, method = q.headers['x-http-method-override'] ?? q.method;
    if (p === '/_fault') { fault = Object.fromEntries([...u.searchParams].map(([k, v]) => [k, +v])); return send(r, 200, {}); }
    if (p === '/_dump') return send(r, 200, [...files.values()].map((f) => ({ ...f, body: f.body?.length, text: f.mimeType === 'application/json' ? f.body.toString() : undefined })));
    if (p === '/_copyindex') { const i = [...files.values()].find((f) => f.appProperties?.mada === 'index'); return send(r, 200, add({ ...i, id: undefined }, Buffer.from(u.searchParams.get('text')), 'application/json')); }
    if (p === '/_break') { [...files.values()].find((f) => f.appProperties?.mada === 'index').body = Buffer.from(u.searchParams.get('text')); return send(r, 200, {}); }
    if (!/^Bearer ./.test(q.headers.authorization ?? '')) return send(r, 401, {});
    if (fault.e401 > 0) { fault.e401--; return send(r, 401, { error: { code: 401 } }); }
    if (fault.e500 > 0) { fault.e500--; return send(r, 503, {}); }
    if (p.startsWith('/_up/')) { const s = sessions.get(p), m = /bytes (?:(\d+)-(\d+)|\*)\/(\d+|\*)/.exec(q.headers['content-range']);
      if (m[1] !== undefined) { if (+m[1] !== s.body.length) return send(r, 400, 'offset ' + m[1] + ' != ' + s.body.length); if (m[3] === '*' && body.length % 262144) return send(r, 400, 'chunk size'); s.body = Buffer.concat([s.body, body]); }
      if (m[3] !== '*' && s.body.length === +m[3]) { s.done ??= add(s.meta, s.body, s.mime); return send(r, 200, s.done); }
      return send(r, 308, '', s.body.length ? { Range: 'bytes=0-' + (s.body.length - 1) } : {}); }
    if (p === '/upload/drive/v3/files' && fault.quota) return send(r, 403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } });
    if (p === '/upload/drive/v3/files' && u.searchParams.get('uploadType') === 'resumable') { const at = '/_up/' + (++seq); sessions.set(at, { meta: JSON.parse(body), mime: q.headers['x-upload-content-type'], body: Buffer.alloc(0) }); return send(r, 200, '', { Location: 'http://' + q.headers.host + at }); }
    if (p === '/upload/drive/v3/files') { const edge = '--' + /boundary=(.+)/.exec(q.headers['content-type'])[1], raw = body.toString('latin1').split(edge), bit = (x) => { const i = x.indexOf('\r\n\r\n'); return [x.slice(0, i), Buffer.from(x.slice(i + 4, -2), 'latin1')]; };
      const meta = JSON.parse(bit(raw[1])[1]), [h, b] = bit(raw[2]); return send(r, 200, add(meta, b, /Content-Type: ([^;\r]+)/.exec(h)[1])); }
    if (p === '/drive/v3/files' && method === 'POST') return send(r, 200, add(JSON.parse(body)));
    if (p === '/drive/v3/files' && fault.lag) return send(r, 200, { files: [] });
    if (p === '/drive/v3/files') { const role = /value='(\w+)'/.exec(u.searchParams.get('q'))[1]; return send(r, 200, { files: [...files.values()].filter((f) => !f.trashed && f.appProperties?.mada === role).map((f) => ({ id: f.id })) }); }
    const f = files.get(p.split('/').pop()); if (!f) return send(r, 404, {});
    if (method === 'PATCH') { if (p.startsWith('/upload')) f.body = body; else Object.assign(f, JSON.parse(body)); return send(r, 200, { id: f.id }); }
    if (u.searchParams.get('fields')) return send(r, 200, { trashed: !!f.trashed });
    const g = /bytes=(\d+)-/.exec(q.headers.range ?? ''); return g ? send(r, 206, f.body.subarray(+g[1]), { 'Content-Type': f.mimeType }) : send(r, 200, f.body, { 'Content-Type': f.mimeType });
  }); });
server.listen(+(process.argv[2] ?? 8099), '0.0.0.0', () => console.log('drive on ' + server.address().port));
