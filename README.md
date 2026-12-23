<div align="center">

# Simulacrum

**Every phone on your desk, without the desk.**

Test your app on hundreds of phones at once, in the browser, with real Android emulators,
real device frames and an MCP server so your AI agent can do the tapping.

![Rust](https://img.shields.io/badge/Rust-no_crates-b7410e?logo=rust&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-page-3178c6?logo=typescript&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-12_tools-6b4fbb)
![Platform](https://img.shields.io/badge/platform-Linux-333?logo=linux&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-2ea44f)

<img src="docs/screenshot.png" alt="Simulacrum showing one app on an iPhone 18 Pro, iPhone Air, an unfolded iPhone Duo and an iPad mini, with a performance panel" width="100%">

</div>

## Why

Testing a mobile app on one phone tells you about one phone. Simulacrum puts the same screen on as many devices as
your PC can hold, side by side, and is honest about which parts are real.

| | |
|---|---|
| **Zero setup per project** | Start your dev server as usual. Simulacrum finds every dev server running on the PC by itself. |
| **Real Android** | Each Android device is a real emulator with that phone's screen, memory, core count and (roughly) its speed. |
| **230+ devices** | iPhones, iPad, every Samsung S, Z, A, Note and Tab, Pixels and more, each in its own frame and colours. |
| **Foldables fold** | Unfold a Z Fold and the real Android screen changes size, so your layout reacts as it would in the hand. |
| **Test conditions** | Slow network, large text, dark mode, a location, CPU and memory pressure, one switch each. |
| **Built for agents** | An MCP server lets an AI agent boot phones, open your app, tap, type, read errors and take screenshots. |
| **Small** | One Rust file with no crates, a TypeScript page with no framework. |

<div align="center">
<img src="docs/bezels.png" alt="Six device frames: iPhone 18 Pro, Galaxy Z Fold8 unfolded, Pixel 11 Pro XL, Galaxy Z Fold2, iPhone Air and Galaxy S26 Ultra" width="100%">
</div>

## Quick start

You need Linux, [Rust](https://rustup.rs), Node 24 or newer, and the Android SDK (emulator, platform-tools and the
Android 36 `google_apis` x86_64 system image) with hardware virtualisation (KVM) on.

```sh
git clone https://github.com/msa1105/simulacrum && cd simulacrum
npm install            # once: the TypeScript compiler
./setup-android.sh     # once: one template emulator, and Expo Go
cargo run --release    # then open http://localhost:4000
```

Now start your app's dev server the way you always do (`npx expo start`, `npm run dev`, ...). It appears under
**Dev server**, named after its folder and port. Tick devices on the left and they load your app.

- **Which servers are listed?** Every port one of your programs listens on that answers HTTP, unless the program
  runs from your home folder.
- **Expo** servers open in Expo Go on the Android phones; any other server opens in the phone's browser.
- Emulators keep running when Simulacrum stops; shut them down from their cards.
- Checks: `cargo test`, `npm test`, `npm run check`.

## For agents (MCP)

`mcp.mjs` is an MCP server that drives the Android emulators through the running Simulacrum. It needs only Node.

```sh
claude mcp add simulacrum -- node /path/to/simulacrum/mcp.mjs
```

Claude Code started inside this folder finds it by itself, through `.mcp.json`.

| Tool | What it does |
|---|---|
| `status` | The dev servers found, the phones that are booted, and the memory free for more |
| `list_devices` | The device catalogue, with an optional search |
| `boot`, `shut_down` | Start a phone with its real memory, cores and speed, and stop it |
| `open_app` | Open a dev server's app on a phone, at a screen if you name one |
| `screenshot` | The phone's screen as a picture |
| `tap`, `swipe`, `type_text`, `press_key` | Use the phone |
| `app_errors` | The JavaScript errors the app logged |
| `set_conditions` | Dark mode, text size, network speed and location |

Agents reach the Android emulators only. Web previews (iPhone, iPad) live in the browser page.
`SIMULACRUM_URL` points the MCP server at a Simulacrum on another port.

## What is real and what is not

Each device says this about itself: ✓ real, ≈ approximate, ✕ not simulated. Hover a mark for the reason.

- **Android phones are real emulators** running your app in Expo Go. Each is created the first time you boot it
  (about 5 GB of disk each) with the phone's screen size, memory and core count, at most this PC's 6 cores.
  All of them run standard Android 16, not the version or maker's skin the phone shipped with.
- **Speed is approximate.** Each of the phone's cores is held to a share of a PC core, from the ratio of rough
  Geekbench 6 scores in `web/devices.ts`. An emulator with no limit already runs like a mid-range phone (about 40
  frames a second scrolling a real app, measured on an S24 Ultra), so only chips slower than that are held back, and
  faster phones are badged "slower than the real phone". Nothing is held below 20%: under that Android itself stops
  responding, so the slowest phones (Galaxy A12) run faster here than in the hand.
  `SIMULACRUM_PC_SCORE=single,multi` sets this PC's score (default 2650,10000).
- **A phone that does not fit in memory is not booted.** It needs its memory plus 1 GB, and 2 GB stays free for the PC.
  With real specs only one or two flagships fit at once; turn **Real RAM and CPU** off for 2 GB phones.
- **Everything else is a web preview**: the web version of your app at that device's size and safe areas. It is not
  iOS. The app's thread is slowed to about the chip's speed; a browser cannot limit a page's memory. Each preview has
  its own storage, so you sign in on each.
- The PC's graphics chip draws the emulators. `SIMULACRUM_GPU=auto` lets the emulator choose (it picks slow software
  drawing on this PC).

## Test conditions (right-hand panel)

- **Load**: busy loops on the phone's cores and a share of its free memory filled, inside Android. Previews are
  slowed further.
- **Network** and **Text size** apply to emulators only. **Location** and **Dark mode** apply to everything.
- **Performance** shows the last minute of processor and memory use per device. Emulator figures come from inside
  Android and leave out the encoder of Simulacrum's own screen stream.

## Using it

- The mouse is a finger everywhere: click to tap, drag to scroll or swipe.
- **Go on all** opens one screen (for example `/store/1`) on every device.
- **Sync touches** repeats taps, typing and scrolling from one preview on the others. Emulators are not included.
- **Focus** enlarges one device. **Unfold / Fold** works on every folding phone.
- A red count on a device lists the errors its app reported.
- There is an old friend hiding behind the search box: try its model number.

## Adding a phone

Put a PNG with a see-through screen in `bezels/` and add a line to `web/devices.ts`; the screen is found automatically.
Every picture is named `<device> - <colour> - <Folded|Unfolded|Cover> - <width>x<height>.png` (colour and state
are optional; the size is the picture's own, so a small one is easy to spot). A picture whose name starts with a
catalogue device's name is found by itself, and several colours give that device a colour menu.
Sources: Apple's design resources, Samsung's [Galaxy Emulator Skins](https://developer.samsung.com/galaxy-emulator-skin)
(every S, Z, A, Tab and Note model, cut out of Samsung's backdrop), [Hoverify](https://tryhoverify.com/tools/device-frames/)
and hand-made ones. `./setup-bezels.sh <folder>` copies more in, including Apple's `.dmg` packs.

## License

The code is [MIT](LICENSE) licensed: use it, change it, share it.

The device pictures in `bezels/` are not covered by that licence. They come from Apple's design resources, Samsung's
Galaxy Emulator Skins and Hoverify, and stay under their owners' terms, which allow showing your own app inside them.
Check those terms before you publish the pictures anywhere else.
