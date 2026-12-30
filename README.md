# humm

A quiet journal for moods, small steps and growing ideas. Linux, iOS and Android run the same Blood core under Tauri 2 with a Svelte 5 interface built with Violet.

## Blood core

[core/src](core/src) contains the journal rules, task and mood transitions, daily summaries, idea history, deletion filtering and 3D graph layout. Blood compiles to one offline WebAssembly module. The TypeScript bridge passes metadata for display and sends text only when preparing a change. Rust handles native storage and encrypted LAN transport. Svelte handles input and presentation, WebGL draws the moving graph, and Swift hosts the iOS widgets.

The compiled module is checked in for mobile builds. To change the core use [Blood](https://github.com/anomalyco/blood) 0.0.28 with wasm-ld or the Rust toolchain’s linker. Run `npm run build:core` and `node core/smoke.mjs` after `npm ci`. Commit the Blood sources and regenerated `src/humm.wasm` together. The release job tests the compiled module through the TypeScript bridge before building the IPA.

## SideStore

Copy [the public source URL](https://raw.githubusercontent.com/synkk4/humm/main/source.json).

```
https://raw.githubusercontent.com/synkk4/humm/main/source.json
```

In SideStore open **Browse → Sources → +**, paste the URL and tap **Add Source**. Find **humm** and install it with its widget extension. Each published release appears as an update under **My Apps**. Tap **Update** and SideStore handles signing on your device. The release workflow uses GitHub's repository token. It needs no Apple Account password or SideStore credentials.

After opening humm, long-press your home screen and add either **today** or **mood week** from the widget gallery. Widgets use an app group to share mood and task counts. Keep the extension when signing and allow the shared app group. The widgets show a fresh snapshot when you open humm or save changes.

## Start on Linux

Install Node 22.12+ or 24, stable Rust and [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/). The Violet package is vendored.

```sh
npm ci
npm run tauri dev
```

Build with `npm run tauri build -- --no-bundle` and run `src-tauri/target/release/humm`. Browser preview uses a separate local store. Run `npm run check`, `npm run build` and `cargo test --manifest-path src-tauri/Cargo.toml` to check changes.

## Daily use

Set your name and feedback preferences in settings. Add a small step in the morning. Mark it done or use the arrow to carry it into tomorrow. Earlier unfinished tasks also appear under **another chance**. Pick a face for your day and a smaller face for an individual journal entry. Tap **prompt** to cycle through gratitude, imagination and practical next steps. The year view opens any date. Add to an idea over time, then use the web to revisit it. Drag to orbit around the center, zoom with the wheel, and select an entry for its date.

Use Tab or arrows to move, Enter to activate, Ctrl/Command + 1–5 for views, Ctrl/Command + Enter to save a note and Escape to go back. Motion follows both the system and Violet settings.

## Pair on a local network

1. Open **settings → home sync** on Linux and enable sync. Keep humm running. Allow inbound TCP 48627 on the private network.
2. On the phone enter the computer's private IPv4 address and pairing key, enable sync and allow local network access. Keep the key private. Anyone with it and network access can read and add entries.
3. Keep both apps open for one sync cycle (15 seconds) or tap **sync now**. If the address changes, disable sync on the phone, edit the address and enable it again.

Each device saves independently. When disconnected, keep journaling normally. A shared reachable network is required for exchange. A local hotspot or wired LAN works without internet. A foreground phone retries automatically. Private network isolation can prevent devices reaching each other.

Rust exchanges authenticated, encrypted snapshots up to 128 MiB. Every saved action has a unique ID. Both sides keep the union, including earlier moods and task toggles. The most recent logical revision controls the display, with Linux taking priority on ties. Local preferences and unsent drafts stay on each device. The desktop file is plain JSON in the app data directory (normally `~/.local/share/com.synkk4.humm/journal.json`). Protect backups as you would your journal. The file includes the pairing key.

## Releases

Keep `com.synkk4.humm`, `com.synkk4.humm.widgets` and `group.com.synkk4.humm` stable. Increase the version and iOS bundleVersion in `src-tauri/tauri.conf.json` for each new IPA and keep package versions aligned. Push a matching v-prefixed tag or run **release** on main. Use a fresh version for changed binaries.

The macOS job builds an ad-hoc signed package for SideStore, publishes the IPA on GitHub Releases, retrieves it over public HTTPS, checks the packaged app and extension plists and updates the [source](source.json) on main. Reruns reuse the published file and merge by packaged version and build. The feed uses the release publication date and downloaded byte count. The first successful release populates the versions list.

## Android APK

Use JDK 17, the Android SDK with platforms 36 and 37, build tools 37.0.0, NDK 28.2.13676358 and the Rust Android targets. Set JAVA_HOME and ANDROID_HOME or use Violet's adjacent local toolchain. Run `npm ci`, then `npm run android:apk`. The script creates the Tauri Android host, applies native safe areas, compiles all four architectures, aligns the APK, signs it and checks its signature. Use `npm run android:apk -- --target aarch64` for an ARM64-only export.

Keep the app signing keystore `humm.p12` and its password file `password` in `~/.local/share/humm-signing` or point HUMM_SIGNING_DIR at the directory containing both. Back up the signing identity privately for future updates. Output goes to `artifacts/humm.apk`. Android Back dismisses open sheets and idea details before navigating history.

## Revisiting entries

Select an orb to zoom in. Drag to orbit or use the arrow keys, then reset to return to the full web. Motion follows your accessibility and appearance settings. In settings choose a cloud or tissue, or remove individual sound effects and restore them later. Deleting an idea removes all of its thoughts, including any that sync later. An individual thought can be removed independently.
