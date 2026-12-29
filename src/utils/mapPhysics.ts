import { BASE_CENTER_X, BASE_CENTER_Y, MAP_SIZE } from '../constants/gameData';
import { BaseStageId } from '../types/game';

// Courtyard Circular Barricade Wall (Center Stone Polygon at 1300, 1300)
export const WALL_INNER_R = 198;
export const WALL_OUTER_R = 270;
export const WALL_MID_R = (WALL_INNER_R + WALL_OUTER_R) / 2;
export const GATE_HALF_WIDTH = 56;

// East River Barrier (Impassable water channel EXCEPT across the Wooden Bridge!)
const RIVER_MIN_X = 1975;
const RIVER_MAX_X = 2165;
const BRIDGE_MIN_Y = 1230;
const BRIDGE_MAX_Y = 1368;

export interface LandmarkZone {
  id: string;
  name: string;
  x: number;
  y: number;
}

export const MAP_LANDMARKS: LandmarkZone[] = [
  { id: 'center', name: 'Центральный полигон', x: BASE_CENTER_X, y: BASE_CENTER_Y },
  { id: 'helipad', name: 'Вертолётная площадка', x: 1300, y: 500 },
  { id: 'village', name: 'Заброшенная деревня', x: 1300, y: 2040 },
  { id: 'bridge', name: 'Речной мост и бункер', x: 2215, y: 1300 },
  { id: 'lumber', name: 'Лесопилка и радиовышка', x: 545, y: 1300 },
  { id: 'camp', name: 'Лагерь разведчика', x: 650, y: 690 },
  { id: 'cache', name: 'Заросший тайник', x: 675, y: 1965 },
  { id: 'dock', name: 'Пристань у реки', x: 1845, y: 1980 },
];

export const EVENT_SPAWN_POINTS: LandmarkZone[] = MAP_LANDMARKS.filter(
  (l) => l.id !== 'center'
);

export function getCurrentZoneName(x: number, y: number): string {
  const distCenter = Math.hypot(x - BASE_CENTER_X, y - BASE_CENTER_Y);
  if (distCenter < 290) return 'Полигон';
  let closest = MAP_LANDMARKS[0];
  let best = 99999;
  for (const lm of MAP_LANDMARKS) {
    const d = Math.hypot(x - lm.x, y - lm.y);
    if (d < best) {
      best = d;
      closest = lm;
    }
  }
  return closest.name;
}

// Solid Circular Obstacles aligned to the 2600x2600 unified world map landmarks & cliffs
const WORLD_OBSTACLES: { x: number; y: number; r: number }[] = [
  // North Helipad 4 curved barricade arcs (leaving South road + side openings passable)
  { x: 1138, y: 358, r: 64 },
  { x: 1462, y: 358, r: 64 },
  { x: 1138, y: 638, r: 62 },
  { x: 1462, y: 638, r: 62 },
  // Parked Armored Military Truck (NW of Helipad)
  { x: 920, y: 485, r: 66 },

  // NW Granite Cliff Ridge & Scout Camp props
  { x: 340, y: 370, r: 95 },
  { x: 520, y: 265, r: 85 },
  { x: 740, y: 215, r: 78 },
  { x: 830, y: 702, r: 44 }, // Scout Tent
  { x: 716, y: 794, r: 26 }, // Stone Fire Ring

  // West Radio Tower, Generator Shed & Timber Stacks
  { x: 365, y: 1140, r: 60 }, // Radio Tower + Sandbags
  { x: 578, y: 1086, r: 54 }, // Generator Shed
  { x: 332, y: 1388, r: 48 }, // Upper Log Stack
  { x: 366, y: 1525, r: 44 }, // Lower Log Stack
  { x: 616, y: 1485, r: 42 }, // Lumber Planks

  // SW Overgrown Crate Cache & Pine Grove
  { x: 488, y: 2092, r: 74 },
  { x: 355, y: 1930, r: 52 },
  { x: 642, y: 1900, r: 50 },
  { x: 645, y: 2225, r: 50 },

  // South Ruined Village Checkpoint
  { x: 1112, y: 2032, r: 72 }, // Ruined Stone Cottage
  { x: 1515, y: 2012, r: 56 }, // Campfire & Crates
  { x: 1390, y: 2208, r: 50 }, // Rusted Sedan

  // East Concrete Bunker & Rocky Outcrops
  { x: 2348, y: 1172, r: 72 }, // Concrete Military Bunker
  { x: 1852, y: 2090, r: 44 }, // SE Dock Crates
];

export function resolveMapCollision(
  prevX: number,
  prevY: number,
  targetX: number,
  targetY: number,
  entityRadius: number,
  baseStage: BaseStageId
): { x: number; y: number } {
  // Outer forest rim bounds (keeps players & enemies out of the thick pine border frame)
  let x = Math.max(195, Math.min(MAP_SIZE - 175, targetX));
  let y = Math.max(195, Math.min(MAP_SIZE - 195, targetY));

  const dx = x - BASE_CENTER_X;
  const dy = y - BASE_CENTER_Y;
  const dist = Math.hypot(dx, dy) || 0.001;

  const prevDx = prevX - BASE_CENTER_X;
  const prevDy = prevY - BASE_CENTER_Y;
  const prevDist = Math.hypot(prevDx, prevDy) || 0.001;

  // 1. Courtyard Circular Barricade Wall (Solid except 4 Gates)
  const inNorthOrSouthGate = Math.abs(dx) < GATE_HALF_WIDTH - entityRadius * 0.4;
  const inEastOrWestGate = Math.abs(dy) < GATE_HALF_WIDTH - entityRadius * 0.4;
  const inAnyGate = inNorthOrSouthGate || inEastOrWestGate;

  const minWallR = WALL_INNER_R - entityRadius;
  const maxWallR = WALL_OUTER_R + entityRadius;

  if (!inAnyGate && dist > minWallR && dist < maxWallR) {
    const wasInNSGate = Math.abs(prevDx) < GATE_HALF_WIDTH - entityRadius * 0.4;
    const wasInEWGate = Math.abs(prevDy) < GATE_HALF_WIDTH - entityRadius * 0.4;

    if (wasInNSGate) {
      x = BASE_CENTER_X + Math.sign(dx) * (GATE_HALF_WIDTH - entityRadius * 0.45);
    } else if (wasInEWGate) {
      y = BASE_CENTER_Y + Math.sign(dy) * (GATE_HALF_WIDTH - entityRadius * 0.45);
    } else if (prevDist <= WALL_MID_R) {
      const scale = minWallR / dist;
      x = BASE_CENTER_X + dx * scale;
      y = BASE_CENTER_Y + dy * scale;
    } else {
      const scale = maxWallR / dist;
      x = BASE_CENTER_X + dx * scale;
      y = BASE_CENTER_Y + dy * scale;
    }
  }

  // 2. East Forest River Barrier (Passable ONLY across the wide Wooden Bridge!)
  const onWoodenBridge = y >= BRIDGE_MIN_Y && y <= BRIDGE_MAX_Y;
  if (!onWoodenBridge && x > RIVER_MIN_X - entityRadius && x < RIVER_MAX_X + entityRadius) {
    const wasOnBridge = prevY >= BRIDGE_MIN_Y && prevY <= BRIDGE_MAX_Y;
    if (wasOnBridge) {
      // Hit bridge wooden railing — stay on bridge deck!
      y = prevY < (BRIDGE_MIN_Y + BRIDGE_MAX_Y) / 2 ? BRIDGE_MIN_Y + 2 : BRIDGE_MAX_Y - 2;
    } else if (prevX <= (RIVER_MIN_X + RIVER_MAX_X) / 2) {
      x = RIVER_MIN_X - entityRadius;
    } else {
      x = RIVER_MAX_X + entityRadius;
    }
  }

  // 3. Landmark Buildings, Vehicles, Cliffs & Rocks
  for (const col of WORLD_OBSTACLES) {
    const cdx = x - col.x;
    const cdy = y - col.y;
    const cDist = Math.hypot(cdx, cdy) || 0.001;
    const minDist = col.r + entityRadius;
    if (cDist < minDist) {
      x = col.x + (cdx / cDist) * minDist;
      y = col.y + (cdy / cDist) * minDist;
    }
  }

  // 4. Central Watchtower Post & Military Village Buildings
  if (baseStage >= 1) {
    const tdx = x - BASE_CENTER_X;
    const tdy = y - BASE_CENTER_Y;
    const tDist = Math.hypot(tdx, tdy) || 0.001;
    const towerBaseR = 24 + entityRadius;
    if (tDist < towerBaseR) {
      x = BASE_CENTER_X + (tdx / tDist) * towerBaseR;
      y = BASE_CENTER_Y + (tdy / tDist) * towerBaseR;
    }
  }

  if (baseStage >= 3) {
    const buildings = [
      { x: BASE_CENTER_X - 82, y: BASE_CENTER_Y, r: 30 },
      { x: BASE_CENTER_X + 82, y: BASE_CENTER_Y, r: 30 },
    ];
    for (const b of buildings) {
      const bdx = x - b.x;
      const bdy = y - b.y;
      const bDist = Math.hypot(bdx, bdy) || 0.001;
      const minB = b.r + entityRadius;
      if (bDist < minB) {
        x = b.x + (bdx / bDist) * minB;
        y = b.y + (bdy / bDist) * minB;
      }
    }
  }

  return { x, y };
}

export function isBulletBlockedByWall(bx: number, by: number): boolean {
  const dx = bx - BASE_CENTER_X;
  const dy = by - BASE_CENTER_Y;
  const dist = Math.hypot(dx, dy);
  if (dist > WALL_INNER_R + 6 && dist < WALL_OUTER_R - 6) {
    const inGate =
      Math.abs(dx) < GATE_HALF_WIDTH || Math.abs(dy) < GATE_HALF_WIDTH;
    if (!inGate) return true;
  }
  return false;
}

// Strategic spots for spawning explosive red fuel barrels along approaches & gates
export const BARREL_SPAWN_SLOTS: { x: number; y: number }[] = [
  { x: 1245, y: 985 },
  { x: 1355, y: 985 },
  { x: 1245, y: 1615 },
  { x: 1355, y: 1615 },
  { x: 970, y: 1245 },
  { x: 1630, y: 1355 },
  { x: 1300, y: 760 },
  { x: 1300, y: 1820 },
  { x: 765, y: 1300 },
  { x: 1850, y: 1300 },
  { x: 1185, y: 1185 },
  { x: 1415, y: 1415 },
];
