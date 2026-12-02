# Final Verification & Visual Scorecard Evidence (`pass-4`)

## 1. Build & Automated Verification Summary

- **Production Build**: `pnpm build` (`tsc --noEmit && vite build`) — **PASSED** (`0` errors, `dist/` generated cleanly with relative `base: './'`).
- **Manifest Canvas Inspection (`pass-4`)**: `node scripts/inspect-threejs-canvas.mjs --manifest artifacts/evidence.json --url http://127.0.0.1:4173 --seed 42` — **9 / 9 PASSED** (`0` console errors, `0` page errors).
- **Evidence Integrity Check**: `python3 scripts/check_evidence.py . --manifest artifacts/evidence.json` — **PASSED** (all 9 captures + 3 generated textures verified on disk).
- **Automated Playwright E2E Playtest**: `pnpm run test:e2e` — **PASSED**:
  1. Spoiler-free Title Screen audit (`ノーブレーキ` / `秘密の足場` absent).
  2. Real `Space` keyboard run -> threshold braking stop (`59.47m`) -> suspenseful "間" (`stopping_pause`) -> 3D catastrophe launch -> cliff plunge -> Result screen (`Discovered=1`).
  3. Instant `Space` retry -> zero-brake full-throttle 100m cliff launch -> secret lower Miracle Mesa touchdown -> **`E36` (`【真の結末】ノーブレーキ・奇跡の生還`)** True Clear (`Discovered=2`).
  4. 13-event 3D runtime & disposal sweep (`E01`, `E03`, `E08`, `E13`, `E16`, `E19`, `E22`, `E26`, `E27`, `E28`, `E29`, `E34`, `E35`) with zero runtime errors and zero geometry leaks.
  5. Mobile portrait (`390x844` iPhone 13) layout overflow check (`scrollWidth <= innerWidth`), Encyclopedia modal check, and locked `E36` spoiler mask verification.

## 2. Measured Canvas & Renderer Diagnostics (`pass-4`, SwiftShader CPU WebGL noted)

| Capture | Viewport | Entropy (bits) | Edge Density | Luminance Contrast | Dominant Share | Calls / Tri / Geo / Tex | Budget Note |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| `desktop/title` | `1280x720` | `7.57` | `0.429` | `164.6` | `0.066` | `140 / 57.6k / 93 / 21` | `budget=ok` |
| `desktop/active-braking` | `1280x720` | `7.03` | `0.386` | `145.0` | `0.076` | `136 / 57.1k / 93 / 21` | `budget=ok` |
| `desktop/event-climax` (`E13`) | `1280x720` | `6.62` | `0.337` | `169.9` | `0.107` | `166 / 65.2k / 98 / 21` | `budget=ok` |
| `desktop/edge-butterfly` (`E28`) | `1280x720` | `7.22` | `0.508` | `173.2` | `0.037` | `141 / 57.7k / 97 / 21` | `budget=ok` |
| `desktop/miracle-clear` (`E36`) | `1280x720` | `6.56` | `0.400` | `191.3` | `0.095` | `184 / 60.5k / 110 / 23` | `budget=ok` |
| `desktop/result-screen` | `1280x720` | `4.86` | `0.322` | `232.6` | `0.105` | `135 / 57.1k / 93 / 21` | `budget=ok` |
| `mobile/title` | `390x844` | `7.11` | `0.438` | `185.6` | `0.079` | `153 / 57.6k / 93 / 21` | `+3` calls from hero driver scarf links (`57k << 300k` tris, `21 << 40` tex) |
| `mobile/active-braking` | `390x844` | `6.84` | `0.351` | `165.8` | `0.075` | `136 / 57.1k / 93 / 21` | `budget=ok` (`<= 150` mobile active-play target!) |
| `mobile/encyclopedia` | `390x844` | `3.50` | `0.355` | `228.3` | `0.346` | `149 / 57.6k / 93 / 21` | `budget=ok` |

*Physics Engine*: `@dimforge/rapier3d-compat` (`1/60s` fixed timestep, `gravity = -18.0 m/s²`, CCD enabled on HeroCar & fast event projectiles, synchronized kinematic road seesaw & collapsible cliff slab colliders).

## 3. 10-Category Visual Scorecard (Before `pass-1` Independent Critique -> After `pass-4` Polish)

| Category | `pass-1` | `pass-4` | Evidence (`pass-4`) |
| --- | :---: | :---: | --- |
| 1. Art direction | 2.0 | **2.5** | Cohesive Southwest stunt-show aesthetic; 2D SVG Title logo sits in clean blue sky with zero 3D gantry banner collision (`artifacts/pass-4/desktop-title.png`, `artifacts/pass-4/mobile-title.png`). |
| 2. Hero/player | 2.0 | **2.5** | Sculpted `#77` wedge muscle coupe, clearcoat paint, articulated driver + 4-link scarf, spin/lockup wheels, detachable debris; grounded flush at `y = 0.0` across all events (`artifacts/pass-4/desktop-edge-butterfly.png`). |
| 3. Obstacles/hazards | 1.5 | **2.5** | 36 bespoke multi-part 3D catastrophe rigs; `E13` bowling pins sit flush on asphalt (`y = 0.0`) with full giant ball in frame (`artifacts/pass-4/desktop-event-climax.png`), signposts free of pole piercing (`artifacts/pass-4/desktop-active-braking.png`). |
| 4. Rewards/interactables | 1.5 | **2.5** | Dainty `0.85x` Blue Morpho Butterfly perched cleanly atop overhanging front nose (`artifacts/pass-4/desktop-edge-butterfly.png`); Miracle Mesa hidden outside `E36` and raised Golden Arch frames Chicken Trophy (`artifacts/pass-4/desktop-miracle-clear.png`). |
| 5. World/environment | 2.5 | **2.5** | Layered 3-tier mesas, curved horizon panorama (`public/assets/textures/canyon_horizon.jpg`), stratified 70m cliff (`public/assets/textures/canyon_rock.jpg`), instanced saguaros/boulders, drifting clouds & circling condors. |
| 6. Materials/textures | 2.0 | **2.5** | Shared `MaterialLibrary` + `RoomEnvironment` IBL + 3 generated textures + procedural asphalt/hazard/signage CanvasTextures (`21–23` total textures). |
| 7. Lighting/render | 2.0 | **2.5** | `ACESFilmicToneMapping`, directional sun + hemisphere + canyon bounce rim light, adaptive hardware/mobile/SwiftShader shadow maps (`contrast: 145–232`). |
| 8. VFX/motion | 2.0 | **2.5** | 3-draw-call pooled `InstancedMesh` particles (tire smoke, sparks, water, fire, confetti, coins), dynamic skidmark ribbon, calibrated `g = 18.0` ballistic chasm arcs, simulation-clock comic callouts. |
| 9. UI/HUD | 2.0 | **3.0** | Zero OS emojis (45+ bespoke inline SVGs), unobstructed cinematic event framing, 28-segment `0m–100m` Highway Discovery Radar (`artifacts/pass-4/desktop-result-screen.png`), spoiler-masked Encyclopedia (`artifacts/pass-4/mobile-encyclopedia.png`). |
| 10. Performance evidence | 1.5 | **2.5** | Fixed `1/60s` real-time loop, active-play draw calls cut from `295 -> 136` (`mobile/active-braking` `budget=ok`), transient event & debris geometries disposed on reset (`geometries` steady at `93`). |
| **Average** | **1.90** | **2.55** | **Exceeds Premium bar (`>= 2.3`, all categories `>= 2.0`, zero automatic failures).** |
