"use strict";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
const KEYS = { binder: 'cardbinder.binder.v1', settings: 'cardbinder.settings.v1', rates: 'cardbinder.rates.v1' };
function load(key, fallback) {
try {
const v = localStorage.getItem(key);
return v ? { ...fallback, ...JSON.parse(v) } : fallback;
}
catch {
return fallback;
}
}
function loadArr(key) {
try {
const v = localStorage.getItem(key);
const a = v ? JSON.parse(v) : [];
return Array.isArray(a) ? a : [];
}
catch {
return [];
}
}
function save(key, v) { try {
localStorage.setItem(key, JSON.stringify(v));
}
catch {
toast('Could not save — storage is full or blocked');
} }
let binder = loadArr(KEYS.binder);
let settings = load(KEYS.settings, { currency: 'GBP', source: 'cardmarket', apiKey: '' });
let rates = load(KEYS.rates, { GBP: 0.79, EUR: 0.92, at: 0 });
const saveBinder = () => { save(KEYS.binder, binder); renderBinder(); updateHeader(); };
let toastTimer = 0;
function toast(msg) {
const t = $('toast');
t.textContent = msg;
t.style.opacity = '1';
clearTimeout(toastTimer);
toastTimer = window.setTimeout(() => (t.style.opacity = '0'), 2600);
}
async function refreshRates() {
if (Date.now() - rates.at < 12 * 3600e3)
return;
const urls = [
'https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP,EUR',
'https://api.frankfurter.app/latest?from=USD&to=GBP,EUR',
];
for (const u of urls) {
try {
const r = await fetch(u);
if (!r.ok)
continue;
const j = await r.json();
if (j?.rates?.GBP && j?.rates?.EUR) {
rates = { GBP: j.rates.GBP, EUR: j.rates.EUR, at: Date.now() };
save(KEYS.rates, rates);
renderAll();
return;
}
}
catch { }
}
}
function fmt(usd) {
if (usd == null)
return '—';
const cur = settings.currency;
const v = cur === 'USD' ? usd : usd * rates[cur];
return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur }).format(v);
}
const eurToUsd = (e) => e / rates.EUR;
const VARIANT_LABEL = {
normal: 'Normal', holofoil: 'Holo', reverseHolofoil: 'Reverse holo',
'1stEditionHolofoil': '1st Edition holo', '1stEditionNormal': '1st Edition',
unlimitedHolofoil: 'Unlimited holo', unlimited: 'Unlimited', '1stEdition': '1st Edition',
};
const vLabel = (v) => VARIANT_LABEL[v] ?? v.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
function variantsOf(c) {
const keys = Object.keys(c.tcgplayer?.prices ?? {});
if (keys.length) {
const order = ['normal', 'holofoil', 'reverseHolofoil', '1stEditionHolofoil', '1stEditionNormal', 'unlimitedHolofoil'];
return keys.sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
}
const cm = c.cardmarket?.prices;
return n(cm?.reverseHoloTrend) ? ['normal', 'reverseHolofoil'] : ['normal'];
}
function priceUsd(c, variant, source = settings.source) {
const tcg = () => {
const p = c.tcgplayer?.prices?.[variant] ?? Object.values(c.tcgplayer?.prices ?? {})[0];
const v = n(p?.market) ?? n(p?.mid) ?? n(p?.low);
return v != null ? { usd: v, from: 'TCGplayer' } : null;
};
const cm = () => {
const p = c.cardmarket?.prices;
if (!p)
return null;
const rev = /reverse/i.test(variant);
const e = rev ? (n(p.reverseHoloTrend) ?? n(p.reverseHoloSell) ?? n(p.trendPrice)) : (n(p.trendPrice) ?? n(p.averageSellPrice) ?? n(p.avg7));
return e != null ? { usd: eurToUsd(e), from: 'Cardmarket' } : null;
};
const first = source === 'cardmarket' ? cm() ?? tcg() : tcg() ?? cm();
return first ?? { usd: null, from: '' };
}
const bestVariantPrice = (c) => {
const vs = variantsOf(c);
return priceUsd(c, vs[0]);
};
const API = 'https://api.pokemontcg.io/v2/cards';
const SELECT = 'id,name,number,rarity,supertype,subtypes,hp,types,evolvesFrom,abilities,attacks,weaknesses,resistances,retreatCost,artist,flavorText,regulationMark,nationalPokedexNumbers,rules,set,images,tcgplayer,cardmarket';
const TYPE_COLOR = {
Fire: '#e3350d', Water: '#2a75bb', Grass: '#3f9d4b', Lightning: '#f5c518', Psychic: '#8a55c9',
Fighting: '#c0612b', Darkness: '#2d3a4f', Metal: '#8a9aa8', Fairy: '#e46aa8', Dragon: '#b8942a', Colorless: '#c9c9c9',
};
const typeDot = (t, size = 22) => {
const bg = TYPE_COLOR[t] ?? '#888', dark = ['Lightning', 'Colorless'].includes(t);
return `<span title="${esc(t)}" class="inline-grid place-items-center rounded-full font-bold shrink-0" style="width:${size}px;height:${size}px;background:${bg};color:${dark ? '#1a1a1a' : '#fff'};font-size:${Math.round(size * 0.5)}px;box-shadow:0 0 0 2px rgba(255,255,255,.8)">${esc(t[0])}</span>`;
};
const typeChip = (t) => `<span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold" style="background:${TYPE_COLOR[t] ?? '#888'};color:${['Lightning', 'Colorless'].includes(t) ? '#1a1a1a' : '#fff'}">${esc(t)}</span>`;
const hasDetails = (c) => c.attacks !== undefined || c.rules !== undefined || c.hp !== undefined || c.artist !== undefined;
function detailsHtml(c) {
const facts = [];
if (c.supertype)
facts.push(['Card type', [c.supertype, ...(c.subtypes ?? [])].join(' · ')]);
if (c.hp)
facts.push(['HP', c.hp]);
if (c.evolvesFrom)
facts.push(['Evolves from', c.evolvesFrom]);
if (c.nationalPokedexNumbers?.length)
facts.push(['Pokédex no.', c.nationalPokedexNumbers.map(x => '#' + String(x).padStart(4, '0')).join(', ')]);
if (c.rarity)
facts.push(['Rarity', c.rarity]);
facts.push(['Set', `${c.set.name} (${c.set.series})`]);
if (c.set.releaseDate)
facts.push(['Released', new Date(c.set.releaseDate.replace(/\//g, '-') + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })]);
facts.push(['Card number', `${c.number} of ${c.set.printedTotal}`]);
if (c.regulationMark)
facts.push(['Regulation mark', c.regulationMark]);
if (c.artist)
facts.push(['Artist', c.artist]);
const abil = (c.abilities ?? []).map(a => `
<div class="rounded-2xl bg-[#c8290a]/25 border-2 border-[#e3350d]/60 p-3">
<p class="font-bold text-white"><span class="text-xs rounded-md bg-[#e3350d] px-1.5 py-0.5 mr-2 align-middle">${esc(a.type || 'Ability')}</span>${esc(a.name)}</p>
<p class="text-sm text-slate-200 mt-1">${esc(a.text)}</p>
</div>`).join('');
const atk = (c.attacks ?? []).map(a => `
<div class="rounded-2xl bg-ink/60 border border-white/10 p-3">
<div class="flex items-center gap-3">
<span class="flex gap-1">${(a.cost ?? []).map(t => typeDot(t)).join('') || '<span class="text-xs text-slate-500">Free</span>'}</span>
<span class="font-bold text-white flex-1 min-w-0">${esc(a.name)}</span>
${a.damage ? `<span class="font-display text-xl text-sun">${esc(a.damage)}</span>` : ''}
</div>
${a.text ? `<p class="text-sm text-slate-300 mt-1.5">${esc(a.text)}</p>` : ''}
</div>`).join('');
const wr = (label, list) => `<div class="rounded-xl bg-ink/50 p-2.5 text-center"><p class="text-[11px] text-slate-400">${label}</p><div class="mt-1 flex justify-center items-center gap-1.5 min-h-[24px]">${list?.length ? list.map(w => `${typeDot(w.type)}<span class="font-semibold text-white">${esc(w.value)}</span>`).join(' ') : '<span class="text-slate-500">—</span>'}</div></div>`;
const battle = c.supertype === 'Pokémon' ? `
<div class="grid grid-cols-3 gap-2">
${wr('Weakness', c.weaknesses)}${wr('Resistance', c.resistances)}
<div class="rounded-xl bg-ink/50 p-2.5 text-center"><p class="text-[11px] text-slate-400">Retreat</p><div class="mt-1 flex justify-center gap-1 min-h-[24px] items-center">${c.retreatCost?.length ? c.retreatCost.map(t => typeDot(t)).join('') : '<span class="text-slate-500">Free</span>'}</div></div>
</div>` : '';
const rules = (c.rules ?? []).map(r => `<p class="text-sm text-slate-300">${esc(r)}</p>`).join('');
return `
<div class="mt-6 grid gap-4">
${c.types?.length || c.hp ? `<div class="flex flex-wrap items-center gap-2">${(c.types ?? []).map(typeChip).join('')}${c.hp ? `<span class="rounded-full bg-white text-ink px-3 py-1 text-sm font-bold">${esc(c.hp)} HP</span>` : ''}</div>` : ''}
${abil || atk ? `<div><h3 class="font-display text-white mb-2">${c.supertype === 'Pokémon' ? 'Moves' : 'Effect'}</h3><div class="grid gap-2">${abil}${atk}</div></div>` : ''}
${battle}
${rules ? `<div class="grid gap-1.5 rounded-2xl bg-ink/50 p-3">${rules}</div>` : ''}
${c.flavorText ? `<p class="italic text-slate-300 border-l-4 border-sun pl-3">${esc(c.flavorText)}</p>` : ''}
<dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm rounded-2xl bg-ink/50 p-4">
${facts.map(([k, v]) => `<div><dt class="text-slate-400 text-xs">${esc(k)}</dt><dd class="text-white font-medium">${esc(v)}</dd></div>`).join('')}
</dl>
</div>`;
}
async function apiSearch(q, pageSize = 30) {
const url = `${API}?q=${encodeURIComponent(q)}&pageSize=${pageSize}&orderBy=-set.releaseDate&select=${SELECT}`;
const headers = {};
if (settings.apiKey.trim())
headers['X-Api-Key'] = settings.apiKey.trim();
for (let attempt = 0; attempt < 3; attempt++) {
try {
const r = await fetch(url, { headers });
if (r.status === 429) {
await sleep(1500 * (attempt + 1));
continue;
}
if (!r.ok)
throw new Error(`HTTP ${r.status}`);
const j = await r.json();
return (j.data ?? []);
}
catch (e) {
if (attempt === 2)
throw e;
await sleep(800);
}
}
return [];
}
const cleanForQuery = (s) => s.replace(/[^\p{L}\p{N}\s'.-]/gu, ' ').replace(/\s+/g, ' ').trim();
function normNumber(raw) {
const s = raw.toUpperCase().replace(/\s/g, '');
const m = s.match(/^([A-Z]*)(\d+)$/);
if (!m)
return s;
const digits = m[1] ? m[2] : String(parseInt(m[2], 10));
return m[1] + digits;
}
function parseNumberField(text) {
const t = text.toUpperCase().replace(/[|\\]/g, '/');
const slash = t.match(/([A-Z]{0,4}\s?\d{1,3})\s*\/\s*([A-Z]{0,4}\s?\d{1,3})/);
if (slash) {
const fix = (s) => s.replace(/\s/g, '');
const total = fix(slash[2]);
return { number: normNumber(fix(slash[1])), total: /^\d+$/.test(total) ? String(parseInt(total, 10)) : '' };
}
const promo = t.match(/\b(SWSH|SVP|SV|SM|XY|BW|HGSS|DP)\s?(\d{1,3})\b/);
if (promo)
return { number: promo[1] + promo[2], total: '' };
const lone = t.match(/^\s*([A-Z]{0,4}\d{1,3})\s*$/);
if (lone)
return { number: normNumber(lone[1]), total: '' };
return { number: '', total: '' };
}
async function findCards(l) {
const name = cleanForQuery(l.name);
const first = name.split(' ')[0]?.replace(/['.]/g, '') ?? '';
const num = l.number;
const queries = [];
if (first && num)
queries.push(`name:${first}* number:${num}`);
if (num && l.total)
queries.push(`number:${num} set.printedTotal:${l.total}`);
if (name)
queries.push(`name:"${name}"`);
if (first && first.length > 2)
queries.push(`name:${first}*`);
if (!queries.length && num)
queries.push(`number:${num}`);
const seen = new Map();
for (const q of queries) {
const res = await apiSearch(q);
res.forEach(c => seen.has(c.id) || seen.set(c.id, c));
if (res.length && (q.includes('number:')))
break;
if (seen.size >= 24)
break;
}
const out = [...seen.values()];
const lname = name.toLowerCase();
const score = (c) => (num && normNumber(c.number) === num ? 4 : 0) +
(l.total && String(c.set.printedTotal) === l.total ? 3 : 0) +
(lname && c.name.toLowerCase() === lname ? 2 : lname && c.name.toLowerCase().startsWith(first.toLowerCase()) ? 1 : 0);
return out.sort((a, b) => score(b) - score(a));
}
let lastResults = [];
function tile(c, i) {
const p = bestVariantPrice(c);
return `<button data-pick="${i}" class="group text-left rounded-2xl panel border-2 border-line hover:border-sun focus:outline-none focus-visible:ring-4 ring-sun/40 p-2 transition">
<img src="${esc(c.images.small)}" alt="${esc(c.name)}" loading="lazy" class="card-img w-full rounded-xl bg-pocket object-cover" />
<div class="px-1 pt-2 pb-1">
<p class="font-semibold leading-tight text-white truncate">${esc(c.name)}</p>
<p class="text-xs text-slate-400 truncate">${esc(c.set.name)} · ${esc(c.number)}/${esc(c.set.printedTotal)}</p>
<div class="mt-1 flex items-center gap-1.5 min-h-[22px]">${(c.types ?? []).map(t => typeDot(t, 18)).join('')}${c.hp ? `<span class="text-xs font-bold text-white">${esc(c.hp)} HP</span>` : ''}${c.rarity ? `<span class="text-[11px] text-slate-400 truncate">${esc(c.rarity)}</span>` : ''}</div>
<div class="mt-1.5 flex items-center justify-between gap-2">
<span class="text-sun font-semibold tabular-nums">${fmt(p.usd)}</span>
<span class="text-sm font-bold rounded-full bg-sun text-ink px-3 py-1">+ Add</span>
</div>
</div>
</button>`;
}
function renderResults(target, cards, empty) {
lastResults = cards;
target.innerHTML = cards.length ? cards.map(tile).join('') : `<p class="col-span-full text-slate-400 text-sm">${esc(empty)}</p>`;
}
function loadingTiles(target) {
target.innerHTML = Array.from({ length: 4 }, () => `<div class="rounded-2xl bg-binder border border-line p-2 animate-pulse"><div class="card-img w-full rounded-xl bg-pocket"></div><div class="h-3 bg-pocket rounded mt-3 w-3/4"></div><div class="h-3 bg-pocket rounded mt-2 w-1/2"></div></div>`).join('');
}
function priceRows(c) {
const rows = [];
for (const [v, p] of Object.entries(c.tcgplayer?.prices ?? {})) {
rows.push(`<tr class="border-t border-line"><td class="py-2 pr-2">TCGplayer · ${esc(vLabel(v))}</td>
<td class="py-2 text-right tabular-nums">${fmt(n(p.low))}</td><td class="py-2 text-right tabular-nums font-semibold text-white">${fmt(n(p.market) ?? n(p.mid))}</td><td class="py-2 text-right tabular-nums">${fmt(n(p.high))}</td></tr>`);
}
const cm = c.cardmarket?.prices;
if (cm) {
const e = (v) => (n(v) != null ? eurToUsd(n(v)) : null);
rows.push(`<tr class="border-t border-line"><td class="py-2 pr-2">Cardmarket · Normal</td>
<td class="py-2 text-right tabular-nums">${fmt(e(cm.lowPrice))}</td><td class="py-2 text-right tabular-nums font-semibold text-white">${fmt(e(cm.trendPrice))}</td><td class="py-2 text-right tabular-nums">${fmt(e(cm.avg30))}</td></tr>`);
if (n(cm.reverseHoloTrend))
rows.push(`<tr class="border-t border-line"><td class="py-2 pr-2">Cardmarket · Reverse holo</td>
<td class="py-2 text-right">—</td><td class="py-2 text-right tabular-nums font-semibold text-white">${fmt(e(cm.reverseHoloTrend))}</td><td class="py-2 text-right tabular-nums">${fmt(e(cm.reverseHoloSell))}</td></tr>`);
}
if (!rows.length)
return `<p class="text-sm text-slate-400">No market prices listed for this card yet.</p>`;
return `<table class="w-full text-sm"><thead><tr class="text-slate-400 text-xs"><th class="text-left font-normal pb-1">Market</th><th class="text-right font-normal pb-1">Low</th><th class="text-right font-normal pb-1">Price</th><th class="text-right font-normal pb-1">High / 30-day</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}
function openCard(c, entry) {
const dlg = $('card-dlg');
const vs = variantsOf(c);
const variant = entry?.variant ?? vs[0];
const owned = binder.filter(e => e.card.id === c.id).reduce((s, e) => s + e.qty, 0);
const links = [
c.cardmarket?.url ? `<a href="${esc(c.cardmarket.url)}" target="_blank" rel="noopener" class="underline text-slate-300 hover:text-sun">Cardmarket</a>` : '',
c.tcgplayer?.url ? `<a href="${esc(c.tcgplayer.url)}" target="_blank" rel="noopener" class="underline text-slate-300 hover:text-sun">TCGplayer</a>` : '',
].filter(Boolean).join(' · ');
const updated = c.cardmarket?.updatedAt || c.tcgplayer?.updatedAt;
$('card-dlg-body').innerHTML = `
<div class="grid sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)] gap-5 p-5 sm:p-6">
<img src="${esc(c.images.large)}" alt="${esc(c.name)}" class="card-img w-full max-w-[260px] mx-auto rounded-2xl shadow-2xl bg-pocket" />
<div class="min-w-0">
<div class="flex items-start justify-between gap-3">
<div>
<h2 class="font-display text-2xl text-white leading-tight">${esc(c.name)}</h2>
<p class="text-slate-400 text-sm mt-1">${esc(c.set.name)} · ${esc(c.number)}/${esc(c.set.printedTotal)}${c.rarity ? ' · ' + esc(c.rarity) : ''}</p>
${owned ? `<p class="text-leaf text-sm mt-1">You own ${owned}</p>` : ''}
</div>
<button data-close class="shrink-0 w-12 h-12 rounded-full bg-white text-ink text-3xl font-bold leading-none shadow-lg" aria-label="Close">×</button>
</div>
<p id="dlg-price" class="font-display text-4xl text-sun tabular-nums mt-4"></p>
<p id="dlg-price-src" class="text-xs text-slate-400"></p>
<div class="mt-4 grid grid-cols-[minmax(0,1fr)_110px] gap-3">
<label class="grid gap-1 text-sm"><span class="text-slate-400">Version</span>
<select id="dlg-variant" class="rounded-lg bg-ink border border-line px-3 py-2.5 text-base">${vs.map(v => `<option value="${esc(v)}" ${v === variant ? 'selected' : ''}>${esc(vLabel(v))}</option>`).join('')}</select>
</label>
<label class="grid gap-1 text-sm"><span class="text-slate-400">How many</span>
<input id="dlg-qty" type="number" min="1" max="999" value="${entry?.qty ?? 1}" class="rounded-lg bg-ink border border-line px-3 py-2.5 text-base" />
</label>
</div>
<div class="mt-4 flex flex-wrap gap-2">
<button id="dlg-save" class="btn btn-sun flex-1 text-xl min-h-[64px]">${entry ? 'Save changes' : 'Add to binder'}</button>
${entry ? `<button id="dlg-remove" class="btn btn-ghost !border-flame !text-flame min-h-[64px]">Remove</button>` : ''}
</div>
<div id="dlg-details">${hasDetails(c) ? detailsHtml(c) : '<p class="mt-6 text-sm text-slate-400 animate-pulse">Loading card details…</p>'}</div>
<h3 class="font-display text-white mt-6 mb-2">Prices</h3>
<div>${priceRows(c)}</div>
<p class="text-xs text-slate-500 mt-3">${updated ? 'Prices updated ' + esc(updated) + '. ' : ''}${links ? 'See listings: ' + links : ''}</p>
</div>
</div>`;
const sel = $('dlg-variant'), qty = $('dlg-qty');
const upd = () => {
const p = priceUsd(c, sel.value);
const q = Math.max(1, parseInt(qty.value || '1', 10));
$('dlg-price').textContent = fmt(p.usd);
$('dlg-price-src').textContent = p.usd == null ? 'No price found' : `${p.from} price${q > 1 ? ` · ${fmt(p.usd * q)} for ${q}` : ' each'}`;
};
sel.onchange = upd;
qty.oninput = upd;
upd();
$('dlg-save').onclick = () => {
const q = Math.max(1, Math.min(999, parseInt(qty.value || '1', 10)));
if (entry) {
entry.variant = sel.value;
entry.qty = q;
entry.card = c;
}
else {
const same = binder.find(e => e.card.id === c.id && e.variant === sel.value);
if (same)
same.qty += q;
else
binder.push({ uid: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), card: c, variant: sel.value, qty: q, addedAt: Date.now(), refreshedAt: Date.now() });
}
saveBinder();
dlg.close();
const newTotal = binder.reduce((s, e) => s + entryValue(e), 0);
toast(`${entry ? 'Saved' : `${c.name} added`} · collection now ${fmt(newTotal)}`);
};
const rm = document.getElementById('dlg-remove');
if (rm && entry)
rm.onclick = () => {
binder = binder.filter(e => e.uid !== entry.uid);
saveBinder();
dlg.close();
toast(`${c.name} removed`);
};
dlg.showModal();
if (!hasDetails(c)) {
apiSearch(`id:${c.id}`, 1).then(([full]) => {
if (!full) {
const d = document.getElementById('dlg-details');
if (d)
d.innerHTML = '';
return;
}
Object.assign(c, full);
binder.forEach(e => { if (e.card.id === c.id)
Object.assign(e.card, full); });
save(KEYS.binder, binder);
const d = document.getElementById('dlg-details');
if (d)
d.innerHTML = detailsHtml(c);
}).catch(() => { const d = document.getElementById('dlg-details'); if (d)
d.innerHTML = ''; });
}
}
$('card-dlg').addEventListener('click', e => {
const t = e.target;
if (t.closest('[data-close]') || t === e.currentTarget)
e.currentTarget.close();
});
const entryValue = (e) => (priceUsd(e.card, e.variant).usd ?? 0) * e.qty;
function updateHeader() {
const total = binder.reduce((s, e) => s + entryValue(e), 0);
$('hdr-total').textContent = fmt(total);
$('hdr-total').title = `${binder.reduce((s, e) => s + e.qty, 0)} cards`;
}
function renderBinder() {
const total = binder.reduce((s, e) => s + entryValue(e), 0);
$('bnd-total').textContent = fmt(total);
$('bnd-cards').textContent = String(binder.reduce((s, e) => s + e.qty, 0));
$('bnd-unique').textContent = String(binder.length);
const top = [...binder].sort((a, b) => (priceUsd(b.card, b.variant).usd ?? 0) - (priceUsd(a.card, a.variant).usd ?? 0))[0];
$('bnd-top').textContent = top ? `${top.card.name} (${fmt(priceUsd(top.card, top.variant).usd)})` : '–';
const count = binder.reduce((s, e) => s + e.qty, 0);
$('bnd-avg').textContent = count ? fmt(total / count) : '–';
renderBreakdown(total);
const last = binder.reduce((m, e) => Math.max(m, e.refreshedAt), 0);
$('bnd-updated').textContent = last ? `Prices checked ${new Date(last).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · ${settings.source === 'cardmarket' ? 'Cardmarket trend' : 'TCGplayer market'} prices` : '';
const f = ($('bnd-filter').value || '').toLowerCase().trim();
const sort = $('bnd-sort').value;
let list = binder.filter(e => !f || `${e.card.name} ${e.card.set.name} ${e.card.rarity ?? ''}`.toLowerCase().includes(f));
const by = {
value: (a, b) => (priceUsd(b.card, b.variant).usd ?? 0) - (priceUsd(a.card, a.variant).usd ?? 0),
recent: (a, b) => b.addedAt - a.addedAt,
name: (a, b) => a.card.name.localeCompare(b.card.name),
set: (a, b) => (b.card.set.releaseDate ?? '').localeCompare(a.card.set.releaseDate ?? '') || (parseInt(a.card.number) || 0) - (parseInt(b.card.number) || 0),
};
list = list.sort(by[sort] ?? by.value);
const box = $('binder-pages');
if (!binder.length) {
box.innerHTML = `<div class="md:col-span-2 rounded-3xl border-2 border-dashed border-line p-10 text-center">
<p class="text-white font-semibold text-lg">Your binder is empty</p>
<p class="text-slate-400 mt-1">Scan your first card and it will land here.</p>
<a href="#scan" class="btn btn-sun mt-5 text-xl">📷 Scan a card</a></div>`;
return;
}
if (!list.length) {
box.innerHTML = `<p class="text-slate-400">No cards match “${esc(f)}”.</p>`;
return;
}
const pages = [];
for (let i = 0; i < list.length; i += 9)
pages.push(list.slice(i, i + 9));
box.innerHTML = pages.map((pg, pi) => `
<div class="rounded-3xl bg-binder/90 border-2 border-line p-3 sm:p-4 shadow-2xl">
<div class="grid grid-cols-3 gap-2 sm:gap-3">
${pg.map(e => {
const p = priceUsd(e.card, e.variant).usd;
return `<button data-entry="${esc(e.uid)}" class="pocket relative rounded-xl p-1.5 border border-white/10 hover:border-sun focus:outline-none focus-visible:ring-4 ring-sun/40 text-left">
<img src="${esc(e.card.images.small)}" alt="${esc(e.card.name)}" loading="lazy" class="card-img w-full rounded-lg object-cover" />
${e.qty > 1 ? `<span class="absolute top-2.5 right-2.5 rounded-full bg-ink/90 text-white text-xs font-semibold px-2 py-0.5">×${e.qty}</span>` : ''}
${/reverse/i.test(e.variant) || /holo/i.test(e.variant) ? `<span class="absolute top-2.5 left-2.5 rounded-full bg-ink/90 text-sun text-[11px] px-1.5 py-0.5">${esc(vLabel(e.variant))}</span>` : ''}
<span class="block mt-1 px-0.5 text-[12px] leading-tight text-white font-semibold truncate">${esc(e.card.name)}</span>
<span class="flex items-center justify-between gap-1 px-0.5"><span class="text-[10px] text-slate-400 truncate">${esc(e.card.number)}/${esc(e.card.set.printedTotal)}${e.card.hp ? ' · ' + esc(e.card.hp) + ' HP' : ''}</span><span class="text-[13px] font-semibold text-sun tabular-nums shrink-0">${fmt(p == null ? null : p * e.qty)}</span></span>
</button>`;
}).join('')}
${Array.from({ length: 9 - pg.length }, () => `<div class="pocket rounded-xl border border-white/5 card-img"></div>`).join('')}
</div>
<p class="text-center text-xs text-slate-500 mt-3">Page ${pi + 1} of ${pages.length}</p>
</div>`).join('');
}
function renderBreakdown(total) {
const box = $('bnd-breakdown');
box.classList.toggle('hidden', !binder.length);
if (!binder.length)
return;
const sets = new Map();
for (const e of binder) {
const k = e.card.set.id, s = sets.get(k) ?? { name: e.card.set.name, value: 0, cards: 0 };
s.value += entryValue(e);
s.cards += e.qty;
sets.set(k, s);
}
const list = [...sets.values()].sort((a, b) => b.value - a.value);
const shown = list.slice(0, 6), rest = list.slice(6);
if (rest.length)
shown.push({ name: `${rest.length} other set${rest.length > 1 ? 's' : ''}`, value: rest.reduce((s, x) => s + x.value, 0), cards: rest.reduce((s, x) => s + x.cards, 0) });
const max = Math.max(...shown.map(x => x.value), 0.01);
$('bnd-sets').innerHTML = shown.map(x => `
<div>
<div class="flex justify-between gap-3 text-sm"><span class="truncate text-white font-medium">${esc(x.name)} <span class="text-slate-400 font-normal">· ${x.cards} card${x.cards > 1 ? 's' : ''}</span></span>
<span class="tabular-nums text-sun font-semibold shrink-0">${fmt(x.value)}${total ? ` <span class="text-slate-400 font-normal">${Math.round(x.value / total * 100)}%</span>` : ''}</span></div>
<div class="mt-1.5 h-3 rounded-full bg-ink/70 overflow-hidden"><div class="h-full rounded-full bg-gradient-to-r from-[#e3350d] to-sun" style="width:${Math.max(2, x.value / max * 100)}%"></div></div>
</div>`).join('');
const top5 = [...binder].sort((a, b) => entryValue(b) - entryValue(a)).slice(0, 5);
$('bnd-top5').innerHTML = top5.map((e, i) => `
<li><button data-entry="${esc(e.uid)}" class="w-full flex items-center gap-3 rounded-2xl bg-ink/50 hover:bg-ink/80 border border-white/10 hover:border-sun p-2 text-left">
<span class="font-display text-sun w-6 text-center">${i + 1}</span>
<img src="${esc(e.card.images.small)}" alt="" class="w-10 rounded-md card-img object-cover" />
<span class="min-w-0 flex-1"><span class="block truncate text-white font-semibold">${esc(e.card.name)}${e.qty > 1 ? ` ×${e.qty}` : ''}</span><span class="block truncate text-xs text-slate-400">${esc(e.card.set.name)} · ${esc(vLabel(e.variant))}</span></span>
<span class="tabular-nums text-sun font-bold">${fmt(entryValue(e))}</span>
</button></li>`).join('');
}
async function refreshPrices() {
if (!binder.length)
return toast('Nothing to refresh yet');
const btn = $('btn-refresh');
btn.disabled = true;
const ids = [...new Set(binder.map(e => e.card.id))];
let done = 0;
try {
for (let i = 0; i < ids.length; i += 20) {
const chunk = ids.slice(i, i + 20);
btn.textContent = `Refreshing ${done}/${ids.length}…`;
const res = await apiSearch(`(${chunk.map(id => `id:${id}`).join(' OR ')})`, 50);
const map = new Map(res.map(c => [c.id, c]));
binder.forEach(e => { const c = map.get(e.card.id); if (c) {
e.card = c;
e.refreshedAt = Date.now();
} });
done += chunk.length;
}
saveBinder();
toast('Prices updated');
}
catch {
toast('Could not reach the price service — try again in a minute');
}
finally {
btn.disabled = false;
btn.textContent = '↻ Refresh prices';
}
}
let stream = null;
const video = $('video');
async function startCamera() {
if (!navigator.mediaDevices?.getUserMedia) {
toast('This browser can’t use the camera — use Upload photo instead');
return;
}
try {
stream = await navigator.mediaDevices.getUserMedia({
video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
});
video.srcObject = stream;
await video.play();
$('cam-placeholder').classList.add('hidden');
$('guide').classList.remove('hidden');
$('btn-capture').disabled = false;
const track = stream.getVideoTracks()[0];
try {
await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
}
catch { }
}
catch (e) {
toast(e?.name === 'NotAllowedError' ? 'Camera permission was blocked — allow it in your browser settings' : 'Couldn’t start the camera — try Upload photo');
}
}
function stopCamera() {
stream?.getTracks().forEach(t => t.stop());
stream = null;
video.srcObject = null;
$('cam-placeholder').classList.remove('hidden');
$('guide').classList.add('hidden');
$('btn-capture').disabled = true;
}
function grabGuideFromVideo() {
const wrap = $('cam-wrap').getBoundingClientRect(), g = $('guide').getBoundingClientRect();
const vw = video.videoWidth, vh = video.videoHeight;
const scale = Math.max(wrap.width / vw, wrap.height / vh);
const ox = (wrap.width - vw * scale) / 2, oy = (wrap.height - vh * scale) / 2;
const pad = 0.04;
let sx = (g.left - wrap.left - ox) / scale - g.width / scale * pad;
let sy = (g.top - wrap.top - oy) / scale - g.height / scale * pad;
let sw = g.width / scale * (1 + 2 * pad), sh = g.height / scale * (1 + 2 * pad);
sx = Math.max(0, sx);
sy = Math.max(0, sy);
sw = Math.min(vw - sx, sw);
sh = Math.min(vh - sy, sh);
const c = document.createElement('canvas');
c.width = Math.round(sw);
c.height = Math.round(sh);
c.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
return c;
}
function cardFromImage(img) {
let src = document.createElement('canvas');
const landscape = img.width > img.height * 1.05;
src.width = landscape ? img.height : img.width;
src.height = landscape ? img.width : img.height;
const sctx = src.getContext('2d');
if (landscape) {
sctx.translate(src.width, 0);
sctx.rotate(Math.PI / 2);
}
sctx.drawImage(img, 0, 0);
const ar = 63 / 88;
let w = src.width, h = w / ar;
if (h > src.height) {
h = src.height;
w = h * ar;
}
w *= 0.98;
h *= 0.98;
const c = document.createElement('canvas');
c.width = Math.round(w);
c.height = Math.round(h);
c.getContext('2d').drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, c.width, c.height);
return c;
}
function region(card, x, y, w, h, invert = false) {
const sx = card.width * x, sy = card.height * y, sw = card.width * w, sh = card.height * h;
const targetW = 1400, k = targetW / sw;
const c = document.createElement('canvas');
c.width = targetW;
c.height = Math.round(sh * k);
const ctx = c.getContext('2d', { willReadFrequently: true });
ctx.imageSmoothingQuality = 'high';
ctx.drawImage(card, sx, sy, sw, sh, 0, 0, c.width, c.height);
const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
let lo = 255, hi = 0;
const g = new Uint8ClampedArray(px.length / 4);
for (let i = 0, j = 0; i < px.length; i += 4, j++) {
const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
g[j] = v;
if (v < lo)
lo = v;
if (v > hi)
hi = v;
}
const range = Math.max(1, hi - lo);
for (let i = 0, j = 0; i < px.length; i += 4, j++) {
let v = ((g[j] - lo) / range) * 255;
if (invert)
v = 255 - v;
px[i] = px[i + 1] = px[i + 2] = v;
}
ctx.putImageData(d, 0, 0);
return c;
}
let worker = null;
async function getWorker(status) {
if (worker)
return worker;
for (let i = 0; i < 50 && typeof Tesseract === 'undefined'; i++)
await sleep(100);
if (typeof Tesseract === 'undefined')
throw new Error('Text reader failed to load');
status('Loading the text reader (first scan only)…');
worker = await Tesseract.createWorker('eng', 1, {
logger: (m) => { if (m.status === 'recognizing text')
return; if (m.progress != null)
status(`Getting ready… ${Math.round(m.progress * 100)}%`); },
});
return worker;
}
async function ocr(img, whitelist = '', psm = '6') {
const w = worker;
await w.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: psm });
const { data } = await w.recognize(img);
return String(data.text ?? '');
}
const STAGE_WORDS = /\b(BASIC|STAGE\s*[12I]?|STAGE|VSTAR|VMAX|RESTORED|BABY|LEVEL\s*UP|LV\.?|EVOLVES\s+FROM.*|TRAINER|ITEM|SUPPORTER|STADIUM|TOOL|POKEMON|POKÉMON|ENERGY|HP\s*\d*|\d+\s*HP)\b/gi;
function pickName(text) {
const lines = text.split('\n').map(l => l
.replace(/[^A-Za-zÀ-ÿ'’.\- ]/g, ' ')
.replace(STAGE_WORDS, ' ')
.replace(/\s+/g, ' ').trim())
.filter(l => l.replace(/[^A-Za-z]/g, '').length >= 3);
if (!lines.length)
return '';
let best = lines.sort((a, b) => b.replace(/[^A-Za-z]/g, '').length - a.replace(/[^A-Za-z]/g, '').length)[0];
const words = best.split(' ').filter(w => w.length >= 2 || /^[A-Z]$/.test(w));
const keepSuffix = /^(ex|EX|GX|V|VMAX|VSTAR|BREAK|LV|δ)$/;
while (words.length > 1 && words[0].length < 3 && !keepSuffix.test(words[0]))
words.shift();
best = words.join(' ').replace(/^[a-z]/, c => c.toUpperCase());
return best.slice(0, 40);
}
let scanning = false;
async function scanCanvas(card) {
if (scanning)
return;
scanning = true;
const status = (s) => ($('scan-status').textContent = s);
const btn = $('btn-capture');
btn.disabled = true;
$('scanline').classList.remove('hidden');
try {
await getWorker(status);
status('Reading the card…');
let nameText = await ocr(region(card, 0.04, 0.025, 0.72, 0.085), '', '7');
let name = pickName(nameText);
if (name.replace(/[^A-Za-z]/g, '').length < 4) {
nameText = await ocr(region(card, 0.04, 0.025, 0.72, 0.085, true), '', '7');
const alt = pickName(nameText);
if (alt.length > name.length)
name = alt;
}
const numWl = '0123456789/ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let numText = await ocr(region(card, 0, 0.875, 1, 0.11), numWl, '6');
let parsed = parseNumberField(numText);
if (!parsed.number) {
numText = await ocr(region(card, 0, 0.875, 1, 0.11, true), numWl, '6');
parsed = parseNumberField(numText);
}
if (!name && !parsed.number) {
status('Trying the whole card…');
const all = await ocr(region(card, 0, 0, 1, 1), '', '3');
parsed = parseNumberField(all);
name = pickName(all.split('\n').slice(0, 3).join('\n'));
}
$('f-name').value = name;
$('f-number').value = parsed.number ? parsed.number + (parsed.total ? '/' + parsed.total : '') : '';
if (!name && !parsed.number) {
status('Couldn’t read that one. Try better light, fill the frame, or type the name below.');
return;
}
status(`Read: ${[name, parsed.number && `#${parsed.number}${parsed.total ? '/' + parsed.total : ''}`].filter(Boolean).join(' · ')} — finding it…`);
await runLookup({ name, ...parsed }, true);
}
catch (e) {
console.error(e);
status('Something went wrong reading the card. Check your connection and try again.');
}
finally {
scanning = false;
btn.disabled = !stream;
$('scanline').classList.add('hidden');
}
}
async function runLookup(l, fromScan = false) {
const box = $('scan-results');
loadingTiles(box);
$('match-count').textContent = '';
try {
const cards = await findCards(l);
renderResults(box, cards, 'No matches. Check the name and number above, then tap Find card.');
$('match-count').textContent = cards.length ? `${cards.length} found` : '';
if (fromScan)
$('scan-status').textContent = cards.length ? 'Tap the card that matches yours to add it.' : 'No match yet — fix the name or number and tap Find card.';
if (fromScan && cards.length >= 1 && l.number && normNumber(cards[0].number) === l.number &&
(cards.length === 1 || (l.total && String(cards[0].set.printedTotal) === l.total && !(cards[1] && normNumber(cards[1].number) === l.number && String(cards[1].set.printedTotal) === l.total)))) {
if (navigator.vibrate)
navigator.vibrate(40);
openCard(cards[0]);
}
}
catch {
box.innerHTML = `<p class="col-span-full text-flame text-sm">Couldn’t reach the card database. Check your internet and try again.</p>`;
}
}
const VIEWS = ['scan', 'search', 'binder'];
function route() {
const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'scan';
document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== v));
document.querySelectorAll('[data-tab]').forEach(t => {
const on = t.dataset.tab === v;
t.classList.toggle('text-sun', on);
t.classList.toggle('text-slate-300', !on);
t.classList.toggle('bg-sun/15', on);
t.setAttribute('aria-current', on ? 'page' : 'false');
});
if (v !== 'scan' && stream)
stopCamera();
if (v === 'binder')
renderBinder();
window.scrollTo({ top: 0 });
}
function renderAll() {
updateHeader();
renderBinder();
if (lastResults.length) {
const target = !$('view-search').classList.contains('hidden') ? $('search-results') : $('scan-results');
renderResults(target, lastResults, '');
}
}
$('btn-cam').onclick = startCamera;
$('btn-capture').onclick = () => { if (video.videoWidth)
scanCanvas(grabGuideFromVideo()); };
$('file').onchange = async (e) => {
const f = e.target.files?.[0];
if (!f)
return;
try {
const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
await scanCanvas(cardFromImage(bmp));
}
catch {
toast('Couldn’t open that image');
}
e.target.value = '';
};
$('detected').addEventListener('submit', e => {
e.preventDefault();
const name = $('f-name').value.trim();
const parsed = parseNumberField($('f-number').value);
if (!name && !parsed.number)
return toast('Type a name or a card number');
runLookup({ name, ...parsed });
});
$('search-form').addEventListener('submit', async (e) => {
e.preventDefault();
const q = $('q').value.trim();
if (!q)
return;
const box = $('search-results');
loadingTiles(box);
const parsed = parseNumberField(q);
const name = q.replace(/[A-Z]{0,4}\d{1,3}\s*\/\s*[A-Z]{0,4}\d{1,3}/i, '').trim();
try {
renderResults(box, await findCards({ name, ...(parsed.total ? parsed : { number: '', total: '' }) }), `No cards found for “${q}”.`);
}
catch {
box.innerHTML = `<p class="col-span-full text-flame text-sm">Couldn’t reach the card database. Check your internet and try again.</p>`;
}
});
document.addEventListener('click', e => {
const t = e.target;
const pick = t.closest('[data-pick]');
if (pick) {
const c = lastResults[Number(pick.dataset.pick)];
if (c)
openCard(c);
return;
}
const ent = t.closest('[data-entry]');
if (ent) {
const en = binder.find(x => x.uid === ent.dataset.entry);
if (en)
openCard(en.card, en);
}
});
$('bnd-filter').addEventListener('input', renderBinder);
$('bnd-sort').addEventListener('change', renderBinder);
$('btn-refresh').onclick = refreshPrices;
const sDlg = $('settings-dlg');
$('btn-settings').onclick = () => {
$('s-currency').value = settings.currency;
$('s-source').value = settings.source;
$('s-key').value = settings.apiKey;
sDlg.showModal();
};
sDlg.addEventListener('close', () => {
if (sDlg.returnValue !== 'save')
return;
settings = {
currency: $('s-currency').value,
source: $('s-source').value,
apiKey: $('s-key').value.trim(),
};
save(KEYS.settings, settings);
renderAll();
toast('Settings saved');
});
$('btn-export').onclick = () => {
const blob = new Blob([JSON.stringify({ app: 'card-binder', version: 1, exportedAt: new Date().toISOString(), binder }, null, 1)], { type: 'application/json' });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = `card-binder-backup-${new Date().toLocaleDateString('en-CA')}.json`;
a.click();
setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('import-file').onchange = async (e) => {
const f = e.target.files?.[0];
if (!f)
return;
try {
const j = JSON.parse(await f.text());
const list = Array.isArray(j) ? j : j.binder;
if (!Array.isArray(list) || !list.every((x) => x?.card?.id && x?.uid))
throw 0;
const have = new Set(binder.map(e => e.uid));
binder.push(...list.filter((x) => !have.has(x.uid)));
saveBinder();
sDlg.close();
toast(`Restored ${list.length} entries`);
}
catch {
toast('That file isn’t a Card Binder backup');
}
e.target.value = '';
};
$('btn-clear').onclick = () => {
const b = $('btn-clear');
if (b.dataset.armed) {
binder = [];
saveBinder();
sDlg.close();
toast('Binder emptied');
delete b.dataset.armed;
b.textContent = 'Empty binder';
return;
}
b.dataset.armed = '1';
b.textContent = 'Tap again to confirm';
setTimeout(() => { delete b.dataset.armed; b.textContent = 'Empty binder'; }, 4000);
};
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.hidden && stream)
stopCamera(); });
route();
updateHeader();
refreshRates();
