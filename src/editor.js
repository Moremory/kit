// Kit photo editor: crop, rotate, flip, looks and adjustments. Everything runs on this computer.
(function () {
  const $ = (s) => document.querySelector(s);
  const T = window.__TAURI__;
  const ASPECTS = [
    { id: 'free', label: 'Free', hint: 'any shape' }, { id: 'orig', label: 'Original', hint: 'keep shape' },
    { id: '1:1', label: '1:1', hint: 'square post' }, { id: '4:5', label: '4:5', hint: 'Instagram post' },
    { id: '9:16', label: '9:16', hint: 'Story / Reel' }, { id: '16:9', label: '16:9', hint: 'YouTube' },
  ];
  const SLIDERS = [
    ['exposure', 'Exposure'], ['contrast', 'Contrast'], ['saturation', 'Saturation'], ['warmth', 'Warmth'],
    ['fade', 'Fade', 0, 100], ['vignette', 'Vignette', 0, 100], ['grain', 'Grain', 0, 100],
  ];
  const ZERO = { exposure: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, grain: 0 };
  const LOOKS = [
    { id: 'none', label: 'Original', a: {} },
    { id: 'vivid', label: 'Vivid', a: { contrast: 18, saturation: 32, exposure: 4 } },
    { id: 'film', label: 'Film', a: { warmth: 22, fade: 28, contrast: -8, saturation: -10, grain: 30 } },
    { id: 'mono', label: 'Mono', a: { saturation: -100, contrast: 24, vignette: 30 } },
    { id: 'cool', label: 'Cool', a: { warmth: -28, saturation: -6, contrast: 8 } },
    { id: 'noir', label: 'Noir', a: { saturation: -100, contrast: 55, exposure: -12, vignette: 60, grain: 25 } },
  ];
  const E = { f: null, img: null, rot: 0, fx: false, fy: false, aspect: 'free', crop: { x: 0, y: 0, w: 1, h: 1 }, adj: { ...ZERO }, look: 'none', fmt: 'jpg', o: null, prev: null };

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function oriented(maxSide) { // apply rotation/flip, optionally downscaled
    const iw = E.img.naturalWidth, ih = E.img.naturalHeight;
    const sc = maxSide ? Math.min(1, maxSide / Math.max(iw, ih)) : 1;
    const w = Math.round(iw * sc), h = Math.round(ih * sc), sw = E.rot % 180 ? h : w, sh = E.rot % 180 ? w : h;
    const c = canvas(sw, sh), x = c.getContext('2d');
    x.translate(sw / 2, sh / 2); x.rotate(E.rot * Math.PI / 180); x.scale(E.fx ? -1 : 1, E.fy ? -1 : 1);
    x.imageSmoothingQuality = 'high'; x.drawImage(E.img, -w / 2, -h / 2, w, h);
    return c;
  }
  // per-pixel adjustments (works the same on every computer)
  function adjust(c, a) {
    const x = c.getContext('2d'), w = c.width, h = c.height, d = x.getImageData(0, 0, w, h), p = d.data;
    const ex = Math.pow(2, a.exposure / 50), ct = 1 + a.contrast / 100, st = 1 + a.saturation / 100, wm = a.warmth * 0.45, fd = a.fade / 100, vg = a.vignette / 100 * 0.75, gr = a.grain / 100 * 38;
    const cx = w / 2, cy = h / 2, rr = 1 / (cx * cx + cy * cy);
    let seed = 1234567;
    for (let y = 0, i = 0; y < h; y++) {
      const dy = (y - cy) * (y - cy);
      for (let xx = 0; xx < w; xx++, i += 4) {
        let r = p[i] * ex, g = p[i + 1] * ex, b = p[i + 2] * ex;
        r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = l + (r - l) * st; g = l + (g - l) * st; b = l + (b - l) * st;
        r += wm; b -= wm;
        if (fd) { r = r * (1 - fd * 0.3) + 255 * fd * 0.12; g = g * (1 - fd * 0.3) + 255 * fd * 0.12; b = b * (1 - fd * 0.3) + 255 * fd * 0.14; }
        if (vg) { const k = 1 - vg * ((xx - cx) * (xx - cx) + dy) * rr * 1.6; r *= k; g *= k; b *= k; }
        if (gr) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const n = ((seed / 0x7fffffff) - 0.5) * gr; r += n; g += n; b += n; }
        p[i] = r; p[i + 1] = g; p[i + 2] = b;
      }
    }
    x.putImageData(d, 0, 0); return c;
  }
  function aspectRatio() { // target width/height in pixels
    if (E.aspect === 'free') return 0;
    if (E.aspect === 'orig') return E.o.width / E.o.height;
    const [a, b] = E.aspect.split(':').map(Number); return a / b;
  }
  function fitCrop() {
    const ar = aspectRatio(), W = E.o.width, H = E.o.height;
    if (!ar) { E.crop = { x: 0, y: 0, w: 1, h: 1 }; return; }
    let w = W, h = W / ar; if (h > H) { h = H; w = H * ar; }
    E.crop = { x: (W - w) / 2 / W, y: (H - h) / 2 / H, w: w / W, h: h / H };
  }
  function reorient() { E.o = oriented(1600); fitCrop(); draw(); }
  function draw() {
    const c = $('#edCanvas'); const pv = adjust((() => { const k = canvas(E.o.width, E.o.height); k.getContext('2d').drawImage(E.o, 0, 0); return k; })(), E.adj);
    c.width = pv.width; c.height = pv.height; c.getContext('2d').drawImage(pv, 0, 0);
    placeCrop();
  }
  // fit the picture inside the stage, whatever the window size
  function fit() {
    const c = $('#edCanvas'), st = $('#edStage'), pad = 28;
    const sw = st.clientWidth - pad * 2, sh = st.clientHeight - pad * 2;
    if (!c.width || sw <= 0 || sh <= 0) return;
    const k = Math.min(sw / c.width, sh / c.height);
    const w = Math.round(c.width * k), h = Math.round(c.height * k);
    Object.assign(c.style, { width: w + 'px', height: h + 'px', left: Math.round((st.clientWidth - w) / 2) + 'px', top: Math.round((st.clientHeight - h) / 2) + 'px' });
  }
  new ResizeObserver(() => { if (!$('#editor').hidden) placeCrop(); }).observe($('#edStage'));
  function placeCrop() {
    fit();
    const c = $('#edCanvas').getBoundingClientRect(), s = $('#edStage').getBoundingClientRect(), k = $('#crop');
    k.style.left = (c.left - s.left + E.crop.x * c.width) + 'px'; k.style.top = (c.top - s.top + E.crop.y * c.height) + 'px';
    k.style.width = E.crop.w * c.width + 'px'; k.style.height = E.crop.h * c.height + 'px';
  }
  // crop dragging
  let drag = null;
  $('#crop').addEventListener('pointerdown', (e) => {
    e.preventDefault(); $('#crop').setPointerCapture(e.pointerId);
    const h = e.target.classList.contains('h') ? [...e.target.classList].find((c) => c.length === 2) : 'move';
    drag = { h, sx: e.clientX, sy: e.clientY, c0: { ...E.crop }, r: $('#edCanvas').getBoundingClientRect() };
  });
  $('#crop').addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.r.width, dy = (e.clientY - drag.sy) / drag.r.height, c = { ...drag.c0 };
    const ar = aspectRatio(), imgAr = E.o.width / E.o.height, MIN = 0.05;
    if (drag.h === 'move') { c.x = Math.min(1 - c.w, Math.max(0, c.x + dx)); c.y = Math.min(1 - c.h, Math.max(0, c.y + dy)); }
    else {
      const L = drag.h.includes('w'), Tp = drag.h.includes('n');
      let x1 = c.x, y1 = c.y, x2 = c.x + c.w, y2 = c.y + c.h;
      if (L) x1 = Math.min(x2 - MIN, Math.max(0, x1 + dx)); else x2 = Math.max(x1 + MIN, Math.min(1, x2 + dx));
      if (Tp) y1 = Math.min(y2 - MIN, Math.max(0, y1 + dy)); else y2 = Math.max(y1 + MIN, Math.min(1, y2 + dy));
      if (ar) { // keep the shape: height follows width
        let w = x2 - x1, h = w * imgAr / ar;
        if (Tp) { y1 = y2 - h; if (y1 < 0) { y1 = 0; h = y2; w = h * ar / imgAr; if (L) x1 = x2 - w; else x2 = x1 + w; } }
        else { y2 = y1 + h; if (y2 > 1) { y2 = 1; h = 1 - y1; w = h * ar / imgAr; if (L) x1 = x2 - w; else x2 = x1 + w; } }
      }
      Object.assign(c, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
    E.crop = c; placeCrop();
  });
  $('#crop').addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('resize', () => { if (!$('#editor').hidden) placeCrop(); });

  function lookThumb(look) {
    const k = canvas(120, 120), x = k.getContext('2d'), s = Math.min(E.o.width, E.o.height);
    x.drawImage(E.o, (E.o.width - s) / 2, (E.o.height - s) / 2, s, s, 0, 0, 120, 120);
    return adjust(k, { ...ZERO, ...look.a });
  }
  function renderSide() {
    $('#aspects').innerHTML = ASPECTS.map((a) => `<button class="fmt ${E.aspect === a.id ? 'on' : ''}" data-asp="${a.id}"><b>${a.label}</b><span>${a.hint}</span></button>`).join('');
    $('#sliders').innerHTML = SLIDERS.map(([k, l, mn = -100, mx = 100]) => `<label class="sl"><span>${l}</span><input type="range" min="${mn}" max="${mx}" value="${E.adj[k]}" data-adj="${k}"><output>${E.adj[k]}</output></label>`).join('');
    $('#edFmt').innerHTML = ['jpg', 'png', 'webp'].map((f) => `<button class="fmt ${E.fmt === f ? 'on' : ''}" data-efmt="${f}"><b>${f.toUpperCase()}</b><span>${{ jpg: 'photos', png: 'lossless', webp: 'smallest' }[f]}</span></button>`).join('');
    const L = $('#looks'); L.innerHTML = '';
    for (const lk of LOOKS) { const b = document.createElement('button'); b.className = 'look' + (E.look === lk.id ? ' on' : ''); b.dataset.look = lk.id; b.appendChild(lookThumb(lk)); b.append(lk.label); L.appendChild(b); }
  }

  window.openEditor = function (f) {
    const img = new Image();
    img.onload = () => {
      Object.assign(E, { f, img, rot: 0, fx: false, fy: false, aspect: 'free', adj: { ...ZERO }, look: 'none' });
      const e = (f.path.split('.').pop() || '').toLowerCase(); E.fmt = ['png', 'webp'].includes(e) ? e : 'jpg';
      $('#edName').textContent = f.name; $('#edMsg').textContent = 'Saved next to the original.';
      $('#editor').hidden = false; reorient(); renderSide(); requestAnimationFrame(placeCrop);
    };
    img.onerror = () => alertMsg(f);
    T.core.invoke('read_bytes', { path: f.path }).then((buf) => { img.src = URL.createObjectURL(new Blob([buf])); }).catch(() => alertMsg(f));
  };
  function alertMsg(f) { f.status = 'fail'; f.error = "can't open this image type in the editor yet. Convert it to PNG first."; document.dispatchEvent(new Event('kit-refresh')); }

  async function save() {
    const btn = $('#edSave'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await new Promise((r) => setTimeout(r, 30));
      const full = oriented(0), c = E.crop;
      const sx = Math.round(c.x * full.width), sy = Math.round(c.y * full.height), sw = Math.max(1, Math.round(c.w * full.width)), sh = Math.max(1, Math.round(c.h * full.height));
      const out = canvas(sw, sh); out.getContext('2d').drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
      if (E.fmt === 'jpg') { const x = out.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, sw, sh); }
      adjust(out, E.adj);
      const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[E.fmt];
      const blob = await new Promise((r) => out.toBlob(r, mime, E.fmt === 'png' ? undefined : 0.92));
      const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const path = await T.core.invoke('out_path', { src: E.f.path, suffix: '_edit', ext: E.fmt });
      const size = await T.core.invoke('write_b64', { path, data: btoa(s) });
      $('#edMsg').innerHTML = `Saved <b>${path.split(/[\\/]/).pop()}</b> · ${sw}×${sh} · ${(size / 1048576).toFixed(1)} MB <a href="#" id="edShow">show</a>`;
      $('#edShow').onclick = (e) => { e.preventDefault(); T.opener.revealItemInDir(path); };
    } catch (err) { $('#edMsg').textContent = 'Could not save: ' + err; }
    btn.disabled = false; btn.textContent = 'Save copy';
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || $('#editor').hidden && !t.dataset.edit) return;
    const d = t.dataset;
    if (d.edit) { const f = window.kitState.files.find((x) => x.id === d.edit); if (f) window.openEditor(f); }
    else if (d.asp) { E.aspect = d.asp; fitCrop(); placeCrop(); renderSide(); }
    else if (d.look) { const lk = LOOKS.find((l) => l.id === d.look); E.look = lk.id; E.adj = { ...ZERO, ...lk.a }; draw(); renderSide(); }
    else if (d.efmt) { E.fmt = d.efmt; renderSide(); }
    else if (d.ed === 'rotl') { E.rot = (E.rot + 270) % 360; reorient(); renderSide(); }
    else if (d.ed === 'rotr') { E.rot = (E.rot + 90) % 360; reorient(); renderSide(); }
    else if (d.ed === 'flipx') { E.fx = !E.fx; reorient(); renderSide(); }
    else if (d.ed === 'flipy') { E.fy = !E.fy; reorient(); renderSide(); }
  });
  let raf = 0;
  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.adj; if (!k) return;
    E.adj[k] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; E.look = 'custom';
    cancelAnimationFrame(raf); raf = requestAnimationFrame(draw);
  });
  $('#edBack').onclick = () => { $('#editor').hidden = true; };
  $('#edReset').onclick = () => { Object.assign(E, { rot: 0, fx: false, fy: false, aspect: 'free', adj: { ...ZERO }, look: 'none' }); reorient(); renderSide(); };
  $('#edSave').onclick = save;
})();
