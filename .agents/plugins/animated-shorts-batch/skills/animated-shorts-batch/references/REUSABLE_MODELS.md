# Reusable 3D Sets, Props & 2D Character Catalog

All assets below live inside `remotion/src/videos/_template/` (and `se_intro/` + `oversleep/`). Every 3D prop is procedural (zero external `.glb` downloads required) and uses `twoTone()` lighting or `NOINK` unlit layers.

---

## 1. 2D Bean-Head Characters (`toon.ts` & `cast.ts`)

### Style & Construction
- **Canvas Design Space**: `600 x 1000` units (`sole = 975`), plum ink `INK = "#241726"`, default skin `SKIN = "#ffe2c2"`.
- **Rendering**: Yaw-only billboards (`Actor` on layer `NOINK`, `SU = 0.00216`, `cardShade()`) with soft multiply ground contact blobs (`fxContact` + `fxShadow` tail in `day` mode).
- **Resolution Tiers (`tier(d)`)**: `< 3.2m -> [1800, 3000, 3.0]`, `< 6.5m -> [1080, 1800, 1.8]`, `< 16m -> [480, 800, 0.8]`, `>= 16m -> [240, 400, 0.4]`.

### Outfits (`Outfit` Presets)
| Export | Description | Key Visual Traits | Source |
| :--- | :--- | :--- | :--- |
| `NAM` | Main student developer | Blue hoodie (`#3f6fa3`), drawstrings, round glasses, dark hair (`#2b212a`) | `se_intro/toon.ts` |
| `NAM_PAJAMA` | Sleeping / morning Nam | Striped blue-cream pajamas (`#6593c4`), cream buttons, warm slippers | `oversleep/toon.ts` |
| `TEAMMATE[0..2]` / `teammate(i)` | 3 student teammates | `0`: teal cap/jacket (`#458d94`), `1`: ochre hair/jacket (`#c9923c`), `2`: terracotta dress (`#b85d48`) | `se_intro/toon.ts` |
| `LECTURER` | Professor / Senior Architect | Navy blazer (`#2e4166`), red tie, grey hair/moustache, glasses, `build: "stout"` | `se_intro/toon.ts` |
| `QA_TESTER` | QA / Verifier classmate | Forest green jacket/cap (`#3d7a64`), glasses | `se_intro/toon.ts` |
| `ENGINEER` | Launchpad technician | Orange work jacket (`#d4833b`), yellow hard hat (`#e8b948`) | `se_intro/toon.ts` |
| `spectator(v)` | Seated audience variants | 6 muted coat colors, cap/hair mix, 4 skin tones (`SKINS`) | `se_intro/toon.ts` |
| `userAvatar(v)` | Crossing bridge users | 6 bright casual coat/cap/hair variants | `se_intro/toon.ts` |
| `KID`, `PARENT`, `RIFLEMAN`, `OFFICER`, `soldier(v)`, `townsfolk(v)` | Legacy cast presets | `kid` build scale, bonnet/tophat townsfolk, shako soldiers | `toon.ts` |

### Facial Expressions (`Expr`, 30 Presets)
- **Baseline / Positive**: `neutral`, `calm`, `casual`, `smile`, `smile_closed`, `happy`, `grin`, `laugh`, `proud`, `smug`, `relief`, `relief_open`, `lick`, `whistle`, `curious`
- **Sleep / Cozy (`oversleep`)**: `sleepy` (`closed_sleep` arc eyes + `o` mouth), `cozy` (`closed_sleep` + `smile`)
- **Stress / Comedy / Reaction**: `focused`, `stern`, `confused`, `deadpan` (flat eyelids + frown), `nervous`, `sweat`, `nervous_smile` (teeth + sweat), `pained`, `alert`, `shock`, `jawdrop`, `panicked`, `dazed` (spiral eyes)

### Body Modes, Props & Blink Timing
- **`bodyFront` modes**: `"march" | "stroll" | "stand" | "sit" | "fall"` (supports `tilt`, `headTilt`, `wave`, `look`, `facing: -1|0|1`, `blink`).
- **`bodySide` modes**: `"march" | "stroll" | "stand" | "swing" | "push"` (supports `stride`, `stomp`, `pose`).
- **Character `Prop` options**: `null`, `"icecream"`, `"shako"`, `"blueprint"` (rolled blue sheet), `"magnifier"` (QA lens), `"thumbsup"`, `"briefcase"` (leather bag in `oversleep`), `["hammer", k]`, `["wrench", k]`, `["type", phase]`, `["clap", phase]`.
- **Blinks (`lidAt`)**: 4-frame `LID = [0.5, 1, 1, 0.5]`, triggered pseudo-randomly plus explicit `swaps` timestamps **2 frames before (`LEAD = 2/FPS`)** expression swaps.

### 2D Effect Cards (`fx*` on `NOINK`)
| Function | Canvas Size | Purpose |
| :--- | :---: | :--- |
| `fxBug(p, phase, variant)` | `300x300` | Animated purple/crimson cartoon beetle with fluttering wings & `!` antennae |
| `fxZap(p, t)` | `400x400` | Cyan-white QA scanner beam + green starburst |
| `fxSparkle(p, t)` | `320x420` | Rising gold/mint star trail (rocket launch) |
| `fxSmokePuff(p, t)` | `300x300` | Soft rising smoke puffs (use `soft: true`) |
| `fxAlertSign(p, t)` | `260x300` | Pulsing red-amber `!` warning triangle (zero text) |
| `fxCheck(p, t)` | `260x260` | Green checkmark badge (zero text) |
| `fxZzz(p, t)` | `300x320` | Drifting sleepy `Zzz` cloud cards (`oversleep`) |
| `fxRingBell(p, t)` | `320x260` | Comic gold/red ringing vibration arcs around alarm clocks (`oversleep`) |
| `fxSweat(p, t)` | `260x260` | Panic sweat drops (`oversleep`) |
| `fxSnoozeArm(p, k)` | `400x260` | Stretchy pajama arm slapping nightstand clock (`oversleep`) |
| `fxBurst`, `fxPuff`, `fxStars`, `fxCreak`, `fxSplash`, `fxRing`, `fxNote`, `fxSign`, `fxCloud`, `fxShadow`, `fxContact` | Various | Comic starbursts, dust puffs, dizzy stars, creak lines, water splash, contact shadows |

---

## 2. Reusable 3D Sets, Buildings & Props (`world.ts`, `build.ts`, `paint.ts`)

### Campus Town & Valley (`se_intro/build.ts`, `oversleep/build.ts`)
- **`buildTown(root, kit, sightLines)`**: Generates riverfront town rows (`house()` across 8 `STYLES` with `facadeHD`, `roofHD`, chimneys, shutters), distant **Valley Hills** (`SphereGeometry` hemispheres), and sight-line culled trees/props (`inTheWay()`).
- **University Clock Hall (`se_intro/build.ts`)**: Far-bank landmark (`[18.5..29.5, D0, 51.6..80]`) with `chapelTex()` stained glass, slate spire, and `clockTex()`.
- **Campus Engineering Lab Hall (`se_intro/build.ts`)**: Near-bank brick hall (`[-58..-28, D0, -76..-64]`).
- **Overlook Balcony (`se_intro/world.ts`)**: Elevated stone terrace (`[-19.4..-12.6, D0+1.4, -34.2..-29.8]`) with `0.72 m` low balustrade (never occludes standing torsos/faces).

### Software Bridge & Modular Tech Props (`se_intro/world.ts`)
- **Starter Deck & Dynamic Suspension Bridge**: `starterDeck` (`z = -30..-10`), full `deckTop`/`deckSide` (`z = -30..+30`), `posts`, `ribs`, `hangers`, link-mode `chains` (`CHAIN_MATS`), `stays`, animated `flagTex()` banners on stone piers (`z = ±27`), and `tangledCables` (`Strand` tubes).
- **Feature Crates (`crateIconTex("cart" | "coin" | "chat")`)**: Dropping unlit icon crates (`1.42–1.48 m` cubes) with pure graphical icons (zero text).
- **Code Tower Blocks & Warning Panels**: Clean starter blocks, 16 crooked chaos blocks with collapse physics (`dropK`), spinning/jammed `gearGeo()` wheels, and flashing `warningBlockTex()` `!` panels.
- **5 Golden SE Pillars (`blueprintArchTex`, `pillarIconTex(1..5)`)**: Archway stations at `z = [-18, -9, 0, 9, 18]` with unlit icon plaques (Checklist, Blueprint Arch, Git Branches, QA Shield+Lens, Ops Gear+Check) and HDR emissive status rings (`ringMat`, triggers `BloomEffect`).
- **Server Racks & Data Packets**: `serverRackHD()` cabinets at bridge ends (`x = ±3.3, z = ±24.5`) + animated colored packet cubes.

### Rocket & Launchpad (`se_intro/world.ts` & `build.ts`)
- **Zone A Launchpad (`(-220, D0, -220)`)**: Isolated behind a hill ridge so it never leaks into plaza cameras. Includes `concreteHD()` pad, `hazardStripeHD()` border, steel blast ring, red `gantryM` tower + service arm, pulsing `rocketBeacon` (`NOINK` emissive), dangling `rocketWire`, and 2-stage cartoon rocket (`rocketBodyHD()`, 4 fins, porthole).

### Demo Podium, Dev Desk & Giant Projector (`se_intro/world.ts`)
- **Dev Desk (`(-8, D0, -36)`)**: `woodDeskHD()` desk, monitor (`monitorTex("code" | "error")`), keyboard, coffee mug, stool, and tipped `whiteboardChaosTex()` whiteboard.
- **Demo Podium (`(10, D0, -35)`)**: Wood/iron podium with animated red/green button, open laptop (`monitorTex`), snaking floor cable (`Strand`), spectator benches (`z = -41.2, -43.5`), **Giant Projector Screen** (`projectorErrorTex()`, zero text), and launchable **Mini Rocket Trophy**.

### Cozy Bedroom, Alarm Clocks & Sunday Street (`oversleep/world.ts` & `paint.ts`)
- **Open-Stage Bedroom (`x: -4.2..4.2, z: -3.8..3.6`)**: `bedroomWallHD()` wainscoting, `planksHD()` floor, `rugHD()`, wide open back window (`z = 3.6`) with parted curtains, `paintingTex()`, coat hook, and `bagGrp` leather briefcase.
- **Bed & Puffy Animated Blanket**: Wooden frame, mattress, pillow, and curved `blanketQuiltHD()` dome (`blanketGrp`) with breathing/tumble animation.
- **Nightstand & Animated Alarm Clocks (`makeClock`, `alarmFaceTex`)**: Brass twin-bell alarm clock with animated hour/minute hands (`setClockTime(rig, hour)`), squashing snooze plunger, and 3 stackable extra clocks.
- **Porch, Hinged Front Door & Sunday Calendar (`doorPivot`, `calendarIconTex`, `streetHD`)**: Swinging front door (`x = 4.22`), sloped porch roof, `calendarIconTex()` (6 grey weekday squares + glowing red 7th Sunday sun box, zero letters/numbers), and empty neighborhood street (`streetHD()`).

### Night-Owl Bedroom, 2 AM Desk & Classroom (`late_sleep/world.ts` & `paint.ts`)
- **2:00 AM Night Bedroom & Glowing Desk (`monitorScrollTex`)**: Reuses open-stage bedroom with dark night sky outside the window, `woodDeskHD()` dev desk, `monitorScrollTex()` unlit glowing scrolling feed screen, stacked coffee mugs (`2` in Shot 1, `3` in Shot 5), and alarm clock set to `2:00`.
- **Classroom Podium, Blackboard & Front Bench**: Campus classroom stage with slate blackboard, navy campus banner, wooden lecture podium + open laptop (`monitorTex("code")`) for `LECTURER`, and low open front bench (`<= 0.72 m`) for `NAM` (`sleepy` + `fxZzz`) without chest/face occlusion.

### Nature & Street Props (`build.ts` `prop()` / `kitClone()`)
- **Vegetation (`VEG`)**: `tree_oak`, `tree_default`, `tree_detailed`, `tree_fat`, `tree-high-round`, `tree`, `tree_cone`, `plant_bushLarge`, `plant_bushDetailed`, `plant_bush`, `hedge`.
- **Street / Safety / Foreground (`PROC_RAD`)**: `bollard_gantry`, `bollard_stone`, `hazard_cone`, `sticky_cube`, `lantern`, `stall-bench`, `bench`, `cart`, `flower_redA`, `flower_yellowA`, `flower_purpleA`, `banner-navy`, `banner-teal`.

---

## 3. Lighting & Grade Presets (`lights.ts`, `grade.ts`)

| Preset | Sun (`az`, `el`) | Sky & Fog | Characters (`charTint`, `actorShadow`) | Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **`day`** | `az: 75°`, `el: 48°` | `#3e7fd2` → `#b8d0ec`, fog `25..300m` | `[1.0, 0.94, 0.92]`, `actorShadow: false` (contact blob + tail) | Crisp daytime campus, comedy chaos, bright neighborhood |
| **`golden`** | `az: 6°`, `el: 7°` | `#6a4f8c` → `#ffd08a`, sun disc + halo, fog `50..380m` | `[1.0, 0.78, 0.56]`, `actorShadow: true` | Warm sunrise (`oversleep` Shot 1), inspirational golden blueprint |
| **`night`** | `az: 24°`, `el: 22°` | `#0e1530` → `#223462`, moonlight disc `#dce8ff`, fog `40..360m` | `[0.88, 0.92, 1.06]`, `actorShadow: false` | 2:00 AM bedroom, late-night scrolling/coding (`late_sleep` Shots 1 & 5) |
| **Timelapse** | Interpolated `night` → `golden` → `day` via `sunMixAt()` | Smooth 5-stop sky & fog mix | Smooth `lerp3()` across `LIGHTS` & `LOOK` | Time-of-day transitions inside one shot (`oversleep`, `late_sleep`) |

---

## 4. Vietnamese Karaoke Subtitles Overlay (`remotion/src/shared/Subtitles.tsx`)

- **Exports**: `WordTiming`, `SubtitleChunk`, `buildSubtitleChunks(words)`, and `<Subtitles words={WORDS} enabled={subtitles} />`.
- **Data Flow**: Each composition imports its local `./words.json` (`remotion/src/videos/<slug>/words.json`, auto-synced by `batch_voice.py` and `new_short.py`) and accepts `subtitles?: boolean` (default `true` in `Root.tsx` `defaultProps` and `Bridge.tsx`).
- **Styling & Safe Zone**: Height-scaled (`s = height / 1920`, identical proportions at `0.5x`, `1.0x`, `1.333333x`), positioned in lower-third safe zone (`bottom: 13%`, `left/right: 5%`), 2–4 word clause-aware chunks (max ~22 chars, zero single-word orphans), active word highlighted in `#FFE14D` (`scale(1.08)`), `#241726` plum-ink stroke with `paintOrder: "stroke fill"`, `lineHeight: 1.26`, `overflow: "visible"` so all stacked Vietnamese diacritics (`ấ, ề, ỗ, ử, ệ, ộ`) stay razor-sharp.
- **Mount Order**: Render `<Subtitles>` inside `<AbsoluteFill>` after the `<ThreeCanvas>` / `ShotView` layers and before any white flash overlay (`zIndex: 60`).

---

## 5. Turbo Three.js & Colab GPU Performance Invariants (`_template/`)

Preserve these optimizations built into `_template/` whenever adapting a new short (keeps **2.25×** steady-state speedup on CPU and maximizes throughput on Colab L4/T4 GPU + `CONCURRENCY="auto"`):
- **`Bridge.tsx`**: `dpr={[0.25, 2]}` (avoids supersampling at `--scale < 1`), `shadows={fastMode ? "percentage" : true}`, `EffectComposer multisampling={fastMode ? 0 : 4}`, `BloomEffect levels={fastMode ? 4 : 6}`, skip `fx.lens.pre` under `fastMode` (avoids WebGL2 `depthTexture` feedback loop), and disable the `LensBlur` `EffectPass` (`pass.enabled = false`) whenever `cInf < 0.25`. Always dispose `fx.ink`, `fx.lens`, and `world` on unmount.
- **`ink.ts`**: RGBA8 packed normals, exact `1/z` depth-jump math, 4-tap bilinear 3×3 tent, direct premultiplied blend into `inputBuffer` (`discard` on empty pixels), `1440px` internal height cap in `fastMode`.
- **`lensblur.ts`**: Precomputed GLSL `const` Vogel disc tables, division-free `1/z` CoC math, skip `inputBuffer` fetches when `w <= 0`, adaptive fast-mode taps (`8/12/24` + `12` near).
- **`cast.ts` & `paint.ts`**: Bounded LRU texture cache (`Pool`, 96 MB fast / 160 MB full) avoiding per-frame 21 MB Canvas2D re-uploads, `fastMode` tier cap (`1200×2000`), and `setFastTextures(fastMode)` halving `2048px`/cloud canvas init (~3–4× less VRAM per tab).
- **`world.ts` & `shade.ts`**: Memoized `untone()`, `1024` shadow maps in `fastMode` (`4096` in full), cached static VBOs (chains/decks), and visibility culling for inactive isolated zones.

