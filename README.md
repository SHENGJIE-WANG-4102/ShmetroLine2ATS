# Shanghai Metro Line 2 ATS simulator

[English](README.md) · [简体中文](README.zh-CN.md)

A TypeScript/Vite simulation of the Line 2 OCC overview, station interlocking and train operation. The Simplified Chinese interface covers 31 stations from 蟠祥路·国家会计学院 to 浦东1号2号航站楼, with a browser version and a Tauri desktop application.

Line 2 is the default and the only finished line. Line 10 (Y-shaped, Alstom signalling), Line 14 (fully automatic UTO operation), Line 11 (driver-operated ATO, Y-shaped branch) and Line 15 (fully automatic Casco CBTC, no TBTC fallback) are also selectable but still in progress, and development builds add two fictional test lines. Pick one with `?line=10` / `?line=14` / `?line=11` / `?line=15` / `?line=test` / `?line=testbranch` in the browser or `ATS_LINE` / `--line` for Node scripts. Line-specific data lives in `src/data/lines/<line>/`; simulation and UI code are shared (D140).

## Run

```bash
npm install
npm run dev
npm run build
npm run preview
```

The development server uses `http://localhost:5173`. `build` checks types and writes `dist/`; `preview` serves that build. The browser starts at 07:40 on a weekday; `?t=04:00` selects another simulation time. The desktop application starts with an operating-day dialog.

Windows desktop builds need Rust, Visual Studio C++ build tools and WebView2:

```powershell
npm run app:dev
npm run app:build
powershell -ExecutionPolicy Bypass -File scripts/app-shortcut.ps1
```

`app:build` creates `src-tauri/target/release/line2-ats.exe` without an installer. Rebuild after source updates; an already running executable does not update itself. The shortcut only needs creating once.

## Dispatch and drive

- The overview and station views show trains, routes, signals, switches, occupied sections, platforms and yards. A set route lights only the tracks it runs over; 浦东1号2号航站楼 and 中山公园 have true scissors crossovers (D181). The display follows the CASCO TACS style: light-blue track, red occupancy, a thin green route ahead of the train head given one section at a time (at a stop the departure route appears only once the doors are closed), platform-door lines and switch-point rings; the overview can switch to the ZC1–ZC4 zones, each laid out by length (D188). Select an object for its commands; use the train list, actual/planned graph and alarm list to locate it.
- Weekday/weekend diagrams include through and short workings, depot moves and turnbacks. 11:00–16:00 section times follow the 2 November recordings (D171): the weekday off-peak full run is planned at a median of about 99 min 47 s against one measured run of about 100 min 08 s. One allocator assigns rolling stock from terminal pools and depot quotas; every train returns to a depot overnight, and hot spares stand only at the two line ends (D178); live replacement, lost-train takeover and added services use the same terminal pool, and once a hot spare is called away the depot left a train up sends one to refill its place (D184). A late train at a line end hands its next departure to a hot spare or to the first train ready there (D148, D156). A through train planned no earlier than a waiting origin train holds at the previous signal ("按图先让…"); a duty still in the depot 20 minutes after its first departure is cancelled and offered to a standby (D182). Dispatch actions include holding, skipping, withdrawals, extra trains and recovery, with radio procedures, fault injection, weather, instructor scenarios and scoring.
- CBTC is the primary train-control model with TBTC backup. Follow a train for its DMI. DTO/AM run automatically; an AM driver starts about 5 s after the DTO departure permission (D179). AM can be taken over for ATO driving, and CM/RM for manual driving.
- The selected train gets the platform close-up, stopping indication and departure countdown in every mode. DEP and the countdown use the same ATS departure clock; H indicates a hold. See D128 in [design decisions](docs/design-decisions.md).
- CM displays a yellow recommended-speed marker and actual/recommended/permitted values. The advice uses the same ATO target, section budget, running level, limits and braking calculation; the driver's handle still controls traction. AM/DTO/RM do not show this advice.
- Manual overruns use the train's recently travelled path. Returns up to 5 m can be driven back; longer returns require dispatch consent. A refused return states the actual reason and offers the existing dispatch procedure. Mode changes after a completed stop clear the obsolete retreat state. After a completed return, select forward with the reverser to depart.
- Section regulation uses the full stop-task distance (D126) and the path's static speed profile for ETA (D127). Train protection still uses its safety scan; temporary restrictions, weather, leading trains and authority remain active.

| Control | Action |
|---|---|
| Space / 1–7 | Pause / simulation speed; automatic operation supports 1×–120× |
| Wheel / drag | Zoom / pan the line view |
| F1 / M | Help / application sound toggle |
| Z or ↑ / Q or ↓ | More traction or release brake / more brake or reduce traction |
| S / E | Neutral handle / emergency brake |
| Y / U | Left / right doors; press again to close |
| L / K / J | Reverser forward / neutral / reverse, only at a standstill |
| F + G | Hold both ATO-start buttons once the taken-over AM train is ready |

Game controllers work too (Xbox layout by default): open 设置 → 手柄设置…, click 按键设定 next to an action and press the button, push the stick, or hold a combination such as LB + D-pad up and release. Bindings are stored per controller in the browser. A button that is also part of a combination fires on release, and only if no combination used it meanwhile (D206).

Early ATO-start presses do not latch. CM/RM operation limits simulation speed to 5×. CM door enable follows the platform side and stopping window; RM uses on-sight driving and station-staff PSD procedures. The help pages explain command conditions and fault recovery.

## Diagnostics and local sound

Dispatcher commands and driving inputs are logged for diagnostic replay. Checkpoints and continuous operating-day carry preserve the physical world across midnight; diagnostic exports are preferable to screenshots alone when reporting a stuck train. If the simulation worker throws, the screen shows a dialog that cannot be dismissed, with a diagnostics export and a reload button (D207).

Recorded announcements, door motion, warning tones and ambience are generated from local sources. Audio files are excluded from Git: derived clips belong in `public/sounds/`, originals and private analysis in ignored `work/`. Passenger transcripts are not committed. Analysis reads files without playing or uploading them and does not download speech models automatically.

```powershell
npx tsx scripts/audio/field-calibration.ts --existing --prepare-only
npx tsx scripts/audio/field-calibration.ts --input "work/recordings/19.56威宁路~淞虹路.mp4" --from 威宁路 --direction UP --clock 19:56 --out work/bottom-up-runtime/new-video --no-model
python scripts/audio/test-field-calibration.py
```

Use [the audio entry guide](scripts/audio/README-field.md) for a new recording and [the field index](docs/field/README.md) for sources, door measurements and PIS observations. Missing local audio does not imply a complete public sound bundle.

## Evidence and current limits

Timetable evidence follows D125:

1. [Official first/last trains, fixed late services and headways](src/data/lines/line2/firstlast.ts).
2. [User field recordings and photographed PIS](docs/field/README.md) for running/dwell times and speed observations. PIS countdowns are predictions, not actual arrivals.
3. [Gaode captures](reference/line2/timetable-gaode.md), only for train counts per 15 minutes in the accepted columns. Minute readings do not define section timing, dwell or running level.

Topology, gradients, vehicle performance, demand and operating procedures contain documented approximations; they do not constitute an operational railway system.

Known open issues (November 2026):

- Line 14 plans validate with no errors on both day types (D210); the two optional hot spares at 真新新村 and 蓝天路 (09:45) still do not fit. Line 11's weekday diagram (D213) follows the user's route list and the Gaode arrival tables, so its section averages still miss the official interval table (`tests/official-headways.test.ts` fails on both day types), and the peaks lack the 罗山路 depot-out trains Gaode shows at 秀沿路.
- Extra trains leaving 龙阳路 depot still run about 87 s behind plan (within the 120 s limit); the end-change time on the depot exit is optimistic.
- Terminal clearing of 60 s, boarding of 30 s after the 广兰路 end change and the 100 m look-ahead for the next route section are assumptions awaiting field measurement (D188).

The latest nine-seed random run (two days, weather and random dispatch actions) passes with no integrity violations (D188). Checks are not relaxed and no failing case is exempted. The Gaode comparison has 7 failing weekday bins (D178); first and last trains fall inside the official minute at every station.

The [bottom-up timing analysis](docs/field/bottom-up-runtime-2026-10.md) has complete door-based candidates for 40/60 directional sections, with stronger evidence for 22. Its margins and dwell rules are proposals only; current timetable parameters remain unchanged. See [modelling decisions](docs/design-decisions.md), [layout](docs/layout-pdf.md), [signalling](docs/signalling-model.md) and [line/vehicle research](reference/line2/Shanghai_Metro_Line2_Profile_and_Rolling_Stock_Research.md).

## Focused checks

```powershell
npm run typecheck   # app and scripts/ projects
npx vitest run tests/driver.test.ts tests/dmi.test.ts tests/stopview.test.ts
```

Run the relevant test files for a change. Timetable edits additionally need both day-type plan validators, official first/last checks and the Gaode count comparison. See [AGENTS.md](AGENTS.md) for how work is split and reviewed, and for the engineering and verification rules.

## License

AGPL-3.0: [LICENSE](LICENSE). PIS seven-segment digits use DSEG7 Classic by keshikan under SIL Open Font License 1.1: [font license](src/ui/assets/fonts/DSEG-LICENSE.txt).
