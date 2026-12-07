// Kit: what each file can become, and the FFmpeg recipe for it.
// Pure functions (no app code) so they can be tested on their own.
(function (root) {
  const EXT = {
    video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'ts', 'mts', 'm2ts', 'ogv'],
    audio: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif', 'amr', 'caf'],
    image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'avif', 'ico', 'jfif', 'tga'],
  };
  function ext(p) { const m = /\.([^.\\/]+)$/.exec(p || ''); return m ? m[1].toLowerCase() : ''; }
  function kindOf(p) { const e = ext(p); for (const k in EXT) if (EXT[k].includes(e)) return k; return 'other'; }

  // ---- convert targets per kind ----
  const TARGETS = {
    video: [
      { id: 'mp4', label: 'MP4', hint: 'plays everywhere' },
      { id: 'mov', label: 'MOV', hint: 'Apple / editing' },
      { id: 'webm', label: 'WEBM', hint: 'web, small' },
      { id: 'mkv', label: 'MKV', hint: 'fast, no quality loss' },
      { id: 'gif', label: 'GIF', hint: 'animated' },
      { id: 'mp3', label: 'MP3', hint: 'audio only' },
      { id: 'm4a', label: 'M4A', hint: 'audio, Apple' },
      { id: 'wav', label: 'WAV', hint: 'audio, lossless' },
      { id: 'jpg', label: 'JPG', hint: 'still frame' },
    ],
    audio: [
      { id: 'mp3', label: 'MP3', hint: 'plays everywhere' },
      { id: 'm4a', label: 'M4A', hint: 'Apple, small' },
      { id: 'wav', label: 'WAV', hint: 'lossless' },
      { id: 'flac', label: 'FLAC', hint: 'lossless, smaller' },
      { id: 'ogg', label: 'OGG', hint: 'opus, tiny' },
      { id: 'mp4', label: 'MP4', hint: 'video with cover' },
    ],
    image: [
      { id: 'jpg', label: 'JPG', hint: 'photos' },
      { id: 'png', label: 'PNG', hint: 'sharp, transparent' },
      { id: 'webp', label: 'WEBP', hint: 'web, small' },
      { id: 'avif', label: 'AVIF', hint: 'smallest' },
      { id: 'gif', label: 'GIF', hint: 'simple' },
      { id: 'ico', label: 'ICO', hint: 'icon' },
      { id: 'bmp', label: 'BMP', hint: 'raw' },
      { id: 'tiff', label: 'TIFF', hint: 'print' },
    ],
  };

  const X264Q = 'aq-mode=3:aq-strength=0.9:psy-rd=1.0,0.15:deblock=-1,-1';
  const H264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  // white background under transparent pixels (for formats without alpha)
  const FLATTEN = '[0:v]format=rgba[f];color=c=white[bg];[bg][f]scale2ref[b][f2];[b][f2]overlay=shortest=1:format=auto';
  const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  function convertArgs(kind, to, info) {
    const i = [];
    if (kind === 'audio' && to === 'mp4') {
      // audio -> video: black frame, keeps the sound (handy for uploading audio to social media)
      return { args: ['-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=1', ...i, '-shortest', '-c:v', 'libx264', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k'], ext: 'mp4', input2: true };
    }
    switch (to) {
      case 'mp4': return { args: [...H264, '-crf', '20', '-preset', 'medium', '-vf', even, '-c:a', 'aac', '-b:a', '160k'], ext: 'mp4' };
      case 'mov': return { args: ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-vf', even, '-c:a', 'aac', '-b:a', '192k'], ext: 'mov' };
      case 'webm': return { args: ['-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '3', '-c:a', 'libopus', '-b:a', '128k'], ext: 'webm' };
      case 'mkv': return { args: ['-map', '0', '-c', 'copy'], ext: 'mkv' };
      case 'gif':
        if (kind === 'image') return { args: ['-frames:v', '1'], ext: 'gif' };
        return { args: ['-vf', "fps=15,scale='min(720,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a", '-loop', '0'], ext: 'gif' };
      case 'mp3': return { args: ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'], ext: 'mp3' };
      case 'm4a': return { args: ['-vn', '-c:a', 'aac', '-b:a', '192k'], ext: 'm4a' };
      case 'wav': return { args: ['-vn', '-c:a', 'pcm_s16le'], ext: 'wav' };
      case 'flac': return { args: ['-vn', '-c:a', 'flac'], ext: 'flac' };
      case 'ogg': return { args: ['-vn', '-c:a', 'libopus', '-b:a', '128k'], ext: 'ogg' };
      case 'jpg':
        if (kind === 'video') return { args: ['-ss', String(Math.max(0, (info && info.duration || 0) * 0.1)), '-frames:v', '1', '-q:v', '2'], ext: 'jpg', seekFirst: true };
        return { args: ['-filter_complex', FLATTEN + ',format=yuvj444p', '-frames:v', '1', '-q:v', '2'], ext: 'jpg' };
      case 'png': return { args: ['-frames:v', '1', '-c:v', 'png'], ext: 'png' };
      case 'webp': return { args: ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '88'], ext: 'webp' };
      case 'avif': return { args: ['-frames:v', '1', '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '28', '-cpu-used', '6', '-vf', even + ',format=yuv420p'], ext: 'avif' };
      case 'ico': return { args: ['-frames:v', '1', '-vf', "scale='min(256,iw)':'min(256,ih)':force_original_aspect_ratio=decrease"], ext: 'ico' };
      case 'bmp': return { args: ['-filter_complex', FLATTEN, '-frames:v', '1'], ext: 'bmp' };
      case 'tiff': return { args: ['-frames:v', '1'], ext: 'tiff' };
    }
    return null;
  }

  // ---- compress ----
  const LEVELS = [
    { id: 'small', label: 'Smallest', hint: 'For WhatsApp, email and quick sharing' },
    { id: 'balanced', label: 'Balanced', hint: 'Much smaller, still looks great' },
    { id: 'high', label: 'High quality', hint: 'Small saving, near-original quality' },
    { id: 'target', label: 'Exact size', hint: 'Video fits under a size you choose' },
  ];
  function boxScale(w, h, short) { // keep aspect, limit the short side
    if (!w || !h) return null;
    const s = Math.min(w, h);
    if (s <= short) return null;
    return w >= h ? `scale=-2:${short}` : `scale=${short}:-2`;
  }
  function compressArgs(kind, level, info, targetMB) {
    const e = ext(info.path);
    if (kind === 'video') {
      const w = info.width, h = info.height;
      if (level === 'target') { // 2-pass: the encoder studies the whole video first, then spends the bits where they matter
        const dur = Math.max(1, info.duration || 1);
        const totalK = (targetMB * 8192 / dur) * 0.96;
        const aK = totalK > 700 ? 128 : totalK > 300 ? 96 : 64;
        let vK = Math.max(60, Math.floor(totalK - aK));
        const short = vK < 350 ? 480 : vK < 1000 ? 720 : vK < 3000 ? 1080 : 0;
        const sc = short ? boxScale(w, h, short) : null;
        const fr = vK < 1000 ? ',fps=\'min(30,source_fps)\'' : '';
        const v = [...H264, '-preset', 'slow', '-x264-params', X264Q, '-b:v', vK + 'k', '-vf', (sc ? sc : even) + fr];
        return { args: [...v, '-c:a', 'aac', '-b:a', aK + 'k'], pass1: [...v, '-an', '-f', 'null'], ext: 'mp4' };
      }
      // slow preset + adaptive quantization: same size, visibly cleaner picture (dark scenes, skin, gradients)
      const P = { small: [27, 720, 96], balanced: [23, 1080, 128], high: [19, 0, 192] }[level];
      const sc = P[1] ? boxScale(w, h, P[1]) : null;
      const fr = level === 'small' ? ",fps='min(30,source_fps)'" : '';
      return { args: [...H264, '-crf', String(P[0]), '-preset', 'slow', '-x264-params', X264Q, '-vf', (sc ? sc : even) + fr, '-c:a', 'aac', '-b:a', P[2] + 'k'], ext: 'mp4' };
    }
    if (kind === 'audio') {
      const k = { small: 96, balanced: 128, high: 192, target: 128 }[level];
      if (e === 'm4a' || e === 'aac') return { args: ['-vn', '-c:a', 'aac', '-b:a', k + 'k'], ext: 'm4a' };
      return { args: ['-vn', '-c:a', 'libmp3lame', '-b:a', k + 'k'], ext: 'mp3' };
    }
    if (kind === 'image') {
      const maxSide = { small: 1600, balanced: 2560, high: 0, target: 2560 }[level];
      const sc = maxSide ? `scale='min(${maxSide},iw)':'min(${maxSide},ih)':force_original_aspect_ratio=decrease` : null;
      if (e === 'png' && info.alpha) { // soft transparency: keep it exact, just repack (and shrink if asked)
        return { args: ['-frames:v', '1', ...(sc ? ['-vf', sc] : []), '-c:v', 'png', '-compression_level', '9', '-pred', 'mixed'], ext: 'png' };
      }
      if (e === 'png') { // smart palette, like TinyPNG
        const colors = { small: 96, balanced: 256, high: 256, target: 256 }[level];
        const chain = (sc ? sc + ',' : '') + `split[a][b];[a]palettegen=max_colors=${colors}:reserve_transparent=1[p];[b][p]paletteuse=dither=sierra2_4a:alpha_threshold=128`;
        return { args: ['-filter_complex', '[0:v]' + chain, '-frames:v', '1', '-compression_level', '9', '-pred', 'mixed'], ext: 'png' };
      }
      if (e === 'webp') { const q = { small: 60, balanced: 75, high: 88, target: 75 }[level]; return { args: ['-frames:v', '1', ...(sc ? ['-vf', sc] : []), '-c:v', 'libwebp', '-quality', String(q)], ext: 'webp' }; }
      const q = { small: 9, balanced: 5, high: 3, target: 5 }[level];
      return { args: ['-filter_complex', FLATTEN + (sc ? ',' + sc : '') + ',format=yuvj420p', '-frames:v', '1', '-q:v', String(q)], ext: 'jpg' };
    }
    return null;
  }

  // ---- resize ----
  const SIZES = {
    video: [{ id: 2160, label: '4K', hint: '2160p' }, { id: 1080, label: '1080p', hint: 'Full HD' }, { id: 720, label: '720p', hint: 'HD' }, { id: 480, label: '480p', hint: 'small' }],
    image: [{ id: 3840, label: '3840 px', hint: '4K wide' }, { id: 2048, label: '2048 px', hint: 'web, large' }, { id: 1080, label: '1080 px', hint: 'Instagram' }, { id: 512, label: '512 px', hint: 'thumbnail' }],
  };
  function resizeArgs(kind, size, info) {
    const e = ext(info.path);
    if (kind === 'video') {
      const sc = (info.width >= info.height) ? `scale=-2:${size}` : `scale=${size}:-2`;
      return { args: [...H264, '-crf', '20', '-preset', 'medium', '-vf', sc + ':flags=lanczos', '-c:a', 'copy'], ext: 'mp4' };
    }
    if (kind === 'image') {
      const sc = `scale=${size}:${size}:force_original_aspect_ratio=decrease:flags=lanczos`;
      const keep = ['png', 'webp', 'bmp', 'tiff', 'gif'].includes(e) ? (e === 'tiff' ? 'tiff' : e) : 'jpg';
      const extra = keep === 'jpg' ? ['-q:v', '2'] : keep === 'webp' ? ['-c:v', 'libwebp', '-quality', '90'] : [];
      return { args: ['-frames:v', '1', '-vf', sc, ...extra], ext: keep };
    }
    return null;
  }

  // Build the full ffmpeg argument list (without the output path) for a job.
  function build(job) {
    const { kind, info } = job;
    let r = null, suffix = '';
    if (job.mode === 'convert') {
      r = convertArgs(kind, job.to, info);
      if (!r) return null;
      suffix = (r.ext === ext(info.path) || (r.ext === 'jpg' && ext(info.path) === 'jpeg')) ? '_kit' : (kind === 'video' && r.ext === 'jpg' ? '_frame' : '');
    } else if (job.mode === 'compress') {
      r = compressArgs(kind, job.level, info, job.targetMB);
      suffix = '_small';
    } else if (job.mode === 'resize') {
      r = resizeArgs(kind, job.size, info);
      suffix = kind === 'video' ? `_${job.size}p` : `_${job.size}px`;
    }
    if (!r) return null;
    let args;
    if (r.input2) args = [r.args[0], r.args[1], r.args[2], r.args[3], '-i', info.path, ...r.args.slice(4), '-map', '0:v', '-map', '1:a'];
    else if (r.seekFirst) args = [r.args[0], r.args[1], '-i', info.path, ...r.args.slice(2)];
    else args = ['-i', info.path, ...r.args];
    if (r.pass1 && job.passlog) {
      const pl = ['-passlogfile', job.passlog];
      return { args: [...args, '-pass', '2', ...pl], pass1: ['-i', info.path, ...r.pass1.slice(0, -2), '-pass', '1', ...pl, ...r.pass1.slice(-2)], ext: r.ext, suffix };
    }
    return { args, ext: r.ext, suffix };
  }

  function canDo(kind, mode) {
    if (kind === 'other') return false;
    if (mode === 'resize') return kind !== 'audio';
    return true;
  }

  root.KitFormats = { EXT, TARGETS, LEVELS, SIZES, ext, kindOf, build, canDo };
  if (typeof module !== 'undefined') module.exports = root.KitFormats;
})(typeof window !== 'undefined' ? window : globalThis);
