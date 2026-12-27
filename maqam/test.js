// node test.js [رقم البذرة] — يولّد ارتجالات على كل مقام بطبقات وضوضاء مختلفة ويتحقق من النتيجة
const M = require('./engine.js');
(async () => {
  let ok = 0, n = 0, ton = 0; const wrong = {};
  for (const m of M.MAQAMAT) for (const s of process.argv[2] ? [+process.argv[2]] : [1, 2, 3, 4, 5, 6, 7, 8]) {
    const tonic = -1300 + s * 137, x = M.demo(m.id, { seed: s * 91, tonic, seconds: 30, noise: s % 2 ? .06 : 0, drone: s % 3 ? 0 : .08, vib: 5 + s * 2 });
    const r = M.classify(await M.analyse(x, 16000), { whole: true });
    n++; const g = M.MAQAMAT[r.best.m].id, dt = Math.abs((((r.best.t - tonic) % 1200) + 1800) % 1200 - 600);
    if (g === m.id) ok++; else wrong[m.id + '>' + g] = (wrong[m.id + '>' + g] || 0) + 1;
    if (dt <= 30) ton++;
  }
  console.log(`maqam ${ok}/${n}  tonic ${ton}/${n}`, wrong);
  const noise = Float32Array.from({ length: 16000 * 10 }, () => Math.random() - .5);
  const nr = M.classify(await M.analyse(noise, 16000)), sr = M.classify(await M.analyse(new Float32Array(160000), 16000));
  console.log('noise →', nr && nr.best, ' silence →', sr);
  const a = M.demo('rast', { seconds: 40 }), b = M.demo('hijaz', { seconds: 40, tonic: -300 }), j = new Float32Array(a.length * 2); j.set(a); j.set(b, a.length);
  const secs = M.sections(await M.analyse(j, 16000)).map(s => `${s.a / 10}-${s.b / 10} ${s.m < 0 ? '-' : M.MAQAMAT[s.m].id}`);
  console.log('modulation', secs.join(' | '));
  const cover = secs.filter(s => /rast|hijaz/.test(s)).reduce((t, s) => { const [a, b] = s.split(' ')[0].split('-'); return t + (b - a); }, 0);
  console.log('modulation covered', Math.round(cover), 'of 80 s');
  if (cover < 60) process.exitCode = 1;
  if (ok / n < .85 || sr !== null || nr !== null) process.exitCode = 1;
})();
