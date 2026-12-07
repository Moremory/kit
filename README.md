<p align="center"><img src="docs/img/kit-icon.png" width="110" alt="Kit icon"></p>
<h1 align="center">Kit</h1>
<p align="center"><b>Every file tool you need, on your own computer.</b><br>Free video compressor, file converter, photo editor and AI upscaler for Windows and Mac.<br>No upload. No account. No watermark. Works offline.</p>
<p align="center">
<a href="https://github.com/Moremory/kit/releases/latest"><b>⬇ Download for Windows / Mac</b></a> ·
<a href="https://moremory.github.io/kit/">Website</a> ·
<a href="https://moremory.com">Made by Mory</a> ·
<a href="https://buymeacoffee.com/moremory">☕ Support</a>
</p>
<p align="center"><img src="docs/img/home.webp" alt="Kit app: Photo, Video, Audio and Pro sections" width="860"></p>

## Why Kit

Online converters make you upload your files, wait in a queue, accept watermarks and size limits. Kit does the same jobs **right on your computer**: faster, private, and free forever (MIT).

| You want to… | In Kit |
| --- | --- |
| Compress a video for **WhatsApp (16 MB)**, **Discord (10 MB)** or email (25 MB) | Video › Compress › Exact size |
| Convert **MOV to MP4**, MKV to MP4, **MP4 to GIF**, video to MP3 | Video › Convert |
| Make photos smaller (JPG, PNG, WEBP), like TinyPNG but offline | Photo › Compress |
| Convert **PNG to WEBP**, JPG to PNG, AVIF, ICO | Photo › Convert |
| Crop for Instagram 4:5, Story / Reel 9:16, YouTube 16:9 | Photo › Edit |
| **AI upscale** a photo 4× or a video to **4K**, free and local | Photo or Video › Upscale |
| Normalize loudness to **-14 LUFS** (YouTube, Spotify) or -16 (podcasts) | Audio › Loudness |
| **ProRes on Windows**, DNxHR, H.265 on your GPU, AV1 | Pro |
| Cut or merge without re-encoding, apply a LUT, burn subtitles | Pro |

<p align="center"><img src="docs/img/video.webp" alt="Compress a 4K video to 16 MB for WhatsApp" width="860"></p>

## What it does (v0.3)

Four sections, so you always know where to go:

- **Photo**: edit (crop for Instagram, Story or YouTube, rotate, looks, light and color), convert (JPG, PNG, WEBP, AVIF, GIF, ICO, BMP, TIFF), compress, resize, and **AI upscale** 2× or 4× (photo or art model).
- **Video**: convert (MP4, MOV, WEBM, MKV, GIF, MP3, still frame), compress (clean picture even when small, or an exact size with 2-pass encoding), resize, and **AI upscale** to 4K.
- **Audio**: convert (MP3, M4A, WAV, FLAC, OGG), compress, and fix loudness (-14, -16, -23, -24 LUFS).
- **Pro**: the full toolbox for editors. H.264 and H.265 (also on your graphics card), ProRes, DNxHR, AV1, VP9, FFV1 · WAV, AIFF, FLAC, MP3, AAC, Opus, AC3 · rewrap, cut, merge, replace or extract audio · loudness · LUTs, color, crop to 9:16, speed, reverse · burn subtitles, logo watermark · still frames, image sequences, contact sheets, GIFs · choose where results go.

AI upscale runs on your own graphics card (NVIDIA, AMD, Intel or Apple) with Real-ESRGAN. Nothing is uploaded. Kit also updates itself when a new version is out.

Coming next: speech to text in 99 languages, and a vocal remover. Both offline.

<p align="center"><img src="docs/img/upscale.webp" alt="AI upscale video to 4K on your graphics card" width="860"></p>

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

## Made by Mory

Hey, I'm [Mory](https://moremory.com), an art director and motion designer. I made Kit because I was tired of uploading my files to random websites just to convert or shrink them. If Kit helps you, [buy me a coffee](https://buymeacoffee.com/moremory), follow me on [Instagram](https://instagram.com/alirezamoradpour), or give the repo a ★. It really helps.

## Code signing

Windows releases will be signed through SignPath Foundation. See the [code signing policy](CODE_SIGNING_POLICY.md).

## License

MIT © Mory (Alireza Moradpour). Keep the credit if you reuse it.
