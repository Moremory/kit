# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## What gets signed

Only Windows release files built from this public repository by GitHub Actions ([`.github/workflows/build.yml`](.github/workflows/build.yml)):

- `Kit_<version>_x64-setup.exe` (installer)
- `Kit_<version>_x64_en-US.msi` (installer)
- `kit.exe` (the app inside the installers)

Third-party programs bundled unmodified (FFmpeg, Real-ESRGAN ncnn Vulkan) keep their own upstream identity and are not represented as Kit code.

## Team roles

| Role | Who |
| --- | --- |
| Author and committer | [Mory (@Moremory)](https://github.com/Moremory) |
| Reviewer | [Mory (@Moremory)](https://github.com/Moremory) |
| Approver (approves each signing request) | [Mory (@Moremory)](https://github.com/Moremory) |

All team members use multi-factor authentication on GitHub and SignPath.

## Build and release

- Every release is built in GitHub Actions from a commit on `main`. No files built on a personal computer are ever signed.
- Each signing request is approved by hand by the approver before the signature is applied.

## Privacy

Kit runs entirely on the user's computer. It does not upload files and does not collect personal data or usage data.

The only network request Kit makes on its own is the update check: it downloads `latest.json` from this repository's GitHub releases to see if a newer version exists. No personal information is sent. Updates are only installed when the user clicks **Update now**.

Links in the app (website, Instagram, Buy Me a Coffee, GitHub) open in the user's browser only when clicked.
