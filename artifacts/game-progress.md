# Chicken Race (`チキンレース — CLIFF EDGE 100m`) — Progress & Design Spec

## 1. Design Brief
- **Player Promise**: Floor a roaring V8 stunt coupe down a sun-drenched 100m canyon highway toward a sheer precipice—trying to stop on a dime at the cliff's edge, only to trigger 35 escalatingly absurd 3D physics catastrophes at every possible stopping meter, until discovering the ultimate counter-intuitive truth: **never touching the brake at all** launches you onto a hidden lower canyon stunt mesa!
- **Target Feeling**: Tense threshold-braking mastery → breathless comedic pause ("間") → explosive slapstick surprise → irresistible *"What happens if I stop at 99m?! Or 40m?!"* curiosity.
- **Primary Verb**: **Hold / Feather Brake** (`Space` / `S` / `↓` / Touch Pedal) — or dare NOT to touch it!
- **Secondary Verbs**: **Pump Brake** (manage tire heat/lockup for precision stopping), **Honk Horn** (`H` / Horn button), **Hold Reverse** after stopping, **Explore Fall Encyclopedia (`転落図鑑`)**.
- **Core 10–20s Loop**: `3-2-1-GO!` launch → high-speed run with suspension & tire grip physics → precision stop (or overshoot / full-throttle leap) → dramatic comedic beat ("間") → bespoke 3D animated + Rapier3D physics catastrophe → cliff plunge (or Miracle True Clear!) → punchy Result card with highway discovery radar & 1-tap instant retry.
- **Non-Goals**: No bloated RPG upgrades, no spoilers of the full-throttle True Clear before the player discovers it, no generic SaaS web UI cards.

## 2. Core Loop Contract
`Player modulates [Brake timing & pressure] to stop near [100.00m Cliff Edge] while [momentum, tire lockup/skid, and sheer abyss] create pressure; stopping triggers [zone-specific 3D comedy catastrophe & new Encyclopedia unlock] (while 0-brake full throttle achieves [Secret Miracle Landing Clear]), and instant 1-tap retry invites hunting the next uncharted meter band.`

## 3. Spatial & Comedy Escalation Plan
- **Start Apron (`z = -18m .. 0m`) & Highway (`z = 0m .. 100m`, `y = 0m`)**: Crisp charcoal two-lane stunt road atop a soaring red-rock mesa, distance signposts every 10m (`10m`..`90m`, `DANGER CLIFF`), guardrails ending near 92m, canyon abyss dropping to `y = -68m` beyond `z = 100m`.
- **Hidden Lower Miracle Mesa (`z = 136m .. 172m`, `y = -22m`)**: Concealed below the `z = 100m` cliff sightline during normal driving; only revealed when soaring past `z = 100m` at full unbraked speed (`~47 m/s` / `169 km/h`).
- **36 Endings (`E01`–`E36`)**:
  - `0〜25m` (Zone A — `E01`..`E07`): Colossal cosmic/industrial absurdities (12-car pileup, giant Roc bird, conveyor highway, mega mole, rear meteor, magnet chopper, phantom steam express).
  - `25〜50m` (Zone B — `E08`..`E14`): Surreal infrastructure & nature (highway seesaw, 40-sheep stampede, thermal geyser, bulldozer crew, giant chameleon tongue road, giant 10-pin bowling, desert dust devil).
  - `50〜75m` (Zone C — `E15`..`E21`): Bizarre encounters & Rube Goldberg chains (UFO claw/beam, Titan's 1-wood golf shot, hyper airbag balloon, ACME mega-spring, giant crocodile road, domino monolith chain, curling sweepers on ice).
  - `75〜95m` (Zone D — `E22`..`E26`): Cruel false-relief irony (premature *胴上げ* crowd, gentle canyon tailwind roll, banana-scooter-hydrant chain, selfie tourist push, delayed crumbling cliff slab).
  - `95〜100m` (Zone E — `E27`..`E28`): Whisper-quiet microscopic triggers (driver sighs & reclines seat shifting CG; tiny blue butterfly lands on overhanging hood).
  - Behavioral & Edge Secrets (`E29`..`E36`): Reverse gear springboard (`E29`), Horn x3 angry boulder (`E30`), Brake-pump x7 suspension bunny-hop (`E31`), Tire-overheat rocket flames (`E32`), `<0.8m` start-arch croquet slap (`E33`), `77.7m` slot-machine coin tsunami (`E34`), Late-brake cliff skid (`E35`), **No-Brake Full-Throttle Miracle Landing (`E36` — TRUE CLEAR)**.

## 4. Asset & External AI Policy Note
- Built-in session `generate_image` used for 3 stylized environment textures (`canyon_rock.jpg`, `canyon_horizon.jpg`, `desert_ground.jpg`) at zero pay-as-you-go API cost.
- Unapproved pay-as-you-go Gemini API (`gemini-3-pro-image-preview`, `lyria-3.5`) intentionally skipped per user cost policy ("追加料金が発生する操作は承認なしに実行しないでください"); BGM & 35+ SFX synthesized in real time via rich multi-bus Web Audio API (`SoundSystem.ts`).
