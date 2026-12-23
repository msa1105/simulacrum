<p align="center">
  <img src="docs/logo.svg" width="120" alt="Simulacrum logo"/>
</p>

<h1 align="center">Simulacrum: Every Phone on Your Desk, Without the Desk</h1>

<p align="center">
  <b>One command to test your app on hundreds of phones at once, by hand or by agent</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Server-Rust-b7410e?style=flat&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/Page-TypeScript-3178c6?style=flat&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Android-real%20emulators-3ddc84?style=flat&logo=android&logoColor=white" alt="Real Android emulators">
  <img src="https://img.shields.io/badge/MCP-12%20tools-6b4fbb?style=flat" alt="MCP, 12 tools">
  <img src="https://img.shields.io/badge/iOS-real%20simulators%20on%20macOS-000?style=flat&logo=apple&logoColor=white" alt="Real iOS simulators on macOS">
  <img src="https://img.shields.io/badge/Runs%20on-Linux%20%C2%B7%20macOS%20%C2%B7%20Windows-333?style=flat" alt="Linux, macOS and Windows">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=flat" alt="MIT licence"></a>
</p>

<p align="center">
  <a href="#-key-features">Features</a> &nbsp;&middot;&nbsp;
  <a href="#-demo">Demo</a> &nbsp;&middot;&nbsp;
  <a href="#-quick-start">Quick Start</a> &nbsp;&middot;&nbsp;
  <a href="#-linux-macos-and-windows">Platforms</a> &nbsp;&middot;&nbsp;
  <a href="#-mcp-for-agents">MCP</a> &nbsp;&middot;&nbsp;
  <a href="#-what-is-real-and-what-is-not">Honesty</a> &nbsp;&middot;&nbsp;
  <a href="#-adding-a-phone">Add a phone</a> &nbsp;&middot;&nbsp;
  <a href="#-license">License</a>
</p>

<p align="center">
  <img src="docs/demo.gif" width="900" alt="Demo: one app on an iPhone 18 Pro, an iPhone Duo and a Galaxy Z Fold7 emulator. The Duo and the Fold unfold, the Fold scrolls, dark mode switches on and the performance panel opens."/>
</p>

## 💡 What Is Simulacrum?

Testing a mobile app on one phone tells you about one phone. Simulacrum is a local page that puts the same screen
of your app on as many devices as your PC can hold, side by side. Android devices are **real emulators** with each
phone's screen, memory and core count. On a Mac, iPhones and iPads are **Apple's own iOS simulators**. Everything
else is a framed web preview. It tells you which is which.

It runs on Linux, macOS and Windows.

Nothing is configured per project. Start your dev server as usual and Simulacrum finds it.

I built this because I was tired of doing multi-device testing on several different platforms just to ensure that my 
applications were working as intended.

I hope this helps anyone else encountering the same problems!

## ✨ Key Features

<table>
<tr>
<td width="50%" valign="top">

### 📱 230+ devices, accurate frames
iPhones, iPad, every Samsung S, Z, A, Note and Tab, Pixels and more, each in its own frame with a colour menu.

</td>
<td width="50%" valign="top">

### 🤖 Real Android
Each Android device boots as an emulator with that phone's screen, memory, cores and, roughly, its speed.

</td>
</tr>
<tr>
<td valign="top">

### 🪭 Foldables fold
Unfold a Galaxy Z Fold and the real Android screen changes size, so your layout reacts as it would in the hand.

</td>
<td valign="top">

### 🔌 Zero setup per project
Every dev server running on the PC is listed by itself: Expo opens in Expo Go, anything else in the phone's browser.

</td>
</tr>
<tr>
<td valign="top">

### 🌦 Test conditions
Slow network, large text, dark mode, a location, processor and memory pressure. One switch each.

</td>
<td valign="top">

### 🧠 Built for agents
An MCP server lets an AI agent boot phones, open your app, tap, type, read errors and take screenshots.

</td>
</tr>
<tr>
<td valign="top">

### 📈 Performance panel
The last minute of processor and memory use per device, measured inside Android.

</td>
<td valign="top">

### 🍎 Real iOS on a Mac
With Xcode installed, iPhones and iPads boot as Apple's own simulators, framed next to the Android phones.

</td>
</tr>
</table>

## 🎬 Demo

<p align="center">
  <img src="docs/screenshot.png" width="100%" alt="Simulacrum showing one app on an iPhone 18 Pro, iPhone Air, an unfolded iPhone Duo and an iPad mini, with the performance panel"/>
</p>

<p align="center">
  <img src="docs/bezels.png" width="100%" alt="Six device frames: iPhone 18 Pro, Galaxy Z Fold8 unfolded, Pixel 11 Pro XL, Galaxy Z Fold2, iPhone Air and Galaxy S26 Ultra"/>
</p>

The clip at the top is also in the repo as a video: [`docs/demo.mp4`](docs/demo.mp4). The app in it is a made-up
coffee shop page. The Galaxy Z Fold7 is a real emulator; the iPhones are web previews.

## 🚀 Quick Start

You need [Rust](https://rustup.rs), Node 24 or newer, and [Android Studio](https://developer.android.com/studio)
(for the Android SDK and emulator). Then:

**Linux and macOS**

```sh
git clone https://github.com/msa1105/simulacrum && cd simulacrum
npm install            # once: the TypeScript compiler
./setup-android.sh     # once: one template emulator, and Expo Go
cargo run --release    # then open http://localhost:4000
```

**Windows** (PowerShell, no WSL needed)

```powershell
git clone https://github.com/msa1105/simulacrum; cd simulacrum
npm install            # once: the TypeScript compiler
.\setup-android.ps1    # once: one template emulator, and Expo Go
cargo run --release    # then open http://localhost:4000
```

Open the page in Chrome, Edge, Brave or Firefox. Safari may not load the web previews.

Now start your app's dev server the way you always do (`npx expo start`, `npm run dev`, ...). It appears under
**Dev server**, named after its folder and port. Tick devices on the left and they load your app.

<details>
<summary><b>Which servers are listed, and other details</b></summary>

- Every port one of your programs listens on that answers HTTP is listed, unless the program runs from your home
  folder.
- **Expo** servers open in Expo Go on the Android phones; any other server opens in the phone's browser.
- Emulators keep running when Simulacrum stops; shut them down from their cards.
- `SIMULACRUM_PC_SCORE=single,multi` sets this PC's Geekbench 6 score, which phone speeds are scaled against.
- `ANDROID_HOME` points at the Android SDK if it is not where Android Studio puts it.
- Checks: `cargo test`, `npm test`, `npm run check`.

</details>

## 🖥 Linux, macOS and Windows

| | Linux | macOS | Windows |
|---|---|---|---|
| Web previews of every device | ✓ | ✓ | ✓ |
| Android emulators with each phone's memory and cores | ✓ | ✓ | ✓ |
| Android emulators held to each phone's **speed** | ✓ from outside | ✓ from inside Android | ✓ from inside Android |
| Real iOS simulators (iPhone, iPad) | ✕ | ✓ with Xcode | ✕ |
| Finds your dev servers by itself | ✓ | ✓ | ✓ |
| MCP server for agents | ✓ | ✓ | ✓ |
| Setup script | `setup-android.sh` | `setup-android.sh` | `setup-android.ps1` |
| Tested by the author | ✓ | not yet | not yet |

<details>
<summary><b>Linux</b></summary>

- Turn on hardware virtualisation (KVM); the Android emulator needs it.
- Holding a phone to its chip's speed uses control groups through `systemd-run`, so it needs systemd. Without
  systemd, start Simulacrum with `SIMULACRUM_SPEED=android` to slow phones from inside Android, as macOS and Windows do.

</details>

<details>
<summary><b>macOS, and real iOS simulators</b></summary>

- Apple Silicon Macs run the arm64 Android image and Intel Macs the x86_64 one; the setup script picks.
- **Real iOS:** install [Xcode](https://developer.apple.com/xcode/) with an iOS simulator runtime. Every iPhone and
  iPad in the device list whose name matches one of your simulators (`xcrun simctl list devices available`) then
  boots as that simulator, not as a web preview. Devices Xcode does not have stay web previews.
- **Expo apps** open in Expo Go inside the simulator. Run `npx expo start --ios` once to install it there. Any
  other dev server opens in the simulator's Safari.
- **Touch:** Apple's tools can show a simulator's screen but cannot touch it. Clicks and drags in the page are
  sent through [idb](https://fbidb.io): `brew install facebook/fb/idb-companion`, then `pipx install fb-idb`.
  Without idb the page shows the screen and you use the Simulator app's own window to touch it.
- **Not simulated:** a simulator runs at the Mac's speed with the Mac's memory, on every tool, Xcode included. Dark
  mode and location work; network speed, text size and load do not.
- macOS has no way to hold an emulator's cores back from outside, so phones are slowed from inside Android. See
  [What Is Real and What Is Not](#-what-is-real-and-what-is-not).

</details>

<details>
<summary><b>Windows</b></summary>

- Runs natively; WSL is not needed. Turn on the Windows Hypervisor Platform (or install the Android Emulator
  hypervisor driver) so emulators are fast; Android Studio offers this during setup.
- If PowerShell refuses to run the setup script, allow it for this window first:
  `Set-ExecutionPolicy -Scope Process RemoteSigned`.
- Windows cannot hold each of an emulator's cores back from outside, so phones are slowed from inside Android. See
  [What Is Real and What Is Not](#-what-is-real-and-what-is-not).
- There is no iOS simulator for Windows. iPhones and iPads are web previews.

</details>

## 🔌 MCP for Agents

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

Agents reach the Android emulators only. Web previews and iOS simulators live in the browser page.
`SIMULACRUM_URL` points the MCP server at a Simulacrum on another port.

## 🧪 What Is Real and What Is Not

Each device says this about itself: ✓ real, ≈ approximate, ✕ not simulated. Hover a mark for the reason.

- **Android phones are real emulators** running your app in Expo Go. Each is created the first time you boot it
  (about 5 GB of disk each) with the phone's screen size, memory and core count, at most this PC's physical cores.
  All of them run standard Android 16, not the version or maker's skin the phone shipped with.
- **Speed is approximate.** Each of the phone's cores is held to a share of a PC core, from the ratio of rough
  Geekbench 6 scores in `web/devices.ts`. An emulator with no limit already runs like a mid-range phone (about 40
  frames a second scrolling a real app, measured on an S24 Ultra), so only chips slower than that are held back, and
  faster phones are badged "slower than the real phone". Nothing is held below 20%: under that Android itself stops
  responding, so the slowest phones (Galaxy A12) run faster here than in the hand.
  `SIMULACRUM_PC_SCORE=single,multi` sets this PC's score (default 2650,10000).
- **How a core is held back depends on the system.** Linux limits the emulator's processor threads from outside. macOS
  and Windows cannot, so there a small task inside Android takes each core away for a time in proportion to what the
  phone's programs just used. Measured on a 4-core phone: work that should take 1.25, 2, 2.9 and 5 times as long took
  1.24 to 1.29, 2.05, 2.85 to 3.0 and 5.0 times (on Linux in this mode; the task is the same on macOS and Windows but
  has not been run there). An idle phone costs a few percent of one PC core. Two limits: a short burst
  on an idle core runs at full speed and is paid for just after, and the emulator image must allow root (the
  `google_apis` image the setup script installs does; Play Store images do not, and get a warning badge).
- **A phone that does not fit in memory is not booted.** It needs its memory plus 1 GB, and 2 GB stays free for the PC.
  With real specs only one or two flagships fit at once; turn **Real RAM and CPU** off for 2 GB phones.
- **On a Mac with Xcode, iPhones and iPads are Apple's iOS simulators**: real iOS, at the Mac's speed and memory.
- **Everything else is a web preview**: the web version of your app at that device's size and safe areas. It is not
  iOS. The app's thread is slowed to about the chip's speed; a browser cannot limit a page's memory. Each preview has
  its own storage, so you sign in on each.
- The PC's graphics chip draws the emulators. `SIMULACRUM_GPU=auto` lets the emulator choose (it picks slow software
  drawing on this PC).

## 🌦 Test Conditions

- **Load**: busy loops on the phone's cores and a share of its free memory filled, inside Android. Previews are
  slowed further.
- **Network** and **Text size** apply to Android emulators only. **Location** and **Dark mode** apply to everything.
- **Performance** shows the last minute of processor and memory use per device. Emulator figures come from inside
  Android and leave out the encoder of Simulacrum's own screen stream.

## 🖱 Using It

- The mouse is a finger everywhere: click to tap, drag to scroll or swipe.
- **Go on all** opens one screen (for example `/store/1`) on every device.
- **Sync touches** repeats taps, typing and scrolling from one preview on the others. Emulators are not included.
- **Focus** enlarges one device. **Unfold / Fold** works on every folding phone.
- A red count on a device lists the errors its app reported.
- There is an old friend hiding behind the search box: try its model number.

## 🧩 Adding a Phone

Put a PNG with a see-through screen in `bezels/` and add a line to `web/devices.ts`; the screen is found automatically.
Every picture is named `<device> - <colour> - <Folded|Unfolded|Cover> - <width>x<height>.png` (colour and state
are optional; the size is the picture's own, so a small one is easy to spot). A picture whose name starts with a
catalogue device's name is found by itself, and several colours give that device a colour menu.

## 📄 License

The code is [MIT](LICENSE) licensed: use it, change it, share it.

The device pictures in `bezels/` are not covered by that licence. They come from Apple's design resources, Samsung's
Galaxy Emulator Skins and Hoverify, and stay under their owners' terms, which allow showing your own app inside them.
Check those terms before you publish the pictures anywhere else.
