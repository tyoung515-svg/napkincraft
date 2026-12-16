# Working on Napkincraft

Use Node 22.12+ and a [SolidCraft CLI](https://solidcraft.io/download/) installation. The desktop build pins Node 24.24.0 and SolidCraft CLI 0.66.0. Linux development also used Node 26 and SolidCraft CLI 0.61.0.

```sh
npm ci
npm start
```

The default server binds only to 127.0.0.1. Set PORT and NAPKIN_DATA to use an independent instance. Stop the previous server before reusing its data. Do not commit real chats, credentials, drawings from private projects, or provider settings.

## Checks

```sh
npm test
npx playwright install chromium
npm run ui
```

Set CHROME to an existing Chromium executable if needed. Tests use temporary directories, simulated provider and sign-in responses, and real CLI builds. Include regression tests for changes to measurement, history, provider behavior or exports.

## Reproduce the walkthrough

Run `npm run demo` with Playwright Chromium and its FFmpeg component installed. This drives a clean sketchpad with a sample MCP client, saves six screenshots and records the full workflow in release/demo. No external model runs. Run `npm run film` with FFmpeg and ffprobe on PATH for a captioned MP4 with an original synthesized backing track. Inspect the result before replacing the documentation media. Timing varies with the machine.

## Build packages

Run these commands from a clean checkout. Use Python 3.11+ on Linux for desktop packages. Install NSIS, librsvg (rsvg-convert) and Pillow for the Windows and Mac targets. The Arch option additionally requires makepkg and fakeroot, run as an ordinary user.

```sh
mkdir -p release
npm pack --pack-destination release
npm run bundle
```

Select one target with `npm run bundle -- win-x64`, `win-arm64`, `darwin-arm64`, `darwin-x64` or `linux-x64`. On Arch use `npm run bundle -- linux-x64 --arch-package` for the pacman installer. The target files go into release/. The build verifies downloads against packaging/checksums.json. The hashes come from the [Node release manifest](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) and the [SolidCraft CLI release](https://github.com/tangency-labs/solidcraft/releases/tag/v0.66.0). Set NAPKIN_CACHE to reuse an archive cache. When updating versions, review the upstream releases, checksums, third-party notices, and PKGBUILD together.

For a smoke test, run `node scripts/smoke.mjs PATH` on the target operating system. PATH is the extracted Linux folder, installed Windows program directory or macOS .app. This checks both bundled executables, starts a temporary workspace, builds a jig and exports STEP. The GitHub Actions workflow also exercises native installation on Windows and app extraction on macOS. It produces temporary build artifacts only. Signing, Apple notarization and publishing are separate release tasks.

Before sharing, inspect the Git index, review package contents and verify checksums. Never include local data directories, logs, tokens, tool caches or account links. Use a clean build environment for distributable packages.
