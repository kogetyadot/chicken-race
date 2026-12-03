import type { EventDefinition } from '../types';

export type EventIconType = EventDefinition['iconType'];

export type UiIconName =
  | 'brakePedal'
  | 'hornIcon'
  | 'bookIcon'
  | 'volumeOn'
  | 'volumeOff'
  | 'musicIcon'
  | 'musicOff'
  | 'retryIcon'
  | 'trophyIcon'
  | 'lockIcon'
  | 'warningIcon'
  | 'closeIcon'
  | 'flagIcon'
  | 'homeIcon'
  | 'sparkIcon'
  | 'resetIcon';

/**
 * Bespoke graphic SVG Game Title Logo:
 * - Twin crossed checkered stunt flags
 * - Route-66 highway crest shield with cliff-edge red V8 stunt coupe & sweating cartoon stunt chicken
 * - Bold layered Japanese display lettering 『チキンレース』 with thick #181520 extrusion & warm sun-gold/crimson fill
 * - Metallic riveted sub-banner "CLIFF EDGE 100m"
 */
export function renderTitleLogoSvg(): string {
  return `
<svg class="cr-logo-svg" viewBox="0 0 780 236" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="チキンレース CLIFF EDGE 100m">
  <defs>
    <linearGradient id="crLogoTextGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFDE7" />
      <stop offset="32%" stop-color="#FFD60A" />
      <stop offset="72%" stop-color="#FF6B00" />
      <stop offset="100%" stop-color="#EF233C" />
    </linearGradient>
    <linearGradient id="crShieldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFBEB" />
      <stop offset="100%" stop-color="#FFE082" />
    </linearGradient>
    <linearGradient id="crShieldTopGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#EF233C" />
      <stop offset="100%" stop-color="#B91C1C" />
    </linearGradient>
    <linearGradient id="crMetalPlate" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2B2638" />
      <stop offset="50%" stop-color="#181520" />
      <stop offset="100%" stop-color="#352F44" />
    </linearGradient>
    <pattern id="crCheckerLeft" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="#FFFBEB" />
      <rect width="8" height="8" fill="#181520" />
      <rect x="8" y="8" width="8" height="8" fill="#181520" />
    </pattern>
  </defs>

  <!-- Speed burst rays behind crest -->
  <g opacity="0.92">
    <polygon points="390,92 220,16 258,10" fill="#FFD60A" stroke="#181520" stroke-width="3" />
    <polygon points="390,92 560,16 522,10" fill="#FFD60A" stroke="#181520" stroke-width="3" />
    <polygon points="390,96 150,54 172,38" fill="#EF233C" stroke="#181520" stroke-width="3" />
    <polygon points="390,96 630,54 608,38" fill="#EF233C" stroke="#181520" stroke-width="3" />
  </g>

  <!-- Twin Crossed Checkered Stunt Flags -->
  <g transform="translate(390, 62)">
    <!-- Left Flag -->
    <g transform="rotate(-22)">
      <line x1="-12" y1="34" x2="-118" y2="-48" stroke="#181520" stroke-width="9" stroke-linecap="round" />
      <line x1="-12" y1="34" x2="-118" y2="-48" stroke="#FFD60A" stroke-width="4" stroke-linecap="round" />
      <path d="M-114,-46 C-88,-66 -56,-34 -34,-50 L-18,-10 C-44,6 -74,-24 -98,-4 Z" fill="url(#crCheckerLeft)" stroke="#181520" stroke-width="4.5" stroke-linejoin="round" />
    </g>
    <!-- Right Flag -->
    <g transform="rotate(22)">
      <line x1="12" y1="34" x2="118" y2="-48" stroke="#181520" stroke-width="9" stroke-linecap="round" />
      <line x1="12" y1="34" x2="118" y2="-48" stroke="#FFD60A" stroke-width="4" stroke-linecap="round" />
      <path d="M114,-46 C88,-66 56,-34 34,-50 L18,-10 C44,6 74,-24 98,-4 Z" fill="url(#crCheckerLeft)" stroke="#181520" stroke-width="4.5" stroke-linejoin="round" />
    </g>
  </g>

  <!-- Route-66 Highway Shield Crest -->
  <g transform="translate(390, 56)">
    <!-- Drop shadow -->
    <path d="M-64,-46 L64,-46 L72,-20 C58,-4 68,28 0,52 C-68,28 -58,-4 -72,-20 Z" transform="translate(0, 6)" fill="#181520" />
    <!-- Shield body -->
    <path d="M-64,-46 L64,-46 L72,-20 C58,-4 68,28 0,52 C-68,28 -58,-4 -72,-20 Z" fill="url(#crShieldGrad)" stroke="#181520" stroke-width="5" stroke-linejoin="round" />
    <!-- Red upper header of shield -->
    <path d="M-60,-42 L60,-42 L66,-21 L-66,-21 Z" fill="url(#crShieldTopGrad)" stroke="#181520" stroke-width="3.5" stroke-linejoin="round" />
    <text x="0" y="-26" text-anchor="middle" font-family="'Chakra Petch', 'Black Ops One', sans-serif" font-weight="800" font-size="13" fill="#FFFBEB" letter-spacing="2">ROUTE 100m</text>

    <!-- Cliff ledge + Red Stunt Coupe teetering + Sweating Chicken mascot -->
    <path d="M-54,22 L12,22 L4,38 L-42,38 Z" fill="#C2410C" stroke="#181520" stroke-width="3" stroke-linejoin="round" />
    <!-- Red Stunt Coupe -->
    <g transform="translate(-8, 8) rotate(7)">
      <path d="M-34,8 L-28,-4 L-8,-6 L6,2 L30,4 L30,13 L-34,13 Z" fill="#EF233C" stroke="#181520" stroke-width="3.2" stroke-linejoin="round" />
      <path d="M-22,-2 L-9,-3 L2,3 L-22,3 Z" fill="#06B6D4" stroke="#181520" stroke-width="2.2" />
      <circle cx="-20" cy="13" r="6.5" fill="#181520" />
      <circle cx="-20" cy="13" r="2.8" fill="#FFD60A" />
      <circle cx="18" cy="13" r="6.5" fill="#181520" />
      <circle cx="18" cy="13" r="2.8" fill="#FFD60A" />
    </g>
    <!-- Panicking Stunt Chicken Head popping out of roof + Sweat Drops -->
    <g transform="translate(-6, -12)">
      <!-- Red comb -->
      <path d="M-6,-10 C-6,-17 0,-16 1,-11 C4,-17 10,-15 8,-8 Z" fill="#EF233C" stroke="#181520" stroke-width="2.5" stroke-linejoin="round" />
      <!-- White head -->
      <circle cx="2" cy="-2" r="9.5" fill="#FFFBEB" stroke="#181520" stroke-width="3" />
      <!-- Wide shocked eye -->
      <circle cx="5" cy="-3" r="4" fill="#FFFFFF" stroke="#181520" stroke-width="2" />
      <circle cx="6" cy="-3" r="1.6" fill="#181520" />
      <!-- Open screaming beak -->
      <polygon points="10,-3 21,-6 13,2" fill="#FFD60A" stroke="#181520" stroke-width="2.3" stroke-linejoin="round" />
      <polygon points="10,0 19,3 11,5" fill="#FF9F1C" stroke="#181520" stroke-width="2.3" stroke-linejoin="round" />
      <!-- Flying sweat droplets -->
      <path d="M-14,-8 C-18,-13 -22,-8 -18,-4 Z" fill="#38BDF8" stroke="#181520" stroke-width="2" />
      <path d="M24,-12 C27,-17 31,-12 27,-8 Z" fill="#38BDF8" stroke="#181520" stroke-width="2" />
    </g>
  </g>

  <!-- Main Layered Display Title: 『チキンレース』 -->
  <g transform="translate(390, 162) skewX(-6)">
    <!-- Heavy 3D Extruded Block Shadow -->
    <text
      x="0"
      y="10"
      text-anchor="middle"
      font-family="'Dela Gothic One', 'M PLUS Rounded 1c', sans-serif"
      font-weight="900"
      font-size="82"
      letter-spacing="3"
      fill="#181520"
      stroke="#181520"
      stroke-width="22"
      stroke-linejoin="round"
      paint-order="stroke fill"
    >チキンレース</text>

    <!-- Secondary Crimson Rim -->
    <text
      x="0"
      y="4"
      text-anchor="middle"
      font-family="'Dela Gothic One', 'M PLUS Rounded 1c', sans-serif"
      font-weight="900"
      font-size="82"
      letter-spacing="3"
      fill="#EF233C"
      stroke="#181520"
      stroke-width="18"
      stroke-linejoin="round"
      paint-order="stroke fill"
    >チキンレース</text>

    <!-- Foreground Sun-Gold to Flame Gradient Lettering -->
    <text
      x="0"
      y="0"
      text-anchor="middle"
      font-family="'Dela Gothic One', 'M PLUS Rounded 1c', sans-serif"
      font-weight="900"
      font-size="82"
      letter-spacing="3"
      fill="url(#crLogoTextGrad)"
      stroke="#181520"
      stroke-width="13"
      stroke-linejoin="round"
      paint-order="stroke fill"
    >チキンレース</text>

    <!-- Crisp Specular Highlight Shine across upper glyphs -->
    <text
      x="0"
      y="-2"
      text-anchor="middle"
      font-family="'Dela Gothic One', 'M PLUS Rounded 1c', sans-serif"
      font-weight="900"
      font-size="82"
      letter-spacing="3"
      fill="none"
      stroke="#FFFBEB"
      stroke-width="2"
      stroke-dasharray="18 26"
      opacity="0.65"
    >チキンレース</text>
  </g>

  <!-- Bottom Metallic Riveted Stunt Plate: CLIFF EDGE 100m -->
  <g transform="translate(390, 206) skewX(-8)">
    <!-- Plate shadow -->
    <polygon points="-172,-16 172,-16 164,22 -180,22" transform="translate(0, 5)" fill="#181520" />
    <!-- Caution hazard side wings -->
    <polygon points="-196,-10 -164,-10 -170,16 -202,16" fill="#FFD60A" stroke="#181520" stroke-width="3.5" stroke-linejoin="round" />
    <polygon points="164,-10 196,-10 190,16 158,16" fill="#FFD60A" stroke="#181520" stroke-width="3.5" stroke-linejoin="round" />
    <!-- Main dark metallic badge -->
    <polygon points="-168,-16 168,-16 160,20 -176,20" fill="url(#crMetalPlate)" stroke="#FFD60A" stroke-width="3.5" stroke-linejoin="round" />
    <polygon points="-168,-16 168,-16 160,20 -176,20" fill="none" stroke="#181520" stroke-width="6" stroke-linejoin="round" opacity="0.35" />
    <!-- Corner Rivets -->
    <circle cx="-156" cy="2" r="3.5" fill="#FFD60A" />
    <circle cx="150" cy="2" r="3.5" fill="#FFD60A" />
    <!-- Plate Text -->
    <text
      x="-2"
      y="9"
      text-anchor="middle"
      font-family="'Chakra Petch', 'Black Ops One', sans-serif"
      font-weight="800"
      font-style="italic"
      font-size="22"
      letter-spacing="4"
      fill="#FFD60A"
    >CLIFF EDGE <tspan fill="#06B6D4">100m</tspan></text>
  </g>
</svg>`.trim();
}

function wrapEventSvg(inner: string): string {
  return `<svg class="cr-ev-icon-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
}

const EVENT_ICON_SVGS: Record<EventIconType, string> = {
  // E01: 12-car pileup
  cars: wrapEventSvg(`
    <rect x="3" y="24" width="22" height="12" rx="3" fill="#FFD60A" stroke="#181520" stroke-width="2.6"/>
    <path d="M7,24 L10,17 L20,17 L23,24 Z" fill="#38BDF8" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <rect x="21" y="26" width="23" height="11" rx="3" fill="#EF233C" stroke="#181520" stroke-width="2.6"/>
    <path d="M25,26 L28,19 L37,19 L41,26 Z" fill="#FFFBEB" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="10" cy="37" r="4" fill="#181520"/><circle cx="29" cy="38" r="4" fill="#181520"/><circle cx="39" cy="38" r="4" fill="#181520"/>
    <polygon points="22,13 25,6 28,13 35,11 30,17 34,22 27,20 23,25 22,18 16,16" fill="#FF9F1C" stroke="#181520" stroke-width="2" stroke-linejoin="round"/>
  `),

  // E02: Giant Condor
  bird: wrapEventSvg(`
    <path d="M4,16 C12,8 20,14 24,21 C28,14 36,8 44,16 C38,20 33,24 29,26 L24,33 L19,26 C15,24 10,20 4,16 Z" fill="#9A3412" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="24" cy="18" r="5" fill="#FFFBEB" stroke="#181520" stroke-width="2.4"/>
    <polygon points="24,20 20,27 28,27" fill="#FFD60A" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M18,33 L15,40 M21,33 L20,40 M30,33 L33,40 M27,33 L28,40" stroke="#FFD60A" stroke-width="2.6" stroke-linecap="round"/>
    <rect x="16" y="38" width="16" height="6" rx="2" fill="#EF233C" stroke="#181520" stroke-width="2.2"/>
  `),

  // E03: Conveyor Belt Highway
  conveyor: wrapEventSvg(`
    <rect x="4" y="24" width="40" height="14" rx="7" fill="#334155" stroke="#181520" stroke-width="2.8"/>
    <circle cx="12" cy="31" r="4" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <circle cx="24" cy="31" r="4" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <circle cx="36" cy="31" r="4" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <polyline points="10,12 18,16 10,20" fill="none" stroke="#EF233C" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="21,12 29,16 21,20" fill="none" stroke="#FFD60A" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="32,12 40,16 32,20" fill="none" stroke="#EF233C" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  // E04: Giant Mole with hard-hat
  mole: wrapEventSvg(`
    <path d="M11,40 L11,24 C11,15 37,15 37,24 L37,40 Z" fill="#78350F" stroke="#181520" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M10,21 C10,10 38,10 38,21 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="21" y="11" width="6" height="6" rx="1" fill="#FFFBEB" stroke="#181520" stroke-width="2"/>
    <ellipse cx="24" cy="29" rx="5.5" ry="4" fill="#FDA4AF" stroke="#181520" stroke-width="2.2"/>
    <circle cx="18" cy="25" r="2" fill="#181520"/><circle cx="30" cy="25" r="2" fill="#181520"/>
    <path d="M5,40 L13,36 L19,41 L29,37 L35,41 L43,40" fill="none" stroke="#B45309" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  // E05: Rear Meteor
  meteor: wrapEventSvg(`
    <path d="M38,6 L24,14 L31,17 L18,24 L27,26 L20,36 L38,27 L34,20 L44,14 Z" fill="#FF6B00" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="18" cy="31" r="11" fill="#EF233C" stroke="#181520" stroke-width="2.8"/>
    <circle cx="18" cy="31" r="8" fill="#7F1D1D"/>
    <circle cx="15" cy="28" r="2.5" fill="#FCA5A5"/>
    <circle cx="22" cy="34" r="2" fill="#FCA5A5"/>
  `),

  // E06: Magnet Helicopter
  heli: wrapEventSvg(`
    <line x1="8" y1="9" x2="40" y2="9" stroke="#181520" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="24" y1="9" x2="24" y2="14" stroke="#181520" stroke-width="2.8"/>
    <rect x="13" y="14" width="22" height="11" rx="5.5" fill="#06B6D4" stroke="#181520" stroke-width="2.6"/>
    <line x1="35" y1="19" x2="44" y2="17" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
    <line x1="24" y1="25" x2="24" y2="30" stroke="#181520" stroke-width="2.4"/>
    <path d="M16,30 L16,38 C16,43 32,43 32,38 L32,30 L27,30 L27,37 C27,39 21,39 21,37 L21,30 Z" fill="#EF233C" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <rect x="16" y="30" width="5" height="4" fill="#FFFBEB" stroke="#181520" stroke-width="1.8"/>
    <rect x="27" y="30" width="5" height="4" fill="#FFFBEB" stroke="#181520" stroke-width="1.8"/>
  `),

  // E07: Runaway Steam Train
  train: wrapEventSvg(`
    <path d="M12,12 C12,8 18,7 20,10 C23,6 30,8 29,12 Z" fill="#E2E8F0" stroke="#181520" stroke-width="2.2"/>
    <rect x="10" y="15" width="7" height="9" fill="#EF233C" stroke="#181520" stroke-width="2.4"/>
    <rect x="24" y="14" width="16" height="20" rx="2" fill="#1E293B" stroke="#181520" stroke-width="2.6"/>
    <rect x="8" y="23" width="20" height="11" rx="2" fill="#EF233C" stroke="#181520" stroke-width="2.6"/>
    <rect x="28" y="18" width="8" height="7" rx="1" fill="#FFD60A" stroke="#181520" stroke-width="2"/>
    <polygon points="8,34 3,40 10,40" fill="#FFD60A" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="15" cy="38" r="4.2" fill="#FFD60A" stroke="#181520" stroke-width="2.4"/>
    <circle cx="26" cy="38" r="4.2" fill="#FFD60A" stroke="#181520" stroke-width="2.4"/>
    <circle cx="36" cy="38" r="4.2" fill="#FFD60A" stroke="#181520" stroke-width="2.4"/>
  `),

  // E08: Seesaw Highway
  seesaw: wrapEventSvg(`
    <polygon points="24,27 15,42 33,42" fill="#FFD60A" stroke="#181520" stroke-width="2.8" stroke-linejoin="round"/>
    <g transform="translate(24, 25) rotate(18)">
      <rect x="-20" y="-4" width="40" height="6" rx="2" fill="#475569" stroke="#181520" stroke-width="2.6"/>
      <rect x="5" y="-12" width="12" height="8" rx="2" fill="#EF233C" stroke="#181520" stroke-width="2.2"/>
    </g>
  `),

  // E09: Sheep Stampede
  sheep: wrapEventSvg(`
    <path d="M14,17 C14,11 22,10 24,14 C27,10 35,12 34,17 C39,18 40,25 36,28 C38,33 32,37 27,35 C24,38 17,37 16,34 C10,35 8,29 11,25 C8,21 10,16 14,17 Z" fill="#FFFBEB" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <ellipse cx="31" cy="24" rx="6" ry="7" fill="#334155" stroke="#181520" stroke-width="2.4"/>
    <ellipse cx="26" cy="21" rx="3.5" ry="2" fill="#334155" stroke="#181520" stroke-width="2"/>
    <circle cx="33" cy="22" r="1.6" fill="#FFFBEB"/>
    <line x1="18" y1="35" x2="18" y2="42" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
    <line x1="27" y1="35" x2="27" y2="42" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
  `),

  // E10: Thermal Geyser
  geyser: wrapEventSvg(`
    <path d="M20,40 L21,21 C18,16 11,16 9,11 C15,7 21,9 24,13 C27,9 33,7 39,11 C37,16 30,16 27,21 L28,40 Z" fill="#38BDF8" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="17" y="6" width="14" height="7" rx="2" transform="rotate(-12 24 9)" fill="#EF233C" stroke="#181520" stroke-width="2.2"/>
    <path d="M6,41 L18,37 L30,37 L42,41 Z" fill="#B45309" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
  `),

  // E11: Bulldozer Crew
  bulldozer: wrapEventSvg(`
    <rect x="8" y="18" width="20" height="14" rx="2" fill="#FFD60A" stroke="#181520" stroke-width="2.6"/>
    <rect x="13" y="11" width="12" height="9" rx="1.5" fill="#38BDF8" stroke="#181520" stroke-width="2.4"/>
    <rect x="6" y="31" width="24" height="9" rx="4.5" fill="#334155" stroke="#181520" stroke-width="2.6"/>
    <path d="M28,27 L36,23 L36,37 L43,39 L44,20 L37,18" fill="#FFD60A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
  `),

  // E12: Giant Tongue Road
  tongue: wrapEventSvg(`
    <path d="M6,28 C12,26 36,26 42,28 C40,38 28,42 24,42 C20,42 8,38 6,28 Z" fill="#7F1D1D" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M14,27 C14,15 34,12 36,24 C38,35 28,43 21,39 C15,36 14,31 14,27 Z" fill="#FB7185" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M24,18 C26,24 25,31 23,36" fill="none" stroke="#BE123C" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="14" cy="12" r="4" fill="#FFFBEB" stroke="#181520" stroke-width="2.2"/><circle cx="15" cy="12" r="1.6" fill="#181520"/>
    <circle cx="34" cy="12" r="4" fill="#FFFBEB" stroke="#181520" stroke-width="2.2"/><circle cx="33" cy="12" r="1.6" fill="#181520"/>
  `),

  // E13: Cliff Bowling Strike
  bowling: wrapEventSvg(`
    <path d="M30,8 C27,8 26,12 28,16 C25,21 24,30 27,38 L37,38 C40,30 39,21 36,16 C38,12 37,8 34,8 Z" fill="#FFFBEB" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <line x1="27" y1="18" x2="37" y2="18" stroke="#EF233C" stroke-width="3"/>
    <circle cx="17" cy="29" r="11" fill="#1E293B" stroke="#181520" stroke-width="2.8"/>
    <circle cx="14" cy="25" r="1.8" fill="#FFFBEB"/><circle cx="19" cy="24" r="1.8" fill="#FFFBEB"/><circle cx="17" cy="29" r="1.8" fill="#FFFBEB"/>
  `),

  // E14: Desert Tornado
  tornado: wrapEventSvg(`
    <ellipse cx="25" cy="11" rx="16" ry="4.5" fill="#94A3B8" stroke="#181520" stroke-width="2.6"/>
    <ellipse cx="23" cy="19" rx="12" ry="3.8" fill="#CBD5E1" stroke="#181520" stroke-width="2.5"/>
    <ellipse cx="26" cy="27" rx="8.5" ry="3.2" fill="#94A3B8" stroke="#181520" stroke-width="2.4"/>
    <ellipse cx="22" cy="34" rx="5.5" ry="2.5" fill="#CBD5E1" stroke="#181520" stroke-width="2.3"/>
    <circle cx="24" cy="41" r="2.5" fill="#64748B" stroke="#181520" stroke-width="2.2"/>
    <rect x="34" y="13" width="8" height="5" rx="1.5" transform="rotate(24 38 15)" fill="#EF233C" stroke="#181520" stroke-width="2"/>
  `),

  // E15: UFO Claw Machine
  ufo: wrapEventSvg(`
    <polygon points="18,20 10,42 38,42 30,20" fill="#06B6D4" opacity="0.45"/>
    <path d="M15,16 C15,8 33,8 33,16 Z" fill="#38BDF8" stroke="#181520" stroke-width="2.5"/>
    <ellipse cx="24" cy="18" rx="18" ry="6" fill="#CBD5E1" stroke="#181520" stroke-width="2.6"/>
    <circle cx="14" cy="18" r="2" fill="#FFD60A"/><circle cx="24" cy="19" r="2" fill="#FFD60A"/><circle cx="34" cy="18" r="2" fill="#FFD60A"/>
    <path d="M24,24 L24,30 M24,30 L18,35 L20,39 M24,30 L30,35 L28,39" fill="none" stroke="#181520" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  // E16: Giant Golf Shot
  golf: wrapEventSvg(`
    <polygon points="20,33 28,33 25,43 23,43" fill="#FFFBEB" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
    <rect x="16" y="24" width="16" height="8" rx="3" fill="#EF233C" stroke="#181520" stroke-width="2.4"/>
    <line x1="39" y1="6" x2="29" y2="28" stroke="#181520" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M29,28 L38,26 C42,26 43,32 37,33 L28,32 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
  `),

  // E17: Hyper Airbag Balloon
  airbag: wrapEventSvg(`
    <circle cx="24" cy="19" r="13" fill="#FFFBEB" stroke="#181520" stroke-width="2.8"/>
    <path d="M18,13 C20,10 25,10 28,12" fill="none" stroke="#94A3B8" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="14" y="32" width="20" height="8" rx="2.5" fill="#EF233C" stroke="#181520" stroke-width="2.5"/>
    <circle cx="18" cy="41" r="3" fill="#181520"/><circle cx="30" cy="41" r="3" fill="#181520"/>
  `),

  // E18: Road Mega-Spring
  spring: wrapEventSvg(`
    <rect x="13" y="7" width="22" height="8" rx="2.5" transform="rotate(-10 24 11)" fill="#EF233C" stroke="#181520" stroke-width="2.5"/>
    <path d="M16,18 L32,21 L15,26 L33,29 L15,34 L33,37" fill="none" stroke="#FFD60A" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16,18 L32,21 L15,26 L33,29 L15,34 L33,37" fill="none" stroke="#181520" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="10" y="38" width="28" height="5" rx="1.5" fill="#475569" stroke="#181520" stroke-width="2.4"/>
  `),

  // E19: Giant Crocodile Road
  croc: wrapEventSvg(`
    <path d="M5,24 L38,13 L41,19 L18,26 L42,29 L40,36 L5,34 Z" fill="#16A34A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <polygon points="24,19 26,23 29,18" fill="#FFFBEB"/><polygon points="32,16 34,20 37,15" fill="#FFFBEB"/>
    <polygon points="26,28 28,24 30,29" fill="#FFFBEB"/><polygon points="34,29 36,25 38,30" fill="#FFFBEB"/>
    <circle cx="14" cy="20" r="3.5" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <line x1="14" y1="18" x2="14" y2="22" stroke="#181520" stroke-width="2"/>
  `),

  // E20: Domino Monolith Chain
  domino: wrapEventSvg(`
    <rect x="6" y="18" width="8" height="22" rx="1.5" transform="rotate(14 10 29)" fill="#CBD5E1" stroke="#181520" stroke-width="2.4"/>
    <rect x="17" y="16" width="9" height="24" rx="1.5" transform="rotate(28 21 28)" fill="#94A3B8" stroke="#181520" stroke-width="2.4"/>
    <rect x="30" y="30" width="13" height="9" rx="2" fill="#EF233C" stroke="#181520" stroke-width="2.4"/>
    <circle cx="34" cy="40" r="2.8" fill="#181520"/><circle cx="40" cy="40" r="2.8" fill="#181520"/>
  `),

  // E21: Curling Sweepers on Ice
  curling: wrapEventSvg(`
    <rect x="4" y="35" width="40" height="7" rx="3" fill="#38BDF8" stroke="#181520" stroke-width="2.4"/>
    <ellipse cx="18" cy="29" rx="10" ry="6" fill="#64748B" stroke="#181520" stroke-width="2.6"/>
    <path d="M13,23 L13,19 L22,19" fill="none" stroke="#EF233C" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="39" y1="8" x2="31" y2="31" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
    <rect x="26" y="30" width="11" height="5" rx="1.5" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
  `),

  // E22: Premature Crowd Toss (胴上げ)
  crowd: wrapEventSvg(`
    <rect x="11" y="9" width="26" height="10" rx="3" transform="rotate(-8 24 14)" fill="#EF233C" stroke="#181520" stroke-width="2.6"/>
    <circle cx="16" cy="20" r="3" fill="#181520"/><circle cx="32" cy="18" r="3" fill="#181520"/>
    <circle cx="12" cy="31" r="4" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <path d="M7,42 L12,35 L17,42 M8,26 L12,34 L16,26" fill="none" stroke="#181520" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="24" cy="30" r="4" fill="#38BDF8" stroke="#181520" stroke-width="2.2"/>
    <path d="M19,42 L24,34 L29,42 M20,25 L24,33 L28,25" fill="none" stroke="#181520" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="36" cy="31" r="4" fill="#FB7185" stroke="#181520" stroke-width="2.2"/>
    <path d="M31,42 L36,35 L41,42 M32,26 L36,34 L40,26" fill="none" stroke="#181520" stroke-width="2.5" stroke-linecap="round"/>
  `),

  // E23: Cruel Canyon Tailwind
  wind: wrapEventSvg(`
    <path d="M6,16 L31,16 C36,16 37,10 32,10 C29,10 28,12 29,13" fill="none" stroke="#38BDF8" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M4,24 L38,24 C43,24 44,17 39,17" fill="none" stroke="#06B6D4" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M9,32 L29,32 C34,32 35,39 30,39 C27,39 26,37 27,36" fill="none" stroke="#38BDF8" stroke-width="3.2" stroke-linecap="round"/>
  `),

  // E24: Banana Peel Chain
  banana: wrapEventSvg(`
    <path d="M24,10 C27,10 28,18 27,23 C33,26 40,32 42,36 C35,38 28,34 25,29 C22,35 15,40 8,37 C11,32 17,27 21,23 C21,18 21,10 24,10 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="22" y="7" width="4" height="4" rx="1" fill="#78350F" stroke="#181520" stroke-width="1.8"/>
  `),

  // E25: Tourist Camera Selfie Push
  camera: wrapEventSvg(`
    <rect x="6" y="15" width="36" height="24" rx="4" fill="#334155" stroke="#181520" stroke-width="2.8"/>
    <path d="M16,15 L19,10 L29,10 L32,15 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="24" cy="27" r="8" fill="#38BDF8" stroke="#181520" stroke-width="2.6"/>
    <circle cx="24" cy="27" r="3.5" fill="#FFFBEB"/>
    <polygon points="38,6 40,11 45,12 40,14 39,19 37,14 32,12 37,11" fill="#FFD60A" stroke="#181520" stroke-width="1.6" stroke-linejoin="round"/>
  `),

  // E26: Delayed Crumbling Cliff
  crumble: wrapEventSvg(`
    <path d="M4,22 L25,22 L22,30 L26,38 L4,38 Z" fill="#B45309" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <g transform="translate(33, 30) rotate(24)">
      <polygon points="-7,-8 9,-8 7,8 -5,10" fill="#D97706" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="-5" y="-15" width="12" height="7" rx="1.5" fill="#EF233C" stroke="#181520" stroke-width="2.2"/>
    </g>
  `),

  // E27: Seat Recline Sigh
  seat: wrapEventSvg(`
    <path d="M22,12 L12,29 L31,32" fill="none" stroke="#EF233C" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22,12 L12,29 L31,32" fill="none" stroke="#181520" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="24" cy="9" r="3.5" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
    <path d="M30,11 C36,13 38,18 38,23" fill="none" stroke="#38BDF8" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3 3"/>
    <polyline points="35,21 38,24 41,20" fill="none" stroke="#38BDF8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="10" y1="38" x2="34" y2="38" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
  `),

  // E28: Blue Butterfly (0.1g tragedy)
  butterfly: wrapEventSvg(`
    <path d="M24,22 C16,9 6,12 8,22 C9,27 16,27 22,25 C15,28 11,36 17,39 C21,41 23,35 24,29 Z" fill="#38BDF8" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M24,22 C32,9 42,12 40,22 C39,27 32,27 26,25 C33,28 37,36 31,39 C27,41 25,35 24,29 Z" fill="#06B6D4" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <line x1="24" y1="15" x2="24" y2="35" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
    <path d="M24,16 L20,10 M24,16 L28,10" stroke="#181520" stroke-width="2" stroke-linecap="round"/>
  `),

  // E29: Reverse Gear Springboard
  reverse: wrapEventSvg(`
    <rect x="8" y="8" width="32" height="32" rx="6" fill="#FFD60A" stroke="#181520" stroke-width="2.8"/>
    <path d="M34,29 L17,29 L17,34 L9,26 L17,18 L17,23 L34,23 Z" fill="#EF233C" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
    <text x="29" y="19" text-anchor="middle" font-family="'Chakra Petch', sans-serif" font-weight="800" font-size="11" fill="#181520">REV</text>
  `),

  // E30: Horn Angry Boulder
  horn: wrapEventSvg(`
    <path d="M10,21 L18,21 L31,12 L31,36 L18,27 L10,27 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="9" cy="24" r="4" fill="#EF233C" stroke="#181520" stroke-width="2.4"/>
    <path d="M35,17 C39,20 39,28 35,31" fill="none" stroke="#EF233C" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M39,13 C45,18 45,30 39,35" fill="none" stroke="#EF233C" stroke-width="2.8" stroke-linecap="round"/>
  `),

  // E31: Pumping Brake Bunny-Hop
  bounce: wrapEventSvg(`
    <rect x="14" y="9" width="20" height="9" rx="3" transform="rotate(-12 24 13)" fill="#EF233C" stroke="#181520" stroke-width="2.5"/>
    <circle cx="18" cy="20" r="3" fill="#181520"/><circle cx="30" cy="18" r="3" fill="#181520"/>
    <path d="M8,38 Q16,22 24,38 Q32,22 40,38" fill="none" stroke="#FFD60A" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M8,38 Q16,22 24,38 Q32,22 40,38" fill="none" stroke="#181520" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="4 4"/>
  `),

  // E32: Tire Overheat Fire Rocket
  fire: wrapEventSvg(`
    <path d="M6,27 C12,17 20,16 26,18 C22,22 23,25 28,26 C22,33 13,34 6,27 Z" fill="#FF6B00" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M12,26 C16,21 21,21 24,23 C20,27 16,29 12,26 Z" fill="#FFD60A"/>
    <circle cx="32" cy="26" r="10" fill="#1E293B" stroke="#181520" stroke-width="2.8"/>
    <circle cx="32" cy="26" r="4.5" fill="#EF233C" stroke="#181520" stroke-width="2"/>
  `),

  // E33: Start Gate Arch Slap
  gate: wrapEventSvg(`
    <rect x="9" y="14" width="6" height="28" fill="#CBD5E1" stroke="#181520" stroke-width="2.5"/>
    <rect x="33" y="14" width="6" height="28" fill="#CBD5E1" stroke="#181520" stroke-width="2.5"/>
    <rect x="6" y="8" width="36" height="11" rx="2" fill="#FFD60A" stroke="#181520" stroke-width="2.6"/>
    <rect x="10" y="11" width="6" height="5" fill="#181520"/>
    <rect x="21" y="11" width="6" height="5" fill="#181520"/>
    <rect x="32" y="11" width="6" height="5" fill="#181520"/>
  `),

  // E34: Lucky 77.7m Slot Jackpot
  slot: wrapEventSvg(`
    <rect x="5" y="12" width="34" height="26" rx="4" fill="#EF233C" stroke="#181520" stroke-width="2.8"/>
    <rect x="9" y="17" width="26" height="14" rx="2" fill="#FFFBEB" stroke="#181520" stroke-width="2.2"/>
    <text x="22" y="28" text-anchor="middle" font-family="'Chakra Petch', sans-serif" font-weight="900" font-size="13" fill="#EF233C">777</text>
    <line x1="41" y1="28" x2="43" y2="14" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
    <circle cx="43" cy="12" r="3.5" fill="#FFD60A" stroke="#181520" stroke-width="2.2"/>
  `),

  // E35: Brake Too Late Skid Over Cliff
  skid: wrapEventSvg(`
    <path d="M5,32 L28,32 L24,43 L5,43 Z" fill="#B45309" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
    <line x1="7" y1="29" x2="25" y2="29" stroke="#181520" stroke-width="3" stroke-dasharray="4 3"/>
    <g transform="translate(31, 23) rotate(32)">
      <rect x="-10" y="-5" width="20" height="9" rx="2.5" fill="#EF233C" stroke="#181520" stroke-width="2.4"/>
      <circle cx="-5" cy="5" r="3" fill="#181520"/><circle cx="6" cy="5" r="3" fill="#181520"/>
    </g>
  `),

  // E36: True Clear Miracle Crown
  crown: wrapEventSvg(`
    <polygon points="6,35 9,15 18,24 24,10 30,24 39,15 42,35" fill="#FFD60A" stroke="#181520" stroke-width="2.8" stroke-linejoin="round"/>
    <rect x="7" y="35" width="34" height="6" rx="2" fill="#FF9F1C" stroke="#181520" stroke-width="2.6"/>
    <circle cx="24" cy="27" r="3" fill="#EF233C" stroke="#181520" stroke-width="1.8"/>
    <circle cx="14" cy="29" r="2.2" fill="#06B6D4" stroke="#181520" stroke-width="1.6"/>
    <circle cx="34" cy="29" r="2.2" fill="#06B6D4" stroke="#181520" stroke-width="1.6"/>
  `),
};

export function getEventIconSvg(iconType: EventIconType): string {
  return EVENT_ICON_SVGS[iconType];
}

const UI_ICON_SVGS: Record<UiIconName, string> = {
  brakePedal: `
    <svg class="cr-ui-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M20,4 L28,4 L27,15 L21,15 Z" fill="#64748B" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="8" y="14" width="32" height="28" rx="6" fill="#CBD5E1" stroke="#181520" stroke-width="3"/>
      <rect x="12" y="19" width="24" height="4" rx="2" fill="#181520"/>
      <rect x="12" y="26" width="24" height="4" rx="2" fill="#181520"/>
      <rect x="12" y="33" width="24" height="4" rx="2" fill="#181520"/>
    </svg>`.trim(),

  hornIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M6,13 L12,13 L21,7 L21,25 L12,19 L6,19 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="6" cy="16" r="3" fill="#EF233C" stroke="#181520" stroke-width="2"/>
      <path d="M24,11 C27,13 27,19 24,21" fill="none" stroke="#FFFBEB" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M27,8 C31,12 31,20 27,24" fill="none" stroke="#FFD60A" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`.trim(),

  bookIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M4,7 C9,5 14,6 16,9 C18,6 23,5 28,7 L28,25 C23,23 18,24 16,27 C14,24 9,23 4,25 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="16" y1="9" x2="16" y2="27" stroke="#181520" stroke-width="2.4"/>
      <line x1="7" y1="12" x2="13" y2="12" stroke="#181520" stroke-width="2" stroke-linecap="round"/>
      <line x1="7" y1="17" x2="13" y2="17" stroke="#181520" stroke-width="2" stroke-linecap="round"/>
      <line x1="19" y1="12" x2="25" y2="12" stroke="#EF233C" stroke-width="2" stroke-linecap="round"/>
      <line x1="19" y1="17" x2="25" y2="17" stroke="#181520" stroke-width="2" stroke-linecap="round"/>
    </svg>`.trim(),

  volumeOn: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="5,12 11,12 18,6 18,26 11,20 5,20" fill="#FFFBEB" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M22,11 C25,13.5 25,18.5 22,21" fill="none" stroke="#FFD60A" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M25,7.5 C30,12 30,20 25,24.5" fill="none" stroke="#06B6D4" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`.trim(),

  volumeOff: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="5,12 11,12 18,6 18,26 11,20 5,20" fill="#94A3B8" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="22" y1="11" x2="29" y2="21" stroke="#EF233C" stroke-width="3" stroke-linecap="round"/>
      <line x1="29" y1="11" x2="22" y2="21" stroke="#EF233C" stroke-width="3" stroke-linecap="round"/>
    </svg>`.trim(),

  musicIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12,23 L12,8 L25,5 L25,20" fill="none" stroke="#FFD60A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="9" cy="23" r="4" fill="#06B6D4" stroke="#181520" stroke-width="2"/>
      <circle cx="22" cy="20" r="4" fill="#06B6D4" stroke="#181520" stroke-width="2"/>
    </svg>`.trim(),

  musicOff: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12,23 L12,8 L25,5 L25,20" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="9" cy="23" r="4" fill="#64748B" stroke="#181520" stroke-width="2"/>
      <circle cx="22" cy="20" r="4" fill="#64748B" stroke="#181520" stroke-width="2"/>
      <line x1="6" y1="6" x2="27" y2="27" stroke="#EF233C" stroke-width="3" stroke-linecap="round"/>
    </svg>`.trim(),

  retryIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M25,16 A9,9 0 1,1 22,9" fill="none" stroke="#181520" stroke-width="5.2" stroke-linecap="round"/>
      <path d="M25,16 A9,9 0 1,1 22,9" fill="none" stroke="#FFFBEB" stroke-width="2.8" stroke-linecap="round"/>
      <polygon points="24,4 26,13 17,11" fill="#FFFBEB" stroke="#181520" stroke-width="2" stroke-linejoin="round"/>
    </svg>`.trim(),

  trophyIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M9,6 L23,6 L21,17 C20,21 12,21 11,17 Z" fill="#FFD60A" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M9,8 L5,8 C5,13 7,15 10,15 M23,8 L27,8 C27,13 25,15 22,15" fill="none" stroke="#FFD60A" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="14" y="20" width="4" height="5" fill="#FFD60A" stroke="#181520" stroke-width="2"/>
      <rect x="10" y="25" width="12" height="3.5" rx="1" fill="#FF9F1C" stroke="#181520" stroke-width="2"/>
    </svg>`.trim(),

  lockIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16,22 L16,15 C16,9.5 32,9.5 32,15 L32,22" fill="none" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
      <rect x="11" y="21" width="26" height="20" rx="4" fill="#334155" stroke="#181520" stroke-width="2.8"/>
      <text x="24" y="36" text-anchor="middle" font-family="'Dela Gothic One', sans-serif" font-size="14" fill="#FFD60A">?</text>
    </svg>`.trim(),

  warningIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="16,4 29,27 3,27" fill="#FFD60A" stroke="#181520" stroke-width="2.6" stroke-linejoin="round"/>
      <line x1="16" y1="12" x2="16" y2="20" stroke="#181520" stroke-width="3" stroke-linecap="round"/>
      <circle cx="16" cy="24" r="1.8" fill="#181520"/>
    </svg>`.trim(),

  closeIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="8" y1="8" x2="24" y2="24" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>
      <line x1="24" y1="8" x2="8" y2="24" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>
    </svg>`.trim(),

  flagIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="7" y1="5" x2="7" y2="28" stroke="#FFD60A" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M7,6 L26,6 L23,13 L26,20 L7,20 Z" fill="#EF233C" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="10" y="9" width="4" height="4" fill="#FFFBEB"/>
      <rect x="18" y="9" width="4" height="4" fill="#FFFBEB"/>
      <rect x="14" y="13" width="4" height="4" fill="#FFFBEB"/>
    </svg>`.trim(),

  homeIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="16,5 28,15 24,15 24,26 8,26 8,15 4,15" fill="#FFFBEB" stroke="#181520" stroke-width="2.4" stroke-linejoin="round"/>
      <rect x="13" y="18" width="6" height="8" fill="#EF233C" stroke="#181520" stroke-width="1.8"/>
    </svg>`.trim(),

  sparkIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="16,2 19.5,11 29,11.5 21.5,17.5 24,27 16,21.5 8,27 10.5,17.5 3,11.5 12.5,11" fill="#FFD60A" stroke="#181520" stroke-width="2.2" stroke-linejoin="round"/>
    </svg>`.trim(),

  resetIcon: `
    <svg class="cr-ui-svg" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M8.5,12.5 A9,9 0 1,1 9,21" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      <polygon points="4.5,8.5 12.5,8.5 8.5,15.5" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
    </svg>`.trim(),
};

export function getUiIconSvg(name: UiIconName): string {
  return UI_ICON_SVGS[name];
}
