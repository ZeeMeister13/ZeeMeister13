{
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const main = $('#main');
const XP = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
const NAV = [['campaigns', 'Campaigns'], ['monsters', 'Monsters'], ['spells', 'Spells'], ['conditions', 'Conditions'], ['rules', 'House rules'], ['notes', 'Notes'], ['options', 'Options']];
const GAINS = { xp: 'XP', gold: 'Gold', item: 'Item', level: 'Levels', other: 'Something else' };

// ---- Small page state that should survive a reload of this tab
const S = { route: '', edit: null, pin: null, q: {}, cr: '', type: '', lv: '', cls: '', sel: {}, draft: {}, loc: null, who: null };
try { Object.assign(S, JSON.parse(sessionStorage.getItem('dm-ui') || '{}')); } catch {}
const keep = () => { try { sessionStorage.setItem('dm-ui', JSON.stringify(S)); } catch {} };

// ---- Rulebook data
const edition = () => Store.get('options')?.edition || '2024';
const srd = () => window.SRD?.[edition()];
const loading = {};
function loadSrd(e = edition()) {
  if (window.SRD?.[e]) return Promise.resolve();
  return loading[e] ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = `data/srd-${e}.js`; s.onload = ok;
    s.onerror = () => { delete loading[e]; no(); };
    document.head.append(s);
  });
}
const crText = c => ({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }[c] ?? String(c ?? '?'));
const crNum = v => { const [a, b] = String(v).split('/'); return b ? a / b : parseFloat(a); };
const byName = (a, b) => (a.n || '').localeCompare(b.n || '');
const monsters = () => [...Store.all('mon'), ...(srd()?.monsters || [])].sort(byName);

// ---- Text: a little Markdown, plus [[Name]] links to anything in the vault
const inline = s => esc(s)
  .replace(/\*\*\*(.+?)\*\*\*/g, '<b><i>$1</i></b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(\S[^*]*?)\*/g, '<i>$1</i>')
  .replace(/\[\[(.+?)\]\]/g, (_, n) => `<button type="button" class="link" data-act="look" data-n="${n}">${n}</button>`);
function md(src) {
  const out = []; let list = [], quote = [], rows = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map(l => `<li>${inline(l)}</li>`).join('')}</ul>`);
    if (quote.length) out.push(`<blockquote>${quote.map(l => `<p>${inline(l)}</p>`).join('')}</blockquote>`);
    if (rows.length) out.push(`<div class="scroll"><table>${rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('')}</tr>`).join('')}</table></div>`);
    list = []; quote = []; rows = [];
  };
  for (const raw of String(src || '').split('\n')) {
    const l = raw.trim(); let m;
    if (!l) { flush(); continue; }
    if (l[0] === '|') { if (list.length || quote.length) flush(); if (!/^[|\s:-]+$/.test(l)) rows.push(l.replace(/^\||\|$/g, '').split('|').map(c => c.trim())); }
    else if ((m = l.match(/^[-*•]\s+(.*)/))) { if (quote.length || rows.length) flush(); list.push(m[1]); }
    else if ((m = l.match(/^>\s?(.*)/))) { if (list.length || rows.length) flush(); if (m[1]) quote.push(m[1]); }
    else if ((m = l.match(/^#+\s+(.*)/))) { flush(); out.push(`<h4>${inline(m[1])}</h4>`); }
    else { flush(); out.push(`<p>${inline(l)}</p>`); }
  }
  flush();
  return out.join('');
}
const blocks = s => String(s || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
const when = t => t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const num = n => Number(n || 0).toLocaleString();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---- Form pieces. data-f="record:field" saves as you type; data-d="key" is a draft kept until it is sent.
const plus = target => `<div class="plus"><span>Insert</span>${[['Monster', 'Monster'], ['Spell', 'Spell'], ['Condition', 'Condition'], ['Note', 'Note or rule']].map(([k, l]) => btn('insert', `+ ${l}`, { k, t: target }, 'quiet')).join('')}</div>`;
const field = (label, id, f, v, o = {}) => `${o.area ? plus(`f-${id}-${f}`) : ''}<label class="${o.cls || ''}">${label}<${o.area ? 'textarea' : 'input'} id="f-${id}-${f}" data-f="${id}:${f}" ${o.num ? 'type="number" inputmode="numeric" data-num' : ''} ${o.list ? `list="${o.list}"` : ''} placeholder="${esc(o.ph || '')}" ${o.area ? `rows="${o.area}">${esc(v)}</textarea>` : `value="${esc(v)}">`}</label>`;
const draft = (label, key, o = {}) => `<label class="${o.cls || ''}">${label}<${o.area ? 'textarea' : 'input'} id="d-${key}" data-d="${key}" ${o.type ? `type="${o.type}"` : ''} placeholder="${esc(o.ph || '')}" ${o.area ? `rows="${o.area}">${esc(S.draft[key])}</textarea>` : `value="${esc(S.draft[key])}">`}</label>`;
const take = key => { const v = (S.draft[key] || '').trim(); delete S.draft[key]; return v; };
const btn = (act, label, data = {}, cls = '') => `<button type="button" class="${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`;

// ---- Campaign helpers
const scenes = cid => Store.all('scene').filter(s => s.cid === cid).sort((a, b) => a.o - b.o);
const party = cid => Store.all('pc').filter(p => p.cid === cid).sort((a, b) => (a.made || 0) - (b.made || 0));
const gainText = g => g.cost ? `${g.text}, bought for ${num(g.cost)} gp` : g.kind === 'xp' ? `${num(g.amt)} XP` : g.kind === 'gold' ? `${num(g.amt)} gp` : g.kind === 'level' ? plural(g.amt, 'level') : (g.amt > 1 ? `${g.amt} × ` : '') + g.text;
// One award can go to several characters. Fold their log lines back into one entry.
function awards(cid) {
  const m = new Map();
  for (const p of party(cid)) for (const g of p.log || []) {
    if (!m.has(g.id)) m.set(g.id, { ...g, who: [] });
    m.get(g.id).who.push(p.n);
  }
  return [...m.values()].sort((a, b) => a.at - b.at);
}
const readyLevel = p => { let l = 1; XP.forEach((x, i) => { if ((p.xp || 0) >= x) l = i + 1; }); return l; };

// ---- The map: scenes as dungeon rooms. Places not reached yet stay as dashed outlines.
function mapHtml(c, list, sel) {
  return `<div class="map" id="map" data-c="${c.id}" data-sel="${sel || ''}"><div class="floor">${list.length ? '' : '<p class="fog">No rooms on the map yet. Each scene you add becomes one.</p>'}</div></div>`;
}
function drawMap() {
  const el = $('#map'); if (!el) return;
  const floor = $('.floor', el), c = Store.get(el.dataset.c), list = c ? scenes(el.dataset.c) : [];
  if (!list.length) return;
  const W = floor.clientWidth, cols = Math.max(2, Math.min(6, Math.floor(W / 185))), cw = W / cols, ch = 128;
  const at = list.map((s, i) => {
    const r = Math.floor(i / cols), k = i % cols, x = r % 2 ? cols - 1 - k : k;
    const h = [...s.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0) >>> 0, 7);
    const w = Math.min(cw - 26, cw * (0.8 + (h % 5) * 0.025)), hh = 84 + (h % 3) * 9;
    return { cx: (x + .5) * cw, cy: (r + .5) * ch, w, hh, r: h % 4 === 1 ? 26 : 0 };
  });
  const seen = s => s.st === 'done' || s.id === c.now;
  const hall = (cls, w) => at.slice(1).map((b, i) => {
    const a = at[i], open = seen(list[i]) && seen(list[i + 1]);
    return `<path class="${cls}${open ? ' open' : ''}" stroke-width="${w}" d="M${a.cx} ${a.cy}L${b.cx} ${b.cy}"/>`;
  }).join('');
  const H = Math.ceil(list.length / cols) * ch;
  floor.style.height = H + 'px';
  floor.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${hall('hall', 18)}</svg>` + list.map((s, i) => {
    const p = at[i], now = s.id === c.now, state = now ? 'now' : s.st || 'todo', n = (s.pins || []).length;
    return `<a href="#s-${s.id}" class="room ${state}" ${s.id === el.dataset.sel ? 'aria-current="true"' : ''} style="left:${p.cx - p.w / 2}px;top:${p.cy - p.hh / 2}px;width:${p.w}px;height:${p.hh}px;border-radius:${p.r}px">
      <b>${i + 1}</b><span>${esc(s.n || 'Untitled scene')}</span><small>${now ? 'Party is here' : { done: 'Finished', skip: 'Skipped', todo: '' }[state]}${n ? `${now || state !== 'todo' ? ', ' : ''}${plural(n, 'note')}` : ''}</small></a>`;
  }).join('');
  const cur = $('[aria-current]', floor);
  if (cur && el.dataset.shown !== el.dataset.sel) { el.scrollTop = cur.offsetTop - el.clientHeight / 2 + 40; el.dataset.shown = el.dataset.sel; }
}
const mapSize = new ResizeObserver(() => drawMap());

function campHead(c, tab) {
  const list = scenes(c.id), done = list.filter(s => s.st === 'done').length;
  return `<section class="field"><div class="wrap head">
    <input class="title" id="f-${c.id}-n" data-f="${c.id}:n" value="${esc(c.n)}" aria-label="Campaign name">
    <p>${list.length ? `${done} of ${plural(list.length, 'scene')} finished` : 'No scenes yet'}, ${plural(party(c.id).length, 'character')}</p>
    <nav class="tabs" aria-label="Campaign">${[['c', 'Map and scenes'], ['p', 'Party'], ['j', 'Journal']].map(([k, l]) => `<a href="#${k}-${c.id}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
  </div>${tab === 'c' ? `<div class="wrap">${mapHtml(c, list, S.scene)}</div>` : ''}</section>`;
}

// ---- Views
const V = {};
V.campaigns = () => {
  const cs = Store.all('camp').sort((a, b) => (b.made || 0) - (a.made || 0));
  return `<section class="field"><div class="wrap head"><h1>${cs.length ? 'Your campaigns' : 'Start your first campaign'}</h1>
    <form data-form="camp" class="row">${draft('Campaign name', 'camp', { ph: 'What do you call it?' })}<button class="main">Create campaign</button></form>
    ${cs.length ? '' : `<div class="ghost" aria-hidden="true"><i></i><i></i><i></i></div><p>You write a campaign as a chain of scenes. They appear here as rooms on a map, and the map fills in as the party plays through them.</p><p>${btn('sample', 'Look around an example first')}</p>`}
  </div></section>
  <div class="wrap camps">${cs.map(c => {
    const list = scenes(c.id), done = list.filter(s => s.st === 'done').length, now = Store.get(c.now);
    return `<article><h2><a href="#c-${c.id}">${esc(c.n || 'Untitled campaign')}</a></h2>
      <p>${now ? `The party is at <b>${esc(now.n || 'an untitled scene')}</b>.` : 'Not started.'}</p>
      <div class="bar"><i style="width:${list.length ? done / list.length * 100 : 0}%"></i></div>
      <p class="dim">${done} of ${plural(list.length, 'scene')} finished. ${esc(party(c.id).map(p => p.n).join(', '))}</p>
      ${btn('delcamp', 'Delete', { id: c.id }, 'quiet')}</article>`;
  }).join('')}</div>`;
};

function giveForm(c, sid) {
  const ps = party(c.id), k = S.draft.gk || 'xp';
  if (!ps.length) return `<p>Add your players on the <a href="#p-${c.id}">Party page</a>, then you can hand out XP, gold and items here.</p>`;
  const what = k === 'item' || k === 'other';
  return `<form data-form="give" data-c="${c.id}" data-s="${sid || ''}">
    <div class="picks" role="group" aria-label="What they gain">${Object.entries(GAINS).map(([v, l]) => `<label><input type="radio" name="gk" id="gk-${v}" value="${v}" ${v === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div class="row">${what ? draft(k === 'item' ? 'Item' : 'What they gained', 'gt', { ph: k === 'item' ? 'Cloak of Elvenkind' : 'A favour from the harbourmaster' }) : ''}
    ${k === 'other' ? '' : draft(k === 'item' ? 'How many each' : k === 'xp' ? 'XP' : k === 'gold' ? 'Gold pieces' : 'Levels each', 'ga', { type: 'number', cls: 'short', ph: k === 'item' || k === 'level' ? '1' : '' })}</div>
    ${k === 'xp' || k === 'gold' ? `<label class="tick"><input type="checkbox" id="gsplit" data-tick="gsplit" ${S.draft.gsplit === false ? '' : 'checked'}> Split the total between them</label>` : ''}
    <div class="picks" role="group" aria-label="Who gains it">${ps.map(p => `<label><input type="checkbox" id="gw-${p.id}" data-tick="gw-${p.id}" value="${p.id}" class="who" ${S.draft['gw-' + p.id] === false ? '' : 'checked'}><span>${esc(p.n || 'Unnamed')}</span></label>`).join('')}</div>
    <button class="main">Give to the party</button></form>`;
}
const gainList = (gs, link) => gs.length ? `<ul class="gains">${gs.map(g => `<li><span><b>${esc(gainText(g))}</b> to ${esc(g.who.join(', '))}${link && Store.get(g.sid) ? ` at <a href="#s-${g.sid}">${esc(Store.get(g.sid).n || 'a scene')}</a>` : ''}</span>${btn('undogain', 'Take back', { g: g.id, c: link || '' }, 'quiet')}</li>`).join('')}</ul>` : '';

function pinHtml(s, p) {
  if (S.pin?.id === p.id) return pinForm(s, p.i);
  return `<div class="pin"><div>${md(p.text)}</div><p class="dim">${when(p.at)} ${btn('editpin', 'Edit', { s: s.id, p: p.id }, 'quiet')}${btn('delpin', 'Delete', { s: s.id, p: p.id }, 'quiet')}</p></div>`;
}
const pinForm = s => `<form class="pin" data-form="pin" data-s="${s.id}">${plus('d-pin')}${draft('What happened here', 'pin', { area: 3, ph: 'They befriended the guard. He now owes them one.' })}<div class="row"><button class="main">Save note</button>${btn('nopin', 'Cancel')}</div></form>`;

// ---- Locations. Each kind has its own dropdown and its own list.
const find = { h: 'Things to find', cost: 'Worth', by: 'Taken by', no: 'Not found yet', add: 'Add a find', inv: 1 };
const LOC = {
  shop: { l: 'Shop', sub: ['What it sells', ['General goods', 'Weapons and armor', 'Potions and herbs', 'Magic items', 'Books and maps', 'Clothes and jewels', 'Mounts and vehicles', 'Black market']], list: { h: 'For sale', cost: 'Cost', by: 'Bought by', no: 'Not bought', add: 'Add an item', pay: 1, inv: 1 } },
  inn: { l: 'Tavern or inn', sub: ['Quality', ['Squalid', 'Poor', 'Modest', 'Comfortable', 'Wealthy', 'Aristocratic']], list: { h: 'Food, drink and rooms', cost: 'Cost', by: 'Bought by', no: 'Not bought', add: 'Add to the menu', pay: 1 } },
  temple: { l: 'Temple or shrine', sub: ['Attitude', ['Welcoming', 'Wary', 'Hostile', 'Abandoned']], list: { h: 'Services', cost: 'Cost', by: 'Bought by', no: 'Not bought', add: 'Add a service', pay: 1 } },
  room: { l: 'Dungeon room', sub: ['Danger', ['Safe', 'Trapped', 'Guarded', 'Puzzle', 'Cursed']], list: { ...find, h: 'Treasure', add: 'Add treasure' } },
  home: { l: 'House or hideout', sub: ['Who is there', ['Friends', 'Strangers', 'Enemies', 'Nobody']], list: find },
  wild: { l: 'Wilderness', sub: ['Terrain', ['Forest', 'Hills', 'Mountains', 'Swamp', 'Desert', 'Coast', 'Grassland', 'Underground']], list: find },
  other: { l: 'Something else', sub: null, list: find },
};
// Saves one value deep in a record. List items are found by id: "locs.<id>.items.<id>.n"
function setPath(id, path, v, wait) {
  const d = structuredClone(Store.get(id)), ks = path.split('.'), last = ks.pop();
  let at = d;
  for (const k of ks) { at = Array.isArray(at) ? at.find(x => x.id === k) : at[k]; if (!at) return; }
  if (Array.isArray(at)) { const i = at.findIndex(x => x.id === last); if (v === null) at.splice(i, 1); else at[i] = v; } else at[last] = v;
  Store.set(id, d, wait);
}
const deep = (label, id, path, v, o = {}) => `${o.area ? plus(`p-${path}`) : ''}<label class="${o.cls || ''}">${label}<${o.area ? 'textarea' : 'input'} id="p-${path}" data-p="${id}:${path}" ${o.num ? 'type="number" step="any" data-num' : ''} placeholder="${esc(o.ph || '')}" ${o.area ? `rows="${o.area}">${esc(v)}</textarea>` : `value="${esc(v)}">`}</label>`;
const deepPick = (label, id, path, opts, v) => `<label>${label}<select id="p-${path}" data-p="${id}:${path}" data-redraw>${opts.map(([a, b]) => `<option value="${esc(a)}" ${a === (v || '') ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
const priceGp = t => { const m = String(t || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(pp|gp|ep|sp|cp)?/i); return m ? coins(m[1] * { pp: 10, gp: 1, ep: .5, sp: .1, cp: .01 }[(m[2] || 'gp').toLowerCase()]) : 0; };
function locHtml(s, l) {
  const K = LOC[l.kind] || LOC.other, L = K.list, P = `locs.${l.id}`, ed = S.loc === l.id, ps = party(s.cid);
  const row = it => {
    const I = `${P}.items.${it.id}`;
    return ed ? `<div class="stock edit3">${deep('Name', s.id, I + '.n', it.n)}${deep(L.cost, s.id, I + '.cost', it.cost, { cls: 'short' })}${deep('Description', s.id, I + '.d', it.d)}${btn('delstock', 'Remove', { s: s.id, p: I }, 'quiet')}</div>`
      : `<div class="stock ${it.who ? 'gone' : ''}"><div><b>${esc(it.n)}</b>${it.d ? `<div class="dim">${md(it.d)}</div>` : ''}</div><span class="cost">${esc(it.cost)}</span>
        <label>${L.by}<select id="buy-${it.id}" data-buy="${s.id}:${l.id}:${it.id}"><option value="">${L.no}</option>${ps.map(p => `<option value="${p.id}" ${it.who === p.id ? 'selected' : ''}>${esc(p.n || 'Unnamed')}</option>`).join('')}<option value="other" ${it.who && !ps.some(p => p.id === it.who) ? 'selected' : ''}>Someone else</option></select></label></div>`;
  };
  return `<section class="loc" id="loc-${l.id}">${ed ? `<div class="row">${deep('Location name', s.id, P + '.n', l.n, { ph: 'The Gilded Anvil' })}${deepPick('Kind of place', s.id, P + '.kind', Object.entries(LOC).map(([k, v]) => [k, v.l]), l.kind)}${K.sub ? deepPick(K.sub[0], s.id, P + '.sub', [['', 'Not set'], ...K.sub[1].map(x => [x, x])], K.sub[1].includes(l.sub) ? l.sub : '') : ''}${deep('Who runs it', s.id, P + '.boss', l.boss, { ph: 'Name and manner' })}</div>${deep('Description', s.id, P + '.d', l.d, { area: 4 })}`
    : `<header><div><h4>${esc(l.n || 'Unnamed place')}</h4><p class="dim">${esc([K.l, K.sub?.[1].includes(l.sub) && l.sub, l.boss && `run by ${l.boss}`].filter(Boolean).join(', '))}</p></div>${btn('editloc', 'Edit', { l: l.id })}</header>${md(l.d)}`}
    ${(l.items || []).length ? `<h5>${L.h}</h5>${l.items.map(row).join('')}` : ''}
    <details ${ed || S.draft['open-' + l.id] ? 'open' : ''}><summary>${L.add}</summary><form data-form="stock" data-s="${s.id}" data-l="${l.id}"><div class="row">${draft('Name', 'sn-' + l.id)}${draft(L.cost, 'sc-' + l.id, { cls: 'short', ph: '50 gp' })}${draft('Description', 'sd-' + l.id, { cls: 'grow' })}<button>Add</button></div></form></details>
    ${ed ? `<div class="row">${btn('doneloc', 'Finish editing', {}, 'main')}${btn('delloc', 'Delete location', { s: s.id, l: l.id })}</div>` : ''}</section>`;
}
const fights = sid => Store.all('fight').filter(f => f.sid === sid).sort((a, b) => a.made - b.made);
const placesHtml = s => `<h3>Locations</h3>${(s.locs || []).map(l => locHtml(s, l)).join('')}<p>${btn('newloc', '+ Add location', { s: s.id })}</p>
  <h3>Fights</h3>${fights(s.id).map(f => `<p class="fightrow"><a href="#f-${f.id}">${esc(f.n || 'Fight')}</a> <span class="dim">${f.done ? `Over after ${plural(f.round, 'round')}` : f.turn ? `Round ${f.round}` : 'Ready to run'}, ${plural(f.list.filter(x => x.kind === 'mon').length, 'monster')}</span></p>`).join('')}<p>${btn('newfight', '+ Set up a fight', { s: s.id })}</p>`;

function sceneHtml(c, s, list) {
  const i = list.findIndex(x => x.id === s.id), prev = list[i - 1], next = list[i + 1], bs = blocks(s.d);
  const chs = [...new Set(list.map(x => x.ch).filter(Boolean))];
  if (S.edit === s.id) return `<div class="wrap edit">
    <div class="row">${field('Scene name', s.id, 'n', s.n, { ph: 'The flooded crypt' })}${field('Chapter', s.id, 'ch', s.ch, { ph: 'Optional', list: 'chs' })}<datalist id="chs">${chs.map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
    ${field('What you need to run it', s.id, 'd', s.d, { area: 18, ph: 'Leave a blank line between paragraphs. You can pin a note to each one while you play.' })}
    <p class="dim">Start a line with &gt; for text to read aloud, or - for a list. Use the Insert buttons to link a monster, spell, condition or note. It shows here as a name in double brackets, and becomes a link you can open while you play.</p>
    <div class="row">${btn('doneedit', 'Finish editing', {}, 'main')}${btn('move', 'Move earlier', { s: s.id, by: -1 })}${btn('move', 'Move later', { s: s.id, by: 1 })}${btn('delscene', 'Delete scene', { s: s.id })}</div>${placesHtml(s)}</div>`;
  // A pin remembers its paragraph's words, and its position in case the words change.
  const spot = p => { if (p.i < 0) return -1; const k = bs.indexOf(p.q); return k >= 0 ? k : Math.min(p.i, bs.length - 1); };
  const pins = k => (s.pins || []).filter(p => spot(p) === k).map(p => pinHtml(s, p)).join('') + (S.pin?.s === s.id && !S.pin.id && S.pin.i === k ? pinForm(s) : '');
  const here = c.now === s.id, gs = awards(c.id).filter(g => g.sid === s.id);
  return `<div class="wrap scene"><article>
    ${s.ch ? `<p class="dim">${esc(s.ch)}</p>` : ''}<h2><span class="no">${i + 1}.</span> ${esc(s.n || 'Untitled scene')}</h2>
    <div class="row">${here ? btn('finish', next ? 'Finish and move on' : 'Finish this scene', { s: s.id }, 'main') : btn('here', 'Party is here', { s: s.id }, 'main')}${btn('edit', 'Edit scene', { s: s.id })}${here ? '' : s.st ? btn('st', 'Mark as not played', { s: s.id, v: '' }) : btn('st', 'Skip', { s: s.id, v: 'skip' })}</div>
    ${bs.length ? bs.map((b, k) => `<div class="block"><div class="txt">${md(b)}</div>${btn('pin', 'Note', { s: s.id, i: k }, 'quiet add')}</div>${pins(k)}`).join('') : `<p>Nothing written for this scene yet. ${btn('edit', 'Write it', { s: s.id })}</p>`}
    ${placesHtml(s)}
    <h3>Notes on the whole scene</h3>${pins(-1)}${S.pin?.s === s.id && !S.pin.id && S.pin.i === -1 ? '' : btn('pin', 'Add a note', { s: s.id, i: -1 })}
    <p class="row ends">${prev ? `<a href="#s-${prev.id}">Back to ${esc(prev.n || 'the last scene')}</a>` : '<span></span>'}${next ? `<a href="#s-${next.id}">On to ${esc(next.n || 'the next scene')}</a>` : ''}</p>
  </article><aside><h3>What the party gains here</h3>${gainList(gs)}${giveForm(c, s.id)}</aside></div>`;
}
V.c = id => {
  const c = Store.get(id), list = scenes(id);
  const s = list.find(x => x.id === S.scene) || list.find(x => x.id === c.now) || list[0];
  S.scene = s?.id;
  return campHead({ id, ...c }, 'c') + `<div class="wrap"><form data-form="scene" data-c="${id}" class="row">${draft(list.length ? 'Add a scene to the end' : 'Name your first scene', 'scene', { ph: 'The road to Thornwick' })}<button${list.length ? '' : ' class="main"'}>Add scene</button></form></div>` + (s ? sceneHtml({ id, ...c }, s, list) : '');
};
V.s = id => { const s = Store.get(id); S.scene = id; return V.c(s.cid); };

function xpBar(p) {
  const l = p.level || 1, a = XP[l - 1] ?? 0, b = XP[l];
  if (!b) return `<p class="dim">${num(p.xp)} XP, highest level</p>`;
  const up = readyLevel(p) > l;
  return `<div class="bar"><i style="width:${Math.max(0, Math.min(1, ((p.xp || 0) - a) / (b - a))) * 100}%"></i></div><p class="dim">${up ? `<b class="hot">Ready for level ${l + 1}</b>, ${num(p.xp)} XP` : `${num(p.xp)} of ${num(b)} XP`}</p>`;
}
V.p = id => {
  const c = { id, ...Store.get(id) }, ps = party(id);
  return campHead(c, 'p') + `<div class="wrap scene"><div>
    ${ps.map(p => `<article class="pc"><div><h2><a href="#pc-${p.id}">${esc(p.n || 'Unnamed')}</a></h2><p>${esc([p.race, p.cls].filter(Boolean).join(' ') || 'No class yet')}${p.player ? `, played by ${esc(p.player)}` : ''}</p>${(p.cond || []).length ? `<p class="hot">${esc(p.cond.join(', '))}</p>` : ''}</div>
      <dl><div><dt>Level</dt><dd>${p.level || 1}</dd></div><div><dt>HP</dt><dd>${p.hp ?? 0}<small>/${p.max ?? 0}</small></dd></div><div><dt>AC</dt><dd>${p.ac || 0}</dd></div><div><dt>Gold</dt><dd>${num(p.gp)}</dd></div><div><dt>Items</dt><dd>${(p.items || []).length}</dd></div></dl><div class="xp">${xpBar(p)}</div></article>`).join('') || '<p>No characters yet. Add the first one below.</p>'}
    <form data-form="pc" data-c="${id}"><h3>Add a character</h3><div class="row">${draft('Character', 'pn')}${draft('Player', 'pp')}${draft('Race or species', 'pr')}${draft('Class', 'pc')}${draft('Level', 'pl', { type: 'number', cls: 'short', ph: '1' })}</div><button${ps.length ? '' : ' class="main"'}>Add character</button></form>
  </div><aside><h3>Give something outside a scene</h3>${giveForm(c, '')}</aside></div>`;
};
V.pc = id => {
  const p = { id, ...Store.get(id) }, c = Store.get(p.cid), F = (l, f, o) => field(l, id, f, p[f], o);
  const conds = (srd()?.conditions || []).map(x => x.n), log = [...(p.log || [])].reverse();
  return `<section class="field"><div class="wrap head"><p><a href="#p-${p.cid}">Back to ${esc(c?.n || 'the party')}</a></p><input class="title" id="f-${id}-n" data-f="${id}:n" value="${esc(p.n)}" aria-label="Character name"><p>Level ${p.level || 1} ${esc([p.race, p.cls].filter(Boolean).join(' '))}</p></div></section>
  <div class="wrap scene"><div>
    <div class="row">${F('Player', 'player')}${F('Race or species', 'race')}${F('Class', 'cls')}</div>
    <div class="row nums">${F('Level', 'level', { num: 1 })}${F('XP', 'xp', { num: 1 })}${F('HP now', 'hp', { num: 1 })}${F('HP max', 'max', { num: 1 })}${F('AC', 'ac', { num: 1 })}${F('Gold', 'gp', { num: 1 })}</div>
    <div id="xpbox">${xpBar(p)}</div>${readyLevel(p) > (p.level || 1) ? btn('levelup', `Level up to ${(p.level || 1) + 1}`, { id }, 'main') : ''}
    <h3>Inventory</h3>
    ${(p.items || []).map(it => `<div class="item"><input type="number" class="qty" id="q-${it.id}" data-item="${id}:${it.id}:q" value="${esc(it.q)}" aria-label="How many"><input id="i-${it.id}" data-item="${id}:${it.id}:n" value="${esc(it.n)}" aria-label="Item"><input id="t-${it.id}" data-item="${id}:${it.id}:d" value="${esc(it.d)}" placeholder="Details, charges, attuned" aria-label="Item details">${btn('delitem', 'Remove', { id, i: it.id }, 'quiet')}</div>`).join('') || '<p>Carrying nothing yet.</p>'}
    <form data-form="item" data-id="${id}" class="row">${draft('Add an item', 'it', { ph: 'Rope, 50 feet' })}<button>Add item</button></form>
    <h3>Conditions</h3>${conds.length ? `<div class="picks">${conds.map(n => `<label><input type="checkbox" id="co-${esc(n)}" data-cond="${id}" value="${esc(n)}" ${(p.cond || []).includes(n) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>` : '<p>Loading conditions…</p>'}
    ${(p.cond || []).map(n => btn('look', `Read ${esc(n)}`, { n }, 'link')).join(' ')}
    ${field('Your notes on this character', id, 'd', p.d, { area: 6, ph: 'Backstory hooks, secrets, what they want' })}
    <p>${btn('delpc', 'Delete character', { id }, 'quiet')}</p>
  </div><aside><h3>Gained so far</h3>${log.length ? `<ul class="gains">${log.map(g => `<li><span><b>${esc(gainText(g))}</b><br><span class="dim">${when(g.at)}${Store.get(g.sid) ? `, <a href="#s-${g.sid}">${esc(Store.get(g.sid).n || 'a scene')}</a>` : ''}</span></span></li>`).join('')}</ul>` : '<p>Nothing yet. XP, gold and items you hand out during scenes are listed here.</p>'}</aside></div>`;
};
// ---- Fights. Characters' HP and conditions live on their own sheets; monsters keep theirs here.
const monOf = x => Store.get(x.ref)?.t === 'mon' ? { id: x.ref, ...Store.get(x.ref) } : window.SRD?.[x.ed]?.monsters.find(m => m.n === x.ref);
const pcOf = x => x.kind === 'pc' ? Store.get(x.ref) : null;
const live = x => { const p = pcOf(x); return p ? { n: p.n, hp: p.hp || 0, max: p.max || 0, ac: p.ac, cond: p.cond || [] } : { n: x.n, hp: x.hp || 0, max: x.max || 0, ac: x.ac, cond: x.cond || [] }; };
const isDown = x => x.kind === 'mon' && live(x).hp <= 0;
const order = f => [...f.list].sort((a, b) => (b.init ?? -99) - (a.init ?? -99));
const dexMod = m => { const d = m?.ab?.[1] ?? +(m?.d?.match(/\*\*Dex\*\* (\d+)/)?.[1] ?? 10); return Math.floor((d - 10) / 2); };
const rollInit = x => Math.ceil(Math.random() * 20) + dexMod(x.kind === 'mon' ? monOf(x) : null);
const monXp = m => m?.xp ?? srd()?.monsters.find(x => x.cr === crNum(m?.cr))?.xp ?? 0;
const saveCombatant = (fid, x, d) => { if (pcOf(x)) Store.patch(x.ref, d); else Store.set(fid, { ...Store.get(fid), list: Store.get(fid).list.map(y => y.id === x.id ? { ...y, ...d } : y) }); };
V.f = id => {
  const f = { id, ...Store.get(id) }, s = Store.get(f.sid), all = order(f), started = !!f.turn;
  const need = [...new Set(f.list.filter(x => x.kind === 'mon' && x.ed).map(x => x.ed))].filter(e => !window.SRD?.[e]);
  need.forEach(e => loadSrd(e).then(render, () => status('The rulebook did not load. Check your connection, then reload the page.')));
  const sel = f.list.find(x => x.id === S.who) || f.list.find(x => x.id === f.turn) || all.find(x => x.kind === 'mon') || all[0];
  const linked = [...new Set([...`${s?.d || ''} ${(s?.locs || []).map(l => l.d).join(' ')}`.matchAll(/\[\[(.+?)\]\]/g)].map(m => m[1]))].filter(n => monsters().some(m => m.n === n));
  const missing = party(f.cid).filter(p => !f.list.some(x => x.ref === p.id));
  const cur = f.list.find(x => x.id === f.turn), i = all.indexOf(cur), after = cur && [...all.slice(i + 1), ...all.slice(0, i)].find(x => !isDown(x));
  const rowH = x => { const v = live(x); return `<div class="fighter ${x.id === f.turn ? 'turn' : ''} ${isDown(x) ? 'down' : ''} ${x.id === sel?.id ? 'sel' : ''}">
    <input type="number" step="any" id="in-${x.id}" class="init" data-p="${id}:list.${x.id}.init" data-num data-redraw value="${esc(x.init)}" placeholder="–" aria-label="Initiative for ${esc(v.n)}">
    <button type="button" class="pickme" data-act="who" data-x="${x.id}"><b>${esc(v.n || 'Unnamed')}</b><small>${x.id === f.turn ? 'Their turn. ' : ''}${isDown(x) ? 'Down. ' : ''}${esc(v.cond.join(', '))}</small></button>
    <span class="hp ${v.max && v.hp <= v.max / 2 ? 'hot' : ''}">${v.hp}<small>/${v.max}</small></span>
    <form data-form="hurt" data-id="${id}" data-x="${x.id}"><input type="number" min="0" inputmode="numeric" id="d-hp-${x.id}" data-d="hp-${x.id}" value="${esc(S.draft['hp-' + x.id])}" aria-label="Damage or healing for ${esc(v.n)}" placeholder="0"><button>Damage</button><button type="button" data-act="heal" data-id="${id}" data-x="${x.id}">Heal</button></form></div>`; };
  const panel = () => {
    if (!sel) return '<p>Add monsters and characters to begin.</p>';
    const v = live(sel), m = sel.kind === 'mon' && monOf(sel), P = `list.${sel.id}`, p = pcOf(sel);
    return `<div class="mine"><div class="row">${p ? `<h2>${esc(v.n)}</h2><a href="#pc-${sel.ref}">Open character sheet</a>` : `${deep('Name', id, P + '.n', sel.n)}${deep('HP now', id, P + '.hp', sel.hp, { num: 1, cls: 'short' })}${deep('HP max', id, P + '.max', sel.max, { num: 1, cls: 'short' })}${deep('AC', id, P + '.ac', sel.ac, { num: 1, cls: 'short' })}`}</div>
      ${p ? `<p>AC ${p.ac || 0}, level ${p.level || 1} ${esc([p.race, p.cls].filter(Boolean).join(' '))}${p.player ? `, played by ${esc(p.player)}` : ''}</p>` : ''}
      <details ${v.cond.length || S.draft.copen ? 'open' : ''} data-keep="copen"><summary>Conditions${v.cond.length ? `: ${esc(v.cond.join(', '))}` : ''}</summary><div class="picks">${(srd()?.conditions || []).map(c => `<label><input type="checkbox" id="fc-${esc(c.n)}" data-fcond="${id}:${sel.id}" value="${esc(c.n)}" ${v.cond.includes(c.n) ? 'checked' : ''}><span>${esc(c.n)}</span></label>`).join('')}</div></details>
      ${v.cond.map(n => btn('look', `Read ${esc(n)}`, { n }, 'link')).join(' ')}
      ${deep('Notes for this fight', id, P + '.note', sel.note, { ph: 'Used its breath weapon, hiding behind the altar' })}
      ${btn('leave', 'Remove from the fight', { id, x: sel.id }, 'quiet')}</div>
      ${sel.kind !== 'mon' ? '' : m ? `<div class="block1">${monHtml(m, true)}</div>` : need.length ? '<p>Opening the rulebook…</p>' : '<p>This monster is no longer in your vault, so there is no stat block to show.</p>'}`;
  };
  return `<section class="field"><div class="wrap head"><p><a href="#s-${f.sid}">Back to ${esc(s?.n || 'the scene')}</a></p><input class="title" id="f-${id}-n" data-f="${id}:n" value="${esc(f.n)}" aria-label="Fight name">
    <p>${f.done ? `Over after ${plural(f.round, 'round')}` : started ? `Round ${f.round}. <b>${esc(live(cur || all[0]).n)}</b>’s turn${after ? `, then ${esc(live(after).n)}` : ''}` : 'Fill in initiative for the players, roll for the monsters, then start.'}</p>
    <div class="row">${f.done ? btn('refight', 'Reopen the fight', { id }) : started ? `${btn('turn', 'Next turn', { id, by: 1 }, 'main')}${btn('turn', 'Back a turn', { id, by: -1 })}${btn('endfight', 'End the fight', { id })}` : `${btn('startfight', 'Start the fight', { id }, 'main')}${btn('rollinit', 'Roll for monsters', { id })}`}</div></div></section>
  <div class="wrap fight"><div>${all.map(rowH).join('') || '<p>Nobody is in this fight yet.</p>'}
    ${started && !f.done ? `<p class="under">${btn('turn', 'Next turn', { id, by: 1 }, 'main')}</p>` : ''}
    <h3>Add to the fight</h3><div class="row"><label class="short">How many<input type="number" min="1" max="30" id="d-many" data-d="many" value="${esc(S.draft.many)}" placeholder="1"></label>${btn('addmon', '+ Monster', { id })}${linked.map(n => btn('addmon', `+ ${esc(n)}`, { id, n })).join('')}</div>
    <div class="row">${missing.map(p => btn('addpc', `+ ${esc(p.n || 'Unnamed')}`, { id, p: p.id })).join('')}${btn('addother', '+ Someone else', { id })}</div>
    <p>${btn('delfight', 'Delete this fight', { id }, 'quiet')}</p></div><article>${panel()}</article></div>`;
};
function addFighters(id, xs) {
  const f = Store.get(id);
  if (f.turn) xs.forEach(x => { if (x.kind !== 'pc') x.init = rollInit(x); });
  S.who = xs[0].id; Store.set(id, { ...f, list: [...f.list, ...xs] }); render();
}
function addMonster(id, m) {
  const n = Math.max(1, Math.min(30, parseInt(S.draft.many) || 1)), ref = m.id || m.n, old = Store.get(id).list.filter(x => x.ref === ref).length, hp = parseInt(m.hp) || 0;
  delete S.draft.many;
  addFighters(id, Array.from({ length: n }, (_, i) => ({ id: Store.newId(), kind: 'mon', ref, ed: m.id ? '' : edition(), n: n + old > 1 ? `${m.n} ${old + i + 1}` : m.n, init: null, hp, max: hp, ac: parseInt(m.ac) || 0, cond: [], note: '' })));
}
function changeHp(id, xid, sign) {
  const x = Store.get(id).list.find(y => y.id === xid), v = live(x), n = parseInt(take('hp-' + xid)) || 0;
  if (n < 1) { toast('Type a number first.'); return; }
  const hp = sign < 0 ? Math.max(0, v.hp - n) : v.max ? Math.min(Math.max(v.max, v.hp), v.hp + n) : v.hp + n;
  saveCombatant(id, x, { hp }); render();
  toast(`${v.n} ${sign < 0 ? 'takes' : 'heals'} ${n}. ${hp} HP left.`, () => saveCombatant(id, x, { hp: v.hp }));
}

V.j = id => {
  const c = { id, ...Store.get(id) }, ev = [];
  for (const s of scenes(id)) for (const p of s.pins || []) ev.push({ at: p.at, h: `${md(p.text)}<p class="dim">Note at <a href="#s-${s.id}">${esc(s.n || 'a scene')}</a></p>` });
  for (const g of awards(id)) ev.push({ at: g.at, h: `<p><b>${esc(gainText(g))}</b> to ${esc(g.who.join(', '))}</p>${Store.get(g.sid) ? `<p class="dim">Gained at <a href="#s-${g.sid}">${esc(Store.get(g.sid).n || 'a scene')}</a></p>` : ''}` });
  for (const f of Store.all('fight').filter(f => f.cid === id && f.done)) ev.push({ at: f.done, h: `<p><a href="#f-${f.id}">${esc(f.n || 'Fight')}</a></p><p class="dim">Fight over after ${plural(f.round, 'round')}</p>` });
  for (const n of Store.all('note').filter(n => n.cid === id)) ev.push({ at: n.made, h: `<p><a href="#n-${n.id}">${esc(n.n || 'Untitled note')}</a></p><p class="dim">${esc(n.tag || 'Note')}</p>` });
  const days = Map.groupBy ? Map.groupBy(ev.sort((a, b) => b.at - a.at), e => when(e.at)) : ev.sort((a, b) => b.at - a.at).reduce((m, e) => m.set(when(e.at), [...(m.get(when(e.at)) || []), e]), new Map());
  return campHead(c, 'j') + `<div class="wrap journal">${[...days].map(([d, es]) => `<section><h2>${esc(d)}</h2><div>${es.map(e => `<div class="ev">${e.h}</div>`).join('')}</div></section>`).join('') || '<p>Everything you note down and hand out while you play is collected here, newest day first.</p>'}</div>`;
};

// ---- Rulebook entries
const list2 = (l, xs) => xs?.length ? `<h3>${l}</h3>${xs.map(([n, d]) => { const [a, ...r] = String(d).split('\n'); return `<p><b>${esc(n)}.</b> ${inline(a)}</p>${md(r.join('\n'))}`; }).join('')}` : '';
const facts = rows => `<dl class="facts">${rows.filter(r => r[1] || r[1] === 0).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const ABN = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'], mod = n => { const m = Math.floor((n - 10) / 2); return (m < 0 ? '−' : '+') + Math.abs(m); };
function monHtml(m, plain) {
  if (m.id) return `<h2>${esc(m.n || 'Untitled monster')}</h2><p class="dim">${esc(m.type || '')} Your own monster</p>${facts([['AC', m.ac], ['HP', m.hp], ['Challenge', m.cr]])}${md(m.d)}${plain ? '' : `<div class="row">${btn('editmon', 'Edit', { id: m.id })}${btn('del', 'Delete', { id: m.id })}</div>`}`;
  return `<h2>${esc(m.n)}</h2><p class="dim">${esc(`${m.size} ${m.type}, ${m.al}`)}</p>
    <dl class="big"><div><dt>AC</dt><dd>${esc(parseInt(m.ac))}</dd></div><div><dt>HP</dt><dd>${m.hp}</dd></div><div><dt>Challenge</dt><dd>${crText(m.cr)}</dd></div><div><dt>XP</dt><dd>${num(m.xp)}</dd></div></dl>
    <dl class="abil">${m.ab.map((v, i) => `<div><dt>${ABN[i]}</dt><dd>${v}<small>${mod(v)}</small></dd></div>`).join('')}</dl>
    ${facts([['Armor', m.ac.includes('(') ? m.ac : ''], ['Hit dice', m.hd], ['Speed', m.sp], ['Saves', m.sv], ['Skills', m.sk], ['Vulnerable to', m.vu], ['Resists', m.re], ['Immune to', m.im], ['Can’t be', m.ci], ['Senses', m.se], ['Languages', m.la], ['Gear', m.gear], ['Proficiency', '+' + m.pb]])}
    ${list2('Traits', m.tr)}${list2('Actions', m.ac_)}${list2('Bonus actions', m.ba)}${list2('Reactions', m.rx)}${list2('Legendary actions', m.lg)}
    ${plain ? '' : `<p>${btn('copymon', 'Make my own version', { n: m.n })}</p>`}`;
}
const lvl = s => s.lv ? `Level ${s.lv}` : 'Cantrip';
const spellHtml = s => `<h2>${esc(s.n)}</h2><p class="dim">${lvl(s)} ${esc(s.sc.toLowerCase())}, ${esc(s.cl)}</p>${facts([['Cast', s.ct + (s.rit ? ' or ritual' : '')], ['Range', s.rg], ['Components', s.co], ['Lasts', (s.conc ? 'Concentration, ' : '') + s.du.replace(/^concentration,\s*/i, '').toLowerCase()]])}${md(s.d)}${s.hl ? `<h3>${s.lv ? 'At higher levels' : 'As the caster levels up'}</h3>${md(s.hl)}` : ''}`;
const condHtml = c => `<h2>${esc(c.n)}</h2>${md(c.d)}`;
const pageHtml = r => `<h2>${esc(r.n || 'Untitled')}</h2><p class="dim">${esc([r.tag, Store.get(r.cid)?.n].filter(Boolean).join(', '))}</p>${md(r.d)}`;

const splitView = (title, tools, rows, detail, foot = '') => `<section class="field"><div class="wrap head"><h1>${title}</h1>${tools}</div></section><div class="wrap split"><div><div class="rows" id="rows">${rows}</div>${foot}</div><article id="detail">${detail}</article></div>`;
const search = (k, ph) => `<label class="grow">Search<input type="search" id="q-${k}" data-q="${k}" value="${esc(S.q[k])}" placeholder="${ph}" autocomplete="off"></label>`;
const pick = (label, id, opts, v) => `<label>${label}<select id="${id}" data-s="${id}">${opts.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(v ?? '') ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
const has = (r, q) => !q || (r.n || '').toLowerCase().includes(q.toLowerCase());
const rowsOf = {
  monsters() {
    const [lo, hi] = { '': [0, 99], a: [0, .99], b: [1, 4], c: [5, 10], d: [11, 16], e: [17, 99] }[S.cr] || [0, 99];
    const r = monsters().filter(m => has(m, S.q.monsters) && (!S.cr || (crNum(m.cr) >= lo && crNum(m.cr) <= hi)) && (!S.type || (m.type || '').toLowerCase().includes(S.type)));
    return r.map(m => row('monsters', m, m.id ? `CR ${m.cr || '?'}, yours` : `CR ${crText(m.cr)}`)).join('') || none('monster');
  },
  spells() {
    const r = (srd()?.spells || []).filter(s => has(s, S.q.spells) && (S.lv === '' || s.lv === +S.lv) && (!S.cls || s.cl.includes(S.cls)));
    return r.map(s => row('spells', s, lvl(s))).join('') || none('spell');
  },
  conditions: () => (srd()?.conditions || []).filter(c => has(c, S.q.conditions)).map(c => row('conditions', c, '')).join('') || none('condition'),
};
const row = (k, r, sub) => `<button type="button" data-act="open" data-k="${k}" data-n="${esc(r.id || r.n)}" ${S.sel[k] === (r.id || r.n) ? 'aria-current="true"' : ''}><span>${esc(r.n || 'Untitled')}</span><small>${esc(sub)}</small></button>`;
const none = w => `<p>No ${w} matches. The free rules don’t include everything in the published books.</p>`;
const found = k => { const all = k === 'monsters' ? monsters() : srd()?.[k] || []; return all.find(r => (r.id || r.n) === S.sel[k]) || (k === 'conditions' ? all[0] : null); };
const show = { monsters: monHtml, spells: spellHtml, conditions: condHtml };
const wait = () => '<div class="wrap"><p>Opening the rulebook…</p></div>';
const monEdit = m => `<h2>Your monster</h2><div class="row">${field('Name', m.id, 'n', m.n)}${field('Type', m.id, 'type', m.type)}</div><div class="row nums">${field('Challenge', m.id, 'cr', m.cr)}${field('AC', m.id, 'ac', m.ac)}${field('HP', m.id, 'hp', m.hp)}</div>${field('Abilities, attacks and tactics', m.id, 'd', m.d, { area: 16 })}${btn('doneedit', 'Finish editing', {}, 'main')}`;

V.monsters = () => {
  if (!srd()) return wait();
  const types = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'];
  const m = found('monsters');
  return splitView('Monsters', `<div class="row">${search('monsters', 'Owlbear')}${pick('Challenge', 'cr', [['', 'Any'], ['a', 'Below 1'], ['b', '1 to 4'], ['c', '5 to 10'], ['d', '11 to 16'], ['e', '17 and up']], S.cr)}${pick('Type', 'type', [['', 'Any'], ...types.map(t => [t, t[0].toUpperCase() + t.slice(1)])], S.type)}</div>`,
    rowsOf.monsters(), m ? (m.id && S.edit === m.id ? monEdit(m) : monHtml(m)) : '<p>Pick a monster to see its stat block.</p>', `<p>${btn('newmon', 'Add your own monster')}</p>`);
};
V.spells = () => srd() ? splitView('Spells', `<div class="row">${search('spells', 'Counterspell')}${pick('Level', 'lv', [['', 'Any'], [0, 'Cantrip'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, n])], S.lv)}${pick('Class', 'cls', [['', 'Any'], ...['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard'].map(c => [c, c])], S.cls)}</div>`, rowsOf.spells(), found('spells') ? spellHtml(found('spells')) : '<p>Pick a spell to read it.</p>') : wait();
V.conditions = () => srd() ? splitView('Conditions', '', rowsOf.conditions(), condHtml(found('conditions'))) : wait();

const PAGES = {
  rule: { h: 'rules', title: 'House rules', one: 'rule', ph: 'Natural 20 on a death save', tag: 'Topic', none: 'No house rules yet. Write down the calls you make at your table so you rule the same way next time.', tags: ['Combat', 'Magic', 'Resting', 'Death and dying', 'Skills', 'Table manners'] },
  note: { h: 'notes', title: 'Notes', one: 'note', ph: 'Mirela, the smuggler queen', tag: 'Kind', none: 'No notes yet. This is the place for people, places, secrets and loose ideas.', tags: ['Person', 'Place', 'Quest', 'Faction', 'Secret', 'Idea'] },
};
rowsOf.rules = () => pageRows('rule'); rowsOf.notes = () => pageRows('note');
function pageRows(t) {
  const q = (S.q[PAGES[t].h] || '').toLowerCase(), all = Store.all(t).sort(byName);
  return all.filter(r => !q || `${r.n} ${r.tag} ${r.d}`.toLowerCase().includes(q)).map(r => row(PAGES[t].h, r, r.tag || '')).join('') || (all.length ? `<p>Nothing matches.</p>` : `<p>${PAGES[t].none}</p>`);
}
function pages(t) {
  const P = PAGES[t], r = Store.all(t).find(x => x.id === S.sel[P.h]);
  const camps = Store.all('camp');
  const d = !r ? '<p>Pick one to read it, or add a new one.</p>' : S.edit === r.id
    ? `<div class="row">${field('Title', r.id, 'n', r.n, { ph: P.ph })}${field(P.tag, r.id, 'tag', r.tag, { list: 'tags', ph: P.tags[0] })}${t === 'note' ? `<label>Campaign<select data-f="${r.id}:cid" id="f-${r.id}-cid"><option value="">None</option>${camps.map(c => `<option value="${c.id}" ${c.id === r.cid ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select></label>` : ''}</div><datalist id="tags">${P.tags.map(x => `<option value="${x}">`).join('')}</datalist>${field('Text', r.id, 'd', r.d, { area: 14 })}${btn('doneedit', 'Finish editing', {}, 'main')}`
    : `${pageHtml(r)}<div class="row">${btn('editpage', 'Edit', { id: r.id })}${btn('del', 'Delete', { id: r.id })}</div>`;
  return splitView(P.title, `<div class="row">${search(P.h, 'Words in the title or text')}${btn('newpage', `Add a ${P.one}`, { t }, 'main')}</div>`, pageRows(t), d);
}
V.rules = () => pages('rule'); V.notes = () => pages('note');
V.n = id => { const t = Store.get(id).t, h = PAGES[t].h; S.sel[h] = id; return pages(t); };
V.options = () => `<section class="field"><div class="wrap head"><h1>Options</h1></div></section><div class="wrap opts">
  <h2>Rules edition</h2><p>Sets which monsters, spells and conditions you look up. Your own writing stays the same.</p>
  <div class="picks">${[['2024', '2024 rules'], ['2014', '2014 rules']].map(([v, l]) => `<label><input type="radio" name="ed" id="ed-${v}" value="${v}" ${edition() === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
  <h2>Backup</h2><p>${Store.isLocal ? 'Everything is saved in this browser only. Clearing its site data erases the vault, so download a backup after each session.' : 'Your vault is saved to your account, and opens on any device where you sign in. A backup is a copy you keep yourself.'}</p>
  <div class="row">${btn('backup', 'Download a backup', {}, 'main')}<label class="file">Restore from a backup<input type="file" id="restore" accept=".json,application/json"></label></div>
  <p class="dim">Restoring adds the records in the file. A record with the same id is replaced. Nothing else is removed.</p>
  <h2>Where the rules come from</h2><p class="dim">This work includes material from the System Reference Documents 5.1 and 5.2.1 by Wizards of the Coast LLC, licensed under the <a href="https://creativecommons.org/licenses/by/4.0/legalcode">Creative Commons Attribution 4.0 International License</a>. The text was reformatted from the <a href="https://github.com/5e-bits/5e-database">5e-bits database</a> (MIT licence).</p></div>`;

// ---- Drawing the page
let ready = false, stale = false;
function render() {
  if (!ready) return;
  const [, k, id] = (location.hash.slice(1) || 'campaigns').match(/^([a-z]+)(?:-(.+))?$/) || [, 'campaigns'];
  const want = { c: 'camp', p: 'camp', j: 'camp', s: 'scene', pc: 'pc', f: 'fight' }[k], rec = id && Store.get(id);
  const ok = V[k] && (id ? rec && (want ? rec.t === want && (!rec.cid || Store.get(rec.cid)) : k === 'n' && PAGES[rec.t]) : !want && k !== 'n');
  const route = ok ? k + (id || '') : 'campaigns', moved = route !== S.route, y = scrollY, f = document.activeElement?.id, a = document.activeElement?.selectionStart;
  if (moved && k !== 's' && k !== 'c') S.pin = null;
  main.innerHTML = ok ? V[k](id) : V.campaigns();
  S.route = route; stale = false; keep();
  const top = { c: 'campaigns', p: 'campaigns', j: 'campaigns', s: 'campaigns', pc: 'campaigns', f: 'campaigns', n: rec && PAGES[rec.t]?.h }[k] || k;
  $('#nav').innerHTML = NAV.map(([h, l]) => `<a href="#${h}" ${h === top ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  mapSize.disconnect(); drawMap(); if ($('#map')) mapSize.observe($('#map'));
  if (moved && k !== 's') scrollTo(0, 0); else scrollTo(0, y);
  if (f && !moved) { const el = document.getElementById(f); if (el && main.contains(el)) { el.focus({ preventScroll: true }); try { if (a != null) el.setSelectionRange(a, a); } catch {} } }
}
const typing = () => main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
// Changes from another device wait until you stop typing.
const changed = () => { if (typing()) stale = true; else render(); needSrd(); };
addEventListener('focusout', () => setTimeout(() => { if (stale && !typing()) render(); }, 400));
function needSrd() {
  if (srd()) return;
  loadSrd().then(() => { if (typing()) stale = true; else render(); }, () => status('The rulebook did not load. Check your connection, then reload the page.'));
}
function status(t) { const el = $('#status'); el.textContent = t; el.hidden = !t; }
let toastTimer;
function toast(text, undo) {
  const el = $('#toast'); el.textContent = text; el.hidden = false; clearTimeout(toastTimer);
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { undo(); el.hidden = true; render(); }; el.append(b); }
  toastTimer = setTimeout(() => el.hidden = true, undo ? 9000 : 4000);
}
const go = h => { if (location.hash === '#' + h) render(); else location.hash = h; };
function remove(ids, text) { const old = ids.map(id => [id, Store.del(id)]); toast(text, () => old.forEach(([id, d]) => Store.set(id, d))); }

// ---- Gains
const coins = n => Math.round(n * 100) / 100;
function give(cid, sid, kind, amt, text, ids, cost = 0) {
  const g = { id: Store.newId(), kind, amt, text, at: Date.now(), sid, ...(cost ? { cost } : {}) };
  for (const id of ids) {
    const p = structuredClone(Store.get(id));
    if (kind === 'xp') p.xp = (p.xp || 0) + amt;
    if (kind === 'gold') p.gp = (p.gp || 0) + amt;
    if (kind === 'level') p.level = Math.min(20, (p.level || 1) + amt);
    if (kind === 'item') (p.items ??= []).push({ id: Store.newId(), n: text, q: amt, d: '', g: g.id });
    if (cost) p.gp = coins((p.gp || 0) - cost);
    (p.log ??= []).push(g);
    Store.set(id, p);
  }
  return g.id;
}
function takeBack(gid) {
  for (const { id } of Store.all('pc')) {
    const p = structuredClone(Store.get(id)), g = (p.log || []).find(x => x.id === gid);
    if (!g) continue;
    if (g.kind === 'xp') p.xp = Math.max(0, (p.xp || 0) - g.amt);
    if (g.kind === 'gold') p.gp = (p.gp || 0) - g.amt;
    if (g.kind === 'level') p.level = Math.max(1, (p.level || 1) - g.amt);
    if (g.kind === 'item') p.items = (p.items || []).filter(i => i.g !== gid);
    if (g.cost) p.gp = coins((p.gp || 0) + g.cost);
    p.log = p.log.filter(x => x.id !== gid);
    Store.set(id, p);
  }
  // Something bought or found goes back on the shelf.
  for (const s of Store.all('scene')) for (const l of s.locs || []) for (const it of l.items || [])
    if (it.g === gid) setPath(s.id, `locs.${l.id}.items.${it.id}`, { ...it, g: '', who: '' });
}

function buy(sid, lid, iid, who) {
  const s = Store.get(sid), l = s.locs.find(x => x.id === lid), it = l.items.find(x => x.id === iid), L = (LOC[l.kind] || LOC.other).list;
  if (it.g) takeBack(it.g);
  const p = Store.get(who), cost = p && L.pay ? priceGp(it.cost) : 0;
  const g = p ? give(s.cid, sid, L.inv ? 'item' : 'other', 1, it.n, [who], cost) : '';
  setPath(sid, `locs.${lid}.items.${iid}`, { ...it, who, g }); render();
  if (p) toast(`${p.n} ${L.pay ? 'bought' : 'took'} ${it.n}.${cost ? ` ${num(Store.get(who).gp)} gp left.` : ''}`, () => { takeBack(g); });
}

// ---- Clicks
const A = {
  look: d => lookup(d.n, true),
  open(d) {
    S.sel[d.k] = d.n; S.edit = null;
    if (matchMedia('(max-width:759px)').matches) { const r = Store.get(d.n); keep(); if (r && r.t !== 'mon') go('n-' + d.n); else render(); $('#detail').scrollIntoView(); }
    else if (PAGES[Store.get(d.n)?.t]) go('n-' + d.n);
    else { const y = $('#rows').scrollTop; render(); $('#rows').scrollTop = y; }
  },
  edit: d => { S.edit = d.s; render(); }, doneedit: () => { S.edit = null; render(); },
  editmon: d => { S.edit = S.sel.monsters = d.id; $('#lookup').close(); go('monsters'); render(); },
  editpage: d => { S.edit = d.id; render(); },
  here: d => { const s = Store.get(d.s); Store.patch(s.cid, { now: d.s }); Store.patch(d.s, { st: '' }); render(); },
  finish(d) {
    const s = Store.get(d.s), l = scenes(s.cid), next = l.slice(l.findIndex(x => x.id === d.s) + 1).find(x => !x.st);
    Store.patch(d.s, { st: 'done' }); Store.patch(s.cid, { now: next?.id || '' });
    if (next) go('s-' + next.id); else render();
  },
  st: d => { Store.patch(d.s, { st: d.v }); render(); },
  move(d) {
    const l = scenes(Store.get(d.s).cid), i = l.findIndex(x => x.id === d.s), o = l[i + +d.by];
    if (!o) return;
    const a = l[i].o; Store.patch(d.s, { o: o.o }); Store.patch(o.id, { o: a }); render();
  },
  delscene(d) { const s = Store.get(d.s); S.edit = null; S.scene = null; remove([d.s, ...fights(d.s).map(f => f.id)], `Deleted ${s.n || 'the scene'}.`); go('c-' + s.cid); },
  pin: d => { S.pin = { s: d.s, i: +d.i }; delete S.draft.pin; render(); $('#d-pin').focus(); },
  nopin: () => { S.pin = null; delete S.draft.pin; render(); },
  editpin: d => { const p = Store.get(d.s).pins.find(x => x.id === d.p); S.pin = { s: d.s, i: p.i, id: p.id }; S.draft.pin = p.text; render(); $('#d-pin').focus(); },
  delpin(d) { const old = Store.get(d.s).pins; Store.patch(d.s, { pins: old.filter(p => p.id !== d.p) }); toast('Deleted the note.', () => Store.patch(d.s, { pins: old })); render(); },
  insert(d) {
    const el = document.getElementById(d.t), a = el.selectionStart, b = el.selectionEnd;
    pickOne(d.k === 'Note' ? ['Note', 'House rule'] : [d.k], r => {
      const t = document.getElementById(d.t); if (!t) return;
      t.setRangeText(`[[${r.n}]]`, a, b, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); t.focus();
    });
  },
  newloc(d) { const s = Store.get(d.s), id = Store.newId(); S.loc = id; Store.patch(d.s, { locs: [...(s.locs || []), { id, kind: 'shop', n: '', sub: '', boss: '', d: '', items: [] }] }); render(); document.getElementById(`p-locs.${id}.n`).focus(); },
  editloc: d => { S.loc = d.l; render(); }, doneloc: () => { S.loc = null; render(); },
  delloc(d) { const old = Store.get(d.s).locs; Store.patch(d.s, { locs: old.filter(l => l.id !== d.l) }); toast('Deleted the location.', () => Store.patch(d.s, { locs: old })); render(); },
  delstock(d) { const old = Store.get(d.s).locs; setPath(d.s, d.p, null); toast('Removed it from the list.', () => Store.patch(d.s, { locs: old })); render(); },
  newfight(d) {
    const s = Store.get(d.s), id = Store.newId();
    Store.set(id, { t: 'fight', cid: s.cid, sid: d.s, n: `Fight at ${s.n || 'the scene'}`, round: 1, turn: '', done: 0, made: Date.now(), list: party(s.cid).map(p => ({ id: Store.newId(), kind: 'pc', ref: p.id, n: p.n, init: null, note: '' })) });
    go('f-' + id);
  },
  who: d => { S.who = d.x; render(); if (matchMedia('(max-width:900px)').matches) $('.fight article').scrollIntoView(); },
  async addmon(d) {
    try { await loadSrd(); } catch {}
    const m = d.n && monsters().find(x => x.n === d.n);
    if (m) addMonster(d.id, m); else pickOne(['Monster'], r => addMonster(d.id, r));
  },
  addpc: d => addFighters(d.id, [{ id: Store.newId(), kind: 'pc', ref: d.p, n: Store.get(d.p).n, init: null, note: '' }]),
  addother: d => addFighters(d.id, [{ id: Store.newId(), kind: 'other', ref: '', n: 'Ally', init: null, hp: 0, max: 0, ac: 10, cond: [], note: '' }]),
  leave(d) {
    const f = Store.get(d.id), all = order(f), i = all.findIndex(x => x.id === d.x), rest = all.filter(x => x.id !== d.x);
    S.who = null; Store.patch(d.id, { list: f.list.filter(x => x.id !== d.x), turn: f.turn === d.x ? (rest[i] || rest[0])?.id || '' : f.turn });
    toast('Removed from the fight.', () => Store.patch(d.id, { list: f.list, turn: f.turn })); render();
  },
  rollinit(d) { const f = Store.get(d.id); Store.patch(d.id, { list: f.list.map(x => x.kind === 'mon' ? { ...x, init: rollInit(x) } : x) }); render(); },
  startfight(d) {
    const f = Store.get(d.id);
    if (!f.list.length) return toast('Add someone to the fight first.');
    const blank = f.list.filter(x => x.kind !== 'mon' && x.init == null);
    if (blank.length) return toast(`Fill in initiative for ${blank.map(x => live(x).n).join(', ')}.`);
    const list = f.list.map(x => x.init == null ? { ...x, init: rollInit(x) } : x);
    S.who = null; Store.patch(d.id, { list, round: 1, turn: order({ list })[0].id }); render();
  },
  turn(d) {
    const f = Store.get(d.id), all = order(f), by = +d.by; let i = all.findIndex(x => x.id === f.turn), round = f.round;
    for (let n = 0; n < all.length; n++) {
      i += by;
      if (i >= all.length) { i = 0; round++; }
      if (i < 0) { if (round < 2) return toast('This is the first turn of the fight.'); i = all.length - 1; round--; }
      if (!isDown(all[i])) break;
    }
    S.who = null; Store.patch(d.id, { turn: all[i].id, round }); render();
  },
  endfight(d) {
    const f = Store.get(d.id), xp = f.list.filter(isDown).reduce((a, x) => a + monXp(monOf(x)), 0);
    Store.patch(d.id, { done: Date.now() });
    if (xp) { S.draft.gk = 'xp'; S.draft.ga = String(xp); S.draft.gsplit = true; }
    go('s-' + f.sid); toast(xp ? `Fight over. ${num(xp)} XP for the monsters that went down is filled in, ready to give out.` : 'Fight over.');
  },
  refight: d => { Store.patch(d.id, { done: 0 }); render(); },
  delfight(d) { const f = Store.get(d.id); remove([d.id], 'Deleted the fight.'); go('s-' + f.sid); },
  heal: d => changeHp(d.id, d.x, 1),
  undogain: d => { takeBack(d.g); render(); toast('Taken back from everyone who had it.'); },
  levelup: d => { give(Store.get(d.id).cid, '', 'level', 1, '', [d.id]); render(); },
  delitem(d) { const old = Store.get(d.id).items; Store.patch(d.id, { items: old.filter(i => i.id !== d.i) }); toast('Removed the item.', () => Store.patch(d.id, { items: old })); render(); },
  delpc(d) { const p = Store.get(d.id); remove([d.id], `Deleted ${p.n || 'the character'}.`); go('p-' + p.cid); },
  delcamp(d) { remove([d.id, ...scenes(d.id).map(s => s.id), ...party(d.id).map(p => p.id), ...Store.all('fight').filter(f => f.cid === d.id).map(f => f.id)], `Deleted ${Store.get(d.id).n || 'the campaign'}.`); render(); },
  del(d) { const r = Store.get(d.id); $('#lookup').close(); remove([d.id], `Deleted ${r.n || 'it'}.`); if (PAGES[r.t]) go(PAGES[r.t].h); else render(); },
  newpage(d) { const id = Store.set(Store.newId(), { t: d.t, n: '', d: '', tag: '', made: Date.now() }); S.edit = id; go('n-' + id); setTimeout(() => $(`#f-${id}-n`)?.focus(), 60); },
  newmon() { S.edit = S.sel.monsters = Store.set(Store.newId(), { t: 'mon', n: '', type: '', cr: '', ac: '', hp: '', d: '' }); render(); $('#detail input').focus(); },
  copymon(d) {
    const m = srd().monsters.find(x => x.n === d.n), sec = (l, xs) => xs ? `## ${l}\n${xs.map(([n, t]) => `**${n}.** ${t}`).join('\n\n')}\n\n` : '';
    const text = `**Speed** ${m.sp}\n${m.ab.map((v, i) => `**${ABN[i]}** ${v} (${mod(v)})`).join(', ')}\n${[['Saves', m.sv], ['Skills', m.sk], ['Vulnerable to', m.vu], ['Resists', m.re], ['Immune to', m.im], ['Can’t be', m.ci], ['Senses', m.se], ['Languages', m.la]].filter(x => x[1]).map(([k, v]) => `**${k}** ${v}`).join('\n')}\n\n` + sec('Traits', m.tr) + sec('Actions', m.ac_) + sec('Bonus actions', m.ba) + sec('Reactions', m.rx) + sec('Legendary actions', m.lg);
    S.edit = S.sel.monsters = Store.set(Store.newId(), { t: 'mon', n: `My ${m.n}`, type: `${m.size} ${m.type}`, cr: crText(m.cr), ac: m.ac, hp: `${m.hp} (${m.hd})`, d: text.trim() });
    $('#lookup').close(); go('monsters'); render();
  },
  async backup() {
    const name = `dm-vault-${new Date().toLocaleDateString('en-CA')}.json`, data = JSON.stringify({ app: 'dm-vault', docs: Store.dump() }, null, 1);
    if (Store.isLocal) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click(); return; }
    try { const dl = await window.claude.use('downloads'); if (!dl) throw 0; await dl.save({ filename: name, data }); } catch { toast('The backup was not downloaded. Try again in a browser on a computer.'); }
  },
  sample,
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) A[b.dataset.act](b.dataset); });

const FORMS = {
  camp() { const n = take('camp'); if (!n) return; go('c-' + Store.set(Store.newId(), { t: 'camp', n, now: '', made: Date.now() })); },
  scene(d) {
    const n = take('scene'); if (!n) return;
    const l = scenes(d.c), id = Store.set(Store.newId(), { t: 'scene', cid: d.c, n, d: '', st: '', ch: l.at(-1)?.ch || '', o: (l.at(-1)?.o ?? 0) + 1, pins: [] });
    S.edit = id; go('s-' + id); setTimeout(() => $(`#f-${id}-d`)?.focus(), 60);
  },
  pin(d) {
    const text = take('pin'), s = Store.get(d.s), P = S.pin; S.pin = null;
    if (text) Store.patch(d.s, { pins: P.id ? s.pins.map(p => p.id === P.id ? { ...p, text } : p) : [...(s.pins || []), { id: Store.newId(), i: P.i, q: blocks(s.d)[P.i] || '', text, at: Date.now() }] });
    render();
  },
  pc(d) {
    const n = take('pn'); if (!n) return toast('Give the character a name first.');
    const level = Math.max(1, Math.min(20, parseInt(take('pl')) || 1));
    Store.set(Store.newId(), { t: 'pc', cid: d.c, n, player: take('pp'), cls: take('pc'), race: take('pr'), level, xp: XP[level - 1], hp: 0, max: 0, ac: 10, gp: 0, items: [], log: [], cond: [], d: '', made: Date.now() });
    render();
  },
  hurt: d => changeHp(d.id, d.x, -1),
  stock(d) {
    const n = take('sn-' + d.l); if (!n) return toast('Give it a name first.');
    const l = Store.get(d.s).locs.find(x => x.id === d.l);
    setPath(d.s, `locs.${d.l}.items`, [...(l.items || []), { id: Store.newId(), n, cost: take('sc-' + d.l), d: take('sd-' + d.l), who: '', g: '' }]);
    S.draft['open-' + d.l] = true; render(); document.getElementById('d-sn-' + d.l).focus();
  },
  item(d) { const n = take('it'); if (n) Store.patch(d.id, { items: [...(Store.get(d.id).items || []), { id: Store.newId(), n, q: 1, d: '' }] }); render(); },
  give(d, form) {
    const ids = [...form.querySelectorAll('.who:checked')].map(x => x.value), kind = S.draft.gk || 'xp';
    const text = (S.draft.gt || '').trim(); let amt = parseInt(S.draft.ga) || (kind === 'xp' || kind === 'gold' ? 0 : 1);
    if (!ids.length) return toast('Pick at least one character.');
    if ((kind === 'item' || kind === 'other') && !text) return toast('Say what they gained first.');
    if (kind === 'other') amt = 1;
    if ((kind === 'xp' || kind === 'gold') && S.draft.gsplit !== false) amt = Math.floor(amt / ids.length);
    if (amt < 1) return toast('Enter an amount that gives each character at least 1.');
    give(d.c, d.s, kind, amt, kind === 'item' || kind === 'other' ? text : '', ids);
    delete S.draft.gt; delete S.draft.ga; render();
    toast(`${gainText({ kind, amt, text })} to ${ids.map(i => Store.get(i).n).join(', ')}.`);
  },
};
document.addEventListener('toggle', e => { const k = e.target.dataset?.keep; if (k) { S.draft[k] = e.target.open; keep(); } }, true);
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; FORMS[f.dataset.form]?.(f.dataset, f); });

document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.p) {
    const [id, ...p] = d.p.split(':');
    if (t.tagName !== 'SELECT') setPath(id, p.join(':'), 'num' in d ? (t.value === '' ? null : parseFloat(t.value)) : t.value, 600);
  } else if (d.f) {
    const [id, f] = d.f.split(':');
    Store.patch(id, { [f]: 'num' in d ? parseFloat(t.value) || 0 : t.value }, 600);
    if (f === 'xp' || f === 'level') $('#xpbox').innerHTML = xpBar(Store.get(id));
  } else if (d.d) { S.draft[d.d] = t.value; keep(); }
  else if (d.q) { S.q[d.q] = t.value; $('#rows').innerHTML = rowsOf[d.q](); keep(); }
  else if (d.item) { const [id, i, f] = d.item.split(':'); Store.patch(id, { items: Store.get(id).items.map(x => x.id === i ? { ...x, [f]: f === 'q' ? parseInt(t.value) || 0 : t.value } : x) }, 600); }
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.p && 'redraw' in d) { const [id, p] = d.p.split(':'); if (t.tagName === 'SELECT') { setPath(id, p, t.value); render(); } }
  else if (d.buy) buy(...d.buy.split(':'), t.value);
  else if (d.fcond) {
    const [id, xid] = d.fcond.split(':'), x = Store.get(id).list.find(y => y.id === xid), c = live(x).cond;
    saveCombatant(id, x, { cond: t.checked ? [...c, t.value] : c.filter(n => n !== t.value) }); render();
  }
  else if (d.tick) { S.draft[d.tick] = t.checked; keep(); }
  else if (t.name === 'gk') { S.draft.gk = t.value; render(); }
  else if (t.name === 'ed') { Store.set('options', { t: 'options', edition: t.value }); render(); needSrd(); }
  else if (d.s && t.tagName === 'SELECT') { S[d.s] = t.value; $('#rows').innerHTML = rowsOf[S.route](); keep(); }
  else if (d.cond) { const p = Store.get(d.cond); Store.patch(d.cond, { cond: t.checked ? [...(p.cond || []), t.value] : p.cond.filter(c => c !== t.value) }); render(); }
  else if (t.id === 'restore' && t.files[0]) t.files[0].text().then(x => {
    const { app, docs } = JSON.parse(x), all = Object.entries(docs);
    if (app !== 'dm-vault' || !all.every(([k, v]) => /^[\w-]+$/.test(k) && v && typeof v.t === 'string')) throw 0;
    all.forEach(([k, v]) => Store.set(k, v)); render(); needSrd(); toast(`Restored ${plural(all.length, 'record')}.`);
  }).catch(() => toast('That file is not a DM vault backup.'));
});

// ---- Look up anything without leaving the scene
const lk = $('#lookup'), lkQ = $('#lk-q'), lkOut = $('#lk-out');
const everything = () => [
  ...Store.all('rule').map(r => ['House rule', r, pageHtml]), ...Store.all('note').map(r => ['Note', r, pageHtml]),
  ...(srd()?.conditions || []).map(r => ['Condition', r, condHtml]), ...monsters().map(r => ['Monster', r, monHtml]), ...(srd()?.spells || []).map(r => ['Spell', r, spellHtml]),
];
let hits = [], pick1 = null;
function pickOne(kinds, then) { lookup('', false, { kinds, then }); }
function lkSearch() {
  const q = lkQ.value.trim().toLowerCase();
  const score = ([k, r]) => { const n = (r.n || '').toLowerCase(); return pick1 && !pick1.kinds.includes(k) || pick1 && !r.n ? 0 : !q ? (pick1 ? 1 : k === 'Condition' || k === 'House rule' ? 1 : 0) : n === q ? 4 : n.startsWith(q) ? 3 : n.includes(q) ? 2 : (k === 'House rule' || k === 'Note') && (r.d || '').toLowerCase().includes(q) ? 1 : 0; };
  hits = everything().map(h => [score(h), h]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, pick1 ? 400 : 40).map(x => x[1]);
  lkOut.innerHTML = `<div class="rows">${hits.map(([k, r], i) => `<button type="button" data-hit="${i}"><span>${esc(r.n || 'Untitled')}</span><small>${k === 'Monster' ? `CR ${r.id ? r.cr || '?' : crText(r.cr)}` : k === 'Spell' ? lvl(r) : k}</small></button>`).join('') || '<p>Nothing by that name in your vault or the free rules.</p>'}</div>`;
}
const lkShow = ([, r, html]) => {
  if (pick1) { const { then } = pick1; lk.close(); then(r); return; }
  lkOut.innerHTML = `<article>${html(r)}</article>`; lkOut.scrollTop = 0; };
async function lookup(name = '', exact, choose = null) {
  pick1 = choose;
  lkQ.placeholder = choose ? `Pick a ${choose.kinds.join(' or ').toLowerCase()}` : 'Monster, spell, condition, house rule, note';
  if (!lk.open) lk.showModal();
  lkQ.value = name; lkOut.innerHTML = '<p>Opening the rulebook…</p>';
  try { await loadSrd(); } catch {}
  lkSearch();
  if (exact && hits[0]?.[1].n.toLowerCase() === name.toLowerCase()) lkShow(hits[0]); else lkQ.focus();
}
lkQ.addEventListener('input', lkSearch);
lkQ.addEventListener('keydown', e => { if (e.key === 'Enter' && hits[0]) lkShow(hits[0]); });
lkOut.addEventListener('click', e => { const b = e.target.closest('[data-hit]'); if (b) lkShow(hits[b.dataset.hit]); });
lk.addEventListener('click', e => { if (e.target === lk) lk.close(); });
$('#lk-x').onclick = () => lk.close();
$('#find').onclick = () => lookup();
addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !lk.open) { e.preventDefault(); lookup(); } });

function sample() {
  const m = edition() === '2014', c = Store.newId(), s = [1, 2, 3, 4, 5, 6].map(() => Store.newId()), now = Date.now(), at = now - 6e5;
  Store.set(c, { t: 'camp', n: 'The Drowned Bell (example)', now: s[2], made: now });
  const bell = '> The bell rings once, far below the water. Every candle in the inn goes out.';
  const guard = `Two [[${m ? 'Goblin' : 'Goblin Warrior'}]]s wait behind the altar. They run if one of them drops.`;
  [['The road to Thornwick', 'Fishing village', 'The party arrives in heavy rain. The bridge is out, and the ferryman wants 5 gp a head.\n\nHe drops the price if they ask about his missing daughter.', 'done'],
    ['Night at the Gull', 'Fishing village', `${bell}\n\nThe innkeeper knows the old chapel flooded forty years ago. She lies about who locked the doors.`, 'done'],
    ['The flooded chapel', 'Under the water', `> Cold water fills the nave to your knees. Something pale moves between the pews.\n\n${guard}\n\nThe water is foul. Anyone who swallows it makes a DC 11 Constitution save or is [[Poisoned]] for 1 hour.\n\n- The font hides a silver key\n- The ferryman's daughter is locked in the vestry`, ''],
    ['The bell stair', 'Under the water', 'A spiral stair goes down. Each ring of the bell raises the water by a foot.', ''],
    ['The bellkeeper', 'Under the water', 'The bellkeeper is a [[Wight]] who believes it is still the night of the flood. It can be talked down.', ''],
    ['Morning in Thornwick', 'Fishing village', 'The harbour is dry for the first time in forty years. Who takes the credit?', '']]
    .forEach(([n, ch, d, st], i) => Store.set(s[i], { t: 'scene', cid: c, n, ch, d, st, o: i + 1, pins: i === 1 ? [{ id: Store.newId(), i: 0, q: bell, text: 'Sable swore she heard her own name in the bell. Use this later.', at }] : i === 2 ? [{ id: Store.newId(), i: 1, q: guard, text: 'One goblin got away through the drain. It will warn the bellkeeper.', at: at + 3e5 }] : [] }));
  const ids = [['Sable', 'Ana', 'Tiefling', 'Rogue', 17, 21, 15], ['Brother Oswin', 'Marcus', 'Human', 'Cleric', 24, 24, 18], ['Kettle', 'Jo', 'Gnome', 'Wizard', 9, 16, 12]].map(([n, player, race, cls, hp, max, ac], i) => Store.set(Store.newId(), { t: 'pc', cid: c, n, player, race, cls, level: 3, xp: 900, hp, max, ac, gp: 40, items: [], log: [], cond: [], d: '', made: now + i }));
  give(c, s[0], 'xp', 150, '', ids); give(c, s[1], 'gold', 25, '', ids); give(c, s[1], 'item', 1, 'Lantern that burns under water', [ids[2]]);
  Store.patch(s[0], { locs: [{ id: Store.newId(), kind: 'shop', sub: 'General goods', n: 'Pell’s Nets and Tackle', boss: 'Old Pell, who never looks up', d: 'Smells of tar. Pell sells anything that washed ashore and asks no questions.', items: [['Rope, 50 feet', '1 gp', 'Salt-stiff but strong'], ['Potion of Healing', '50 gp', 'Regain 2d4 + 2 HP'], ['Brass diving bell charm', '35 gp', 'Hums near deep water']].map(([n, cost, d]) => ({ id: Store.newId(), n, cost, d, who: '', g: '' })) }] });
  go('s-' + s[2]);
}

// ---- Start
addEventListener('hashchange', () => { S.edit = S.edit && location.hash.endsWith(S.edit) ? S.edit : null; S.loc = S.who = null; render(); });
Store.open(changed, status).then(ok => {
  if (!ok) { main.innerHTML = '<div class="wrap"><h1>Your vault can’t be opened here</h1><p>Sign in to Claude with the account that owns this page, then reload it.</p></div>'; return; }
  ready = true; render(); needSrd();
});
}
