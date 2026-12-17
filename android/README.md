# Napkincraft for Android

A standalone, signed preview for Android 10 or later with a recent Android System WebView and WebGL 2. The APK contains the sketchpad, local planner, 3D viewer, fonts and CAD engine. Local mode works in airplane mode. There is no desktop server to run.

[Download the signed preview APK](https://github.com/tyoung515-svg/napkincraft/releases/download/v0.1.9/Napkincraft-0.1.9-Android-preview.apk) · [Release files and checksums](https://github.com/tyoung515-svg/napkincraft/releases/tag/v0.1.9)

This app uses Open CASCADE Technology through Replicad and OpenCascade.js. Open the project menu and tap **Credits and licenses** to read the notices offline.

## Choose your theme

Tap the sun or moon next to the plug in the top bar. **System** follows Android’s theme. **Dark** and **Light** stay selected across restarts.

<img src="../docs/screenshots/11-android-dark.png" alt="Android appearance menu on the example mug" width="300">

## First part

1. Open the APK in Files and install it. Launch **Napkincraft**. Drag to rotate the sample tray and pinch to zoom.
2. Tap **+**, name a project, choose **Start blank** and draw a rectangle with two circles inside. Type “80 x 60 x 8 mm plate with 12 mm holes” and tap **Build**.
3. Tap **Measure**, choose **Edge**, and tap a circular rim. It should read 12 mm. Choose another edge for the gap.
4. Use **Mark up** to point to a change, or type “make it 10 mm thick” and build again. The version menu reopens earlier designs. Tap the chat header to expand the conversation.
5. **Export** opens the Android file picker. Choose STEP for CAD or STL for a slicer. JSON contains the design parameters and color assignments.

For a glue-up square, choose **New glue-up jig** from the project menu. To add a cup to the sample tray, choose **Top**, then **Mark up**. Draw a circle on the tray floor and type “add a 24 mm cup”. Inspect the bottom and wall clearance before printing.

## Work on the sides of a part

Open the project menu at top left and tap **New example mug** to create a separate offline example. Choose **Front** to see the opening in the handle. The body is 84 mm across, the handle adds 34 mm and the height is 90 mm. In Local mode try “move handle to right” and tap **Build**. Reopen V1 to compare.

To correct a sideways handle in an existing project, reconnect your AI, select the revision and ask “Remove the old side tube and its cut. Keep the cup body and cavity. Add an upright loop handle on the left with a 10 mm round grip.” Tap **Send** or **Share**. Earlier chat messages may describe the older vertical-only toolset.

For a side hole, use **Right** or **Front** on a box, tap **Mark up**, draw a circle and build “8 mm hole”. Local mode drills through the entire part perpendicular to that face. For a blind hole, give a connected AI the diameter and depth. The agent receives the mark center, surface normal and points projected onto the tangent plane when the center hits a face.

All Android AI connections share one modeling vocabulary. You can ask for:

- Side or angled extrusions, holes, slots and pockets. Add, subtract or intersect solids with oriented tools.
- Rotationally symmetric parts from a radial profile, tapered lofts, spheres and round grips swept along straight lines and arcs.
- Shells opened at a flat outside face, fillets and chamfers on selected groups of edges, and linear or circular patterns.

The Android worker applies each design's classic features first and then its ordered `ops`. It accepts up to 32 operations and 64 tool placements including repeats. Each operation must leave one valid connected solid. Failed edits leave the last saved version intact. AI responses supply parameters only. Local mode understands a smaller set of phrases. Freeform surface modeling and assemblies are outside this preview.

Use JSON to preserve the current design’s editable parameters and operations, or STEP for exchange with other CAD programs. A detailed STL can exceed the mobile mesh import limit even when exported from this app.

## Start from a picture or design

Tap **+ New** to start a separate project. On small screens look for **+**. **Start blank** opens an empty chat. Canceling the picker lets you choose another starting point or return to the current project.

- **Take a photo** or **Choose a photo** to draw over a reference. Shoot straight on, trace the outside, and include a known size such as “80 mm wide, 6 mm thick”. A photo alone cannot establish scale. Undo and Clear affect the marks. After a build, use the project menu and **Trace photo again** to start from the same picture. Earlier models remain in chat.
- **Open a design** accepts a Napkincraft JSON export with editable parameters and colors, or a STEP, STP or STL file with one closed solid. Limit files to 5 MB and STL meshes to 5,000 triangles. STL coordinates are treated as millimeters. Use STEP when available for accurate circular edges.
- STEP and STL imports are centered in X and Y with their bottom at Z = 0. Their original geometry stays fixed. Measure, paint or add cuts and features on the part. For example, open a solid rectangular plate and build “center hole 8 mm” to drill vertically through the center of its original bounds. Select V1 to return to the original. Export the result as STEP or STL. The AI receives the original bounds and added features, so describe any details already in the file.

### Measure a photo

1. Take a straight-on picture. Place a ruler at the same height as the surface you want to measure.
2. Tap **Measure photo** below the picture. Tap two ruler marks, then enter their separation in millimeters.
3. Tap the two ends of the unknown length. To share an endpoint with the reference, select the reference point and tap **Use point**.
4. Points lock when you lift your finger. Tap a point, choose **Unlock point**, drag it, then tap **Lock point**. **Full screen** gives the photo more room. Pinch to zoom, drag to pan, and use **Fit** to recenter. Tap **Exit full screen** or press Android Back once to return to the controls.
5. **Undo** removes the last point. **Again** keeps the reference for another measurement. **Reset** clears the reference too. **Use in chat** adds the estimate to your draft. Add the name of the dimension and check it before sending.

This works offline without depth sensors. The example below uses a known 120 mm span to estimate a 16 mm rail. The reading is 16.3 mm. Point placement, camera angle and differences in height affect accuracy. Verify important sizes with a ruler or calipers.

<img src="../docs/screenshots/12-photo-ruler.png" alt="A reference line and an estimated rail width in Measure photo" width="320"> <img src="../docs/screenshots/14-locked-points.png" alt="The same locked points at a closer zoom in full screen" width="320">

### Inspect a part

Tap the project name and choose **Parts & features** to see the dimensions and any recorded features. Android currently works on one solid at a time. A handle fused to a mug is a feature of that solid. The desktop **Parts** shortcut appears only when separate bodies can be hidden.

<img src="../docs/screenshots/16-features.png" alt="The handle and pocket listed as features on one solid mug" width="280">

### Return to a saved version

The first STL import explains that you edit a copy. Exports from STEP and STL projects get a new name such as `Plate-copy-v2.stl`. Use **Step back** below the model to return to the version you edited, or tap the **V** menu to see all versions. Building from an earlier version keeps the other versions available. Android versions saved before 0.1.7 lack branch information, so Step back follows creation order for those older edits.

Try this with **New example mug**. Build “move handle to right”, tap **Step back**, then build “remove handle”. V2 keeps the right-hand handle and V3 has none. Step back from V3 returns to V1.

<img src="../docs/screenshots/15-stl-copy.png" alt="STL import notice" width="260"> <img src="../docs/screenshots/17-step-back.png" alt="Version menu and Step back on Android" width="260">

## Use your Claude or Gemini app without an API key

1. Tap the plug at the top or the mode selector beside **Design chat**. Choose **Claude** or **Gemini**. Sign in inside the official app if needed.
2. Sketch, mark up or type your request. Choose **Share** for a possible revision or **Ask only** for a discussion.
3. **Review shared text** shows the exact prompt. It includes your request, up to four recent chat entries, the current design and sampled stroke coordinates. On a photo project you can check **Attach this photo with my marks** to also share the previewed image. The box starts unchecked. Some receiving apps may drop the text when opening an image. Use **Copy prompt** to paste it alongside the picture. Choose **Open Claude** or **Open Gemini**, then send the draft in that app. If the app does not accept shared drafts, choose **Copy prompt** and paste it there.
4. Share the reply as text to **Napkincraft**, or copy the full code block and return to **Paste reply**. A conversation link cannot be imported. Check the proposed dimensions before tapping **Build revision**. An ask-only reply can only be added to chat.

Your account stays in the provider’s app. Napkincraft receives no login credentials or subscription token. This is a manual exchange, with no background access to your AI conversations. The pending request survives an app restart. You can cancel it without changing the model.

## Show DeepSeek the photo

Connect **DeepSeek** with model ID `deepseek-flash`. On a photo project, check **Send photo and any marks to DeepSeek** above the message field. No drawing is required. When a model is already open, **Send original photo to DeepSeek** includes the original reference. To draw over the photo again, choose **Trace photo again** from the project menu.

The checkbox resets after each send. A chat thumbnail can be a local copy. Look for **Photo sent to DeepSeek** on a successful image request. The photo may incur extra provider charges. Napkincraft never switches the model automatically. See the [DeepSeek vision guide](https://api-docs.deepseek.com/guides/vision/).

## Local data and direct API access

**Chat** discusses the design. **Build** changes it using local rules. For direct chat without switching apps, tap the plug, choose **API connections**, select a provider, and enter a compatible model ID and your own API key. Choose **Ask only** to preserve the design or **Send** to allow revisions. The selected provider receives the message, recent chat, design parameters and sampled stroke coordinates. Provider charges may apply. A photo is included only for an explicitly selected message to a supported DeepSeek Flash model. Chat history excludes image data and keys. Credentials go to the chosen endpoint for authentication and stay in app memory until disconnected or the app process ends. Backgrounding the app can leave it running.

Imported photos and designs, submitted sketches, messages and revisions are saved in this app’s private WebView storage. Unsent edits may be lost on process exit. Uninstalling or clearing the app removes saved projects. Export important parts first.

## How it differs from the desktop edition

The Android app uses Replicad and Open CASCADE in a local worker. Desktop 0.1.9 and Android share the design vocabulary, modeling instructions, sketchpad, measurements and viewer. On desktop, use **New project → Open a design** to import JSON from Android and **Export → Napkincraft (.json)** to take the edited part back. Whole-part color transfers. Face colors and project history stay on the original device. Use STEP for unsupported operations. It supports single solids. Fillets and edge finishes can differ between kernels. Part and face colors persist in the project and JSON. STEP and STL exports are geometric. Desktop-only features include SolidCraft scripts and native files, multi-part screw clamps, 3MF, external MCP hosting and OAuth. Verify dimensions, fit, loads and materials before making a physical part.

## Build from the repository root

Use a Linux host with Node.js 22.12+, a JDK 21, Android SDK Platform 35 and Build Tools 35.0.0, Python 3, OpenSSL and rsvg-convert. Set ANDROID_HOME to your SDK directory.

```sh
npm ci
npm ci --prefix android
node android/test.mjs
./android/build.sh
npx playwright install chromium
node android/browser.mjs
```

The browser test uses a simulated provider and file picker. Set CHROME to a local Chrome executable if preferred. The standalone APK is in release/. The first build generates a private preview signing identity in ~/.local/share/napkincraft-signing, outside the repository. Keep that directory private and backed up to sign compatible updates. NAPKIN_SIGNING_DIR overrides its location. Use DEBUG=1 only for emulator development.

The single-threaded Open CASCADE WebAssembly asset is separate from the worker. See [NOTICES.txt](NOTICES.txt) for the library source and replacement instructions. The APK includes the library license, Napkincraft’s MIT license and third-party notices.

## Replace the Android CAD library

The release includes a separate CAD source archive. Extract the Replicad source, then use its `packages/replicad-opencascadejs` directory. To rebuild the single-threaded binding with ytt and Docker, run `npm run generateConfig` and `npm run buildSingle` there. The build uses the OpenCascade.js 3.1.0 single-threaded image. Its source tree includes the Dockerfile, build scripts and DEPS.json with the OCCT commit. Use a rebuilt image if changing OCCT itself.

After installing the app dependencies, copy your matching `replicad_single.js` and `replicad_single.wasm` files to `android/node_modules/replicad-opencascadejs/dist/`. Run `./android/build.sh` without reinstalling dependencies. Use your own signing key and a separate test device or emulator to avoid losing existing projects.
