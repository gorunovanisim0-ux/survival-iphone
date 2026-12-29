export type WeaponId = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'railgun';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  category: string;
  description: string;
  requiresWeaponId: WeaponId | null;
  craftCashCost: number;
  craftScrapCost: number;
  baseDamage: number;
  fireIntervalMs: number;
  bulletSpeed: number;
  pellets: number;
  spreadRad: number;
  pierce: number;
  range: number;
  color: string;
}

export interface WeaponProgress {
  unlocked: boolean;
  level: number;
}

export interface SkillTreeState {
  maxHpLevel: number;
  speedLevel: number;
  armorLevel: number;
  critLevel: number;
  scavengeLevel: number;
  regenLevel: number;
}

export type BaseStageId = 0 | 1 | 2 | 3 | 4;

export interface BaseStageDef {
  stage: BaseStageId;
  title: string;
  subtitle: string;
  description: string;
  cashCost: number;
  scrapCost: number;
  safeRadius: number;
  turretCount: number;
  turretDamage: number;
  turretFireMs: number;
}

export type ZombieType =
  | 'walker'
  | 'runner'
  | 'armored'
  | 'spitter'
  | 'exploder'
  | 'boss';

export interface ZombieEntity {
  id: string;
  type: ZombieType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  rewardCash: number;
  rewardScrap: number;
  walkPhase: number;
  hitFlash: number;
  attackCooldown: number;
  rangedCooldown?: number;
  isBounty?: boolean;
}

export interface BulletEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  pierceLeft: number;
  life: number;
  color: string;
  fromTurret?: boolean;
  fromEnemy?: boolean;
  explosive?: boolean;
}

export interface ExplosiveBarrel {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

export interface ParticleEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  decay: number;
}

export interface ShockwaveRing {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
}

export interface DashGhost {
  id: string;
  x: number;
  y: number;
  alpha: number;
}

export interface ArtilleryStrike {
  id: string;
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
}

export type RandomEventType =
  | 'airdrop'
  | 'blood_moon'
  | 'bounty'
  | 'artillery'
  | 'overcharge'
  | 'barrel_convoy';

export interface ActiveRandomEvent {
  id: string;
  type: RandomEventType;
  title: string;
  subtitle: string;
  accentColor: string;
  timeLeftMs: number;
  maxDurationMs: number;
  targetX?: number;
  targetY?: number;
  captureProgress?: number; // 0..1 for airdrop or power cell
  bountyZombieId?: string;
}

export interface LootDrop {
  id: string;
  x: number;
  y: number;
  cash: number;
  scrap: number;
  medkit?: boolean;
  life: number;
}

export interface FloatingPopup {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
}

export interface PracticeTarget {
  id: string;
  x: number;
  y: number;
  hitTimer: number;
}

export interface GameSettings {
  hapticsEnabled: boolean;
  gyroEnabled: boolean;
  showDamageNumbers: boolean;
  autoWaveFlow: boolean;
  joystickSensitivity: number;
}

export interface SaveGameData {
  hasActiveSave: boolean;
  wave: number;
  bestWave: number;
  eventsCompleted: number;
  cash: number;
  scrap: number;
  totalKills: number;
  equippedWeaponId: WeaponId;
  weapons: Record<WeaponId, WeaponProgress>;
  skills: SkillTreeState;
  baseStage: BaseStageId;
  turretUpgradeLevel: number;
  settings: GameSettings;
  savedAt: number;
}
