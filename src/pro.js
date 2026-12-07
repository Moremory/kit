// Kit Pro mode: the pro encoder and tool recipes (our own FFmpeg recipes, MIT).
// Pure functions, no app code, so they can be tested on their own.
(function (root) {
  const C = (v, l, h) => ({ v, l, h });
  // ---------- shared fields ----------
  const RES = { k: 'res', label: 'resolution', type: 'choice', def: 'src', opts: [C('src', 'Source', 'keep'), C('2160', '4K', '2160p'), C('1440', '2K', '1440p'), C('1080', '1080p', 'Full HD'), C('720', '720p', 'HD'), C('480', '480p', 'SD')] };
  const FPS = { k: 'fps', label: 'frame rate', type: 'choice', def: 'src', opts: [C('src', 'Source', 'keep'), C('23.976', '23.976', 'film'), C('24', '24', ''), C('25', '25', 'PAL'), C('29.97', '29.97', 'NTSC'), C('30', '30', ''), C('50', '50', ''), C('60', '60', 'smooth')] };
  const QMODE = { k: 'qmode', label: 'quality mode', type: 'choice', def: 'crf', opts: [C('crf', 'Quality', 'constant quality'), C('bitrate', 'Bitrate', 'fixed Mb/s')] };
  const CRF = (d, min = 0, max = 51) => ({ k: 'crf', label: 'quality (lower = better)', type: 'num', def: d, min, max, show: (o) => o.qmode !== 'bitrate' });
  const MBPS = { k: 'mbps', label: 'video bitrate (Mb/s)', type: 'num', def: 12, min: 0.2, max: 400, step: 0.5, show: (o) => o.qmode === 'bitrate' };
  const PRESET = { k: 'preset', label: 'speed', type: 'choice', def: 'medium', opts: [C('veryfast', 'Fast', 'bigger file'), C('medium', 'Medium', 'balanced'), C('slow', 'Slow', 'best')] };
  const AUD = { k: 'aud', label: 'audio', type: 'choice', def: 'aac320', opts: [C('aac320', 'AAC 320', 'best'), C('aac192', 'AAC 192', 'smaller'), C('copy', 'Copy', 'untouched'), C('none', 'None', 'no sound')] };
  const PCM = { k: 'aud', label: 'audio', type: 'choice', def: 'pcm24', opts: [C('pcm24', 'PCM 24-bit', 'edit-ready'), C('pcm16', 'PCM 16-bit', ''), C('none', 'None', 'no sound')] };
  const GPU = { k: 'gpu', label: 'use graphics card', type: 'toggle', def: false, hint: 'Much faster. Slightly bigger files.', gpuOnly: true };
  const FILTERS = [
    { k: 'rotate', label: 'rotate', type: 'choice', def: '0', opts: [C('0', 'None', ''), C('90', '90°', 'right'), C('180', '180°', ''), C('270', '90°', 'left')] },
    { k: 'deint', label: 'deinterlace (old TV / camcorder)', type: 'toggle', def: false },
    { k: 'denoise', label: 'reduce noise', type: 'toggle', def: false },
    { k: 'sharpen', label: 'sharpen', type: 'toggle', def: false },
  ];
  const CONT = (list, def) => ({ k: 'cont', label: 'container', type: 'choice', def: def || list[0], opts: list.map((x) => C(x, x.toUpperCase(), '')) });
  const RATE = { k: 'rate', label: 'sample rate', type: 'choice', def: 'src', opts: [C('src', 'Source', ''), C('44100', '44.1 kHz', 'music'), C('48000', '48 kHz', 'video')] };
  const CH = { k: 'ch', label: 'channels', type: 'choice', def: 'src', opts: [C('src', 'Source', ''), C('2', 'Stereo', ''), C('1', 'Mono', '')] };
  const ENC_OUT = { k: 'enc', label: 'save as', type: 'choice', def: 'h264', opts: [C('h264', 'H.264', 'MP4, high quality'), C('prores', 'ProRes 422', 'MOV, for editing')] };
  const KB = (list, def) => ({ k: 'kbps', label: 'bitrate', type: 'choice', def, opts: list.map((x) => C(String(x), x + ' kb/s', '')) });

  // ---------- the catalog (grouped like Shutter Encoder) ----------
  const GROUPS = [
    { name: 'Video encoders', items: [
      { id: 'h264', label: 'H.264', hint: 'plays everywhere', kinds: ['video'], fields: [CONT(['mp4', 'mov', 'mkv']), QMODE, CRF(18), MBPS, PRESET, GPU, RES, FPS, AUD, ...FILTERS] },
      { id: 'h265', label: 'H.265 / HEVC', hint: 'half the size of H.264', kinds: ['video'], fields: [CONT(['mp4', 'mov', 'mkv']), QMODE, CRF(22), MBPS, PRESET, GPU, RES, FPS, AUD, ...FILTERS] },
      { id: 'prores', label: 'Apple ProRes', hint: 'editing master', kinds: ['video'], fields: [{ k: 'prof', label: 'profile', type: 'choice', def: '2', opts: [C('0', 'Proxy', 'offline'), C('1', 'LT', 'light'), C('2', '422', 'standard'), C('3', 'HQ', 'high'), C('4', '4444', 'alpha / VFX'), C('5', '4444 XQ', 'max')] }, RES, FPS, PCM, ...FILTERS] },
      { id: 'dnxhr', label: 'Avid DNxHR', hint: 'editing master', kinds: ['video'], fields: [{ k: 'prof', label: 'profile', type: 'choice', def: 'dnxhr_hq', opts: [C('dnxhr_lb', 'LB', 'proxy'), C('dnxhr_sq', 'SQ', 'standard'), C('dnxhr_hq', 'HQ', 'high'), C('dnxhr_hqx', 'HQX', '10-bit'), C('dnxhr_444', '444', 'finishing')] }, RES, FPS, PCM, ...FILTERS] },
      { id: 'av1', label: 'AV1', hint: 'smallest, slow', kinds: ['video'], fields: [CONT(['mp4', 'mkv', 'webm']), CRF(30, 0, 63), RES, FPS, ...FILTERS] },
      { id: 'vp9', label: 'VP9', hint: 'web, WEBM', kinds: ['video'], fields: [CRF(31, 0, 63), RES, FPS, ...FILTERS] },
      { id: 'ffv1', label: 'FFV1 lossless', hint: 'archive, no loss', kinds: ['video'], fields: [RES, FPS] },
    ] },
    { name: 'Audio encoders', items: [
      { id: 'wav', label: 'WAV', hint: 'lossless', kinds: ['video', 'audio'], fields: [{ k: 'bits', label: 'bit depth', type: 'choice', def: '24', opts: [C('16', '16-bit', 'CD'), C('24', '24-bit', 'studio'), C('32', '32-bit float', 'max')] }, RATE, CH] },
      { id: 'aiff', label: 'AIFF', hint: 'lossless, Apple', kinds: ['video', 'audio'], fields: [{ k: 'bits', label: 'bit depth', type: 'choice', def: '24', opts: [C('16', '16-bit', ''), C('24', '24-bit', '')] }, RATE, CH] },
      { id: 'flac', label: 'FLAC', hint: 'lossless, smaller', kinds: ['video', 'audio'], fields: [RATE, CH] },
      { id: 'mp3', label: 'MP3', hint: 'plays everywhere', kinds: ['video', 'audio'], fields: [KB([320, 256, 192, 128], '320'), RATE, CH] },
      { id: 'aac', label: 'AAC', hint: 'M4A, Apple', kinds: ['video', 'audio'], fields: [KB([320, 256, 192, 128], '256'), RATE, CH] },
      { id: 'opus', label: 'Opus', hint: 'tiny, great', kinds: ['video', 'audio'], fields: [KB([192, 128, 96, 64], '128'), CH] },
      { id: 'ac3', label: 'AC3', hint: 'Dolby Digital', kinds: ['video', 'audio'], fields: [KB([640, 448, 384], '448'), CH] },
    ] },
    { name: 'No re-encode (instant)', items: [
      { id: 'rewrap', label: 'Rewrap', hint: 'change container only', kinds: ['video', 'audio'], fields: [CONT(['mp4', 'mov', 'mkv'])] },
      { id: 'cut', label: 'Cut', hint: 'keep a part', kinds: ['video', 'audio'], fields: [{ k: 'start', label: 'start (sec or 0:00:00)', type: 'text', def: '0' }, { k: 'end', label: 'end (empty = to the end)', type: 'text', def: '' }, { k: 'mode', label: 'mode', type: 'choice', def: 'fast', opts: [C('fast', 'Instant', 'cuts on keyframes'), C('exact', 'Frame exact', 're-encodes')] }] },
      { id: 'merge', label: 'Merge', hint: 'join all files in order', kinds: ['video', 'audio'], multi: true, fields: [{ k: 'mode', label: 'mode', type: 'choice', def: 'fast', opts: [C('fast', 'Instant', 'same camera / settings'), C('exact', 'Re-encode', 'mixed sources')] }] },
      { id: 'replaceaudio', label: 'Replace audio', hint: 'put new sound on video', kinds: ['video'], fields: [{ k: 'file', label: 'new sound file', type: 'file', def: '', filter: 'audio' }, { k: 'short', label: 'stop at the shorter one', type: 'toggle', def: true }] },
      { id: 'extractaudio', label: 'Extract audio', hint: 'sound out of video', kinds: ['video'], fields: [{ k: 'to', label: 'format', type: 'choice', def: 'wav', opts: [C('wav', 'WAV', 'lossless'), C('mp3', 'MP3', '320'), C('m4a', 'M4A', 'AAC 256')] }] },
      { id: 'removeaudio', label: 'Remove audio', hint: 'silent copy', kinds: ['video'], fields: [] },
    ] },
    { name: 'Audio', items: [
      { id: 'loudness', label: 'Loudness', hint: 'EBU R128 / LUFS', kinds: ['video', 'audio'], fields: [{ k: 'lufs', label: 'target', type: 'choice', def: '-14', opts: [C('-14', '-14 LUFS', 'YouTube, Spotify'), C('-16', '-16 LUFS', 'podcast, Apple'), C('-23', '-23 LUFS', 'TV, EBU R128'), C('-24', '-24 LUFS', 'US TV')] }, { k: 'tp', label: 'true peak (dBTP)', type: 'num', def: -1, min: -9, max: 0, step: 0.5 }] },
    ] },
    { name: 'Picture & color', items: [
      { id: 'lut', label: 'Apply LUT', hint: '.cube color grade', kinds: ['video', 'image'], fields: [{ k: 'file', label: 'LUT file (.cube)', type: 'file', def: '', filter: 'lut' }, ENC_OUT] },
      { id: 'color', label: 'Color adjust', hint: 'bright, contrast, saturation', kinds: ['video'], fields: [{ k: 'b', label: 'brightness (-1 to 1)', type: 'num', def: 0, min: -1, max: 1, step: 0.02 }, { k: 'c', label: 'contrast (0 to 2)', type: 'num', def: 1, min: 0, max: 2, step: 0.05 }, { k: 's', label: 'saturation (0 to 3)', type: 'num', def: 1, min: 0, max: 3, step: 0.05 }, { k: 'g', label: 'gamma (0.1 to 3)', type: 'num', def: 1, min: 0.1, max: 3, step: 0.05 }, ENC_OUT] },
      { id: 'crop', label: 'Crop to shape', hint: 'vertical, square…', kinds: ['video'], fields: [{ k: 'ar', label: 'shape (center crop)', type: 'choice', def: '9:16', opts: [C('9:16', '9:16', 'Reels, TikTok'), C('4:5', '4:5', 'Instagram'), C('1:1', '1:1', 'square'), C('16:9', '16:9', 'YouTube'), C('2.39:1', '2.39:1', 'cinema')] }, ENC_OUT] },
      { id: 'speed', label: 'Speed', hint: 'slow motion, fast', kinds: ['video', 'audio'], fields: [{ k: 'x', label: 'speed', type: 'choice', def: '2', opts: [C('0.25', '0.25×', ''), C('0.5', '0.5×', 'slow mo'), C('0.75', '0.75×', ''), C('1.25', '1.25×', ''), C('1.5', '1.5×', ''), C('2', '2×', ''), C('4', '4×', 'timelapse')] }] },
      { id: 'reverse', label: 'Reverse', hint: 'play backwards (short clips)', kinds: ['video', 'audio'], fields: [] },
    ] },
    { name: 'Overlay', items: [
      { id: 'subs', label: 'Burn subtitles', hint: '.srt / .ass into picture', kinds: ['video'], fields: [{ k: 'file', label: 'subtitle file', type: 'file', def: '', filter: 'subs' }, { k: 'size', label: 'text size', type: 'num', def: 22, min: 8, max: 80 }, ENC_OUT] },
      { id: 'watermark', label: 'Watermark / logo', hint: 'put your logo on', kinds: ['video', 'image'], fields: [{ k: 'file', label: 'logo image (PNG)', type: 'file', def: '', filter: 'image' }, { k: 'pos', label: 'position', type: 'choice', def: 'br', opts: [C('tl', '↖', 'top left'), C('tr', '↗', 'top right'), C('c', '•', 'center'), C('bl', '↙', 'bottom left'), C('br', '↘', 'bottom right')] }, { k: 'pct', label: 'logo width (% of picture)', type: 'num', def: 15, min: 2, max: 90 }, { k: 'op', label: 'opacity (0 to 1)', type: 'num', def: 0.85, min: 0.05, max: 1, step: 0.05 }, ENC_OUT] },
    ] },
    { name: 'Export pictures', items: [
      { id: 'frame', label: 'Still frame', hint: 'one picture at a time', kinds: ['video'], fields: [{ k: 't', label: 'time (sec or 0:00:00)', type: 'text', def: '0' }, { k: 'to', label: 'format', type: 'choice', def: 'png', opts: [C('png', 'PNG', ''), C('jpg', 'JPG', ''), C('tiff', 'TIFF', '')] }] },
      { id: 'sequence', label: 'Image sequence', hint: 'every frame as a picture', kinds: ['video'], fields: [{ k: 'to', label: 'format', type: 'choice', def: 'png', opts: [C('png', 'PNG', 'lossless'), C('jpg', 'JPG', 'small'), C('tiff', 'TIFF', 'print')] }, { k: 'every', label: 'how many', type: 'choice', def: 'all', opts: [C('all', 'Every frame', ''), C('1', '1 per second', ''), C('0.2', '1 per 5 sec', '')] }] },
      { id: 'sheet', label: 'Contact sheet', hint: 'grid of moments', kinds: ['video'], fields: [{ k: 'grid', label: 'grid', type: 'choice', def: '4', opts: [C('3', '3 × 3', ''), C('4', '4 × 4', ''), C('5', '5 × 5', '')] }] },
      { id: 'gif', label: 'GIF', hint: 'animated, high quality', kinds: ['video'], fields: [{ k: 'w', label: 'width', type: 'choice', def: '720', opts: [C('480', '480 px', ''), C('720', '720 px', ''), C('1080', '1080 px', '')] }, { k: 'gfps', label: 'frames per second', type: 'choice', def: '15', opts: [C('10', '10', 'small'), C('15', '15', ''), C('24', '24', 'smooth')] }] },
    ] },
  ];
  const ALL = {}; GROUPS.forEach((g) => g.items.forEach((i) => { ALL[i.id] = i; }));

  function defaults(id) { const o = {}; (ALL[id] ? ALL[id].fields : []).forEach((f) => { o[f.k] = f.def; }); return o; }

  // time "1:02:03.5", "2:10" or "45" -> seconds
  function toSec(t) { if (t == null || String(t).trim() === '') return null; const p = String(t).trim().split(':').map(Number); if (p.some(isNaN)) return null; return p.reduce((a, b) => a * 60 + b, 0); }
  // a file path inside a filter: C:\a b\x.cube -> 'C\:/a b/x.cube'
  function fpath(p) { return "'" + String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'") + "'"; }
  function ext(p) { const m = /\.([^.\\/]+)$/.exec(p || ''); return m ? m[1].toLowerCase() : ''; }

  function scaleFor(res, info) {
    if (!res || res === 'src') return null;
    const h = +res, land = !info || !info.width || info.width >= info.height;
    return (land ? `scale=-2:${h}` : `scale=${h}:-2`) + ':flags=lanczos';
  }
  function vchain(o, info, even) {
    const f = [];
    if (o.deint) f.push('bwdif');
    if (o.rotate === '90') f.push('transpose=1'); else if (o.rotate === '270') f.push('transpose=2'); else if (o.rotate === '180') f.push('hflip,vflip');
    const sc = scaleFor(o.res, info); if (sc) f.push(sc); else if (even) f.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    if (o.fps && o.fps !== 'src') f.push('fps=' + ({ '23.976': '24000/1001', '29.97': '30000/1001' }[o.fps] || o.fps));
    if (o.denoise) f.push('hqdn3d=1.5:1.5:6:6');
    if (o.sharpen) f.push('unsharp=5:5:0.7');
    return f;
  }
  function audArgs(a) {
    switch (a) {
      case 'aac320': return ['-c:a', 'aac', '-b:a', '320k'];
      case 'aac192': return ['-c:a', 'aac', '-b:a', '192k'];
      case 'copy': return ['-c:a', 'copy'];
      case 'pcm24': return ['-c:a', 'pcm_s24le'];
      case 'pcm16': return ['-c:a', 'pcm_s16le'];
      default: return ['-an'];
    }
  }
  function pickGpu(codec, gpus) {
    const pre = codec === 'h265' ? 'hevc' : 'h264';
    for (const v of ['nvenc', 'videotoolbox', 'qsv', 'amf']) if ((gpus || []).includes(`${pre}_${v}`)) return `${pre}_${v}`;
    return null;
  }
  function gpuQuality(enc, o) {
    const q = +o.crf || 20;
    if (o.qmode === 'bitrate') return ['-b:v', o.mbps + 'M', '-maxrate', o.mbps * 1.5 + 'M', '-bufsize', o.mbps * 2 + 'M'];
    if (enc.endsWith('nvenc')) return ['-preset', 'p5', '-rc', 'vbr', '-cq', String(q), '-b:v', '0'];
    if (enc.endsWith('qsv')) return ['-global_quality', String(q)];
    if (enc.endsWith('amf')) return ['-rc', 'cqp', '-qp_i', String(q), '-qp_p', String(q)];
    if (enc.endsWith('videotoolbox')) return ['-q:v', String(Math.max(1, Math.min(100, Math.round(100 - q * 1.6))))];
    return [];
  }
  // re-encode for the picture tools (LUT, color, crop, overlays)
  function encOut(o) {
    if (o.enc === 'prores') return { v: ['-c:v', 'prores_ks', '-profile:v', '2', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le'], a: ['-c:a', 'pcm_s24le'], ext: 'mov' };
    return { v: ['-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'], a: ['-c:a', 'aac', '-b:a', '320k'], ext: 'mp4' };
  }
  function atempo(x) { const out = []; let r = x; while (r > 2) { out.push('atempo=2'); r /= 2; } while (r < 0.5) { out.push('atempo=0.5'); r /= 0.5; } out.push('atempo=' + +r.toFixed(4)); return out.join(','); }
  const POS = { tl: ['main_w*0.03', 'main_h*0.03'], tr: ['main_w-overlay_w-main_w*0.03', 'main_h*0.03'], c: ['(main_w-overlay_w)/2', '(main_h-overlay_h)/2'], bl: ['main_w*0.03', 'main_h-overlay_h-main_h*0.03'], br: ['main_w-overlay_w-main_w*0.03', 'main_h-overlay_h-main_h*0.03'] };
  function audioOut(e, o) {
    const sr = o.rate && o.rate !== 'src' ? ['-ar', o.rate] : [], ch = o.ch && o.ch !== 'src' ? ['-ac', o.ch] : [];
    return [...sr, ...ch];
  }

  /**
   * Build one job. Returns { args (without output path), ext, suffix, duration, seq? } or { error }.
   * ctx: { gpus: [...], files: [infos] for merge, list: path of concat list for merge }
   */
  function build(id, o, info, ctx) {
    ctx = ctx || {};
    const d = info.duration || 0, I = ['-i', info.path];
    const vf = (arr) => (arr.length ? ['-vf', arr.join(',')] : []);
    switch (id) {
      case 'h264': case 'h265': {
        const gpu = o.gpu ? pickGpu(id, ctx.gpus) : null;
        const cont = o.cont || 'mp4';
        let v;
        if (gpu) v = ['-c:v', gpu, ...gpuQuality(gpu, o), '-pix_fmt', gpu.endsWith('qsv') ? 'nv12' : 'yuv420p'];
        else {
          v = ['-c:v', id === 'h264' ? 'libx264' : 'libx265', '-preset', o.preset || 'medium', '-pix_fmt', 'yuv420p'];
          v.push(...(o.qmode === 'bitrate' ? ['-b:v', o.mbps + 'M', '-maxrate', o.mbps * 1.5 + 'M', '-bufsize', o.mbps * 2 + 'M'] : ['-crf', String(o.crf)]));
          if (id === 'h264') v.push('-profile:v', 'high');
        }
        if (id === 'h265') v.push('-tag:v', 'hvc1');
        if (cont !== 'mkv') v.push('-movflags', '+faststart');
        return { args: [...I, ...vf(vchain(o, info, true)), ...v, ...audArgs(o.aud)], ext: cont, suffix: '_' + id + (gpu ? '_gpu' : ''), duration: d };
      }
      case 'prores': {
        const alpha = +o.prof >= 4;
        return { args: [...I, ...vf(vchain(o, info, false)), '-c:v', 'prores_ks', '-profile:v', o.prof, '-vendor', 'apl0', '-pix_fmt', alpha ? 'yuva444p10le' : 'yuv422p10le', ...audArgs(o.aud)], ext: 'mov', suffix: '_prores', duration: d };
      }
      case 'dnxhr': {
        const pf = { dnxhr_hqx: 'yuv422p10le', dnxhr_444: 'yuv444p10le' }[o.prof] || 'yuv422p';
        return { args: [...I, ...vf(vchain(o, info, true)), '-c:v', 'dnxhd', '-profile:v', o.prof, '-pix_fmt', pf, ...audArgs(o.aud)], ext: 'mov', suffix: '_dnxhr', duration: d };
      }
      case 'av1': {
        const cont = o.cont || 'mp4';
        return { args: [...I, ...vf(vchain(o, info, true)), '-c:v', 'libaom-av1', '-crf', String(o.crf), '-b:v', '0', '-cpu-used', '6', '-row-mt', '1', '-pix_fmt', 'yuv420p', ...(cont === 'webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', '256k'])], ext: cont, suffix: '_av1', duration: d };
      }
      case 'vp9': return { args: [...I, ...vf(vchain(o, info, true)), '-c:v', 'libvpx-vp9', '-crf', String(o.crf), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '160k'], ext: 'webm', suffix: '_vp9', duration: d };
      case 'ffv1': return { args: [...I, ...vf(vchain(o, info, false)), '-c:v', 'ffv1', '-level', '3', '-g', '1', '-slices', '16', '-slicecrc', '1', '-c:a', 'flac'], ext: 'mkv', suffix: '_ffv1', duration: d };

      case 'wav': return { args: [...I, '-vn', '-c:a', { 16: 'pcm_s16le', 24: 'pcm_s24le', 32: 'pcm_f32le' }[o.bits], ...audioOut('wav', o)], ext: 'wav', suffix: ext(info.path) === 'wav' ? '_kit' : '', duration: d };
      case 'aiff': return { args: [...I, '-vn', '-c:a', o.bits === '16' ? 'pcm_s16be' : 'pcm_s24be', ...audioOut('aiff', o)], ext: 'aiff', suffix: '', duration: d };
      case 'flac': return { args: [...I, '-vn', '-c:a', 'flac', '-compression_level', '8', ...audioOut('flac', o)], ext: 'flac', suffix: '', duration: d };
      case 'mp3': return { args: [...I, '-vn', '-c:a', 'libmp3lame', '-b:a', o.kbps + 'k', ...audioOut('mp3', o)], ext: 'mp3', suffix: ext(info.path) === 'mp3' ? '_' + o.kbps : '', duration: d };
      case 'aac': return { args: [...I, '-vn', '-c:a', 'aac', '-b:a', o.kbps + 'k', ...audioOut('aac', o)], ext: 'm4a', suffix: ext(info.path) === 'm4a' ? '_' + o.kbps : '', duration: d };
      case 'opus': return { args: [...I, '-vn', '-c:a', 'libopus', '-b:a', o.kbps + 'k', ...audioOut('opus', o)], ext: 'opus', suffix: '', duration: d };
      case 'ac3': return { args: [...I, '-vn', '-c:a', 'ac3', '-b:a', o.kbps + 'k', ...audioOut('ac3', o)], ext: 'ac3', suffix: '', duration: d };

      case 'rewrap': {
        const cont = info.video ? (o.cont || 'mp4') : (o.cont === 'mkv' ? 'mka' : 'mov');
        return { args: [...I, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', ...(cont === 'mp4' || cont === 'mov' ? ['-movflags', '+faststart'] : [])], ext: cont, suffix: ext(info.path) === cont ? '_rewrap' : '', duration: d };
      }
      case 'cut': {
        const s = toSec(o.start) || 0, e = toSec(o.end);
        if (e != null && e <= s) return { error: 'end must be after start' };
        const len = (e != null ? e : d) - s;
        const pre = ['-ss', String(s), ...(e != null ? ['-to', String(e)] : []), '-i', info.path];
        const e0 = ext(info.path) || 'mp4';
        if (o.mode === 'exact' && info.video) return { args: [...pre, '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart'], ext: 'mp4', suffix: '_cut', duration: len };
        return { args: [...pre, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-avoid_negative_ts', 'make_zero'], ext: e0, suffix: '_cut', duration: len };
      }
      case 'merge': {
        const files = ctx.files || [];
        if (files.length < 2) return { error: 'add 2 or more files to merge' };
        const total = files.reduce((a, f) => a + (f.duration || 0), 0);
        const anyVideo = files.some((f) => f.video), allAudio = files.every((f) => f.audio);
        if (o.mode === 'fast') return { args: ['-f', 'concat', '-safe', '0', '-i', ctx.list, '-c', 'copy', ...(anyVideo ? ['-movflags', '+faststart'] : [])], ext: anyVideo ? ext(files[0].path) || 'mp4' : ext(files[0].path) || 'wav', suffix: '_merged', duration: total };
        if (!anyVideo) { // audio only
          const ins = files.flatMap((f) => ['-i', f.path]);
          const fc = files.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + `concat=n=${files.length}:v=0:a=1[a]`;
          return { args: [...ins, '-filter_complex', fc, '-map', '[a]', '-c:a', 'pcm_s24le'], ext: 'wav', suffix: '_merged', duration: total };
        }
        const W = files[0].width || 1920, H = files[0].height || 1080, w2 = W - (W % 2), h2 = H - (H % 2);
        const ins = files.flatMap((f) => ['-i', f.path]);
        let fc = files.map((_, i) => `[${i}:v]scale=${w2}:${h2}:force_original_aspect_ratio=decrease,pad=${w2}:${h2}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${files[0].fps || 30},format=yuv420p[v${i}]` + (allAudio ? `;[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]` : '')).join(';');
        fc += ';' + files.map((_, i) => `[v${i}]` + (allAudio ? `[a${i}]` : '')).join('') + `concat=n=${files.length}:v=1:a=${allAudio ? 1 : 0}[v]` + (allAudio ? '[a]' : '');
        return { args: [...ins, '-filter_complex', fc, '-map', '[v]', ...(allAudio ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '320k'] : []), '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart'], ext: 'mp4', suffix: '_merged', duration: total };
      }
      case 'replaceaudio': {
        if (!o.file) return { error: 'choose the new sound file first' };
        const e0 = ext(info.path), mp4ish = ['mp4', 'm4v', 'mov'].includes(e0);
        return { args: [...I, '-i', o.file, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', mp4ish ? 'aac' : 'aac', '-b:a', '320k', ...(o.short ? ['-shortest'] : [])], ext: mp4ish ? e0 : 'mp4', suffix: '_newaudio', duration: d };
      }
      case 'extractaudio': {
        const m = { wav: ['-c:a', 'pcm_s24le'], mp3: ['-c:a', 'libmp3lame', '-b:a', '320k'], m4a: ['-c:a', 'aac', '-b:a', '256k'] }[o.to];
        if (!info.audio) return { error: 'this video has no sound' };
        return { args: [...I, '-vn', ...m], ext: o.to, suffix: '', duration: d };
      }
      case 'removeaudio': return { args: [...I, '-map', '0:v', '-c', 'copy', '-an'], ext: ext(info.path) || 'mp4', suffix: '_silent', duration: d };

      case 'loudness': {
        const af = ['-af', `loudnorm=I=${o.lufs}:TP=${o.tp}:LRA=11`, '-ar', '48000'];
        if (info.video) return { args: [...I, '-c:v', 'copy', ...af, '-c:a', 'aac', '-b:a', '320k'], ext: ['mov', 'mkv'].includes(ext(info.path)) ? ext(info.path) : 'mp4', suffix: '_' + Math.abs(o.lufs) + 'lufs', duration: d };
        const e0 = ext(info.path), lossless = ['wav', 'aiff', 'aif', 'flac'].includes(e0);
        const ca = lossless ? (e0 === 'flac' ? ['-c:a', 'flac'] : e0 === 'wav' ? ['-c:a', 'pcm_s24le'] : ['-c:a', 'pcm_s24be']) : e0 === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '320k'] : ['-c:a', 'aac', '-b:a', '320k'];
        return { args: [...I, '-vn', ...af, ...ca], ext: lossless || e0 === 'mp3' ? (e0 === 'aif' ? 'aiff' : e0) : 'm4a', suffix: '_' + Math.abs(o.lufs) + 'lufs', duration: d };
      }
      case 'lut': case 'color': case 'crop': case 'subs': case 'watermark': {
        const isImg = info.image || !info.duration;
        let chain;
        if (id === 'lut') { if (!o.file) return { error: 'choose a .cube LUT file first' }; chain = `lut3d=file=${fpath(o.file)}`; }
        if (id === 'color') chain = `eq=brightness=${o.b}:contrast=${o.c}:saturation=${o.s}:gamma=${o.g}`;
        if (id === 'crop') { const [a, b] = o.ar.split(':').map(Number), r = a / b; chain = `crop='min(iw,ih*${r})':'min(ih,iw/${r})',scale=trunc(iw/2)*2:trunc(ih/2)*2`; }
        if (id === 'subs') { if (!o.file) return { error: 'choose a subtitle file first' }; chain = `subtitles=filename=${fpath(o.file)}:force_style='Fontsize=${o.size}'`; }
        if (id === 'watermark') {
          if (!o.file) return { error: 'choose your logo image first' };
          const [x, y] = POS[o.pos];
          const W = info.width || 1920, lw = Math.max(2, Math.round(W * o.pct / 100 / 2) * 2);
          const fc = `[1:v]scale=${lw}:-1,format=rgba,colorchannelmixer=aa=${o.op}[wm];[0:v][wm]overlay=${x}:${y}:format=auto` + (isImg ? '' : ',format=yuv420p');
          if (isImg) return { args: [...I, '-i', o.file, '-filter_complex', fc, '-frames:v', '1', ...(ext(info.path) === 'jpg' || ext(info.path) === 'jpeg' ? ['-q:v', '2'] : [])], ext: ['jpg', 'jpeg'].includes(ext(info.path)) ? 'jpg' : 'png', suffix: '_logo', duration: 0 };
          const E = encOut(o);
          return { args: [...I, '-i', o.file, '-filter_complex', fc, '-map', '0:a?', ...E.v, ...E.a], ext: E.ext, suffix: '_logo', duration: d };
        }
        if (isImg) return { args: [...I, '-vf', chain, '-frames:v', '1', ...(['jpg', 'jpeg'].includes(ext(info.path)) ? ['-q:v', '2'] : [])], ext: ['jpg', 'jpeg'].includes(ext(info.path)) ? 'jpg' : 'png', suffix: '_' + id, duration: 0 };
        const E = encOut(o);
        return { args: [...I, '-vf', chain, ...E.v, ...E.a], ext: E.ext, suffix: '_' + id, duration: d };
      }
      case 'speed': {
        const x = +o.x, out = [...I];
        const v = info.video ? ['-filter:v', `setpts=PTS/${x}`, '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p'] : [];
        const a = info.audio ? ['-filter:a', atempo(x)] : ['-an'];
        if (info.video) return { args: [...out, ...v, ...a, ...(info.audio ? ['-c:a', 'aac', '-b:a', '320k'] : [])], ext: 'mp4', suffix: '_' + o.x + 'x', duration: d / x };
        return { args: [...out, '-vn', ...a, '-c:a', 'pcm_s24le'], ext: 'wav', suffix: '_' + o.x + 'x', duration: d / x };
      }
      case 'reverse': {
        if (info.video) return { args: [...I, '-vf', 'reverse', ...(info.audio ? ['-af', 'areverse', '-c:a', 'aac', '-b:a', '320k'] : []), '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p'], ext: 'mp4', suffix: '_reverse', duration: d };
        return { args: [...I, '-af', 'areverse', '-c:a', 'pcm_s24le'], ext: 'wav', suffix: '_reverse', duration: d };
      }
      case 'frame': {
        const t = toSec(o.t) || 0;
        return { args: ['-ss', String(t), '-i', info.path, '-frames:v', '1', ...(o.to === 'jpg' ? ['-q:v', '2'] : [])], ext: o.to, suffix: '_' + String(o.t).replace(/[:.]/g, '-'), duration: 0 };
      }
      case 'sequence': return { args: [...I, ...(o.every === 'all' ? [] : ['-vf', 'fps=' + o.every]), ...(o.to === 'jpg' ? ['-q:v', '2'] : [])], ext: o.to, seq: true, suffix: '', duration: d };
      case 'sheet': {
        const n = +o.grid, k = n * n, step = Math.max(0.1, d / (k + 1));
        return { args: [...I, '-vf', `fps=1/${step.toFixed(3)},scale=480:-2,tile=${n}x${n}:padding=6:margin=6:color=black`, '-frames:v', '1', '-q:v', '2'], ext: 'jpg', suffix: '_sheet', duration: d };
      }
      case 'gif': return { args: [...I, '-vf', `fps=${o.gfps},scale='min(${o.w},iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, '-loop', '0'], ext: 'gif', suffix: '', duration: d };
    }
    return { error: 'unknown tool' };
  }

  function fits(id, kind) { return !!ALL[id] && ALL[id].kinds.includes(kind); }

  root.KitPro = { GROUPS, ALL, defaults, build, fits, toSec, fpath };
  if (typeof module !== 'undefined') module.exports = root.KitPro;
})(typeof window !== 'undefined' ? window : globalThis);
