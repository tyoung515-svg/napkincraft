# Napkincraft

**Sketch what you mean. Talk through the details. Get an editable 3D model.**

You know what needs to fit on your workbench. You might have a drawing on a scrap of paper, a few measurements, and no idea which CAD command to use. Napkincraft lets you draw the shape and explain what it should do. Your agent asks about the details, then you can rotate, measure and mark up the model. Desktop uses SolidCraft. Android builds the part on your phone using Replicad and Open CASCADE Technology.

[Download Android APK](https://github.com/tyoung515-svg/napkincraft/releases/download/v0.1.9/Napkincraft-0.1.9-Android-preview.apk) · [Desktop downloads](https://github.com/tyoung515-svg/napkincraft/releases/tag/v0.1.9) · [Watch the 54-second walkthrough](https://canopyseeds.com/knowledge/napkincraft/) · [Screenshots](docs/screenshots) · [Build from source](CONTRIBUTING.md) · [MIT license](LICENSE)

**New in 0.1.9** · [Measure a photo](#sketch-over-a-photo) with locked points and full-screen zoom, [edit a copy of an STL or STEP](#edit-a-copy-of-an-stl-or-step), [revisit an edit](#revisit-an-edit) or [inspect a part](#parts-and-features). New blank projects start with an empty chat. Canceling **New project** keeps your current conversation.

| Draw the idea | Mark up the first model | Check the revision |
| --- | --- | --- |
| [![A rough three-compartment sketch](docs/screenshots/01-sketch.png)](docs/screenshots/01-sketch.png) | [![Two circles mark the new cups](docs/screenshots/03-markup.png)](docs/screenshots/03-markup.png) | [![Checking a 32 mm opening](docs/screenshots/05-measure.png)](docs/screenshots/05-measure.png) |

In the walkthrough, a workbench tray starts as three rough boxes. An agent asks how much space is available. Two circles and a short message turn into cups for small screws. The [video file](docs/Napkincraft-demo.mp4) uses scripted MCP replies so anyone can repeat it offline. The app builds, measures and exports the actual part.

![Teal workbench tray with two cups and its revision history](docs/screenshots/04-revision.png)

Napkincraft helps translate an idea into CAD. **Engineering judgment stays with you.** Check dimensions, clearances, materials, loads and manufacturing limits. A closed solid or a successful slice alone cannot tell you how the part will perform.

## Choose your theme

Use the sun or moon beside **AI connections** on the top bar. **System** follows your device, or select **Dark** or **Light** to keep one theme. The preference stays on this device. The automatic pencil contrasts with the paper. Your selected ink, reference photos and model colors keep their original colors.

![Napkincraft desktop in dark mode](docs/screenshots/10-dark-mode.png)

## Start on Android

Install the [signed Android preview](https://github.com/tyoung515-svg/napkincraft/releases/download/v0.1.9/Napkincraft-0.1.9-Android-preview.apk) on Android 10 or newer with a recent System WebView and WebGL 2. No PC or AI account is required. If you already have the signed preview, install over it to keep your projects. Export important designs before upgrading.

Tap **+ New** to take a photo, open a part or start a sketch. Work offline in Local mode, connect an API profile or exchange messages manually with your Claude or Gemini app. See the [Android guide](android/README.md) for setup, privacy and limitations.

| Android | Desktop |
| --- | --- |
| <img src="docs/screenshots/07-android-mug.png" alt="Yellow mug on Android with an upright handle" width="195"> | <img src="docs/screenshots/09-desktop-mug.png" alt="The editable mug opened on desktop" width="650"> |

## Move a part between phone and desktop

1. On Android, choose **Export → Design · JSON**. Transfer the file to your computer. On desktop, choose **New project → Open a design**. Each import starts a new project.
2. Try **New example mug** in the project menu or open a mug from Android. In Local mode, type “move handle to right” and choose **Build**. Check the opening in Front view.
3. Choose **Export → Napkincraft (.json)** and open that file on Android to continue editing. **Script (.json)** is a separate SolidCraft replay file for desktop.

Portable JSON carries the current single-part design, ordered operations and whole-part color. Photos, face colors, chat and revision history stay in the original project. Check edge finishes and dimensions after switching CAD engines. Use STEP when an operation such as a ruled loft with more than two sections cannot transfer. Desktop assemblies and custom scripts stay in SolidCraft.

## Edit a copy of an STL or STEP

1. Choose **+ New** on Android or **New project** on desktop, then **Open a design**. Pick a single closed solid in STEP, STP or STL format, up to 5 MB. Android accepts up to 5,000 STL triangles. Napkincraft reads STL coordinates as millimeters.
2. The first STL import explains the working copy. The source file stays untouched. **V1** keeps the imported shape. Existing geometry has fixed dimensions, so add features to the copy.
3. Try a solid rectangular plate. In **Local**, type “center hole 8 mm” and choose **Build**. This drills vertically through the midpoint of the original X and Y bounds. For a different location, face the surface, choose **Mark up**, draw a circle and build “8 mm hole”. The mark sets the location and the diameter comes from your message.
4. Use **Measure** to check the result. Export a STEP for CAD or an STL for slicing. Exports from these projects get names like `Plate-copy-v2.stl`. Keep the Napkincraft project for the history.

## Revisit an edit

Open **New example mug** from the project name menu. In **Local**, type “move handle to right” and choose **Build**. Now try these controls.

| Control | What happens |
| --- | --- |
| **Step back** below the model | Return to the version this edit started from. Later versions remain available. |
| **V** menu above the model | See a short description of each version and reopen one. You can also tap a version badge in chat. |
| **Undo** in the drawing toolbar | Remove a stroke from the current sketch. It leaves the 3D model alone. |

If you return from V2 to V1 and build “remove handle”, you get V3. Step back from V3 returns to V1. You can still choose V2 to see the right-hand handle. Versions saved on Android before 0.1.7 use creation order for Step back.

## Parts and features

Tap the **project name → Parts & features** for the dimensions and recorded features of a single solid. On the mug, the handle is fused to the body. The list shows which side it is on. An imported mesh has no original CAD feature history.

| Edit a copy | Inspect the mug | Reopen a version |
| --- | --- | --- |
| <img src="docs/screenshots/15-stl-copy.png" alt="First Android STL import explains the working copy" width="225"> | <img src="docs/screenshots/16-features.png" alt="The mug has a 76 mm pocket and a right-hand handle" width="225"> | <img src="docs/screenshots/17-step-back.png" alt="V2 came from V1 and Step back is below the model" width="225"> |

On desktop, try **New glue-up jig → Add screw clamps**. Choose **Parts** below the model and tap **XPad** to hide one pressure pad. You can now measure, mark up or color the exposed surface. Tap the name again or choose **Show all parts**. A revision change or **Measure both gaps** also restores all parts.

The shortcut appears only on multi-body models. At least one part stays visible. Exports include every part, including hidden ones. Android currently works with one solid at a time.

![A clamp with one pad hidden in the Parts menu](docs/screenshots/13-parts.png)

## Sketch over a photo

Choose **+ New → Take a photo** or **Choose a photo** on Android. On desktop, choose **New project → Draw on a photo** for an image up to 32 MB. Hold the camera square to the surface and place a ruler at the same height as the edge you want to measure.

1. Tap **Measure photo** below the picture. Tap two reference marks and enter their actual separation in millimeters. For example, the blue line in the jig drawing spans 120 mm.
2. Tap the two ends of the unknown length. The orange line gives a **16.3 mm estimate** in this example. Tap **Use point** to reuse a selected reference endpoint.
3. Each point locks when you release it. Tap an endpoint, choose **Unlock point**, drag it and tap **Lock point**. Use **Full screen**, pinch or scroll to zoom, and drag the image to pan. **Fit** recenters it. Exit full screen to get back to the input and chat controls.
4. **Again** keeps the scale for another reading. **Use in chat** inserts the estimate in your draft. Explain which dimension it describes before sending. Trace the part and include the thickness. **Trace photo again** in the project menu returns to the original picture.

<img src="docs/screenshots/12-photo-ruler.png" alt="Calibrating a jig drawing with a known 120 mm span" width="285"> <img src="docs/screenshots/14-locked-points.png" alt="Zoomed view of the rail with the same 16.3 mm estimate" width="285">

The drawing specifies a 16 mm rail. Even a small difference in where you tap changes the estimate. Perspective, different heights and lens distortion can add more error. Confirm critical sizes with a ruler or calipers. Use **Measure** on the 3D model to check what was built.

Pictures stay local by default. With External MCP or a compatible API connection, check the photo box above the message for the turn you want to share. Choose a model that accepts images. When tracing, the agent gets the photo with any marks. When working on a 3D model, the box shares the original reference. The box resets after sending. A failed build proposal may trigger one repair request with the same attachment. Text, measurements and stroke coordinates still go to the selected agent without the photo. MCP clients can revisit sketches shared with MCP by ID.

![A circle marks a change on a reference picture](docs/screenshots/08-photo.png)

## Install the desktop preview

Pick the file for your system from the [0.1.9 release](https://github.com/tyoung515-svg/napkincraft/releases/tag/v0.1.9). Desktop packages include Node.js 24.24.0, SolidCraft CLI 0.66.0 and the built app. You need a WebGL 2 browser. No provider account is required for the local tools.

| System | Package | Start |
| --- | --- | --- |
| Windows x64 or ARM64 | Windows Setup EXE for your processor | Install for your user and open **Napkincraft** from Start. |
| macOS Apple silicon or Intel | Matching macOS ZIP | Unzip, move **Napkincraft.app** to Applications and open it. |
| Arch Linux or CachyOS x64 | `napkincraft-0.1.9-1-x86_64.pkg.tar.zst` | Install with `sudo pacman -U ./napkincraft-0.1.9-1-x86_64.pkg.tar.zst` and open the application menu. |
| Linux x64 with glibc | Linux tar.gz | Extract the folder and run `./napkincraft/napkincraft` in a terminal. |

These are unsigned preview packages. Windows or macOS may warn or block launch. The Mac app has not been notarized. Verify downloads against the accompanying SHA256SUMS file. The source and npm routes below are alternatives for users who build locally.

The app runs on your computer and opens [the pad](http://127.0.0.1:4318). Desktop shortcuts stop the background server after five minutes without requests. A terminal launch stays active until you press Ctrl+C. Close other Napkincraft servers before changing installations.

### Smaller npm package

If you already have Node.js 22.12+ and [SolidCraft CLI](https://solidcraft.io/download/) on PATH, install the supplied tarball. The npm package bundles its JavaScript runtime dependencies and compiled UI. It does not fetch models or include a shared account.

```sh
npm install --global ./napkincraft-0.1.9.tgz
napkincraft --doctor
napkincraft
```

Set `NAPKIN_SOLIDCRAFT` to an absolute executable path to select a different CLI. Run `napkincraft --help` for data directory, port and browser options. For a checkout, run `npm ci` and `npm start` with the same prerequisites. Linux desktops with systemd can also run `./napkincraft` from the checkout.

## Try it in a minute

1. Start in **Local** mode with the example tray. Choose **Top** in the view menu, then **Mark up**.
2. Circle a point inside the wide compartment and type “cut a 12 mm hole”. Choose **Build**.
3. Choose **Measure**, then **Edge**, and click the round rim. Check the diameter. Choose **V1** to go back.
4. For a conversation like the video, open **AI connections** or [connect an MCP agent](#use-your-agent). Start a new project and describe the object in your own words.

## Work through an idea

Choose a connected model, then describe what you want the object to do. Use **Send** for conversation and edits. If the agent asks “How thick is your wood?”, a short reply like “18 mm” is enough. A suggested answer goes into the text box for editing before you send it. **Ask only** protects the current model. Use **Mark up** to point to a part and keep talking. Click a version badge to return to an earlier model.

The [agent guide](docs/agent-guide.md) is supplied to connected chat models and to MCP clients over HTTP and stdio. It explains how to clarify intent, reuse earlier marks, and revise individual parts. Connected chat models receive up to 14 earlier messages plus the current modeling steps. If the proposed geometry fails validation, the app can ask the same model once for a correction. This can use another paid request. A failed correction keeps the last good version. Measurements come from SolidCraft. Check clearances and mechanical fit separately.

## Color a model

![Preview of a teal clamp with orange pressure pads](docs/colors.png)

Choose **Color** and click a part or pick it by name. Choose **Face** and click a surface to paint only that face. Select a swatch or use the custom color picker. Preview as many changes as you like, then **Apply** to save a revision. **Reset** removes the override for the chosen part or face. Esc discards the preview. Changing the model or switching tools also closes an unapplied preview.

Try “make both pressure pads orange and the base teal” with a connected assistant. The MCP colors field accepts patches such as `[{"body":"XPad","color":"#f47e32"}]`. Use null to clear a color. Colors follow matching part and face names. If a later operation deletes or renames a part or face, check the color again.

SolidCraft files and replay scripts keep appearances. Use 3MF for color-aware export and check how your slicer maps colors to filament. STL has no colors. The supplied example print kits stay unchanged. Sketch ink is independent of the part appearance.

## Measure a model

Choose **Measure** beside **3D model**. Auto snaps to a corner, edge or face. Choose **Face**, **Edge** or **Point** for more control. A point away from a corner is picked on the display mesh and is approximate. Select one item to see its area, length, diameter or coordinates. Drag to rotate and pick a second item to see the shortest 3D distance in millimetres. You can mix types. Touching selections have a zero gap. Clear starts over and Esc exits.

**Use in chat** inserts the reading into your draft so you can ask for a specific change. On the screw clamp, **Measure both gaps** reads the two pairs of contact faces directly from SolidCraft. It measures the actual revision independently of the requested board thickness. Measuring creates no new versions and requires no AI connection.

## Bring your own AI

A new installation starts with offline tools. No shared provider account, API key or private endpoint is included. Each user runs the server on their own computer.

Open **AI connections** to add a profile, test it, and select **Use**. Give the profile a recognizable name. The provider receives recent conversation text, modeling commands, measurements and stroke coordinates when you send a message. Test sends a small prompt and can incur usage charges. Use **Ask only** for discussion. **Send** can answer, ask a clarification or apply an edit. Each successful edit becomes a separate revision.

- **Sign in with ChatGPT** uses [OpenAI’s local app flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in). Choose Continue with ChatGPT, approve access to your plan in the browser, return to the pad and select a model offered by your account. The [Responses API](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) receives the selected project context. Eligible usage counts against your plan. [Manage usage](https://chatgpt.com/settings/usage) or reconnect from the saved profile. Removing an unlocked ChatGPT connection revokes its renewable session. For a locked profile, unlock it first to revoke access, or disconnect in ChatGPT settings.
- **Sign in with OpenRouter** uses [OpenRouter PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth). Enter the model ID, approve a key in the browser and consider setting a credit limit. This uses your OpenRouter credits. Revoke the key at OpenRouter if you stop using it. Both browser flows require a browser on the same computer as Napkincraft. If a popup is blocked, follow the displayed sign-in link.
- **Provider API keys** include OpenAI, OpenRouter, DeepSeek, Z.ai GLM, Alibaba Cloud Qwen, Moonshot AI Kimi and MiniMax. Use the exact model ID available to your account. For Qwen, paste the [regional workspace base URL](https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope) ending in /compatible-mode/v1. Choose the generic API option for a different region or custom endpoint. Provider presets never change the selected model automatically.
- **API key** accepts an OpenAI-compatible chat completions API. Supply the model ID and the provider's HTTPS base URL, including its API version if applicable. Napkincraft appends `/chat/completions` and sends the key as a bearer token to the exact configured service. Use a model capable of following JSON instructions.
- **Local model** uses the same protocol. A key is optional on loopback. Set the base URL to the server you run, such as `http://127.0.0.1:11434/v1`.
- **Hugging Face** uses [device sign-in](https://huggingface.co/docs/hub/oauth) and [Inference Providers](https://huggingface.co/docs/inference-providers/en/tasks/chat-completion). A maintainer can register a public OAuth app with device flow and inference-api access, then set `NAPKIN_HF_CLIENT_ID` to its public client ID. Otherwise the dialog asks for that ID. Enter a model ID supported by your account, open the verification page and approve the device code. Expired access requires reconnecting. Remove a profile locally and revoke it separately in the provider account.
- **External MCP** lets an agent outside the app drive the workspace. See below. MCP supports marked-up PNGs and optional reference photos.
- **Bob** is an optional site-specific adapter. It only appears when a Bob MCP URL is configured via `NAPKIN_BOB_MCP` or the local data directory's bob-url file. It checks the configured Assistant backend before each call. Never distribute that file.

Credentials are session-only by default. To retain a profile, check **Remember with a passphrase**. Napkincraft encrypts the saved profile with AES-256-GCM and a key derived by scrypt. Its label remains visible. After a restart, unlock with your passphrase. No passphrase recovery is available. Use Lock to drop a saved profile from active use. **Remove** deletes it from this installation. Session-only links expire locally when the server exits. Manage provider-side grants separately. Keep the app on loopback. Local processes can interact with this single-user service and use unlocked connections. Do not expose it as a shared web host.

## Make a clamping square

Select the project name and **New glue-up jig**. This creates a separate editable 120 × 120 × 24 mm square. Two 16 mm rails register against the boards and the clipped corner leaves glue clearance. In Local mode try “100 mm legs” or “20 mm thick” with Build. Use Export for your current geometry. The [print kit](public/examples/Napkincraft-Corner-Jig.zip) and [clamp placement drawing](public/examples/Glue-up.png) always describe the original 120 mm example.

Choose **Add screw clamps** on the original square or discuss the change with your agent. The [screw clamp kit](public/examples/Napkincraft-Screw-Clamp.zip) has a 182 × 182 × 32 mm base and two pads. Print Base.stl once and Pad.stl twice. Use two fully threaded M8 × 50 mm bolts and two standard hex nuts. The default preview shows 18 mm stock. Adjust the preview for 12–25 mm stock through chat or enter “20 mm” and choose Build in Local mode. Use the print kit for separate bed-oriented parts. The general export shows the current assembled layout. This is an untested physical prototype.

## Offline controls

**Chat** or **Enter** discusses measurements without editing. **Build** or **Ctrl/⌘ + Enter** makes a revision. Use the menu beside **Design chat** to choose a driver. New projects inherit it.

1. Try the example in **Local** mode. Click **Mark up**, draw a circle inside the big compartment, type “cut a 12 mm hole” and click **Build**. Drag to rotate the new part. The version menu can restore the original.
2. Choose **New project**. Draw a closed outline, then add inner circles. Ask for “120 x 65 x 8 mm” or “10 mm thick”. Without specified sizes the offline tools usually assume a width of 100 mm and a height of 10 mm. Give an explicit width when scale matters. For a grid, draw rough circles on a single tray floor and use **Build** with “4 evenly spaced 25 mm holes”. The marks choose rows and columns. The diameter in your message takes precedence, with equal gaps on each axis.
3. Use **Export** for native editable SolidCraft (.sc), STEP, STL, 3MF or a replayable SolidCraft JSON command script. Export uses the active version. Check dimensions and fit before fabrication.

Local mode uses shape recognition and simple phrase matching. It supports flat profiles, boxes, discs, rounded trays with up to four compartments, through-cuts and raised shapes. Choose **Top** for flat profiles. To drill across a part, draw a circle on the side and type “8 mm hole”. Use a connected agent for blind side cuts, ambiguous sketches and conversational edits.

## Use your agent

Keep the pad running. Set your client's Streamable HTTP MCP URL to `http://127.0.0.1:4318/mcp`. For example, a client using a JSON MCP configuration can use

```json
{
  "mcpServers": {
    "napkincraft": { "url": "http://127.0.0.1:4318/mcp" }
  }
}
```

For an npm installation, set the stdio command to `napkincraft-mcp`. From source, use `node` as the command and `/absolute/path/to/napkincraft/stdio.js` as its only argument. Adjust the absolute path on other machines. The bridge forwards to the same running pad. Use the same PORT environment variable for both processes if changing ports.

Choose **Local → Connect MCP agent → Use MCP** in Design chat, then choose **Send** to chat or make edits, or **Ask only** for discussion without changes. Give the agent this prompt.

> Work with me in the pad until I stop. Read the active request with read_napkin. Use the agent guide, ask one practical question at a time and use my replies to revise the current model. Send the result with reply_to_napkin and check it with view_model. Read again with wait_seconds for my next answer or markup. Stop if I cancel or end the session.

The client initiates each tool call. Switching modes queues work for it. In external MCP mode the connected agent initiates all inference. A remote client needs a local MCP bridge that can reach this machine. Keep the service on loopback. It is a single-user tool with no authentication. Any local process with access to this port can read the workspace. A connected agent may forward drawings and notes to its own provider.

## MCP contract

- **read_napkin** returns the current revision, recent messages, request_id, intent, token, design when present, commands, measurements and an annotated PNG when available. Photo sharing is per request. Wait up to 45 seconds with wait_seconds. A null request_id means no reply is due. Set include_image to false for text-only clients. Supply a sketch_id from history to see that drawing again after a clarification.
- **reply_to_napkin** needs the latest token, request_id and message. For chat requests the server accepts a message alone and rejects geometry. For auto or build requests, use a message alone to answer or ask a question. Supply up to three optional short choices for a question. For edits, pass a complete design, a full commands array, or changes and/or append. On the original example square, clamp with a numeric board field creates the screw clamp. The server checks the token and request ID before applying changes. A failed build keeps the previous model and pending request. Set show_view to iso, top, bottom, front, back, left or right.
- **view_model** takes the same view names in view and returns a PNG rendered by SolidCraft.

Each stroke has tool, color, image pixels (top left origin) and points. Blank sketches have arbitrary scale and Y up. On a model, hit gives the center ray's first surface intersection in XYZ mm when available. Points project to an XY plane at this height. On side faces use normal and surfacePoints, the marked positions projected onto the tangent plane at hit. Only the visible image and ink are captured, never the surrounding desktop.

A sample design for a small plate with a center hole follows. Width is X, depth is Y, height is Z. The origin is at the bottom center. Disc width is the diameter. A cut goes all the way through. Profiles take an outline of 3 to 64 normalized XY pairs in the range −0.5 to 0.5. A tray also needs wall and layout (open, pair, three or four).

```json
{
  "shape": "box", "width": 80, "depth": 50, "height": 6, "radius": 5,
  "features": [
    {"shape": "disc", "op": "cut", "x": 0, "y": 0, "width": 8, "depth": 8, "height": 6}
  ]
}
```

For a closed-bottom raised cup set a circular feature's op to cup, width and depth to the inside diameter, height to the height above the tray floor and wall to the radial thickness. A pocket is a round recess whose height is the depth below the floor. Replace the old cut when converting a hole.

For a small change, send only the affected parameters. For example, if step 3 created a box and you want to change just its width, include `"changes":[{"step":3,"params":{"width":35}}]`. Steps start at 1. Use `append` to add new commands after patches. Read the current steps before editing. The new revision stores the complete result.

For custom models, commands is an array of objects containing command and params. See the allowlist in cad.js. Use `solidcraft-cli skill solidcraft-modeling reference.md` for the installed syntax. Only geometry commands are accepted, with a 150-command and 100 KB limit. A build must produce closed solids within 30 seconds. Custom scripts remain editable through connected chat models, MCP and the exported .sc file.

## Storage and tests

Installed copies keep the project list, notes, submitted PNGs, CAD outputs and any encrypted profiles outside the program folder.

| Installation | Default data location |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Napkincraft` |
| macOS | `~/Library/Application Support/Napkincraft` |
| Linux | `$XDG_DATA_HOME/napkincraft` or `~/.local/share/napkincraft` |
| Source checkout | `.data/` in the checkout |

Override the location with `NAPKIN_DATA`. To keep existing projects when switching from a checkout, stop the old server, back up the private folder, and point the new app at it. Open the same workspace with only one server. Uninstalling leaves your project data in place.
Unsent drafts live only in the open tab. Use one active editing tab. The server accepts the exact loopback host and rejects other web origins. No global agent configuration is changed.

Run `npm test` for geometry and state tests. Use `npx playwright install chromium` or set CHROME to an existing Chromium executable, then run `npm run ui` for a separate temporary workspace, HTTP and stdio clients, browser drawing, revision checks and all exports.

## Credits and licenses

Thank you to the [SolidCraft](https://github.com/tangency-labs/solidcraft), [Replicad](https://github.com/sgenoud/replicad), [OpenCascade.js](https://github.com/taucad/opencascade.js) and [Open CASCADE Technology](https://github.com/Open-Cascade-SAS/OCCT) teams. The shared interface uses Three.js, Lucide, Feather and fonts from the DM Sans, Manrope and Caveat projects via Fontsource.

Open **Credits and licenses** in either app’s project menu. See [credits](CREDITS.txt), [Android notices](android/NOTICES.txt) and the matching Android CAD source archive on the [release page](https://github.com/tyoung515-svg/napkincraft/releases/tag/v0.1.9).

Napkincraft is available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt) and the license files in the bundled runtime and CAD folders. Napkincraft is an independent project that uses SolidCraft CLI.
