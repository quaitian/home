// حساب الزمن والكشيدة. دوال بلا حالة عدا NOW.
let NOW = [2000, 1, 1, 0, 0];
const tickNow = (d = new Date()) => { NOW = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]; };
const MON = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const WD = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const WAVES = ['M0 12C60 0 120 6 180 14S310 26 390 6V26H0Z','M0 6C80 20 140 24 210 12S330 2 390 16V26H0Z','M0 18C50 6 90 2 160 8S290 24 390 12V26H0Z','M0 8C70 24 130 20 200 10S320 2 390 18V26H0Z'];
const SEAMS = ['M0 30C90 10 150 40 240 26S350 20 390 30V48C330 40 300 52 220 46S80 34 0 50Z','M0 20C60 34 130 16 210 30S340 40 390 22V34C340 56 270 50 200 44S70 48 0 34Z'];
const COL = {
  ochre: ['var(--ochre)','var(--ink)','مغرة'], brick: ['var(--brick)','var(--white)','قرميد'], mint: ['var(--mint)','var(--ink)','نعناع'],
  green: ['var(--green)','var(--white)','زيتي'], plum: ['var(--plum)','var(--white)','برقوق'], blue: ['var(--blue)','var(--white)','نيلي'] };
const BLANK = { id: 0, c: 'ochre', at: [2000, 1, 1, 0, 0], title: '', body: '', media: [] };
const norm = (t) => t.toLowerCase().replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const utc = (a) => Date.UTC(a[0], a[1] - 1, a[2]);
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayGap = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const addM = (a, n) => { const k = a[0] * 12 + a[1] - 1 + n, y = Math.floor(k / 12), m = k % 12 + 1; return [y, m, Math.min(a[2], dim(y, m))]; };
const NAMES = { y: ['سنة','سنتان','سنوات','سنة'], m: ['شهر','شهران','أشهر','شهراً'], d: ['يوم','يومان','أيام','يوماً'] };
const noun = (n, u) => { const r = n % 100, w = NAMES[u]; return r >= 3 && r <= 10 ? w[2] : r >= 11 ? w[3] : w[0]; };
// كشيدة: توزيع التطويل على مواضع الوصل المستحسنة، سطراً بسطر
const JOIN = 'بتثجحخسشصضطظعغفقكلمنهيئ', MARK = /[\u064B-\u0652\u0670]/;
const spot = (w) => { let best = null, at = 0; const L = [...w].filter((c) => /[\u0621-\u064A]/.test(c)).length; if (L < 3) return null;
  for (let i = 0; i < w.length - 1; i++) { if (!JOIN.includes(w[i])) continue; let j = i + 1; while (MARK.test(w[j] ?? '')) j++; const n = w[j]; if (!n || !/[\u0622-\u064A]/.test(n) || (w[i] === 'ل' && 'اأإآ'.includes(n))) continue;
    const v = ('سشصض'.includes(w[i]) ? 5 : 'ةهدذ'.includes(n) ? 4 : 'اطظلك'.includes(n) ? 3 : 'ريزى'.includes(n) ? 2 : 1) + i / 100 - (i === 0 ? 0.5 : 0) - (w.startsWith('ال') && i < 2 ? 3 : 0); if (v >= at) { at = v; best = j; } }
  return best === null ? null : [best, at]; };
let CTX = null; const wide = (t) => { CTX = CTX ?? document.createElement('canvas').getContext('2d'); CTX.font = "400 16px Alexandria, 'Noto Sans Arabic', sans-serif"; return CTX.measureText(t).width; };
const kashida = (text, W) => text.split('\n').flatMap((para) => {
  const lines = []; let cur = []; for (const w of para.split(/\s+/).filter(Boolean)) { if (cur.length && wide([...cur, w].join(' ')) > W) { lines.push(cur); cur = []; } cur.push(w); }
  const out = lines.map((ws) => { const slots = ws.map((w, i) => { const p = spot(w); return p && { i, at: p[0], v: p[1], n: 0 }; }).filter(Boolean).sort((a, b) => b.v - a.v);
    const make = () => ws.map((w, i) => { const k = slots.find((x) => x.i === i); return k ? w.slice(0, k.at) + 'ـ'.repeat(k.n) + w.slice(k.at) : w; }).join(' ');
    let line = make(); for (let go = true, round = 0; go && round < 5; round++) { go = false; for (const k of slots) { k.n++; const t = make(); if (wide(t) <= W) { line = t; go = true; } else k.n--; } }
    return { text: line, gap: Math.max(0, (W - wide(line)) / Math.max(1, ws.length - 1) - 0.05).toFixed(2) + 'px', wrap: wide(line) > W + 1 ? 'normal' : 'nowrap' }; });
  return [...out, { text: cur.join(' ') || '\u00a0', gap: '0px', wrap: 'normal' }]; });
