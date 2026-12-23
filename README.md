# Codebot Quest 🤖🚀

A fun offline coding puzzle game for kids ages **5–10**. Guide **Bolt** the robot to the rocket by placing arrow "code cards", collect ⭐ along the way, and learn the basics of programming:

- **Sequencing** — cards run top-to-bottom, one step at a time (Chapters 1–2)
- **Loops / repeats** — `×n` repeat cards (`×1`–`×5`) to write shorter programs (Chapters 3–4)
- **Debugging** — later levels start with a buggy program; kids run it, see it crash into a rock, and fix it (Chapter 4)

No ads, no accounts, no internet permission, no analytics. Progress is stored on-device only.

## Install

APK: `dist/CodebotQuest-v1.0.0.apk` (signed, ~240 KB)

From a computer with adb (or Termux with `adb` on the same device):

```bash
adb install -r ~/projects/codebot-quest/dist/CodebotQuest-v1.0.0.apk
```

Or copy the APK to the phone, open it in the Files app, and allow "Install unknown apps" for that app. Requires **Android 7.0+ (minSdk 24)**; targets SDK 34, portrait only.

## How to play

1. Tap the big colored arrow buttons (⬅️ ⬆️ ⬇️ ➡️) to add code cards to your program.
2. Tap **Run ▶** — Bolt follows the cards one step at a time.
3. Collect ⭐ and reach the 🚀 rocket.
4. Tap a card in the tray to remove it; **Clear** resets everything.
5. From **Level 7**, tap a repeat chip like **×3** and then an arrow to add a repeat card (saves cards!).
6. If Bolt bumps a rock or edge, the card is flagged red with a friendly tip — fix it and try again.
7. **Hint 💡** shows the next card toward a best (par) solution or points out a wrong card.

### Stars

Each level gives up to 3 stars: ⭐ for solving, ⭐ for collecting all gems, ⭐ for using no more cards than the par shown in the win dialog. Best stars are saved per level; 36 stars total.

### Levels

| Chapter | Levels | Concept |
|---|---|---|
| First Steps | 1. Ready, Set, Go! · 2. Up and Over · 3. Zig Zag | Sequencing, compass directions |
| Turn & Solve | 4. Rock Block · 5. Star Garden · 6. Twisty Trail | Paths around obstacles |
| Loop Power | 7. Loop Lane · 8. Loop the Loop · 9. Rocket Run | Repeat cards unlock |
| Bug Busters | 10. Fix the Bug · 11. Star Rescue · 12. Final Mission | Buggy starter code to debug |

## Privacy & kid-safety notes

- `AndroidManifest.xml` declares **no permissions at all** (no INTERNET, no storage, no location, no advertising ID).
- All game assets (HTML/CSS/JS, robot SVG, Fredoka font) are bundled inside the APK; the game loads from `file:///android_asset/index.html` and cannot navigate away or load network resources (`setBlockNetworkLoads(true)`).
- No in-app purchases, ads, accounts, or telemetry. Sounds are synthesized in Web Audio; no audio files or microphone use.
- Single `Activity` (`com.kids.codebotquest.MainActivity`) hosting a WebView. System back button/gesture is handled by the game (closes dialogs → back to map → exits from home).
- Progress is a tiny JSON blob in app-private `SharedPreferences` (`codebot_quest`), with `localStorage` fallback when opened in a browser for development. Android backup is disabled.

## Project layout

```
codebot-quest/
├── AndroidManifest.xml
├── src/com/kids/codebotquest/MainActivity.java   WebView shell + AndroidBridge JS interface
├── assets/
│   ├── index.html, style.css, game.js            UI, animation, audio, progress
│   ├── engine.js                                 Pure game rules (UMD; used by tests + page)
│   ├── levels.js                                 4 chapters, 12 levels, solutions, pars, bug starter code
│   └── fonts/Fredoka.ttf (+ OFL.txt)             Bundled OFL font
├── res/
│   ├── values/{strings,colors,styles}.xml
│   ├── mipmap-{mdpi..xxxhdpi}/ic_launcher*.png   Generated from design/*.svg
│   ├── mipmap-anydpi-v26/ic_launcher.xml         Adaptive icon
│   └── mipmap-*/                                 Legacy icons
├── design/icon.svg, icon-fg.svg                  Launcher icon sources
├── tools/build.sh                                aapt2 → javac → d8 → apksigner build
├── tools/ui_test.mjs                             Headless Chromium UI smoke test (CDP)
├── tests/test_levels.js                          Node unit tests + BFS par solver
├── keystore/                                     Local signing key, generated on build (git-ignored)
└── dist/CodebotQuest-v1.0.0.apk                  Signed installable APK
```

## Build from source (no Gradle)

Requires Termux packages `aapt2`, `openjdk-17` (for `javac`/`keytool`), `d8` (Termux package), `apksigner`, `zip`, and `android.jar` (API 35) at `~/android-sdk/platforms/android-35/android.jar`. `ANDROID_JAR`, `KS_PASS`, `KS_ALIAS`, `VERSION_NAME`, `VERSION_CODE` can be overridden via environment.

```bash
cd ~/projects/codebot-quest
bash tools/build.sh
```

Pipeline:

1. `aapt2 compile --dir res` → compiled resources
2. `aapt2 link` with manifest + `-A assets` → resource APK + `R.java`
3. `javac -source 1.8 -target 1.8` against `android.jar`
4. `d8 --release --min-api 24` → `classes.dex`, added to APK with `zip`
5. `apksigner sign` (APK Signature Scheme v2 + v3) → `dist/CodebotQuest-v1.0.0.apk`
6. `apksigner verify --verbose` and `aapt2 dump badging` for checks

Notes:
- The SDK's x86_64 `build-tools/35.0.0` binaries and `zipalign` are not runnable in this Termux aarch64 environment; the build uses native Termux `aapt2`/`d8`/`apksigner` and skips `zipalign` (not needed to install; `resources.arsc` is stored uncompressed and 4-byte aligned, which satisfies the Android 11+ requirement). The script will use `zipalign` automatically if it is ever available on PATH.
- WebView features used: Web Audio, `ResizeObserver`, `async/await`, SVG `<use href>` (modern Android System WebView; any updated WebView on Android 7+ works).

### Release keystore

The signing keystore is **not committed** (`keystore/` is git-ignored). On first build, `tools/build.sh` generates a local self-signed dev key at `keystore/codebot.keystore`:

- alias: `codebot`
- default store/key password: `codebotquest` (override with `KS_PASS` when creating; `KS_PASS`, `KS_ALIAS` env vars)
- RSA 2048, validity 10,000 days, CN=Codebot Quest

The released `dist/CodebotQuest-v1.0.0.apk` is signed with the maintainer's local key, which is not in this repository. If you rebuild from a fresh clone, your build is signed with your own new key — Android treats it as a different signer, so keep your own keystore backed up if you plan to ship updates, and don't reuse the dev password for a real release.

## Tests & verification

```bash
# Level data + rules + BFS minimal-card solver + star ratings (576 checks)
node tests/test_levels.js

# Headless Chromium UI flow at 412x915, 360x640 and 800x1100 (60 checks; screenshots go to build/ui/)
node tools/ui_test.mjs

# Static APK checks
aapt2 dump badging dist/CodebotQuest-v1.0.0.apk
aapt2 dump permissions dist/CodebotQuest-v1.0.0.apk
apksigner verify --verbose dist/CodebotQuest-v1.0.0.apk
unzip -l dist/CodebotQuest-v1.0.0.apk
```

`tests/test_levels.js` validates every level's geometry, walls, starts/goals, that the stored solution reaches the rocket and collects every gem, that `par` equals the BFS minimum number of cards (with loops disabled for chapters 1–2 and enabled for 3–4), that buggy starter programs in Chapter 4 genuinely fail, and unit-tests the engine.

`tools/ui_test.mjs` drives Chromium over the DevTools protocol and covers: first-launch how-to, font load, home map and locking, adding/removing cards, bump at edge, running, 3-star win + confetti, progress persistence, next level/back, repeat chips on Level 7, prefilled bug failure and fix on Level 10, hint popover, final level 12 win, Android back handler, compact 360x640 and tablet 800x1100 layouts, no vertical overflow, and the `AndroidBridge` SharedPreferences path (with an injected stub). Console errors fail the run.

> Note: no Android device/emulator was attached in this environment, so the APK was verified statically (`aapt2`, `apksigner`, zip/dex inspection) and the exact web bundle inside it was exercised in headless Chromium. The WebView shell (`MainActivity.java`) is small, uses only standard Android APIs, and compiles cleanly against API 35 (`minSdk 24`, `targetSdk 34`).
