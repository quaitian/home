// واجهة «مضى». القالب في index.html، والسحابة والملفات في Java عبر native().
class App extends Screens {
  constructor(p) {
    super(p);
    const b = JSON.parse(Bridge.boot());
    this.state = { screen: b.email ? 'loading' : 'login', email: b.email ?? '', entries: null, drafts: b.drafts ?? [], units: b.prefs.units ?? ['d'], digits: b.prefs.digits ?? 'ar', view: b.prefs.view ?? 'layers',
      t: b.t, b: b.b, up: null, stop: null, gone: null, note: null, err: '', id: null, shot: 0, road: 0 };
  }
  componentDidMount() {
    addEventListener('resize', () => this.forceUpdate());
    Promise.all([400, 500, 700].map((w) => document.fonts.load(w + ' 16px Alexandria', 'يوم'))).then(() => { this.book = null; this.forceUpdate(); });
    this.bars();
    if (this.state.email) native('load');
  }
  componentDidUpdate(_, was) {
    const S = this.state;
    if (S.drafts !== was.drafts) native('drafts', S.drafts);
    if (S.units !== was.units || S.digits !== was.digits || S.view !== was.view) native('prefs', { units: S.units, digits: S.digits, view: S.view });
    if (S.gone !== was.gone || S.note !== was.note) {
      if (was.gone && was.gone !== S.gone) { if (this.undone !== was.gone) this.purge(was.gone); this.undone = null; }
      clearTimeout(this.fade); if (S.gone || S.note) this.fade = setTimeout(() => this.setState({ gone: null, note: null }), 7000);
    }
    this.bars();
  }
  // لون أيقونات شريط النظام يتبع أعلى الشاشة وأسفلها
  bars() { const v = this.vals, light = (c) => c === 'var(--white)', S = this.state, scr = v.isDetail ? 'detail' : S.screen;
    const top = scr === 'detail' ? light(v.d.newerFg) : v.isView || v.isOffline, low = scr === 'detail' ? light(v.d.olderFg) : v.isWrite || v.isPick ? light(v.w.fg) : !(v.isHome && v.empty), k = `${top}${low}`;
    if (k !== this.tone) { this.tone = k; native('bars', { top: !!top, low: !!low }); } }
  // ملفات المحذوف تُنقل إلى مهملات Drive بعد انتهاء مهلة التراجع
  purge(g) { const own = new Set((this.state.entries ?? []).filter((x) => x.id === g.item.id).flatMap((x) => x.media ?? []).flatMap((m) => [m.id, m.thumb]));
    const ids = (g.item.media ?? []).flatMap((m) => [m.id, m.thumb]).filter((x) => x && !own.has(x)); if (ids.length) native('trash', { ids }); }
  // رسائل Java
  on(name, x) {
    const S = this.state, set = (o) => this.setState(o);
    if (name === 'insets') return set({ t: x.t, b: x.b });
    if (name === 'resume') return this.forceUpdate();
    if (name === 'session') return set({ email: x.email, screen: 'loading', busy: false, err: '' });
    if (name === 'entries') return set({ entries: x.list, off: false, screen: S.screen === 'loading' || S.screen === 'login' || S.screen === 'offline' ? 'home' : S.screen });
    if (name === 'loadFail') { if (S.entries) return; return x.kind === 'net' ? set({ screen: 'offline', off: false, busy: false }) : set({ screen: 'login', busy: false, err: x.msg }); }
    if (name === 'signFail') return set({ busy: false, screen: S.entries ? S.screen : 'login', err: x.msg });
    if (name === 'picked') return x.items.length && S.draft && this.ed({ media: [...(S.draft.media ?? []), ...x.items] });
    if (name === 'progress') return S.up !== null && set({ up: x.n });
    if (name === 'part') { const fix = (d) => d && d.key === x.key ? { ...d, media: d.media.map((m) => m.uri === x.uri ? { ...m, ...x.item } : m) } : d; return set({ drafts: S.drafts.map(fix), draft: fix(S.draft) }); }
    if (name === 'saved') { const here = S.draft?.key === x.key && S.up !== null; return set({ entries: x.list, drafts: S.drafts.filter((d) => d.key !== x.key), ...(here ? { up: null, draft: null, screen: 'home', q: '', searching: false, road: 0, id: x.id } : {}) }); }
    if (name === 'saveFail') return S.up !== null && set({ up: null, stop: x.msg });
    if (name === 'removeFail') { this.undone = S.gone; return set({ entries: [x.entry, ...(S.entries ?? []).filter((e) => e.id !== x.entry.id)], gone: null, note: x.msg }); }
    if (name === 'note') return set({ note: x.msg });
    if (name === 'back') { const v = this.vals;
      if (v.isDetail && S.menu) this.setState({ menu: false }); else if (v.isView) v.goDetail(); else if (v.isPick) v.donePick(); else if (v.isWrite) v.cancel(); else if (v.isDetail || v.isCount) v.goHome(); else if (S.searching) v.toggleSearch(); else native('leave'); }
  }
  // عجلات التاريخ: نقرة، أو ضغط مطوّل، أو سحب
  wheelKeys(i, up, down) { (this.turns ??= {})[i] = { up, down }; return [() => { if (!this.spun) up(); }, () => { if (!this.spun) down(); }]; }
  hands(i) { return {
    grab: (ev) => { this.spun = false; const b = ev.target.closest('button'), dir = b && (b === ev.currentTarget.firstElementChild ? 'up' : 'down'); this.spin = { i, y: ev.clientY }; clearTimeout(this.hold); clearInterval(this.run);
      if (b) this.hold = setTimeout(() => { this.spun = true; this.run = setInterval(() => this.turns[i][dir](), 90); }, 420); },
    drag: (ev) => { const p = this.spin; if (!p || p.i !== i) return; const dy = ev.clientY - p.y; if (Math.abs(dy) < 26) return; clearTimeout(this.hold); clearInterval(this.run); if (!this.spun) ev.currentTarget.setPointerCapture(ev.pointerId); this.spun = true; p.y = ev.clientY; this.turns[i][dy < 0 ? 'down' : 'up'](); },
    free: () => { this.spin = null; clearTimeout(this.hold); clearInterval(this.run); } }; }
  justify(text, W) { const k = W + '|' + text; if (this.book?.k !== k) this.book = { k, v: kashida(text, W) }; return this.book.v; }
  med(t, o) { const src = t.thumb ? '/m/' + t.thumb : t.uri ? '/lt?u=' + encodeURIComponent(t.uri) : t.k === 'img' && t.id ? '/m/' + t.id : ''; return { ...t, src, has: !!src, isVid: t.k === 'clip', open: (t.k === 'img' ? 'عرض الصورة: ' : 'تشغيل الفيديو: ') + t.name, ...o }; }
  // المرفقات: واحدة بنسبتها الأصلية، واثنتان متجاورتان، وثلاث فأكثر: كبيرة وبجانبها اثنتان. room ما يبقى لها ليظهر أول النص تحتها
  mosaic(list, W, room, view) { const n = list.length, one = n < 2, two = n === 2, cap = (k) => Math.round(Math.max(W * 0.5, Math.min(W * k, room))), tall = cap(two ? 0.62 : 0.72);
    return { cols: one ? 'minmax(0,1fr)' : two ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,2fr) minmax(0,1fr)', rowH: one ? 'auto' : two ? tall + 'px' : (tall - 4) / 2 + 'px', imgH: one ? 'auto' : '100%', imgMin: one ? Math.round(W * 0.5) + 'px' : '0', imgMax: one ? cap(1.1) + 'px' : 'none',
      tiles: list.slice(0, 3).map((t, i) => { const more = i === 2 && n > 3 ? this.num(n - 3) + '+' : ''; return this.med(t, { rows: n > 2 && !i ? 'span 2' : 'auto', more, play: t.k === 'clip' && !more, view: view(i) }); }) }; }
  num(n) { const s = String(n); return this.state.digits === 'ar' ? s.replace(/\d/g, (x) => '٠١٢٣٤٥٦٧٨٩'[x]) : s; }
  span(at, units) {
    let left = at, out = [];
    let months = (NOW[0] - at[0]) * 12 + NOW[1] - at[1];
    if (utc(addM(at, months)) > utc(NOW)) months--;
    let used = 0;
    if (units.includes('y')) { const y = Math.floor(months / 12); used = y * 12; out.push([y, 'y']); }
    if (units.includes('m')) { out.push([months - used, 'm']); used = months; }
    if (units.includes('d')) { out.push([dayGap(used ? addM(at, used) : left, NOW), 'd']); }
    out = out.filter((p) => p[0] > 0);
    if (!out.length) return [{ big: units.includes('d') ? 'اليوم' : units.includes('m') ? 'دون الشهر' : 'دون السنة', unit: '' }];
    return out.map(([n, u], i) => { const w = i ? 'و' : ''; return n <= 2 ? { big: w + NAMES[u][n - 1], unit: '' } : { big: w + this.num(n), unit: noun(n, u) }; });
  }
  say(parts) { return parts.map((p) => (p.big + ' ' + p.unit).trim()).join(' '); }
  day(a) { return `${WD[new Date(utc(a)).getUTCDay()]} ${this.num(a[2])} ${MON[a[1] - 1]} ${this.num(a[0])}`; }
  clock(a) { return `${this.num(a[3] % 12 || 12)}:${this.num(String(a[4]).padStart(2, '0'))} ${a[3] < 12 ? 'صباحاً' : 'مساءً'}`; }
  renderVals() {
    tickNow();
    const S = this.state, set = (o) => this.setState(o), T = S.t + 16, B = Math.max(S.b, 10); // 16: مسافة تحت شريط الإشعارات
    const all = (S.entries ?? []).slice().sort((a, b) => utc(b.at) - utc(a.at) || b.at[3] - a.at[3] || b.at[4] - a.at[4]);
    const lost = (S.screen === 'detail' || S.screen === 'view') && !all.some((x) => x.id === S.id), screen = lost ? 'home' : S.screen;
    const units = S.units;
    const go = (s, o) => () => set({ screen: s, gone: null, note: null, menu: false, ...o });
    const q = norm((S.q ?? '').trim()), shown = q ? all.filter((e) => norm(e.title + ' ' + e.body).includes(q)) : all;
    // المسودات: تُحفظ مع كل تغيير وتبقى حتى يكتمل الرفع
    const PW = innerWidth, PH = innerHeight, drafts = S.drafts;
    const openDraft = (x) => go('write', { draft: { ...x } }), items = [...drafts, ...all];
    const layers = shown.map((e, i) => {
      const parts = this.span(e.at, units), gap = i ? dayGap(e.at, shown[i - 1].at) : dayGap(e.at, NOW), t = 14 * Math.log(1 + Math.max(0, gap));
      return { title: e.title, date: this.day(e.at), parts, thumbs: (e.media ?? []).map((t) => this.med(t)).filter((t) => t.has).slice(0, 1), room: e.media?.length ? 'calc(100% - 104px)' : '100%', bg: COL[e.c][0], fg: COL[e.c][1], h: Math.max(128, Math.round(112 + 0.9 * t)) + 'px', seamH: (t < 40 ? 0 : Math.round(t * 0.55)) + 'px',
        numSize: parts.length > 2 ? '34px' : parts.length > 1 ? '42px' : '54px', wave: WAVES[i % 4], edge: WAVES[i % 4].replace('V26H0Z', ''), edgeOp: i && shown[i - 1].c === e.c ? 0.5 : 0, seam: SEAMS[i % 2], open: go('detail', { id: e.id }) };
    });
    if (!q) layers.unshift(...drafts.map((x, i) => ({ title: x.title || 'بلا عنوان', date: x.id ? 'تعديل لم يُرفع. اضغط لإكماله' : 'لم تُرفع بعد. اضغط لإكمالها', parts: [{ big: 'مسودة', unit: '' }], bg: 'var(--white)', fg: 'var(--ink)', h: '142px', seamH: '0px', numSize: '40px', wave: WAVES[(i + 1) % 4], seam: SEAMS[0], edge: WAVES[(i + 1) % 4].replace('V26H0Z', ''), edgeOp: i ? 0.5 : 0, thumbs: [], room: '100%', open: openDraft(x) })));
    // التفاصيل
    const id = S.id, at = Math.max(0, all.findIndex((e) => e.id === id)), e = all[at] ?? { ...BLANK, at: NOW.slice() }, nw = all[at - 1], od = all[at + 1];
    const dp = this.span(e.at, units), one = dp.length === 1, len = dp[0].big.length;
    let yrs = NOW[0] - e.at[0]; if (utc(addM(e.at, yrs * 12)) > utc(NOW)) yrs--;
    const years = (n) => n === 1 ? 'سنة' : n === 2 ? 'سنتين' : this.num(n) + ' ' + noun(n, 'y');
    const onDay = yrs > 0 && utc(addM(e.at, yrs * 12)) === utc(NOW), nx = addM(e.at, (yrs + 1) * 12);
    const d = { title: e.title, key: e.id, lines: screen === 'detail' ? this.justify(e.body, PW - 40) : [], hasMedia: !!e.media?.length, ...this.mosaic(e.media ?? [], PW - 40, e.body ? PH - T - B - 540 : PH, (i) => go('view', { shot: i })), tint: COL[e.c][1] === 'var(--white)' ? 'rgba(255,255,255,.14)' : 'rgba(29,18,32,.12)', menu: !!S.menu, openMenu: () => set({ menu: true }), shutMenu: () => set({ menu: false }), date: this.day(e.at) + '، ' + this.clock(e.at), bg: COL[e.c][0], fg: COL[e.c][1], parts: dp, wave: WAVES[at % 4], olderWave: WAVES[(at + 1) % 4],
      numSize: one ? (len > 5 ? '84px' : e.media?.length ? '116px' : len > 3 ? '132px' : '172px') : dp.length === 2 ? (e.media?.length ? '66px' : '96px') : (e.media?.length ? '50px' : '74px'), numLh: '1.02', unitSize: one ? '46px' : '38px',
      mile: onDay ? `اليوم يُتمّ ${years(yrs)} بالضبط` : `يُتمّ ${years(yrs + 1)} يوم ${this.day(nx)}`,
      newer: nw ? nw.title : 'اليوم', newerAge: nw ? this.say(this.span(nw.at, units)) : '', newerBg: nw ? COL[nw.c][0] : 'var(--sky)', newerFg: nw ? COL[nw.c][1] : 'var(--ink)', goNewer: nw ? go('detail', { id: nw.id }) : go('home'),
      older: od ? od.title : 'لا شيء أقدم من هذا', olderAge: od ? this.say(this.span(od.at, units)) : '', olderBg: od ? COL[od.c][0] : 'var(--ink)', olderFg: od ? COL[od.c][1] : 'var(--white)', goOlder: od ? go('detail', { id: od.id }) : go('home'),
      edit: go('write', { draft: drafts.find((x) => x.id === e.id) ?? { ...e, key: 'e' + e.id } }), del: () => { set({ screen: 'home', menu: false, entries: all.filter((x) => x.id !== e.id), gone: { list: 'entries', item: e } }); native('remove', { entry: e }); } };
    // الكتابة
    const w = S.draft ?? { ...BLANK, at: NOW.slice(), key: 'none' }, key = w.key, kept = drafts.some((x) => x.key === key), up = S.up;
    const ed = this.ed = (o) => { if (up !== null || !S.draft) return; const n = { ...w, key, ...o }, rest = drafts.filter((x) => x.key !== key); set({ draft: n, stop: null, drafts: n.title.trim() || n.body.trim() || n.media?.length ? [n, ...rest] : rest }); };
    const put = (a) => { const c = [a[0], a[1], Math.min(a[2], dim(a[0], a[1])), a[3], a[4]]; ed({ at: utc(c) > utc(NOW) ? [NOW[0], NOW[1], NOW[2], c[3], c[4]] : c }); };
    const stop = S.stop;
    const roomy = PH >= 720, wp = this.span(w.at, units), A = w.at, D = dim(A[0], A[1]), wrap = (v, lo, hi) => v < lo ? hi : v > hi ? lo : v;
    const wheel = (i, name, lo, hi, step, f, size) => { const v = A[i], p = wrap(v - step, lo, hi), n = wrap(v + step, lo, hi), mv = (x) => () => { const b = A.slice(); b[i] = x; put(b); };
      const [u, dn] = this.wheelKeys(i, mv(p), mv(n));
      return { name, val: f(v), prev: f(p), next: f(n), up: u, down: dn, ...this.hands(i), upName: name + ': ' + f(p), downName: name + ': ' + f(n), size }; };
    const N = (v) => this.num(v), pm = A[3] >= 12, flipPm = () => { const b = A.slice(); b[3] = (b[3] + 12) % 24; put(b); };
    const hr = wheel(3, 'الساعة', 0, 23, 1, (v) => N(v % 12 || 12), '50px');
    const [hu, hd] = this.wheelKeys(5, flipPm, flipPm), half = { ...this.hands(5), name: 'الفترة', val: pm ? 'مساءً' : 'صباحاً', prev: pm ? 'صباحاً' : 'مساءً', next: pm ? 'صباحاً' : 'مساءً', up: hu, down: hd, upName: 'تبديل الفترة', downName: 'تبديل الفترة', size: '32px' };
    const back = (a) => () => put([...a.slice(0, 3), A[3], A[4]]), y = new Date(utc(NOW) - 864e5);
    const W = { title: w.title, body: w.body, bg: COL[w.c][0], fg: COL[w.c][1], parts: wp, calm: PH >= 560, numSize: wp.length > 2 ? '40px' : wp.length > 1 ? '50px' : roomy ? '68px' : '52px', roomy, near: roomy ? '48px' : '40px', mid: roomy ? '68px' : '56px', pad: roomy ? `14px 20px ${14 + B}px` : `4px 20px ${8 + B}px`,
      dateShort: `${N(A[2])} ${MON[A[1] - 1]} ${N(A[0])}`, dateLong: this.day(A) + '، ' + this.clock(A), time: this.clock(A), kept: kept && up === null, status: up !== null ? 'المسودة باقية حتى يكتمل الرفع' : stop ? stop : !kept ? '' : S.off ? 'مسودة محفوظة على الهاتف مؤقتاً' : 'المسودة محفوظة',
      toss: () => set({ screen: S.off ? 'offline' : 'home', drafts: drafts.filter((x) => x.key !== key), gone: S.off ? null : { list: 'drafts', item: { ...w, key } }, draft: null, stop: null }),
      saveText: S.off ? 'احتفظ بها مسودة' : stop ? 'أعد الرفع' : up === null ? 'احفظ في السحابة' : `يُرفع إلى السحابة ${N(up)}٪`, up: (up ?? 0) / 100,
      media: (w.media ?? []).map((t) => this.med(t, { drop: 'إزالة: ' + t.name, remove: () => ed({ media: w.media.filter((x) => x !== t) }) })), addText: w.media?.length ? 'أضف' : 'أضف صورة أو فيديو',
      add: () => { if (up === null) native('pick'); },
      setTitle: (ev) => ed({ title: ev.target.value }), setBody: (ev) => ed({ body: ev.target.value }),
      swatches: Object.keys(COL).map((c) => ({ name: COL[c][2], bg: COL[c][0], on: c === w.c, ring: c === w.c ? '0 0 0 3px currentColor' : 'none', pick: () => ed({ c }) })),
      quick: [['اليوم', back(NOW)], ['أمس', back([y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate()])], ['قبل شهر', back(addM(NOW, -1))], ['قبل سنة', back(addM(NOW, -12))]].map(([name, f]) => ({ name, go: f })),
      rows: [{ cols: 'minmax(0,3fr) minmax(0,5fr) minmax(0,4fr)', wheels: [wheel(2, 'اليوم', 1, D, 1, N, '50px'), wheel(1, 'الشهر', 1, 12, 1, (v) => MON[v - 1], '36px'), wheel(0, 'السنة', 1920, NOW[0], 1, N, '46px')] },
        { cols: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)', wheels: [hr, wheel(4, 'الدقيقة', 0, 55, 5, (v) => N(String(v).padStart(2, '0')), '50px'), half] }] };
    const save = () => {
      if (up !== null) return;
      if (S.off) return set({ screen: 'offline', draft: null });
      if (!w.title.trim()) return document.getElementById('t')?.focus();
      const { key: _k, ...entry } = w; entry.id = w.id ?? key; entry.title = w.title.trim();
      const kd = { ...w, key }; set({ up: 0, stop: null, draft: kd, drafts: [kd, ...drafts.filter((x) => x.key !== key)] });
      native('save', { key, entry });
    };
    // الطريق
    const view = S.view, isRoad = screen === 'home' && view === 'road' && items.length > 0, road = { stops: [], dashes: [], signs: [] };
    if (isRoad) {
      const h = PH - 116 - T, hz = Math.round(h * 0.21), base = h - 88 - B, STEP = 170, p = Math.max(0, Math.min(items.length - 1, S.road ?? 0)), f = Math.min(1, h / 640), cx = PW / 2;
      const depth = (k) => 1 / (1 + 0.72 * k), Y = (q) => hz + (base - hz) * q, front = Math.round(p), fe = items[front];
      const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const quad = (a, b, g) => { const A = depth(a), B = depth(b); return `M${cx - g * A} ${Y(A)}L${cx + g * A} ${Y(A)}L${cx + g * B} ${Y(B)}L${cx - g * B} ${Y(B)}Z`; };
      Object.assign(road, { h: h + 'px', long: h + (items.length - 1) * STEP + 'px', box: `0 0 ${PW} ${h}`, stops: items.map((x, i) => ({ y: i * STEP + 'px' })), year: this.num(fe.at[0]), yearSize: h < 560 ? '52px' : '78px', sunX: 84, sunY: hz - 26,
        far: `M0 ${hz - 18}C50 ${hz - 44} 90 ${hz - 40} 130 ${hz - 16}S240 ${hz - 58} 300 ${hz - 30}S370 ${hz - 26} ${PW} ${hz - 40}V${hz + 10}H0Z`, mid: `M0 ${hz - 4}C80 ${hz - 24} 150 ${hz + 2} 220 ${hz - 10}S340 ${hz - 22} ${PW} ${hz - 6}V${hz + 10}H0Z`,
        land: `M0 ${hz}H${PW}V${h}H0Z`, dune: `M0 ${hz + 60}C90 ${hz + 30} 130 ${hz + 120} ${cx} ${hz + 90}S${PW - 50} ${hz + 170} ${PW} ${hz + 130}V${h}H0Z`,
        way: `M${cx - 3} ${hz}L${cx + 3} ${hz}L${cx + 118 * 1.4} ${Y(1.4)}L${cx - 118 * 1.4} ${Y(1.4)}Z`,
        dashes: Array.from({ length: 22 }, (_, i) => (i / 2) - (p * 2 % 1) / 2 - 0.5).filter((k) => k > -0.7).map((k) => ({ d: quad(k, k + 0.22, 6) })),
        signs: items.map((x, i) => ({ x, i, k: i - p })).filter((o) => o.k > -0.72 && o.k < 7).map(({ x, i, k }) => { const q = depth(k), side = i % 2 ? -1 : 1, off = q * (124 - 58 * Math.max(0, Math.min(1, (q - 0.58) / 0.42))), dr = !!x.key, c = COL[x.c], pr = this.span(x.at, units);
          return { name: (dr ? 'مسودة: ' : '') + (x.title || 'بلا عنوان') + '، ' + this.say(pr), x: (cx + side * off).toFixed(1) + 'px', y: Y(q).toFixed(1) + 'px', z: 50 - i, s: (q * f).toFixed(3), bg: dr ? 'var(--white)' : c[0], fg: dr ? 'var(--ink)' : c[1], edge: dr ? 'dashed' : 'solid', rim: dr ? 'var(--ink)' : 'var(--white)',
            parts: dr ? [{ big: 'مسودة', unit: '' }] : pr, size: dr ? '40px' : pr.length > 2 ? '30px' : pr.length > 1 ? '38px' : '56px', title: x.title || 'بلا عنوان', date: this.day(x.at),
            go: i === front ? (dr ? openDraft(x) : go('detail', { id: x.id })) : () => this.lane?.scrollTo({ top: i * STEP, behavior: still ? 'auto' : 'smooth' }) }; }),
        ref: (el) => { this.lane = el; if (el && Math.abs(el.scrollTop - p * STEP) > 2 && !el.dataset.set) el.scrollTop = p * STEP; if (el) el.dataset.set = 1; },
        scroll: (ev) => { const n = ev.currentTarget.scrollTop / STEP; if (Math.abs(n - (this.state.road ?? 0)) > 0.004) set({ road: n }); } });
    }
    // عارض الوسائط
    const pics = e.media ?? [], sh = pics[S.shot] ?? pics[0] ?? { k: 'img', name: '' };
    const V = this.med(sh, { src: sh.id ? '/m/' + sh.id : '', poster: this.med(sh).src, isImg: sh.k !== 'clip', isClip: sh.k === 'clip', max: Math.max(200, PH - 330 - T - B) + 'px', age: 'مضى ' + this.say(dp),
      all: pics.map((t, i) => this.med(t, { on: t === sh, op: t === sh ? 1 : 0.55, view: () => set({ shot: i }) })) });
    const order = ['ochre', 'brick', 'mint', 'green', 'plum', 'blue'], fresh = () => (go('write', { draft: { key: Date.now(), title: '', body: '', at: NOW.slice(), c: order.find((c) => !all.slice(0, 3).some((x) => x.c === c)), media: [] }, stop: null }))();
    const flip = (u) => () => { const n = units.includes(u) ? units.filter((x) => x !== u) : [...units, u]; if (n.length) set({ units: n }); };
    const modeKey = ['y', 'm', 'd'].filter((u) => units.includes(u)).join(''), ex = [2024, 9, 13];
    const last = all[all.length - 1];
    return { isHome: screen === 'home', isDetail: screen === 'detail', isWrite: screen === 'write', isPick: screen === 'pick', isCount: screen === 'count', isView: screen === 'view', isLogin: screen === 'login', isOffline: screen === 'offline', isLayers: screen === 'home' && !isRoad, isRoad, road, v: V, headWave: !isRoad, W: PW + 'px', H: PH + 'px', insetT: T + 'px', insetB: B + 'px', isLoading: screen === 'loading', groundH: Math.max(90, Math.min(330, PH - 514)) + 'px',
      firstBg: layers.length ? layers[0].bg : 'var(--sky)', 
      goneText: S.note ?? (S.gone?.list === 'drafts' ? 'حُذفت المسودة' : 'حُذفت اليومية'), canUndo: !!S.gone,
      goOnline: () => { set({ screen: 'loading', off: false }); native('load'); }, goNewOff: () => { set({ off: true }); fresh(); },
      waiting: drafts.length ? 'ولديك مسودة على الهاتف لم تُرفع بعد.' : 'ويمكنك الكتابة الآن، وتبقى مسودة على الهاتف إلى أن تُرفع.',
      views: [['layers', 'الطبقات'], ['road', 'الطريق']].map(([k, name]) => ({ name, on: k === view, wt: k === view ? 700 : 400, line: k === view ? 'underline' : 'none', pick: () => set({ view: k, road: 0 }) })),
      strata: ['ochre', 'brick', 'mint', 'green', 'plum', 'blue'].map((c, i) => ({ at: `translate(0 ${4 + i * 52})`, d: WAVES[i % 4].replace('V26H0Z', 'V340H0Z'), line: WAVES[i % 4].replace('V26H0Z', ''), fill: COL[c][0] })), goDetail: go('detail'),
      signIn: () => { if (S.busy) return; set({ busy: true, err: '' }); native('signin'); }, signText: S.busy ? 'جارٍ الدخول…' : 'الدخول بحساب Google', err: S.err,
      account: S.leaving ? 'لديك مسودات لم تُرفع، والخروج يحذفها. اضغط مرة أخرى للتأكيد.' : 'محفوظة في Google Drive لدى ' + S.email,
      signOut: () => { if (drafts.length && !S.leaving) return set({ leaving: true }); set({ screen: 'login', entries: null, drafts: [], email: '', leaving: false, off: false, id: null }); native('signout'); },
      layers, d, w: W, empty: !items.length, notEmpty: items.length > 0, noHits: !isRoad && all.length > 0 && !shown.length, homeBg: !shown.length || !last ? 'var(--sky)' : COL[shown[shown.length - 1].c][0], gone: !!S.gone || !!S.note,
      undo: () => { const g = S.gone; if (!g) return; this.undone = g; set({ [g.list]: [g.item, ...(g.list === 'drafts' ? drafts : all)], gone: null }); if (g.list === 'entries') native('restore', { entry: g.item }); }, searching: !!S.searching, notSearching: !S.searching, toggleSearch: () => set({ searching: !S.searching, q: '', view: 'layers' }), q: S.q ?? '', setQ: (ev) => set({ q: ev.target.value }),
      todayText: this.day(NOW), goHome: go('home', { leaving: false }), goCount: go('count'), goPick: go('pick'), donePick: go('write'), cancel: () => { if (up !== null) native('cancel'); set({ up: null, stop: null, gone: null, screen: S.off ? 'offline' : w.id ? 'detail' : 'home' }); },
      goNew: fresh, save,
      units: [['d', 'أيام'], ['m', 'أشهر'], ['y', 'سنوات']].map(([u, name]) => { const on = units.includes(u); return { name, on, flip: flip(u), op: on ? 1 : 0.72, wt: on ? 700 : 400, line: on ? 'underline' : 'none', dBg: on ? d.fg : 'transparent', dFg: on ? d.bg : d.fg }; }),
      sampleText: 'مثال على يومية من ' + this.day(ex),
      modes: [['d', 'بالأيام'], ['m', 'بالأشهر'], ['y', 'بالسنوات'], ['ym', 'سنوات وأشهر'], ['yd', 'سنوات وأيام'], ['ymd', 'كلها معاً']].map(([k, name], i) => ({ name, on: k === modeKey, dot: k === modeKey ? 1 : 0, ex: this.say(this.span(ex, k.split(''))), bg: COL[order[i]][0], fg: COL[order[i]][1], wave: WAVES[i % 4], pick: () => set({ units: k.split('') }) })),
      digits: [['ar', '٣٦٥'], ['en', '365']].map(([k, name]) => { const on = S.digits === k; return { name, on, op: on ? 1 : 0.72, line: on ? 'underline' : 'none', pick: () => set({ digits: k }) }; }) };
  }
}

window.app = null;
preact.render(preact.h(App, { ref: (c) => { window.app = c; } }), document.getElementById('root'));
