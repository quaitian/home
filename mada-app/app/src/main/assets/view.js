// محرّك القالب: يقرأ <template id="screens"> مرة واحدة ويبني عناصر Preact.
// {{ a.b }} مسار فقط، و<sc-if value> للشرط، و<sc-for list as> للتكرار.
const native = (name, data) => Bridge.call(name, JSON.stringify(data ?? {}));
const HOLE = /\{\{\s*([\w.]+)\s*\}\}/g;
const at = (path, scope) => path === 'true' ? true : path.split('.').reduce((o, k) => o?.[k], scope);
const part = (raw) => { const one = raw.match(/^\{\{\s*([\w.]+)\s*\}\}$/); return one ? (s) => at(one[1], s) : raw.includes('{{') ? (s) => raw.replace(HOLE, (_, p) => at(p, s)) : () => raw; };
const compile = (n) => {
  if (n.nodeType === 3) { if (!n.data.trim()) return null; const f = part(n.data); return (s) => f(s); }
  if (n.nodeType !== 1) return null;
  const kids = [...n.childNodes].map(compile).filter(Boolean), all = (s) => kids.map((k) => k(s));
  if (n.localName === 'sc-if') { const f = part(n.getAttribute('value')); return (s) => f(s) ? preact.h(preact.Fragment, null, ...all(s)) : null; }
  if (n.localName === 'sc-for') { const f = part(n.getAttribute('list')), as = n.getAttribute('as'); return (s) => preact.h(preact.Fragment, null, ...(f(s) ?? []).map((x) => preact.h(preact.Fragment, null, ...all({ ...s, [as]: x })))); }
  const attrs = [...n.attributes].map((a) => [a.name === 'onchange' ? 'oninput' : a.name === 'data-key' ? 'key' : a.name, part(a.value)]);
  return (s) => preact.h(n.localName, Object.fromEntries(attrs.map(([k, f]) => [k, f(s)])), ...all(s));
};
class Screens extends preact.Component {
  render() { this.plan ??= [...document.getElementById('screens').content.childNodes].map(compile).filter(Boolean); this.vals = this.renderVals(); return this.plan.map((f) => f(this.vals)); }
}
