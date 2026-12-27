// محرك كشف المقام: صوت خام ← نغمة كل 100 مللي ثانية ← توزيع النغمات ← أفضل مقام ودرجة ركوز.
// يعمل في المتصفح (window.Maqam) وفي Node (module.exports) دون مكتبات.
(root => {
  // كل درجة: [البعد عن الركوز بالسنت، وزنها]. الجنس الأول أثقل لأنه هوية المقام.
  const MAQAMAT = [
    { id: 'rast', name: 'راست', feel: 'وقار واتزان', jins: 'راست', deg: [[0, 1], [200, .6], [350, .7], [500, .6], [700, .8], [900, .4], [1000, .2], [1050, .3]] },
    { id: 'bayati', name: 'بياتي', feel: 'دفء وشجن', jins: 'بياتي', deg: [[0, 1], [150, .65], [300, .7], [500, .8], [700, .5], [800, .35], [1000, .4]] },
    { id: 'sikah', name: 'سيكاه', feel: 'روحانية وطرب', jins: 'سيكاه', deg: [[0, 1], [150, .6], [350, .8], [550, .5], [700, .5], [850, .35], [1050, .35]] },
    { id: 'huzam', name: 'هزام', feel: 'روحانية وطرب', jins: 'سيكاه', deg: [[0, 1], [150, .6], [350, .8], [450, .6], [750, .6], [850, .35], [1050, .35]] },
    { id: 'saba', name: 'صبا', feel: 'حزن عميق', jins: 'صبا', deg: [[0, 1], [150, .65], [300, .8], [400, .65], [700, .4], [800, .4], [1000, .4]] },
    { id: 'hijaz', name: 'حجاز', feel: 'حنين وطابع شرقي', jins: 'حجاز', deg: [[0, 1], [100, .65], [400, .7], [500, .8], [700, .5], [800, .3], [1000, .4]] },
    { id: 'nahawand', name: 'نهاوند', feel: 'رومانسية', jins: 'نهاوند', deg: [[0, 1], [200, .6], [300, .7], [500, .6], [700, .8], [800, .4], [1000, .25], [1100, .3]] },
    { id: 'nawathar', name: 'نوا أثر', feel: 'شجن ودراما', jins: 'نكريز', deg: [[0, 1], [200, .6], [300, .7], [600, .65], [700, .8], [800, .4], [1100, .4]] },
    { id: 'ajam', name: 'عجم', feel: 'فرح وقوة', jins: 'عجم', deg: [[0, 1], [200, .6], [400, .7], [500, .6], [700, .8], [900, .4], [1100, .35]] },
    { id: 'kurd', name: 'كرد', feel: 'عاطفة ورقة', jins: 'كرد', deg: [[0, 1], [100, .65], [300, .7], [500, .8], [700, .5], [800, .35], [1000, .4]] },
    { id: 'nakriz', name: 'نكريز', feel: 'شجن وحماسة', jins: 'نكريز', deg: [[0, 1], [200, .6], [300, .7], [600, .65], [700, .8], [900, .4], [1000, .4]] },
    { id: 'suznak', name: 'سوزناك', feel: 'وقار يشوبه حنين', jins: 'راست', deg: [[0, 1], [200, .6], [350, .7], [500, .6], [700, .8], [800, .4], [1100, .4]] },
    { id: 'nairuz', name: 'نيروز', feel: 'وقار ودفء', jins: 'راست', deg: [[0, 1], [200, .6], [350, .7], [500, .6], [700, .8], [850, .4], [1000, .4]] },
    { id: 'shuri', name: 'بياتي شوري', feel: 'دفء وحنين', jins: 'بياتي', deg: [[0, 1], [150, .65], [300, .7], [500, .8], [600, .45], [900, .4], [1000, .4]] },
    { id: 'iraq', name: 'عراق', feel: 'سكينة وروحانية', jins: 'سيكاه', deg: [[0, 1], [150, .6], [350, .8], [500, .6], [650, .5], [850, .35], [1050, .35]] },
    { id: 'hijazkar', name: 'حجاز كار', feel: 'فخامة وطابع شرقي', jins: 'حجاز', deg: [[0, 1], [100, .65], [400, .7], [500, .7], [700, .7], [800, .4], [1100, .45]] },
    { id: 'zanjaran', name: 'زنجران', feel: 'بهجة شعبية', jins: 'حجاز', deg: [[0, 1], [100, .65], [400, .7], [500, .8], [700, .5], [900, .4], [1000, .4]] },
    { id: 'murassa', name: 'نهاوند مرصع', feel: 'رومانسية وشجن', jins: 'نهاوند', deg: [[0, 1], [200, .6], [300, .7], [500, .8], [600, .5], [900, .4], [1000, .4]] },
    { id: 'atharkurd', name: 'أثر كرد', feel: 'توتر ودراما', jins: 'كرد', deg: [[0, 1], [100, .65], [300, .7], [600, .65], [700, .8], [800, .4], [1100, .4]] },
    { id: 'lami', name: 'لامي', feel: 'حزن عراقي', jins: 'كرد', deg: [[0, 1], [100, .65], [300, .7], [500, .8], [600, .5], [800, .4], [1000, .4]] },
  ];
  const N = 120, STEP = 10; // 120 خانة × 10 سنت = أوكتاف
  const HOP = .1;           // ثانية بين كل قياسين
  const REF = 261.6256;     // دو الوسطى = صفر سنت
  const mod = (a, n) => ((a % n) + n) % n;

  function makeFFT(n) {
    const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    return (re, im) => {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let s = 2; s <= n; s *= 2) {
        const h = s / 2, k = n / s;
        for (let i = 0; i < n; i += s) for (let j = 0; j < h; j++) {
          const c = cos[j * k], d = sin[j * k], a = i + j, b = a + h;
          const x = re[b] * c + im[b] * d, y = im[b] * c - re[b] * d;
          re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
        }
      }
    };
  }

  // يعيد دالة تقيس النغمة الأبرز في إطار: {c: سنت من دو الوسطى أو null، w: وضوحها، e: الطاقة}
  function makePitch(sr) {
    const win = 2 ** Math.round(Math.log2(sr * .256)), n = win * 2, fft = makeFFT(n);
    const re = new Float32Array(n), im = new Float32Array(n), mag = new Float32Array(n / 2), hann = new Float32Array(win);
    for (let i = 0; i < win; i++) hann[i] = .5 - .5 * Math.cos(2 * Math.PI * i / win);
    const LO = -2050, COUNT = 430, H = 7, pos = new Float32Array(COUNT * H), sal = new Float32Array(COUNT);
    for (let k = 0; k < COUNT; k++) for (let h = 0; h < H; h++) pos[k * H + h] = REF * 2 ** ((LO + k * STEP) / 1200) * (h + 1) * n / sr;
    const f = (x, at) => {
      let e = 0;
      for (let i = 0; i < win; i++) { const v = x[at + i] || 0; e += v * v; re[i] = v * hann[i]; }
      re.fill(0, win); im.fill(0);
      e = Math.sqrt(e / win);
      if (e < .0015) return { c: null, w: 0, e };
      fft(re, im);
      const top = Math.min(n / 2, Math.ceil(5000 * n / sr));
      let mean = 0;
      for (let i = 0; i < top; i++) { mag[i] = Math.sqrt(Math.hypot(re[i], im[i])); mean += mag[i]; }
      mean /= top;
      let best = 0, bv = 0;
      for (let k = 0; k < COUNT; k++) {
        let s = 0, g = 1;
        for (let h = 0; h < H; h++, g *= .8) {
          const p = pos[k * H + h], i = p | 0;
          if (i >= top - 1) break;
          s += g * Math.max(0, mag[i] + (mag[i + 1] - mag[i]) * (p - i) - mean);
        }
        sal[k] = s;
        if (s > bv) { bv = s; best = k; }
      }
      const clarity = bv / (mean * 3.95);
      if (clarity < 1.1 || best === 0 || best === COUNT - 1) return { c: null, w: 0, e };
      const a = sal[best - 1], b = sal[best], d = sal[best + 1], q = a - 2 * b + d;
      return { c: LO + STEP * (best + (q ? Math.max(-.5, Math.min(.5, .5 * (a - d) / q)) : 0)), w: Math.min(3, clarity), e };
    };
    f.win = win;
    return f;
  }

  // يجمع الإطارات المستقرة في نغمات، ويهمل الانزلاقات بينها
  function notes(frames, from = 0, to = frames.length) {
    const out = []; let cur = null;
    const close = i => { if (cur && cur.v.length >= 2) { const s = [...cur.v].sort((a, b) => a - b); out.push({ c: s[s.length >> 1], n: cur.v.length, w: cur.w / cur.v.length, i: cur.i, end: i }); } cur = null; };
    for (let i = from; i < to; i++) {
      const f = frames[i];
      if (f.c === null) { close(i); continue; }
      if (cur) { const m = cur.v.reduce((a, b) => a + b) / cur.v.length, d = Math.abs(mod(f.c - m + 600, 1200) - 600); if (d > 45) close(i); }
      if (!cur) cur = { v: [], w: 0, i, base: f.c };
      cur.v.push(cur.base + mod(f.c - cur.base + 600, 1200) - 600); cur.w += f.w;
    }
    close(to);
    return out;
  }

  const kernel = s => { const k = []; for (let i = -6; i <= 6; i++) k.push(Math.exp(-.5 * (i * STEP / s) ** 2)); return k; };
  const K = kernel(18);
  const put = (h, c, w) => { const x = mod(c, 1200) / STEP; const b = Math.round(x); for (let i = -6; i <= 6; i++) h[mod(b + i, N)] += w * K[i + 6]; };

  // whole: هل النهاية هي ختام العمل فعلًا (ملف كامل)؟  tonic: ركوز يفرضه المستخدم بالسنت
  function classify(frames, { from = 0, to = frames.length, whole = false, tonic = null } = {}) {
    const ns = notes(frames, from, to), hist = new Float32Array(N), fin = new Float32Array(N);
    let voiced = 0;
    ns.forEach((x, i) => {
      voiced += x.n;
      put(hist, x.c, Math.min(x.n, 15) * x.w);
      const nx = ns[i + 1], gap = nx ? nx.i - x.end : 9;
      const last = whole && i === ns.length - 1;
      // ختام الجملة: نغمة يتبعها سكوت، أو نغمة طويلة
      if (gap >= 3 || x.n >= 9) put(fin, x.c, Math.min(x.n, 15) * (gap >= 3 ? 1 : .5) * (last ? 4 : 1));
    });
    if (voiced < 40) return null;
    const norm = Math.hypot(...hist), fm = Math.max(...fin) || 1, mx = Math.max(...hist), all = [];
    MAQAMAT.forEach((m, mi) => {
      const wn = Math.hypot(...m.deg.map(d => d[1]));
      let best = null;
      for (let t = 0; t < N; t++) {
        if (tonic !== null && Math.abs(mod(t * STEP - tonic + 600, 1200) - 600) > 20) continue;
        let s = 0, miss = 0;
        m.deg.forEach(([c, w], k) => { const v = hist[(t + c / STEP) % N]; s += w * v; if (k && k < 4 && v < .06 * mx) miss += .05; });
        const score = s / (norm * wn) * 2.2 + .3 * fin[t] / fm - miss;
        if (!best || score > best.score) best = { m: mi, t: t * STEP, score };
      }
      all.push(best);
    });
    all.sort((a, b) => b.score - a.score);
    const z = all.map(a => Math.exp((a.score - all[0].score) * 14)), sum = z.reduce((a, b) => a + b);
    all.forEach((a, i) => a.p = z[i] / sum);
    // ثقة العائلة: مجموع المقامات المشتركة في الجنس الأول والركوز، فالتردد بين الأشقاء لا يعني الجهل
    const fam = all.filter(a => MAQAMAT[a.m].jins === MAQAMAT[all[0].m].jins && Math.abs(mod(a.t - all[0].t + 600, 1200) - 600) <= 30).reduce((q, a) => q + a.p, 0);
    return { fam, ranked: all, best: all[0], hist: Array.from(hist, v => v / mx), seconds: voiced * HOP };
  }

  // مقاطع زمنية لإظهار الانتقالات بين المقامات
  function sections(frames, { win = 200, hop = 50 } = {}) {
    const raw = [];
    for (let i = 0; i < frames.length; i += hop) {
      const mid = i + hop / 2, r = classify(frames, { from: Math.max(0, mid - win / 2), to: Math.min(frames.length, mid + win / 2) });
      raw.push(r && r.fam > .4 ? r.best : null);
    }
    // شقيق عابر بين مقطعين من مقام واحد ليس انتقالًا
    for (let i = 1; i < raw.length - 1; i++) { const a = raw[i - 1], b = raw[i], c = raw[i + 1]; if (a && c && a.m === c.m && (!b || MAQAMAT[b.m].jins === MAQAMAT[a.m].jins)) raw[i] = a; }
    const out = [];
    raw.forEach((r, i) => {
      const a = i * hop, b = Math.min(frames.length, a + hop), l = out[out.length - 1];
      if (l && (r ? r.m : -1) === l.m) { l.b = b; } else out.push({ a, b, m: r ? r.m : -1, t: r ? r.t : 0 });
    });
    return out;
  }

  // مثال مولَّد: ارتجال بسيط بصوت وتر منقور على مقام معلوم
  function demo(id, { sr = 16000, tonic = -1000, seconds = 24, seed = 7, noise = 0, drone = 0, vib = 5 } = {}) {
    const m = MAQAMAT.find(x => x.id === id), out = new Float32Array(sr * seconds | 0);
    let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const deg = m.deg.filter(d => d[1] >= .3 || d[0] < 700).map(d => d[0]), L = deg.length;
    const cents = k => tonic + deg[mod(k, L)] + 1200 * Math.floor(k / L);
    const play = (c, at, dur, amp) => {
      const f = REF * 2 ** (c / 1200), a = at * sr | 0, n = Math.min(out.length - a, dur * 1.15 * sr | 0); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; ph += 2 * Math.PI * f * 2 ** (vib * Math.sin(2 * Math.PI * 5.5 * t) / 1200) / sr;
        let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(h * ph) * Math.exp(-t * (1 + h * .8)) / h;
        out[a + i] += amp * v * Math.min(1, t * 200) * Math.min(1, (n - i) / (sr * .04));
      }
    };
    const gh = deg.indexOf(m.deg.filter(d => d[0]).sort((a, b) => b[1] - a[1])[0][0]);
    let t = .1, k = 0, ph = 0;
    while (t < seconds - 3.2) {
      const goal = ph % 3 === 1 ? gh : 0, len = 7 + (rnd() * 6 | 0);
      for (let i = 0; i < len && t < seconds - 3; i++) {
        const d = [.2, .2, .3, .4][rnd() * 4 | 0]; play(cents(k), t, d, .2); t += d;
        k += i > len - 5 ? Math.sign(goal - k) : rnd() < .5 ? 1 : -1;
        k = Math.max(-1, Math.min(ph % 3 === 1 ? L + 1 : 5, k));
      }
      play(cents(goal), t, .9, .25); t += 1.4; k = goal; ph++;
    }
    play(cents(1), t, .4, .2); play(cents(0), t + .4, 1.8, .28);
    for (let i = 0; i < out.length; i++) out[i] += noise * (rnd() - .5) + drone * Math.sin(2 * Math.PI * REF * 2 ** ((tonic - 1200) / 1200) * i / sr);
    return out;
  }

  // قياس تسجيل كامل على دفعات كي لا تتجمد الواجهة
  async function analyse(x, sr, progress = () => {}) {
    const pitch = makePitch(sr), n = Math.max(0, Math.floor((x.length - pitch.win) / (sr * HOP)) + 1), frames = [];
    for (let i = 0; i < n; i++) {
      frames.push(pitch(x, Math.round(i * sr * HOP)));
      if (i % 40 === 39) { if (progress(i / n) === false) return null; await new Promise(r => setTimeout(r)); }
    }
    return frames;
  }
  const api = { MAQAMAT, HOP, REF, makePitch, classify, sections, demo, analyse, notes };
  if (typeof module !== 'undefined') module.exports = api; else root.Maqam = api;
})(typeof window === 'undefined' ? globalThis : window);
