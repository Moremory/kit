// Kit by Mory: app logic. Runs inside Tauri; all work happens on this computer.
const F = window.KitFormats, P = window.KitPro;
const T = window.__TAURI__;
const invoke = (c, a) => T.core.invoke(c, a);
const $ = (s) => document.querySelector(s);

const SECTIONS = {
  photo: { kinds: ['image'], title: 'Drop photos here', hint: 'JPG · PNG · WEBP · AVIF · as many as you want', tabs: [['edit', 'Edit'], ['convert', 'Convert'], ['compress', 'Compress'], ['resize', 'Resize'], ['upscale', 'Upscale', true]] },
  video: { kinds: ['video'], title: 'Drop videos here', hint: 'MP4 · MOV · MKV · WEBM · AVI and more', tabs: [['convert', 'Convert'], ['compress', 'Compress'], ['resize', 'Resize'], ['upscale', 'Upscale', true]] },
  audio: { kinds: ['audio'], title: 'Drop audio here', hint: 'MP3 · WAV · M4A · FLAC · OGG and more', tabs: [['convert', 'Convert'], ['compress', 'Compress'], ['loud', 'Loudness']] },
  pro: { kinds: ['video', 'audio'], title: 'Drop videos or audio here', hint: 'Pro tools: codecs, cut, merge, loudness, LUTs, subtitles', tabs: [] },
};
const state = {
  sec: 'home', files: [], busy: {},
  tab: { photo: 'edit', video: 'convert', audio: 'convert' },
  to: {}, level: 'balanced', targetMB: 16, size: { video: 1080, image: 2048 },
  up: { photo: { model: 'photo', scale: 4, fmt: 'png' }, video: { model: 'real', scale: 2 } },
  pro: { fn: 'h264', opts: {}, where: 'next', dir: '', suffix: '', open: true },
  gpus: null,
};
let uid = 0;
let gpuQueue = Promise.resolve();
window.kitState = state;

function fmtSize(b) { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return (i ? b.toFixed(b < 10 ? 1 : 0) : b) + ' ' + u[i]; }
function fmtDur(s) { if (!s) return ''; s = Math.round(s); const m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; }
function base(p) { return p.split(/[\\/]/).pop(); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3800); }

const secFiles = (sec = state.sec) => sec === 'home' ? [] : state.files.filter((f) => SECTIONS[sec].kinds.includes(f.kind));
const tabOf = () => state.sec === 'pro' ? 'pro' : state.tab[state.sec];

// ---------- adding files ----------
async function addPaths(paths) {
  const added = [];
  for (const p of paths) {
    if (state.files.some((f) => f.path === p)) continue;
    const f = { id: 'f' + ++uid, path: p, name: base(p), kind: F.kindOf(p), info: null, status: 'ready', pct: 0, out: '', outSize: 0, error: '' };
    state.files.push(f); added.push(f);
    try { f.info = { ...(await invoke('probe', { path: p })), path: p }; } catch (e) { f.info = { path: p, size: 0 }; }
    if (f.kind === 'other' && f.info.video) f.kind = f.info.image ? 'image' : 'video';
    if (f.kind === 'other' && f.info.audio) f.kind = 'audio';
  }
  if (!added.length) return render();
  // send files to the right section
  const cnt = { image: 0, video: 0, audio: 0 }; added.forEach((f) => { if (cnt[f.kind] != null) cnt[f.kind]++; });
  const secOf = { image: 'photo', video: 'video', audio: 'audio' };
  const here = state.sec === 'home' ? [] : SECTIONS[state.sec].kinds;
  if (!added.some((f) => here.includes(f.kind))) { const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; if (cnt[top]) go(secOf[top]); }
  const cur = state.sec === 'home' ? [] : SECTIONS[state.sec].kinds;
  for (const k in cnt) if (cnt[k] && !cur.includes(k)) toast(`${cnt[k]} ${k === 'image' ? 'photo' : k} file${cnt[k] > 1 ? 's' : ''} went to ${{ image: 'Photo', video: 'Video', audio: 'Audio' }[k]}`);
  const other = added.filter((f) => f.kind === 'other').length;
  if (other) toast(`${other} file${other > 1 ? 's' : ''} not supported yet`);
  render();
  added.filter((f) => f.kind === 'image').forEach(loadThumb);
}
async function loadThumb(f) {
  if (f.thumb || (f.info && f.info.size > 60e6)) return;
  try { const buf = await invoke('read_bytes', { path: f.path }); f.thumb = URL.createObjectURL(new Blob([buf])); const el = document.querySelector(`[data-id="${f.id}"] .ic`); if (el) el.innerHTML = `<img src="${f.thumb}" alt="">`; } catch (e) { }
}
async function pick() {
  const k = { photo: F.EXT.image, video: F.EXT.video, audio: F.EXT.audio }[state.sec] || [...F.EXT.video, ...F.EXT.audio, ...F.EXT.image];
  const sel = await T.dialog.open({ multiple: true, title: 'Choose files', filters: [{ name: 'Files', extensions: k }, { name: 'All files', extensions: ['*'] }] });
  if (sel) addPaths(Array.isArray(sel) ? sel : [sel]);
}

// ---------- rendering ----------
function go(sec) {
  state.sec = sec;
  if (sec === 'pro' && state.gpus === null) { state.gpus = []; invoke('gpu_encoders').then((g) => { state.gpus = g || []; if (state.sec === 'pro') renderPane(); }).catch(() => { }); }
  render();
}

function canDo(f, tab) {
  if (f.kind === 'other') return false;
  if (tab === 'edit') return f.kind === 'image';
  if (tab === 'upscale') return f.kind === 'image' || f.kind === 'video';
  if (tab === 'pro') return P.fits(state.pro.fn, f.kind);
  if (tab === 'loud') return f.kind === 'audio';
  return F.canDo(f.kind, tab);
}

function renderList() {
  const files = secFiles(), tab = tabOf();
  $('#count').textContent = `${files.length} file${files.length === 1 ? '' : 's'}`;
  $('#empty').hidden = files.length > 0; $('#list').hidden = !files.length;
  $('#emptyTitle').textContent = SECTIONS[state.sec].title; $('#emptyHint').textContent = SECTIONS[state.sec].hint;
  $('#list').innerHTML = files.map((f) => {
    const i = f.info || {};
    const meta = [fmtSize(i.size), i.width ? `${i.width}×${i.height}` : '', f.kind !== 'image' ? fmtDur(i.duration) : ''].filter(Boolean).join(' · ');
    const can = canDo(f, tab), img = f.kind === 'image';
    const editBtn = img ? `<button class="edit mono" data-edit="${f.id}">edit</button>` : '';
    let st = '';
    if (f.status === 'working' || f.status === 'queued') st = `<span class="mono">${f.status === 'queued' ? (f._gpuWait ? 'waiting for graphics card' : 'waiting') : Math.round(f.pct * 100) + '%'}</span><button class="x" data-cancel="${f.id}" title="Stop">×</button>`;
    else if (f.status === 'done') {
      const pct = i.size ? Math.round((1 - f.outSize / i.size) * 100) : 0;
      const delta = f.lastMode === 'compress' ? (pct > 0 ? `−${pct}%` : `+${-pct}%`) : '';
      st = `<span class="res mono">${fmtSize(f.outSize)} ${delta}</span><button class="show mono" data-show="${f.id}">show</button>${editBtn}`;
    } else if (f.status === 'fail') st = `<span class="err mono">${esc(f.error || 'failed')}</span><button class="x" data-rm="${f.id}">×</button>`;
    else if (!can) st = `<span class="mono dim">${f.kind === 'other' ? 'not supported yet' : 'n/a here'}</span><button class="x" data-rm="${f.id}">×</button>`;
    else st = `${editBtn}<button class="x" data-rm="${f.id}" title="Remove">×</button>`;
    const label = { video: 'vid', audio: 'aud', image: 'img', other: '?' }[f.kind];
    const ic = img && f.thumb ? `<img src="${f.thumb}" alt="">` : label;
    return `<li class="item ${f.status} ${can ? '' : 'skip'} ${tab === 'edit' && img ? 'click' : ''}" data-id="${f.id}" ${tab === 'edit' && img ? `data-open="${f.id}"` : ''}>
      <div class="ic ${f.kind}">${ic}</div>
      <div class="nm"><div class="n" title="${esc(f.path)}">${esc(f.name)}</div><div class="m mono">${meta}${f.out ? ` → ${esc(base(f.out))}` : ''}</div></div>
      <div class="st">${st}</div><div class="bar" style="width:${Math.round(f.pct * 100)}%"></div></li>`;
  }).join('');
}

// number box with our own − / + buttons (the system arrows don't match Kit)
function stepper(input, wide) { return `<div class="stepper${wide ? ' wide' : ''}"><button class="sb" data-sb="-1" aria-label="less">−</button>${input}<button class="sb" data-sb="1" aria-label="more">+</button></div>`; }
function grp(title, n, body) { return `<div class="grp"><h4>${title}${n ? `<span class="n">${n}</span>` : ''}</h4>${body}</div>`; }
function choice(attr, list, cur, cls = '') { return `<div class="fmts ${cls}">${list.map((t) => `<button class="fmt ${String(cur) === String(t.v) ? 'on' : ''}" data-${attr}="${t.v}"><b>${t.l}</b><span>${t.h || '&nbsp;'}</span></button>`).join('')}</div>`; }
const C = (v, l, h) => ({ v, l, h });

function upscaleEstimate(f) {
  const u = state.up.video, i = f.info || {}, s = u.scale;
  if (!i.width) return '';
  const frames = Math.round((i.duration || 0) * (i.fps || 30));
  const tmp = frames * i.width * i.height * 0.3 * (1 + s * s);
  return `${i.width}×${i.height} → <b>${i.width * s}×${i.height * s}</b> · ${frames} frames · needs about <b>${fmtSize(tmp)}</b> free space while working`;
}

function renderPane() {
  const tab = tabOf(), files = secFiles(), kinds = [...new Set(files.map((f) => f.kind).filter((k) => k !== 'other'))];
  // tabs
  const tabs = SECTIONS[state.sec].tabs;
  $('#tabs').hidden = !tabs.length;
  $('#tabs').innerHTML = tabs.map(([id, l, ai]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}">${l}${ai ? '<span class="ai">AI</span>' : ''}</button>`).join('');
  let h = '';
  if (!files.length && tab !== 'pro') h = `<div class="note">Add ${{ photo: 'photos', video: 'videos', audio: 'audio files' }[state.sec]} on the left to begin.</div>`;
  else if (tab === 'edit') {
    const first = files.find((f) => f.kind === 'image');
    h = `<div class="big-cta">${grp('photo editor', '', `<div class="note">Crop for Instagram, Story or YouTube, rotate, pick a look, and fine-tune light and color. <b>Click any photo</b> on the left to open it.</div>`)}
      ${first ? `<button class="primary" data-edit="${first.id}">Edit ${esc(first.name.length > 28 ? first.name.slice(0, 26) + '…' : first.name)}</button>` : ''}</div>`;
  } else if (tab === 'convert') {
    for (const k of kinds) {
      const n = files.filter((f) => f.kind === k).length;
      if (!state.to[k]) state.to[k] = F.TARGETS[k][0].id;
      h += grp(`${k} → `, `${n} file${n > 1 ? 's' : ''}`, choice('to', F.TARGETS[k].map((t) => C(k + ':' + t.id, t.label, t.hint)), k + ':' + state.to[k]));
    }
  } else if (tab === 'compress') {
    h += grp('how small', '', `<div class="opts">${F.LEVELS.filter((l) => l.id !== 'target' || state.sec === 'video').map((l) => `<button class="opt ${state.level === l.id ? 'on' : ''}" data-level="${l.id}"><i class="dot"></i><div><b>${l.label}</b><span>${l.hint}</span></div></button>`).join('')}</div>`
      + (state.level === 'target' && state.sec === 'video' ? `<div class="row">${stepper('<input class="inp" id="mb" type="number" min="1" max="4000" step="1" value="' + state.targetMB + '">')}<span class="mono dim">MB max per video</span></div><div class="row mono dim small">WhatsApp 16 · Discord 10 · email 25</div>` : ''));
    h += state.sec === 'video'
      ? `<div class="note">Uses the slow, careful encoder setting, so the picture stays clean even when small. <b>Exact size</b> studies the whole video first (2 passes) to hit your size with the best quality.</div>`
      : `<div class="note">JPG/PNG/WEBP stay the same type. PNGs use smart color reduction, like TinyPNG.</div>`;
  } else if (tab === 'resize') {
    for (const k of kinds.filter((k) => k !== 'audio')) h += grp(k === 'video' ? 'video height' : 'longest side', '', choice('size', F.SIZES[k].map((s) => C(k + ':' + s.id, s.label, s.hint)), k + ':' + state.size[k]));
    if (kinds.every((k) => k === 'audio')) h += `<div class="note">Audio files can't be resized. Try Compress.</div>`;
    h += `<div class="note">Making something bigger here only stretches it. For real extra detail use <b>Upscale AI</b>.</div>`;
  } else if (tab === 'upscale') {
    if (state.sec === 'photo') {
      const u = state.up.photo;
      h += grp('what is it', '', choice('upm', [C('photo', 'Photo', 'real world, faces'), C('art', 'Art', 'illustration, anime, 3D')], u.model, 'f2'));
      h += grp('how big', '', choice('ups', [C(2, '2×', 'double'), C(4, '4×', 'max detail')], u.scale, 'f2'));
      h += grp('save as', '', choice('upf', [C('png', 'PNG', 'best'), C('jpg', 'JPG', 'smaller')], u.fmt, 'f2'));
      const f0 = files.find((f) => f.kind === 'image' && f.info && f.info.width);
      if (f0) h += `<div class="fhint mono">${f0.info.width}×${f0.info.height} → ${f0.info.width * u.scale}×${f0.info.height * u.scale}</div>`;
    } else {
      const u = state.up.video;
      h += grp('what is it', '', choice('upm', [C('real', 'Real video', 'camera, people, best detail'), C('anim', 'Animation', 'cartoon, anime, fast')], u.model, 'f2'));
      h += grp('how big', '', choice('ups', [C(2, '2×', '1080p → 4K'), C(4, '4×', '720p → 4K+')], u.scale, 'f2'));
      const f0 = files.find((f) => f.kind === 'video');
      if (f0) h += `<div class="note">${upscaleEstimate(f0)}</div>`;
    }
    h += `<div class="note">Runs on <b>your graphics card</b> with open-source Real-ESRGAN. Nothing is uploaded. Works on NVIDIA, AMD, Intel and Apple chips.${state.sec === 'video' ? ' A 1-minute video can take a while: leave Kit open.' : ''}</div>`;
  } else if (tab === 'loud') {
    state.loud = state.loud || '-14';
    h += grp('make it as loud as', '', choice('loud', [C('-14', '-14 LUFS', 'YouTube, Spotify, Reels'), C('-16', '-16 LUFS', 'podcast, Apple'), C('-23', '-23 LUFS', 'TV, EBU R128'), C('-24', '-24 LUFS', 'US TV')], state.loud, 'f2'));
    h += `<div class="note">Evens out the volume to the standard each platform uses, with a safe peak limit. Same format as your file.</div>`;
  } else if (tab === 'pro') h = proPane();
  $('#pane').innerHTML = h;
  const todo = files.filter((f) => canDo(f, tab));
  const verb = { loud: 'normalized', edit: 'edit', convert: 'converted', compress: 'compressed', resize: 'resized', upscale: 'upscaled', pro: 'processed' }[tab];
  const merge = tab === 'pro' && P.ALL[state.pro.fn].multi;
  $('#summary').textContent = tab === 'edit' ? 'pick a photo to edit' : merge ? (todo.length > 1 ? `${todo.length} files will be joined into one` : 'add 2 or more files to merge') : todo.length ? `${todo.length} file${todo.length > 1 ? 's' : ''} will be ${verb}` : 'nothing to do with these files here';
  $('#go').hidden = tab === 'edit';
  const busy = !!state.busy[state.sec];
  $('#go').disabled = busy || !todo.length || (merge && todo.length < 2);
  $('#go').textContent = busy ? 'Working…' : tab === 'upscale' ? 'Upscale' : 'Start';
  $('#where').textContent = tab === 'pro' ? whereText() : 'Saved next to the original. Originals are never touched.';
}

// ---------- pro panel ----------
function proOpts() { const p = state.pro; if (!p.opts[p.fn]) p.opts[p.fn] = P.defaults(p.fn); return p.opts[p.fn]; }
function whereText() { const p = state.pro; return p.where === 'pick' && p.dir ? `Saved in ${base(p.dir)}. Originals are never touched.` : p.where === 'sub' ? 'Saved in a "Kit" folder next to each original.' : 'Saved next to the original. Originals are never touched.'; }
function proPane() {
  const p = state.pro, fn = P.ALL[p.fn], o = proOpts();
  let h = grp('function', '', `<select class="sel" id="proFn">${P.GROUPS.map((g) => `<optgroup label="${g.name}">${g.items.map((i) => `<option value="${i.id}" ${i.id === p.fn ? 'selected' : ''}>${i.label}  ·  ${i.hint}</option>`).join('')}</optgroup>`).join('')}</select>`);
  for (const f of fn.fields) {
    if (f.show && !f.show(o)) continue;
    if (f.type === 'choice') h += grp(f.label, '', choice('po', f.opts.map((x) => C(f.k + '|' + x.v, x.l, x.h)), f.k + '|' + o[f.k], f.opts.length === 5 ? 'f5' : f.opts.length === 4 || f.opts.length === 8 ? 'f4' : f.opts.length === 2 ? 'f2' : ''));
    else if (f.type === 'num') h += grp(f.label, '', stepper(`<input class="inp" type="number" data-pn="${f.k}" value="${o[f.k]}" min="${f.min}" max="${f.max}" step="${f.step || 1}">`, true));
    else if (f.type === 'text') h += grp(f.label, '', `<input class="inp wide" type="text" data-pt="${f.k}" value="${esc(o[f.k])}" placeholder="${f.k === 'end' ? 'to the end' : '0'}">`);
    else if (f.type === 'file') h += grp(f.label, '', `<button class="filebtn mono ${o[f.k] ? 'set' : ''}" data-pf="${f.k}" data-filter="${f.filter}">${o[f.k] ? esc(base(o[f.k])) : 'choose file…'}</button>`);
    else if (f.type === 'toggle') {
      const off = f.gpuOnly && !(state.gpus || []).some((g) => g.startsWith(p.fn === 'h265' ? 'hevc' : 'h264'));
      const hint = f.gpuOnly ? (state.gpus === null || (state.gpus && !state.gpus.length && !state._gpuDone) ? 'checking your graphics card…' : off ? 'no supported graphics card found' : 'found: ' + state.gpus.filter((g) => g.startsWith(p.fn === 'h265' ? 'hevc' : 'h264')).map((g) => g.split('_')[1].toUpperCase()).join(', ')) : f.hint || '';
      h += `<div class="grp"><button class="tog ${o[f.k] && !off ? 'on' : ''}" data-pg="${f.k}" ${off ? 'disabled' : ''}><i></i><span>${f.label}${hint ? `<small>${hint}</small>` : ''}</span></button></div>`;
    }
  }
  if (fn.id === 'merge') h += `<div class="note">Files are joined in the order of the list. <b>Instant</b> needs files from the same camera or export settings.</div>`;
  h += grp('output', '', choice('where', [C('next', 'Next to file', ''), C('sub', 'Kit folder', 'next to file'), C('pick', 'Choose…', p.where === 'pick' && p.dir ? base(p.dir) : 'any folder')], p.where)
    + `<div class="row"><input class="inp wide" id="suffix" type="text" placeholder="name ending (optional), e.g. _final" value="${esc(p.suffix)}"></div>`
    + `<div class="row"><button class="tog ${p.open ? 'on' : ''}" data-popen="1"><i></i><span>open the folder when done</span></button></div>`);
  return h;
}

function render() {
  document.querySelectorAll('#secs button').forEach((b) => b.classList.toggle('on', b.dataset.sec === state.sec));
  $('#home').hidden = state.sec !== 'home'; $('#work').hidden = state.sec === 'home';
  if (state.sec !== 'home') { renderList(); renderPane(); }
}

// ---------- running ----------
function runOne(f, args, out, duration, map) {
  return new Promise((resolve) => {
    f._map = map || ((p) => p); f._resolve = resolve;
    invoke('run_job', { id: f.id, args, out, duration }).catch((e) => { f.status = 'fail'; f.error = String(e); resolve(); });
  });
}
async function outFor(src, suffix, ext) {
  const p = state.pro, inPro = state.sec === 'pro';
  const dir = inPro ? (p.where === 'sub' ? 'Kit' : p.where === 'pick' ? p.dir : null) : null;
  return invoke('out_path', { src, suffix: suffix + (inPro ? p.suffix : ''), ext, dir });
}

async function jobFor(f, tab) {
  if (tab === 'upscale') {
    const vid = f.kind === 'video', u = state.up[vid ? 'video' : 'photo'];
    let model, native, post;
    if (!vid) {
      model = u.model === 'art' ? 'realesrgan-x4plus-anime' : 'realesrgan-x4plus'; native = 4;
      post = ['-frames:v', '1', ...(u.scale === 2 ? ['-vf', 'scale=iw/2:ih/2:flags=lanczos'] : []), ...(u.fmt === 'jpg' ? ['-q:v', '2'] : [])];
    } else {
      if (u.model === 'anim') { model = 'realesr-animevideov3'; native = u.scale; } else { model = 'realesrgan-x4plus'; native = 4; }
      const big = (f.info.height || 0) * u.scale > 2200;
      post = ['-vf', (native !== u.scale ? 'scale=iw/2:ih/2:flags=lanczos,' : '') + (u.model === 'anim' ? '' : 'unsharp=5:5:0.35:5:5:0,') + 'format=yuv420p', '-c:v', 'libx264', '-crf', big ? '17' : '15', '-preset', 'slow', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', '-shortest'];
    }
    const out = await outFor(f.path, `_${u.scale}x_ai`, vid ? 'mp4' : u.fmt);
    f.out = out;
    // the graphics card does one upscale at a time; others wait their turn
    const prev = gpuQueue; let free; gpuQueue = new Promise((r) => { free = r; });
    if (state.files.some((x) => x !== f && x._onGpu)) { f.status = 'queued'; f._gpuWait = true; renderList(); }
    await prev; f._gpuWait = false;
    if (f._cancelled) { f.status = 'fail'; f.error = 'stopped'; free(); return; } f.status = 'working'; f._onGpu = true; renderList();
    try { await new Promise((resolve) => { f._map = (p) => p; f._resolve = resolve; invoke('upscale', { id: f.id, input: f.path, out, video: vid, model, scale: native, fps: f.info.fps || 0, duration: f.info.duration || 0, post }).catch((e) => { f.status = 'fail'; f.error = String(e); resolve(); }); }); }
    finally { f._onGpu = false; free(); }
    return;
  }
  if (tab === 'loud') {
    const b = P.build('loudness', { lufs: state.loud || '-14', tp: -1 }, f.info, {});
    const out = await outFor(f.path, b.suffix, b.ext); f.out = out;
    return runOne(f, b.args, out, b.duration || 0);
  }
  if (tab === 'pro') {
    const b = P.build(state.pro.fn, proOpts(), f.info, { gpus: state.gpus });
    if (b.error) { f.status = 'fail'; f.error = b.error; return; }
    let out;
    if (b.seq) { const dir = state.pro.where === 'sub' ? 'Kit' : state.pro.where === 'pick' ? state.pro.dir : null; out = await invoke('seq_path', { src: f.path, ext: b.ext, dir }); }
    else out = await outFor(f.path, b.suffix, b.ext);
    f.out = out;
    return runOne(f, b.args, out, b.duration || 0);
  }
  const passlog = tab === 'compress' && state.level === 'target' && f.kind === 'video' ? await invoke('temp_text', { name: f.id + '-pass', text: '' }) : null;
  const b = F.build({ kind: f.kind, info: f.info, mode: tab, to: state.to[f.kind], level: state.level, targetMB: state.targetMB, size: state.size[f.kind], passlog });
  if (!b) { f.status = 'fail'; f.error = 'not possible for this file'; return; }
  const out = await outFor(f.path, b.suffix, b.ext);
  f.out = out;
  if (b.pass1) {
    await runOne(f, b.pass1, '-', f.info.duration || 0, (p) => p * 0.45);
    if (f.status === 'fail') return;
    f.status = 'working';
    return runOne(f, b.args, out, f.info.duration || 0, (p) => 0.45 + p * 0.55);
  }
  return runOne(f, b.args, out, f.info.duration || 0);
}

async function start() {
  const tab = tabOf();
  const todo = secFiles().filter((f) => canDo(f, tab));
  if (!todo.length) return;
  const sec = state.sec;
  state.busy[sec] = true;
  for (const f of todo) { f._cancelled = false; f.status = 'queued'; f.pct = 0; f.out = ''; f.error = ''; f.lastMode = tab; }
  render();
  if (tab === 'pro' && P.ALL[state.pro.fn].multi) await runMerge(todo);
  else {
    const queue = [...todo];
    const par = tab === 'upscale' ? 1 : 2; // the graphics card works on one at a time
    const workers = Array.from({ length: Math.min(par, queue.length) }, async () => {
      while (queue.length) {
        const f = queue.shift();
        if (f.status === 'fail') continue;
        f.status = 'working'; renderList();
        await jobFor(f, tab);
        renderList();
      }
    });
    await Promise.all(workers);
  }
  state.busy[sec] = false; render();
  const done = todo.filter((f) => f.status === 'done');
  if (tab === 'pro' && state.pro.open && done.length) T.opener.revealItemInDir(done[done.length - 1].out.replace(/%0\dd/, '00001'));
}

async function runMerge(files) {
  const lead = files[0];
  const text = files.map((f) => `file '${f.path.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
  const list = await invoke('temp_text', { name: 'merge.txt', text });
  const b = P.build('merge', proOpts(), lead.info, { files: files.map((f) => f.info), list });
  if (b.error) { files.forEach((f) => { f.status = 'fail'; f.error = b.error; }); return; }
  const out = await outFor(lead.path, b.suffix, b.ext);
  files.forEach((f) => { f.status = 'working'; });
  lead.out = out; renderList();
  await runOne(lead, b.args, out, b.duration);
  files.slice(1).forEach((f) => { f.status = lead.status === 'done' ? 'ready' : lead.status; f.error = lead.error; f.pct = 0; });
}

T.event.listen('progress', (e) => {
  const f = state.files.find((x) => x.id === e.payload.id); if (!f) return;
  f.pct = (f._map || ((p) => p))(e.payload.pct);
  const el = document.querySelector(`[data-id="${f.id}"]`);
  if (el) { el.querySelector('.bar').style.width = Math.round(f.pct * 100) + '%'; const m = el.querySelector('.st .mono'); if (m) m.textContent = Math.round(f.pct * 100) + '%'; }
});
T.event.listen('done', (e) => {
  const p = e.payload; const f = state.files.find((x) => x.id === p.id); if (!f) return;
  f.status = p.ok ? 'done' : 'fail'; f.pct = p.ok ? 1 : f.pct; f.error = p.error === 'stopped' ? 'stopped' : p.error;
  if (p.out !== '-') f.outSize = p.size;
  if (f._resolve) { const r = f._resolve; f._resolve = null; r(); }
});

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, li[data-open], #pickZone'); if (!t) return;
  if (t.matches('a[data-ext]')) { e.preventDefault(); T.opener.openUrl(t.href); return; }
  if (t.id === 'pickZone' && !e.target.closest('button')) { pick(); return; }
  const d = t.dataset, p = state.pro;
  if (d.sb) {
    const inp = t.parentElement.querySelector('input'); const st = +inp.step || 1, dec = (String(inp.step).split('.')[1] || '').length;
    let v = (+inp.value || 0) + st * +d.sb; if (inp.min !== '') v = Math.max(+inp.min, v); if (inp.max !== '') v = Math.min(+inp.max, v);
    inp.value = v.toFixed(dec); inp.dispatchEvent(new Event('input', { bubbles: true })); return;
  }
  if (d.open) { const f = state.files.find((x) => x.id === d.open); if (f && !e.target.closest('button')) window.openEditor(f); return; }
  if (d.sec) go(d.sec);
  else if (d.tab) { state.tab[state.sec] = d.tab; render(); }
  else if (d.to) { const [k, v] = d.to.split(':'); state.to[k] = v; renderPane(); }
  else if (d.level) { state.level = d.level; renderPane(); }
  else if (d.size) { const [k, v] = d.size.split(':'); state.size[k] = +v; renderPane(); }
  else if (d.upm) { state.up[state.sec].model = d.upm; renderPane(); }
  else if (d.ups) { state.up[state.sec].scale = +d.ups; renderPane(); }
  else if (d.loud) { state.loud = d.loud; renderPane(); }
  else if (d.upf) { state.up.photo.fmt = d.upf; renderPane(); }
  else if (d.po) { const [k, v] = d.po.split('|'); proOpts()[k] = v; renderPane(); renderList(); }
  else if (d.pg) { proOpts()[d.pg] = !proOpts()[d.pg]; renderPane(); }
  else if (d.popen) { p.open = !p.open; renderPane(); }
  else if (d.pf) {
    const flt = { audio: [...F.EXT.audio, ...F.EXT.video], lut: ['cube', '3dl'], subs: ['srt', 'ass', 'ssa', 'vtt'], image: ['png', 'jpg', 'jpeg', 'webp'] }[d.filter] || ['*'];
    const sel = await T.dialog.open({ multiple: false, title: 'Choose file', filters: [{ name: 'File', extensions: flt }] });
    if (sel) { proOpts()[d.pf] = sel; renderPane(); }
  }
  else if (d.where) {
    if (d.where === 'pick') { const dir = await T.dialog.open({ directory: true, title: 'Save results in…' }); if (dir) { p.dir = dir; p.where = 'pick'; } }
    else p.where = d.where;
    renderPane();
  }
  else if (d.rm) { state.files = state.files.filter((f) => f.id !== d.rm); render(); }
  else if (d.cancel) { const f = state.files.find((x) => x.id === d.cancel); if (f) f._cancelled = true; invoke('cancel', { id: d.cancel }); }
  else if (d.show) { const f = state.files.find((x) => x.id === d.show); if (f) T.opener.revealItemInDir(f.out.replace(/%0\dd/, '00001')); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'proFn') { state.pro.fn = e.target.value; render(); } });
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'mb') state.targetMB = Math.max(1, +t.value || 1);
  else if (t.id === 'suffix') { state.pro.suffix = t.value.replace(/[\\/:*?"<>|]/g, ''); $('#where').textContent = whereText(); }
  else if (t.dataset.pn) proOpts()[t.dataset.pn] = +t.value;
  else if (t.dataset.pt) proOpts()[t.dataset.pt] = t.value;
});
$('#pick').onclick = (e) => { e.stopPropagation(); pick(); };
$('#addMore').onclick = pick;
$('#clearAll').onclick = () => { if (!state.busy[state.sec]) { const ks = SECTIONS[state.sec].kinds; state.files = state.files.filter((f) => !ks.includes(f.kind)); render(); } };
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

// ---------- updates ----------
let pendingUpdate = null;
async function checkUpdate(manual) {
  try {
    if (!T.updater) throw new Error('updater not available');
    const u = await T.updater.check();
    if (u) {
      pendingUpdate = u;
      $('#updText').innerHTML = `<b>Kit ${esc(u.version)}</b> is ready.${u.body ? ' ' + esc(u.body.split('\n')[0]).slice(0, 120) : ''}`;
      $('#update').hidden = false; document.body.classList.add('has-upd');
    } else if (manual) toast('You have the latest version.');
  } catch (err) { if (manual) toast('Could not check for updates. Are you online?'); else { lastCheck = 0; setTimeout(autoCheck, 60e3); } }
}
$('#updGo').onclick = async () => {
  if (!pendingUpdate) return;
  if (Object.values(state.busy).some(Boolean)) { toast('Wait until your files are done, then update.'); return; }
  const btn = $('#updGo'); btn.disabled = true; let got = 0, total = 0;
  try {
    await pendingUpdate.downloadAndInstall((ev) => {
      if (ev.event === 'Started') total = ev.data.contentLength || 0;
      else if (ev.event === 'Progress') { got += ev.data.chunkLength; btn.textContent = total ? `Downloading ${Math.round(got / total * 100)}%` : `Downloading ${fmtSize(got)}`; }
      else if (ev.event === 'Finished') btn.textContent = 'Installing…';
    });
    await T.process.relaunch();
  } catch (err) { btn.disabled = false; btn.textContent = 'Update now'; toast('Update failed: ' + err); }
};
$('#updLater').onclick = () => { $('#update').hidden = true; document.body.classList.remove('has-upd'); };
$('#checkUpd').onclick = () => checkUpdate(true);
if (T.app) T.app.getVersion().then((v) => { $('#ver').textContent = 'version ' + v; });
// check at start, again every 30 minutes, and when you come back to Kit (at most every 10 minutes)
let lastCheck = 0;
function autoCheck() { if (pendingUpdate || Date.now() - lastCheck < 10 * 60e3) return; lastCheck = Date.now(); checkUpdate(false).then(() => { if (!pendingUpdate && !navigator.onLine) lastCheck = 0; }); }
setTimeout(autoCheck, 2500);
setInterval(() => { lastCheck = 0; autoCheck(); }, 30 * 60e3);
window.addEventListener('focus', autoCheck);
window.addEventListener('online', () => { lastCheck = 0; autoCheck(); });
function showWelcome() { $('#welcome').showModal(); }
$('#welcomeGo').onclick = () => { $('#welcome').close(); try { localStorage.setItem('kit.welcomed', '1'); } catch (e) { } };
$('#showWelcome').onclick = () => { $('#about').close(); showWelcome(); };
try { if (!localStorage.getItem('kit.welcomed')) setTimeout(showWelcome, 300); } catch (e) { }

document.addEventListener('kit-refresh', () => render());
render();
invoke('initial_files').then(async (r) => {
  if (r && r.files && r.files.length) {
    await addPaths(r.files);
    if (r.autostart) {
      const [tab, opt] = r.autostart.split(':');
      if (state.sec !== 'pro' && SECTIONS[state.sec].tabs.some((x) => x[0] === tab)) state.tab[state.sec] = tab;
      if (tab === 'compress' && opt) state.level = opt;
      if (tab === 'convert' && opt) for (const k of ['video', 'audio', 'image']) if (F.TARGETS[k].some((t) => t.id === opt)) state.to[k] = opt;
      render(); start();
    }
  }
});
