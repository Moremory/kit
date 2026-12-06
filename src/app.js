// Kit by Mory: app logic. Runs inside Tauri; all work happens on this computer through FFmpeg.
const F = window.KitFormats;
const T = window.__TAURI__;
const invoke = (c, a) => T.core.invoke(c, a);
const $ = (s) => document.querySelector(s);

const state = { files: [], tab: 'convert', to: {}, level: 'balanced', targetMB: 16, size: { video: 1080, image: 2048 }, running: false };
let uid = 0;
window.kitState = state;

function fmtSize(b) { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return (i ? b.toFixed(b < 10 ? 1 : 0) : b) + ' ' + u[i]; }
function fmtDur(s) { if (!s) return ''; s = Math.round(s); const m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; }
function base(p) { return p.split(/[\\/]/).pop(); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- adding files ----------
async function addPaths(paths) {
  for (const p of paths) {
    if (state.files.some((f) => f.path === p)) continue;
    const f = { id: 'f' + ++uid, path: p, name: base(p), kind: F.kindOf(p), info: null, status: 'ready', pct: 0, out: '', outSize: 0, error: '' };
    state.files.push(f);
    try { f.info = { ...(await invoke('probe', { path: p })), path: p }; } catch (e) { f.info = { path: p, size: 0 }; }
  }
  render();
}
async function pick() {
  const sel = await T.dialog.open({ multiple: true, title: 'Choose files', filters: [{ name: 'Media', extensions: [...F.EXT.video, ...F.EXT.audio, ...F.EXT.image] }, { name: 'All files', extensions: ['*'] }] });
  if (sel) addPaths(Array.isArray(sel) ? sel : [sel]);
}

// ---------- rendering ----------
function kindsPresent() { return [...new Set(state.files.map((f) => f.kind).filter((k) => k !== 'other'))]; }

function renderList() {
  $('#count').textContent = `${state.files.length} file${state.files.length === 1 ? '' : 's'}`;
  $('#list').innerHTML = state.files.map((f) => {
    const i = f.info || {};
    const meta = [fmtSize(i.size), i.width ? `${i.width}×${i.height}` : '', f.kind !== 'image' ? fmtDur(i.duration) : ''].filter(Boolean).join(' · ');
    const can = F.canDo(f.kind, state.tab);
    let st = '';
    if (f.status === 'working') st = `<span class="mono">${Math.round(f.pct * 100)}%</span><button class="x" data-cancel="${f.id}" title="Stop">×</button>`;
    else if (f.status === 'done') {
      const pct = i.size ? Math.round((1 - f.outSize / i.size) * 100) : 0;
      const delta = state.lastMode === 'compress' || pct > 0 ? (pct > 0 ? `−${pct}%` : `+${-pct}%`) : '';
      st = `<span class="res mono">${fmtSize(f.outSize)} ${delta}</span><button class="show mono" data-show="${f.id}">show</button>${f.kind === 'image' ? `<button class="edit mono" data-edit="${f.id}">edit</button>` : ''}`;
    } else if (f.status === 'fail') st = `<span class="err mono">${esc(f.error || 'failed')}</span>`;
    else if (!can) st = `<span class="mono dim">${f.kind === 'other' ? 'not supported yet' : 'n/a here'}</span><button class="x" data-rm="${f.id}">×</button>`;
    else st = `${f.kind === 'image' ? `<button class="edit mono" data-edit="${f.id}">edit</button>` : ''}<button class="x" data-rm="${f.id}" title="Remove">×</button>`;
    const label = { video: 'vid', audio: 'aud', image: 'img', other: '?' }[f.kind];
    return `<li class="item ${f.status} ${can ? '' : 'skip'}" data-id="${f.id}">
      <div class="ic ${f.kind}">${label}</div>
      <div class="nm"><div class="n" title="${esc(f.path)}">${esc(f.name)}</div><div class="m mono">${meta}${f.out ? ` → ${esc(base(f.out))}` : ''}</div></div>
      <div class="st">${st}</div><div class="bar" style="width:${Math.round(f.pct * 100)}%"></div></li>`;
  }).join('');
}


function grp(title, n, body) { return `<div class="grp"><h4>${title}${n ? `<span class="n">${n}</span>` : ''}</h4>${body}</div>`; }

function renderPane() {
  const kinds = kindsPresent();
  let h = '';
  if (!kinds.length) h = `<div class="note">Add video, audio or image files to begin. Other file types are coming in the next updates.</div>`;
  else if (state.tab === 'convert') {
    for (const k of kinds) {
      const n = state.files.filter((f) => f.kind === k).length;
      if (!state.to[k]) state.to[k] = F.TARGETS[k][0].id;
      h += grp(`${k} → `, `${n} file${n > 1 ? 's' : ''}`, `<div class="fmts">${F.TARGETS[k].map((t) => `<button class="fmt ${state.to[k] === t.id ? 'on' : ''}" data-to="${k}:${t.id}"><b>${t.label}</b><span>${t.hint}</span></button>`).join('')}</div>`);
    }
  } else if (state.tab === 'compress') {
    h += grp('how small', '', `<div class="opts">${F.LEVELS.map((l) => `<button class="opt ${state.level === l.id ? 'on' : ''}" data-level="${l.id}"><i class="dot"></i><div><b>${l.label}</b><span>${l.hint}</span></div></button>`).join('')}</div>`
      + (state.level === 'target' ? `<div class="row"><input class="inp" id="mb" type="number" min="1" step="1" value="${state.targetMB}"><span class="mono dim">MB max per video</span></div><div class="row mono dim small">WhatsApp 16 · Discord 10 · email 25</div>` : ''));
    h += `<div class="note">Video → MP4 (H.264) · audio → MP3/M4A · JPG/PNG/WEBP stay the same type. PNGs use smart color reduction, like TinyPNG.</div>`;
  } else if (state.tab === 'resize') {
    for (const k of kinds.filter((k) => k !== 'audio')) {
      h += grp(k === 'video' ? 'video height' : 'image longest side', '', `<div class="fmts">${F.SIZES[k].map((s) => `<button class="fmt ${state.size[k] === s.id ? 'on' : ''}" data-size="${k}:${s.id}"><b>${s.label}</b><span>${s.hint}</span></button>`).join('')}</div>`);
    }
    if (kinds.every((k) => k === 'audio')) h += `<div class="note">Audio files can't be resized. Try Compress.</div>`;
  }
  $('#pane').innerHTML = h;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  const todo = state.files.filter((f) => F.canDo(f.kind, state.tab));
  $('#summary').textContent = todo.length ? `${todo.length} file${todo.length > 1 ? 's' : ''} will be ${state.tab === 'convert' ? 'converted' : state.tab === 'compress' ? 'compressed' : 'resized'}` : 'nothing to do with these files here';
  $('#go').disabled = state.running || !todo.length;
  $('#go').textContent = state.running ? 'Working…' : 'Start';
}

function render() {
  const has = state.files.length > 0;
  $('#drop').hidden = has; $('#work').hidden = !has;
  if (has) { renderList(); renderPane(); }
}

// ---------- running ----------
async function start() {
  const mode = state.tab; state.lastMode = mode;
  const todo = state.files.filter((f) => F.canDo(f.kind, mode));
  if (!todo.length) return;
  state.running = true;
  for (const f of todo) { f.status = 'queued'; f.pct = 0; f.out = ''; f.error = ''; }
  render();
  const queue = [...todo];
  const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
    while (queue.length) {
      const f = queue.shift();
      const job = { kind: f.kind, info: f.info, mode, to: state.to[f.kind], level: state.level, targetMB: state.targetMB, size: state.size[f.kind] };
      const b = F.build(job);
      if (!b) { f.status = 'fail'; f.error = 'not possible for this file'; renderList(); continue; }
      f.status = 'working'; renderList();
      const out = await invoke('out_path', { src: f.path, suffix: b.suffix, ext: b.ext });
      f.out = out;
      await new Promise((resolve) => { f._resolve = resolve; invoke('run_job', { id: f.id, args: b.args, out, duration: f.info.duration || 0 }).catch((e) => { f.status = 'fail'; f.error = String(e); resolve(); }); });
      renderList();
    }
  });
  await Promise.all(workers);
  state.running = false; render();
}

T.event.listen('progress', (e) => { const f = state.files.find((x) => x.id === e.payload.id); if (!f) return; f.pct = e.payload.pct; const el = document.querySelector(`[data-id="${f.id}"]`); if (el) { el.querySelector('.bar').style.width = Math.round(f.pct * 100) + '%'; const m = el.querySelector('.st .mono'); if (m) m.textContent = Math.round(f.pct * 100) + '%'; } });
T.event.listen('done', (e) => { const p = e.payload; const f = state.files.find((x) => x.id === p.id); if (!f) return; f.status = p.ok ? 'done' : 'fail'; f.pct = 1; f.outSize = p.size; f.error = p.error; if (f._resolve) f._resolve(); });

// ---------- events ----------
document.addEventListener('click', (e) => {
  const t = e.target.closest('button, a'); if (!t) return;
  if (t.matches('a[data-ext]')) { e.preventDefault(); T.opener.openUrl(t.href); return; }
  const d = t.dataset;
  if (d.tab) { state.tab = d.tab; render(); }
  else if (d.to) { const [k, v] = d.to.split(':'); state.to[k] = v; renderPane(); }
  else if (d.level) { state.level = d.level; renderPane(); }
  else if (d.size) { const [k, v] = d.size.split(':'); state.size[k] = +v; renderPane(); }
  else if (d.rm) { state.files = state.files.filter((f) => f.id !== d.rm); render(); }
  else if (d.cancel) { invoke('cancel', { id: d.cancel }); }
  else if (d.show) { const f = state.files.find((x) => x.id === d.show); if (f) T.opener.revealItemInDir(f.out); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'mb') state.targetMB = Math.max(1, +e.target.value || 1); });
$('#pick').onclick = pick; $('#addMore').onclick = pick;
$('#clearAll').onclick = () => { if (!state.running) { state.files = []; render(); } };
$('#go').onclick = start;
$('#aboutBtn').onclick = () => $('#about').showModal();
$('#aboutClose').onclick = () => $('#about').close();

// native drag & drop (gives real file paths)
T.webviewWindow.getCurrentWebviewWindow().onDragDropEvent((e) => {
  const ov = $('#dragOverlay');
  if (e.payload.type === 'enter' || e.payload.type === 'over') ov.classList.add('on');
  else if (e.payload.type === 'leave') ov.classList.remove('on');
  else if (e.payload.type === 'drop') { ov.classList.remove('on'); addPaths(e.payload.paths); }
});
render();
invoke('initial_files').then(async (r) => {
  if (r && r.files && r.files.length) {
    await addPaths(r.files);
    if (r.autostart) { const [tab, opt] = r.autostart.split(':'); state.tab = tab; if (tab === 'compress' && opt) state.level = opt; if (tab === 'convert' && opt) for (const k of ['video', 'audio', 'image']) if (F.TARGETS[k].some((t) => t.id === opt)) state.to[k] = opt; render(); start(); }
  }
});
