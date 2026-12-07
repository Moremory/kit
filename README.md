# Kit

**Every file tool you need, on your own computer.** Convert and compress video, audio and images. Free, open source, and nothing is uploaded anywhere.

Made by [Mory](https://moremory.com), art director & AI creative technologist · [Instagram](https://instagram.com/alirezamoradpour) · [☕ Support](https://buymeacoffee.com/moremory)

## What it does (v0.3)

Four sections, so you always know where to go:

- **Photo**: edit (crop for Instagram, Story or YouTube, rotate, looks, light and color), convert (JPG, PNG, WEBP, AVIF, GIF, ICO, BMP, TIFF), compress, resize, and **AI upscale** 2× or 4× (photo or art model).
- **Video**: convert (MP4, MOV, WEBM, MKV, GIF, MP3, still frame), compress (clean picture even when small, or an exact size with 2-pass encoding), resize, and **AI upscale** to 4K.
- **Audio**: convert (MP3, M4A, WAV, FLAC, OGG), compress, and fix loudness (-14, -16, -23, -24 LUFS).
- **Pro**: the full toolbox for editors. H.264 and H.265 (also on your graphics card), ProRes, DNxHR, AV1, VP9, FFV1 · WAV, AIFF, FLAC, MP3, AAC, Opus, AC3 · rewrap, cut, merge, replace or extract audio · loudness · LUTs, color, crop to 9:16, speed, reverse · burn subtitles, logo watermark · still frames, image sequences, contact sheets, GIFs · choose where results go.

AI upscale runs on your own graphics card (NVIDIA, AMD, Intel or Apple) with Real-ESRGAN. Nothing is uploaded. Kit also updates itself when a new version is out.

Coming next: speech to text in 99 languages, and a vocal remover. Both offline.

## Install

Download the latest version from [Releases](../../releases):
- **Windows**: `Kit_x64-setup.exe`. The first time, Windows may say it protected your PC: click **More info → Run anyway** (the app isn't signed with a paid certificate yet).
- **Mac**: the `.dmg` for Apple Silicon (M1 to M4) or Intel. The first time, right-click Kit → **Open**.

## Credits

Kit stands on great open-source work:
- [FFmpeg](https://ffmpeg.org), the engine for video, audio and images (LGPL/GPL), included as a separate, unmodified program from [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static). Source: https://ffmpeg.org/download.html
- [Real-ESRGAN ncnn Vulkan](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause) and [ncnn](https://github.com/Tencent/ncnn) (BSD-3-Clause), for AI upscale
- [Tauri](https://tauri.app) (MIT / Apache-2.0)
- Pro mode is our own code, inspired by [Shutter Encoder](https://github.com/paulpacifico/shutter-encoder)
- Fonts: Inter Tight and JetBrains Mono (SIL Open Font License 1.1)

## License

MIT © Mory (Alireza Moradpour). Keep the credit if you reuse it.
