import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Gyroscope } from 'expo-sensors';
import Svg, { Circle, Ellipse, G, Line, Polygon, Rect } from 'react-native-svg';

import {
  BASE_CENTER_X,
  BASE_CENTER_Y,
  BASE_STAGES,
  COLORS,
  DEFAULT_SETTINGS,
  getWeaponStats,
  INITIAL_SKILLS_STATE,
  INITIAL_WEAPONS_STATE,
  MAP_SIZE,
  SKILL_DEFS,
  WEAPON_DEFS,
} from '../constants/gameData';
import {
  ActiveRandomEvent,
  ArtilleryStrike,
  BaseStageId,
  BulletEntity,
  DashGhost,
  ExplosiveBarrel,
  FloatingPopup,
  GameSettings,
  LootDrop,
  ParticleEntity,
  PracticeTarget,
  RandomEventType,
  SaveGameData,
  ShockwaveRing,
  SkillTreeState,
  WeaponId,
  WeaponProgress,
  ZombieEntity,
  ZombieType,
} from '../types/game';
import {
  BaseCompoundSvg,
  SurvivorSvg,
  ZombieSvg,
} from '../components/WorldEntitiesSvg';
import { WeaponIconSvg } from '../components/WeaponIconSvg';
import { EventBannerHud } from '../components/EventBannerHud';
import { CraftingAndSkillsModal } from '../components/CraftingAndSkillsModal';
import { PauseSettingsModal } from '../components/PauseSettingsModal';
import { ReviveModal } from '../components/ReviveModal';
import { MainMenuOverlay } from '../components/MainMenuOverlay';
import { loadSavedGame, persistSaveGame } from '../utils/storage';
import {
  BARREL_SPAWN_SLOTS,
  EVENT_SPAWN_POINTS,
  GATE_HALF_WIDTH,
  getCurrentZoneName,
  isBulletBlockedByWall,
  resolveMapCollision,
  WALL_MID_R,
} from '../utils/mapPhysics';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const MAP_WORLD_SOURCE = require('../../assets/map-world-unified.jpg');

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createZombieForWave(
  wave: number,
  index: number,
  override?: {
    type?: ZombieType;
    x?: number;
    y?: number;
    isBounty?: boolean;
  }
): ZombieEntity {
  const spawnAnchors = [
    { x: 1300, y: 420 }, // North Helipad road
    { x: 1300, y: 2260 }, // South Village road
    { x: 380, y: 1300 }, // West Lumber road
    { x: 2240, y: 1300 }, // East Bridge / Bunker road
    { x: 640, y: 690 }, // NW Scout camp clearing
    { x: 680, y: 1920 }, // SW Cache clearing
  ];
  const anchor = spawnAnchors[index % spawnAnchors.length];
  let x = override?.x ?? anchor.x + randomBetween(-95, 95);
  let y = override?.y ?? anchor.y + randomBetween(-95, 95);
  x = Math.max(220, Math.min(MAP_SIZE - 200, x));
  y = Math.max(220, Math.min(MAP_SIZE - 220, y));

  let type: ZombieType = override?.type ?? 'walker';
  if (!override?.type) {
    const roll = Math.random();
    const isBossSpawn =
      wave >= 3 && (index === 0 && wave % 3 === 0 || (wave >= 10 && index === 1 && wave % 3 === 0));

    if (isBossSpawn) {
      type = 'boss';
    } else if (wave >= 4 && roll < 0.14) {
      type = 'exploder';
    } else if (wave >= 3 && roll < 0.28) {
      type = 'spitter';
    } else if (wave >= 3 && roll < 0.44) {
      type = 'armored';
    } else if (wave >= 2 && roll < 0.68) {
      type = 'runner';
    }
  }

  // Smooth endless scaling (remains exciting even at Wave 50+)
  const waveScale = 1 + (wave - 1) * 0.28 + Math.max(0, wave - 10) * 0.12;
  let hp = Math.round(64 * waveScale);
  let speed = 1.9 + Math.min(1.45, wave * 0.055);
  let radius = 16;
  let damage = Math.round(14 + wave * 2.8);
  let rewardCash = Math.round(13 + wave * 2.6);
  let rewardScrap = Math.random() < 0.52 ? 2 : 1;

  if (type === 'runner') {
    hp = Math.round(44 * waveScale);
    speed = 2.95 + Math.min(1.5, wave * 0.065);
    radius = 14;
    damage = Math.round(12 + wave * 2.3);
    rewardCash = Math.round(16 + wave * 2.8);
  } else if (type === 'spitter') {
    hp = Math.round(58 * waveScale);
    speed = 1.75 + Math.min(0.8, wave * 0.04);
    radius = 16;
    damage = Math.round(15 + wave * 2.6);
    rewardCash = Math.round(22 + wave * 3.5);
    rewardScrap = 2;
  } else if (type === 'exploder') {
    hp = Math.round(54 * waveScale);
    speed = 2.35 + Math.min(1.1, wave * 0.05);
    radius = 17;
    damage = Math.round(26 + wave * 4);
    rewardCash = Math.round(24 + wave * 3.8);
    rewardScrap = 3;
  } else if (type === 'armored') {
    hp = Math.round(140 * waveScale);
    speed = 1.5 + Math.min(0.85, wave * 0.045);
    radius = 18;
    damage = Math.round(22 + wave * 3.6);
    rewardCash = Math.round(28 + wave * 4.5);
    rewardScrap = 3;
  } else if (type === 'boss') {
    hp = Math.round(420 * waveScale);
    speed = 1.42 + Math.min(0.75, wave * 0.035);
    radius = 24;
    damage = Math.round(38 + wave * 5.8);
    rewardCash = Math.round(95 + wave * 16);
    rewardScrap = 11;
  }

  if (override?.isBounty) {
    hp = Math.round(hp * 1.9);
    speed *= 1.15;
    rewardCash = Math.round(140 + wave * 32);
    rewardScrap = Math.round(20 + wave * 4);
  }

  return {
    id: `z-${Date.now()}-${index}-${Math.random()}`,
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    hp,
    maxHp: hp,
    speed,
    radius,
    damage,
    rewardCash,
    rewardScrap,
    walkPhase: Math.random() * Math.PI * 2,
    hitFlash: 0,
    attackCooldown: 0,
    rangedCooldown: Math.round(randomBetween(55, 110)),
    isBounty: override?.isBounty,
  };
}

function createWaveBarrels(count: number): ExplosiveBarrel[] {
  const shuffled = [...BARREL_SPAWN_SLOTS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count).map((slot, idx) => ({
    id: `brl-${Date.now()}-${idx}-${Math.random()}`,
    x: slot.x + randomBetween(-22, 22),
    y: slot.y + randomBetween(-22, 22),
    hp: 42,
    maxHp: 42,
    hitFlash: 0,
  }));
}

export default function TacticalSurvivalScreen() {
  const [showMainMenu, setShowMainMenu] = useState<boolean>(true);
  const [showWorkshopModal, setShowWorkshopModal] = useState<boolean>(false);
  const [showPauseModal, setShowPauseModal] = useState<boolean>(false);
  const [showReviveModal, setShowReviveModal] = useState<boolean>(false);

  const [hasActiveSave, setHasActiveSave] = useState<boolean>(false);
  const [wave, setWave] = useState<number>(1);
  const [bestWave, setBestWave] = useState<number>(1);
  const [eventsCompleted, setEventsCompleted] = useState<number>(0);
  const [wavePhase, setWavePhase] = useState<'combat' | 'polygon'>('polygon');
  const [intermissionSec, setIntermissionSec] = useState<number>(10);
  const [cash, setCash] = useState<number>(60);
  const [scrap, setScrap] = useState<number>(8);
  const [totalKills, setTotalKills] = useState<number>(0);
  const [equippedWeaponId, setEquippedWeaponId] = useState<WeaponId>('pistol');
  const [weapons, setWeapons] = useState<Record<WeaponId, WeaponProgress>>(
    INITIAL_WEAPONS_STATE
  );
  const [skills, setSkills] = useState<SkillTreeState>(INITIAL_SKILLS_STATE);
  const [baseStage, setBaseStage] = useState<BaseStageId>(0);
  const [turretUpgradeLevel, setTurretUpgradeLevel] = useState<number>(1);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);

  // Dynamic Combat HUD States
  const [comboCount, setComboCount] = useState<number>(0);
  const [overdriveCharge, setOverdriveCharge] = useState<number>(0);
  const [overdriveTimeLeftMs, setOverdriveTimeLeftMs] = useState<number>(0);
  const [overchargeTimeLeftMs, setOverchargeTimeLeftMs] = useState<number>(0);
  const [dashCooldownPct, setDashCooldownPct] = useState<number>(100);
  const [activeEvent, setActiveEvent] = useState<ActiveRandomEvent | null>(null);

  const maxHp = useMemo(
    () => 100 + (skills.maxHpLevel - 1) * 40,
    [skills.maxHpLevel]
  );
  const [playerHp, setPlayerHp] = useState<number>(100);
  const [zombiesRemainingToSpawn, setZombiesRemainingToSpawn] =
    useState<number>(0);

  const gyroRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const shakeRef = useRef<number>(0);

  const playerPosRef = useRef<{ x: number; y: number }>({
    x: BASE_CENTER_X,
    y: BASE_CENTER_Y + 38,
  });
  const playerAimDegRef = useRef<number>(0);
  const playerWalkPhaseRef = useRef<number>(0);
  const playerIsMovingRef = useRef<boolean>(false);
  const muzzleFlashTimerRef = useRef<number>(0);
  const lastPlayerShotTimeRef = useRef<number>(0);
  const lastTurretShotTimeRef = useRef<number>(0);
  const turretAimDegRef = useRef<number>(0);

  // Dash & Combo & Event Timers (Mutable Refs for 60 FPS)
  const dashFramesLeftRef = useRef<number>(0);
  const dashDirRef = useRef<{ dx: number; dy: number }>({ dx: 1, dy: 0 });
  const lastDashTimeRef = useRef<number>(0);
  const comboTimerMsRef = useRef<number>(0);
  const comboCountRef = useRef<number>(0);
  const overdriveChargeRef = useRef<number>(0);
  const overdriveMsRef = useRef<number>(0);
  const overchargeMsRef = useRef<number>(0);
  const nextEventCooldownMsRef = useRef<number>(11000);
  const artillerySpawnTimerMsRef = useRef<number>(0);
  const intermissionMsRef = useRef<number>(10000);

  const zombiesRef = useRef<ZombieEntity[]>([]);
  const bulletsRef = useRef<BulletEntity[]>([]);
  const barrelsRef = useRef<ExplosiveBarrel[]>(createWaveBarrels(5));
  const particlesRef = useRef<ParticleEntity[]>([]);
  const shockwavesRef = useRef<ShockwaveRing[]>([]);
  const dashGhostsRef = useRef<DashGhost[]>([]);
  const artilleryStrikesRef = useRef<ArtilleryStrike[]>([]);
  const lootDropsRef = useRef<LootDrop[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const practiceTargetsRef = useRef<PracticeTarget[]>([
    { id: 't-1', x: BASE_CENTER_X - 65, y: BASE_CENTER_Y - 125, hitTimer: 0 },
    { id: 't-2', x: BASE_CENTER_X, y: BASE_CENTER_Y - 140, hitTimer: 0 },
    { id: 't-3', x: BASE_CENTER_X + 65, y: BASE_CENTER_Y - 125, hitTimer: 0 },
  ]);

  const joystickRef = useRef<{
    active: boolean;
    originX: number;
    originY: number;
    dx: number;
    dy: number;
  }>({
    active: false,
    originX: 0,
    originY: 0,
    dx: 0,
    dy: 0,
  });

  const [, setFrameTick] = useState<number>(0);

  // Synced Refs
  const waveRef = useRef(wave);
  waveRef.current = wave;
  const bestWaveRef = useRef(bestWave);
  bestWaveRef.current = bestWave;
  const eventsCompletedRef = useRef(eventsCompleted);
  eventsCompletedRef.current = eventsCompleted;
  const wavePhaseRef = useRef(wavePhase);
  wavePhaseRef.current = wavePhase;
  const cashRef = useRef(cash);
  cashRef.current = cash;
  const scrapRef = useRef(scrap);
  scrapRef.current = scrap;
  const totalKillsRef = useRef(totalKills);
  totalKillsRef.current = totalKills;
  const equippedWeaponIdRef = useRef(equippedWeaponId);
  equippedWeaponIdRef.current = equippedWeaponId;
  const weaponsRef = useRef(weapons);
  weaponsRef.current = weapons;
  const skillsRef = useRef(skills);
  skillsRef.current = skills;
  const baseStageRef = useRef(baseStage);
  baseStageRef.current = baseStage;
  const turretUpgradeLevelRef = useRef(turretUpgradeLevel);
  turretUpgradeLevelRef.current = turretUpgradeLevel;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const playerHpRef = useRef(playerHp);
  playerHpRef.current = playerHp;
  const maxHpRef = useRef(maxHp);
  maxHpRef.current = maxHp;
  const toSpawnRef = useRef(zombiesRemainingToSpawn);
  toSpawnRef.current = zombiesRemainingToSpawn;
  const activeEventRef = useRef<ActiveRandomEvent | null>(activeEvent);
  activeEventRef.current = activeEvent;
  const isLoadedRef = useRef(false);

  const isPausedRef = useRef(false);
  isPausedRef.current =
    showMainMenu || showWorkshopModal || showPauseModal || showReviveModal;

  const saveCurrentProgress = useCallback(
    (overrideWave?: number, overrideCash?: number, overrideScrap?: number) => {
      if (!isLoadedRef.current) return;
      const wVal = overrideWave ?? waveRef.current;
      const bVal = Math.max(bestWaveRef.current, wVal);
      const payload: SaveGameData = {
        hasActiveSave: true,
        wave: wVal,
        bestWave: bVal,
        eventsCompleted: eventsCompletedRef.current,
        cash: overrideCash ?? cashRef.current,
        scrap: overrideScrap ?? scrapRef.current,
        totalKills: totalKillsRef.current,
        equippedWeaponId: equippedWeaponIdRef.current,
        weapons: weaponsRef.current,
        skills: skillsRef.current,
        baseStage: baseStageRef.current,
        turretUpgradeLevel: turretUpgradeLevelRef.current,
        settings: settingsRef.current,
        savedAt: Date.now(),
      };
      setHasActiveSave(true);
      setBestWave(bVal);
      persistSaveGame(payload);
    },
    []
  );

  // Load Saved Game on Startup
  useEffect(() => {
    loadSavedGame().then((saved) => {
      if (saved) {
        const hasSave = Boolean(
          saved.hasActiveSave || (saved.wave && saved.wave > 1)
        );
        setHasActiveSave(hasSave);
        setWave(saved.wave || 1);
        setBestWave(saved.bestWave || saved.wave || 1);
        setEventsCompleted(saved.eventsCompleted ?? 0);
        setCash(saved.cash ?? 60);
        setScrap(saved.scrap ?? 8);
        setTotalKills(saved.totalKills ?? 0);
        setEquippedWeaponId(saved.equippedWeaponId || 'pistol');
        setWeapons(saved.weapons || INITIAL_WEAPONS_STATE);
        setSkills(saved.skills || INITIAL_SKILLS_STATE);
        setBaseStage(saved.baseStage ?? 0);
        setTurretUpgradeLevel(saved.turretUpgradeLevel ?? 1);
        setSettings({ ...DEFAULT_SETTINGS, ...(saved.settings || {}) });
        const restoredMaxHp = 100 + ((saved.skills?.maxHpLevel || 1) - 1) * 40;
        setPlayerHp(restoredMaxHp);

        if (hasSave) {
          setShowMainMenu(false);
        }
      }
      isLoadedRef.current = true;
    });
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        saveCurrentProgress();
      }
    });
    return () => subscription.remove();
  }, [saveCurrentProgress]);

  useEffect(() => {
    Gyroscope.setUpdateInterval(60);
    const sub = Gyroscope.addListener((data) => {
      if (!settingsRef.current.gyroEnabled) {
        gyroRef.current = { x: 0, y: 0 };
        return;
      }
      gyroRef.current = {
        x: gyroRef.current.x * 0.8 + (data.x || 0) * 0.2,
        y: gyroRef.current.y * 0.8 + (data.y || 0) * 0.2,
      };
    });
    return () => sub.remove();
  }, []);

  // Visual Juice Helpers
  const addPopup = useCallback(
    (text: string, color: string, x: number, y: number) => {
      popupsRef.current.push({
        id: `p-${Date.now()}-${Math.random()}`,
        x,
        y,
        text,
        color,
        alpha: 1,
      });
    },
    []
  );

  const spawnParticles = useCallback(
    (x: number, y: number, color: string, count: number, speedMax = 4.2) => {
      for (let i = 0; i < count; i++) {
        if (particlesRef.current.length > 65) {
          particlesRef.current.shift();
        }
        const a = Math.random() * Math.PI * 2;
        const sp = randomBetween(1.2, speedMax);
        particlesRef.current.push({
          id: `pt-${Date.now()}-${i}-${Math.random()}`,
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          radius: randomBetween(2.2, 4.8),
          color,
          alpha: 1,
          decay: randomBetween(0.035, 0.065),
        });
      }
    },
    []
  );

  const spawnShockwave = useCallback(
    (x: number, y: number, maxRadius: number, color: string) => {
      shockwavesRef.current.push({
        id: `sw-${Date.now()}-${Math.random()}`,
        x,
        y,
        radius: 14,
        maxRadius,
        color,
        alpha: 0.95,
      });
    },
    []
  );

  const triggerShake = useCallback((amount: number) => {
    shakeRef.current = Math.min(14, Math.max(shakeRef.current, amount));
  }, []);

  // Trigger Explosion (Used by Fuel Barrels, Exploder Zombies, Artillery & Overdrive)
  const triggerExplosion = useCallback(
    (
      x: number,
      y: number,
      radius: number,
      damageToZombies: number,
      damageToPlayer: number,
      color = '#FB923C'
    ) => {
      spawnShockwave(x, y, radius, color);
      spawnParticles(x, y, '#FDE047', 10, 6.2);
      spawnParticles(x, y, color, 10, 5.0);
      triggerShake(9);

      if (settingsRef.current.hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      }

      // Damage zombies in AoE
      for (const z of zombiesRef.current) {
        if (z.hp <= 0) continue;
        const d = Math.hypot(z.x - x, z.y - y);
        if (d <= radius + z.radius) {
          z.hp -= damageToZombies;
          z.hitFlash = 6;
          const pushRad = Math.atan2(z.y - y, z.x - x);
          const pushed = resolveMapCollision(
            z.x,
            z.y,
            z.x + Math.cos(pushRad) * 28,
            z.y + Math.sin(pushRad) * 28,
            z.radius,
            baseStageRef.current
          );
          z.x = pushed.x;
          z.y = pushed.y;
          if (settingsRef.current.showDamageNumbers) {
            addPopup(`${damageToZombies}`, '#FDE047', z.x, z.y - 22);
          }
        }
      }

      // Chain-detonate nearby fuel barrels
      for (const brl of barrelsRef.current) {
        if (brl.hp > 0 && Math.hypot(brl.x - x, brl.y - y) <= radius) {
          brl.hp = 0;
        }
      }

      // Optional damage to player (only if not dashing & close to enemy exploder)
      if (damageToPlayer > 0 && dashFramesLeftRef.current <= 0) {
        const dp = Math.hypot(
          playerPosRef.current.x - x,
          playerPosRef.current.y - y
        );
        if (dp <= radius * 0.85) {
          const armorRed = Math.min(0.7, skillsRef.current.armorLevel * 0.05);
          const finalDmg = Math.max(4, Math.round(damageToPlayer * (1 - armorRed)));
          addPopup(
            `−${finalDmg} ОЗ`,
            COLORS.accentRed,
            playerPosRef.current.x,
            playerPosRef.current.y - 28
          );
          setPlayerHp((prev) => {
            const next = prev - finalDmg;
            if (next <= 0) {
              saveCurrentProgress();
              setShowReviveModal(true);
              return 0;
            }
            return next;
          });
        }
      }
    },
    [addPopup, saveCurrentProgress, spawnParticles, spawnShockwave, triggerShake]
  );

  // Trigger a Dynamic Random Event!
  const spawnRandomEvent = useCallback(() => {
    const w = waveRef.current;
    const types: RandomEventType[] = [
      'airdrop',
      'blood_moon',
      'bounty',
      'artillery',
      'overcharge',
      'barrel_convoy',
    ];
    const picked = types[Math.floor(Math.random() * types.length)];
    const spot =
      EVENT_SPAWN_POINTS[Math.floor(Math.random() * EVENT_SPAWN_POINTS.length)];

    if (settingsRef.current.hapticsEnabled) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {}
      );
    }

    if (picked === 'airdrop') {
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'airdrop',
        title: `Авиасброс: ${spot.name}`,
        subtitle: 'Удерживайте зону груза 2.5с для получения припасов',
        accentColor: COLORS.accentAmber,
        timeLeftMs: 28000,
        maxDurationMs: 28000,
        targetX: spot.x,
        targetY: spot.y,
        captureProgress: 0,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
      spawnShockwave(spot.x, spot.y, 120, COLORS.accentAmber);
    } else if (picked === 'blood_moon') {
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'blood_moon',
        title: 'Кровавая луна',
        subtitle: 'Зомби ускорены, но приносят ×2.5 монет и деталей!',
        accentColor: COLORS.accentRed,
        timeLeftMs: 18000,
        maxDurationMs: 18000,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
      triggerShake(6);
    } else if (picked === 'bounty') {
      const bountyZ = createZombieForWave(w, 99, {
        type: w >= 4 ? 'armored' : 'runner',
        x: spot.x,
        y: spot.y,
        isBounty: true,
      });
      zombiesRef.current.push(bountyZ);
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'bounty',
        title: `Контракт: Альфа-мутант`,
        subtitle: `Устраните цель в секторе «${spot.name}» за джекпот`,
        accentColor: COLORS.accentAmber,
        timeLeftMs: 28000,
        maxDurationMs: 28000,
        targetX: bountyZ.x,
        targetY: bountyZ.y,
        bountyZombieId: bountyZ.id,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
      spawnShockwave(bountyZ.x, bountyZ.y, 100, COLORS.accentAmber);
    } else if (picked === 'artillery') {
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'artillery',
        title: 'Союзная артподдержка',
        subtitle: 'Артиллерия накрывает скопления заражённых по карте',
        accentColor: COLORS.accentOrange,
        timeLeftMs: 13000,
        maxDurationMs: 13000,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
      artillerySpawnTimerMsRef.current = 400;
    } else if (picked === 'overcharge') {
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'overcharge',
        title: `Энергоячейка: ${spot.name}`,
        subtitle: 'Подберите ячейку для ЭМИ-волны и ×2 скорострельности',
        accentColor: COLORS.accentCyan,
        timeLeftMs: 25000,
        maxDurationMs: 25000,
        targetX: spot.x,
        targetY: spot.y,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
      spawnShockwave(spot.x, spot.y, 110, COLORS.accentCyan);
    } else {
      // barrel_convoy: drop extra red explosive barrels + ambush wave!
      const extraBarrels = createWaveBarrels(5);
      barrelsRef.current = [...barrelsRef.current.slice(-4), ...extraBarrels];
      for (let i = 0; i < 4; i++) {
        zombiesRef.current.push(
          createZombieForWave(w, i, { type: i === 0 ? 'exploder' : 'runner' })
        );
      }
      const evt: ActiveRandomEvent = {
        id: `evt-${Date.now()}`,
        type: 'barrel_convoy',
        title: 'Прорыв и сброс бочек',
        subtitle: 'Стреляйте по красным бочкам для цепных взрывов!',
        accentColor: COLORS.accentOrange,
        timeLeftMs: 14000,
        maxDurationMs: 14000,
      };
      activeEventRef.current = evt;
      setActiveEvent(evt);
    }
  }, [spawnShockwave, triggerShake]);

  // Tactical Dash Action
  const triggerDash = useCallback(() => {
    const now = Date.now();
    const cooldownMs = Math.max(
      1150,
      2200 - (skillsRef.current.speedLevel - 1) * 90
    );
    if (now - lastDashTimeRef.current < cooldownMs || isPausedRef.current) {
      return;
    }
    lastDashTimeRef.current = now;
    dashFramesLeftRef.current = 12;

    if (
      joystickRef.current.active &&
      Math.hypot(joystickRef.current.dx, joystickRef.current.dy) > 0.1
    ) {
      const len = Math.hypot(joystickRef.current.dx, joystickRef.current.dy);
      dashDirRef.current = {
        dx: joystickRef.current.dx / len,
        dy: joystickRef.current.dy / len,
      };
    } else {
      const rad = (playerAimDegRef.current * Math.PI) / 180;
      dashDirRef.current = { dx: Math.cos(rad), dy: Math.sin(rad) };
    }

    spawnParticles(
      playerPosRef.current.x,
      playerPosRef.current.y + 12,
      '#38BDF8',
      7,
      3.8
    );
    if (settingsRef.current.hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
  }, [spawnParticles]);

  // Adrenaline Overdrive Burst Action
  const triggerOverdrive = useCallback(() => {
    if (overdriveChargeRef.current < 100 || isPausedRef.current) return;
    overdriveChargeRef.current = 0;
    setOverdriveCharge(0);
    overdriveMsRef.current = 7500;
    setOverdriveTimeLeftMs(7500);

    const px = playerPosRef.current.x;
    const py = playerPosRef.current.y;
    triggerExplosion(px, py, 210, 120 + waveRef.current * 28, 0, '#F59E0B');
    addPopup('ФОРСАЖ АКТИВИРОВАН', '#FDE047', px, py - 42);
  }, [addPopup, triggerExplosion]);

  const startCombatWave = useCallback(
    (targetWaveNumber: number, rushedEarly = false) => {
      if (settingsRef.current.hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }

      if (rushedEarly) {
        const rushBonus = 20 + targetWaveNumber * 6;
        setCash((c) => c + rushBonus);
        addPopup(
          `БЫСТРЫЙ СТАРТ +${rushBonus}`,
          COLORS.accentAmber,
          playerPosRef.current.x,
          playerPosRef.current.y - 56
        );
      }

      const totalCount = 9 + targetWaveNumber * 5;
      const initialBatch = Math.min(
        totalCount,
        6 + Math.floor(targetWaveNumber / 2)
      );
      const initialZombies: ZombieEntity[] = [];
      for (let i = 0; i < initialBatch; i++) {
        initialZombies.push(createZombieForWave(targetWaveNumber, i));
      }
      zombiesRef.current = initialZombies;
      barrelsRef.current = createWaveBarrels(
        Math.min(8, 4 + Math.floor(targetWaveNumber / 2))
      );
      setZombiesRemainingToSpawn(totalCount - initialBatch);
      setWave(targetWaveNumber);
      setWavePhase('combat');
      setPlayerHp(maxHpRef.current);
      nextEventCooldownMsRef.current = Math.round(randomBetween(7500, 13000));
      saveCurrentProgress(targetWaveNumber);
      addPopup(
        `ВОЛНА ${targetWaveNumber}`,
        COLORS.accentAmber,
        playerPosRef.current.x,
        playerPosRef.current.y - 38
      );
    },
    [addPopup, saveCurrentProgress]
  );

  // Main 60 FPS Dynamic Game Loop
  useEffect(() => {
    let animId: number;
    let tick = 0;
    const DT_MS = 16.67;

    const step = () => {
      tick++;

      if (tick % 240 === 0 && !isPausedRef.current) {
        saveCurrentProgress();
      }

      if (!isPausedRef.current) {
        const now = Date.now();
        const pPos = playerPosRef.current;
        const sk = skillsRef.current;
        const stg = settingsRef.current;
        const bStage = baseStageRef.current;
        const baseDef = BASE_STAGES[bStage] || BASE_STAGES[0];
        const currEvt = activeEventRef.current;
        const isBloodMoon = currEvt?.type === 'blood_moon';
        const isOverdrive = overdriveMsRef.current > 0;
        const isOvercharged = overchargeMsRef.current > 0;

        // Decay screen shake
        if (shakeRef.current > 0.2) {
          shakeRef.current *= 0.84;
        } else {
          shakeRef.current = 0;
        }

        // Update Overdrive & Overcharge & Combo & Dash Cooldown Timers
        if (overdriveMsRef.current > 0) {
          overdriveMsRef.current = Math.max(0, overdriveMsRef.current - DT_MS);
          if (tick % 6 === 0 || overdriveMsRef.current === 0) {
            setOverdriveTimeLeftMs(overdriveMsRef.current);
          }
        }
        if (overchargeMsRef.current > 0) {
          overchargeMsRef.current = Math.max(0, overchargeMsRef.current - DT_MS);
          if (tick % 10 === 0 || overchargeMsRef.current === 0) {
            setOverchargeTimeLeftMs(overchargeMsRef.current);
          }
        }
        if (comboTimerMsRef.current > 0) {
          comboTimerMsRef.current = Math.max(0, comboTimerMsRef.current - DT_MS);
          if (comboTimerMsRef.current === 0 && comboCountRef.current > 0) {
            comboCountRef.current = 0;
            setComboCount(0);
          }
        }
        if (tick % 4 === 0) {
          const dashCd = Math.max(1150, 2200 - (sk.speedLevel - 1) * 90);
          const pct = Math.min(
            100,
            Math.round(((now - lastDashTimeRef.current) / dashCd) * 100)
          );
          setDashCooldownPct(pct);
        }

        // Seamless Endless Auto-Wave Breather Countdown
        if (wavePhaseRef.current === 'polygon' && stg.autoWaveFlow) {
          intermissionMsRef.current = Math.max(0, intermissionMsRef.current - DT_MS);
          if (tick % 15 === 0) {
            setIntermissionSec(Math.ceil(intermissionMsRef.current / 1000));
          }
          if (intermissionMsRef.current <= 0) {
            intermissionMsRef.current = 10000;
            startCombatWave(waveRef.current, false);
          }
        }

        // 1. Player Movement + Tactical Dash Execution
        const baseSpeed =
          (4.0 + (sk.speedLevel - 1) * 0.28) *
          stg.joystickSensitivity *
          (isOverdrive ? 1.32 : 1);

        if (dashFramesLeftRef.current > 0) {
          dashFramesLeftRef.current--;
          const dashSpeed = baseSpeed * 3.1;
          const nextPos = resolveMapCollision(
            pPos.x,
            pPos.y,
            pPos.x + dashDirRef.current.dx * dashSpeed,
            pPos.y + dashDirRef.current.dy * dashSpeed,
            16,
            bStage
          );
          pPos.x = nextPos.x;
          pPos.y = nextPos.y;
          playerIsMovingRef.current = true;
          if (dashFramesLeftRef.current % 3 === 0) {
            dashGhostsRef.current.push({
              id: `gh-${now}-${Math.random()}`,
              x: pPos.x,
              y: pPos.y,
              alpha: 0.72,
            });
          }
        } else if (joystickRef.current.active) {
          const vx = joystickRef.current.dx * baseSpeed;
          const vy = joystickRef.current.dy * baseSpeed;
          const nextPos = resolveMapCollision(
            pPos.x,
            pPos.y,
            pPos.x + vx,
            pPos.y + vy,
            16,
            bStage
          );
          pPos.x = nextPos.x;
          pPos.y = nextPos.y;
          playerIsMovingRef.current = Math.hypot(vx, vy) > 0.25;
          if (playerIsMovingRef.current) {
            playerWalkPhaseRef.current += 0.3;
          }
        } else {
          playerIsMovingRef.current = false;
        }

        // Passive Health Regeneration (Boosted inside Stage 4 Citadel!)
        const distFromCenterNow = Math.hypot(
          pPos.x - BASE_CENTER_X,
          pPos.y - BASE_CENTER_Y
        );
        const insideBaseDome =
          baseDef.safeRadius > 0 && distFromCenterNow <= baseDef.safeRadius;
        if ((sk.regenLevel > 0 || (bStage >= 4 && insideBaseDome)) && tick % 80 === 0) {
          const healAmt = sk.regenLevel * 2 + (bStage >= 4 && insideBaseDome ? 5 : 0);
          setPlayerHp((hp) => Math.min(maxHpRef.current, hp + healAmt));
        }

        // 2. Random Events Lifecycle & Active Mechanics
        if (wavePhaseRef.current === 'combat') {
          if (!activeEventRef.current) {
            nextEventCooldownMsRef.current -= DT_MS;
            if (nextEventCooldownMsRef.current <= 0) {
              spawnRandomEvent();
            }
          } else {
            const ev = activeEventRef.current;
            ev.timeLeftMs -= DT_MS;

            // Airdrop Capture Mechanic
            if (ev.type === 'airdrop' && ev.targetX && ev.targetY) {
              const dDrop = Math.hypot(pPos.x - ev.targetX, pPos.y - ev.targetY);
              if (dDrop < 82) {
                ev.captureProgress = Math.min(
                  1,
                  (ev.captureProgress || 0) + DT_MS / 2400
                );
                if (ev.captureProgress >= 1) {
                  const rewardCash = 135 + waveRef.current * 34;
                  const rewardScrap = 18 + waveRef.current * 4;
                  setCash((c) => c + rewardCash);
                  setScrap((s) => s + rewardScrap);
                  setPlayerHp(maxHpRef.current);
                  setEventsCompleted((ec) => ec + 1);
                  overdriveMsRef.current = Math.max(overdriveMsRef.current, 6000);
                  setOverdriveTimeLeftMs(overdriveMsRef.current);
                  spawnShockwave(ev.targetX, ev.targetY, 150, COLORS.accentAmber);
                  spawnParticles(ev.targetX, ev.targetY, '#FDE047', 16, 5.5);
                  addPopup(
                    `ГРУЗ ВЗЯТ +${rewardCash} МОН · +${rewardScrap} ДЕТ`,
                    COLORS.accentAmber,
                    ev.targetX,
                    ev.targetY - 28
                  );
                  if (stg.hapticsEnabled) {
                    Haptics.notificationAsync(
                      Haptics.NotificationFeedbackType.Success
                    ).catch(() => {});
                  }
                  activeEventRef.current = null;
                  setActiveEvent(null);
                  nextEventCooldownMsRef.current = randomBetween(18000, 26000);
                }
              }
            }

            // Overcharge Energy Cell Pickup Mechanic
            if (ev.type === 'overcharge' && ev.targetX && ev.targetY) {
              const dCell = Math.hypot(pPos.x - ev.targetX, pPos.y - ev.targetY);
              if (dCell < 54) {
                overchargeMsRef.current = 14000;
                setOverchargeTimeLeftMs(14000);
                setPlayerHp((hp) =>
                  Math.min(maxHpRef.current, hp + Math.round(maxHpRef.current * 0.4))
                );
                setEventsCompleted((ec) => ec + 1);
                triggerExplosion(
                  ev.targetX,
                  ev.targetY,
                  260,
                  140 + waveRef.current * 30,
                  0,
                  COLORS.accentCyan
                );
                addPopup(
                  'ЭМИ-УДАР И ×2 СКОРОСТРЕЛЬНОСТЬ',
                  COLORS.accentCyan,
                  ev.targetX,
                  ev.targetY - 30
                );
                activeEventRef.current = null;
                setActiveEvent(null);
                nextEventCooldownMsRef.current = randomBetween(18000, 26000);
              }
            }

            // Bounty Target Tracking
            if (ev.type === 'bounty' && ev.bountyZombieId) {
              const targetZ = zombiesRef.current.find(
                (z) => z.id === ev.bountyZombieId
              );
              if (targetZ) {
                ev.targetX = targetZ.x;
                ev.targetY = targetZ.y;
              } else {
                // Bounty eliminated!
                setEventsCompleted((ec) => ec + 1);
                addPopup(
                  'КОНТРАКТ ВЫПОЛНЕН!',
                  COLORS.accentAmber,
                  pPos.x,
                  pPos.y - 44
                );
                activeEventRef.current = null;
                setActiveEvent(null);
                nextEventCooldownMsRef.current = randomBetween(18000, 26000);
              }
            }

            // Allied Artillery Barrage Spawner
            if (ev.type === 'artillery') {
              artillerySpawnTimerMsRef.current -= DT_MS;
              if (
                artillerySpawnTimerMsRef.current <= 0 &&
                zombiesRef.current.length > 0
              ) {
                artillerySpawnTimerMsRef.current = 1800;
                const pickedZ =
                  zombiesRef.current[
                    Math.floor(Math.random() * zombiesRef.current.length)
                  ];
                if (pickedZ) {
                  artilleryStrikesRef.current.push({
                    id: `art-${now}-${Math.random()}`,
                    x: pickedZ.x + randomBetween(-28, 28),
                    y: pickedZ.y + randomBetween(-28, 28),
                    radius: 135,
                    timer: 65,
                    maxTimer: 65,
                  });
                }
              }
            }

            // Event Expiration
            if (activeEventRef.current && ev.timeLeftMs <= 0) {
              if (ev.type === 'blood_moon' || ev.type === 'artillery' || ev.type === 'barrel_convoy') {
                setEventsCompleted((ec) => ec + 1);
              }
              activeEventRef.current = null;
              setActiveEvent(null);
              nextEventCooldownMsRef.current = randomBetween(18000, 28000);
            } else if (activeEventRef.current && tick % 8 === 0) {
              setActiveEvent({ ...activeEventRef.current });
            }
          }
        }

        // Update Active Artillery Strikes
        const nextStrikes: ArtilleryStrike[] = [];
        for (const st of artilleryStrikesRef.current) {
          st.timer--;
          if (st.timer <= 0) {
            triggerExplosion(
              st.x,
              st.y,
              st.radius,
              210 + waveRef.current * 42,
              0,
              COLORS.accentOrange
            );
          } else {
            nextStrikes.push(st);
          }
        }
        artilleryStrikesRef.current = nextStrikes;

        // Spawn Remaining Wave Zombies Gradually
        if (
          wavePhaseRef.current === 'combat' &&
          toSpawnRef.current > 0 &&
          tick % 44 === 0 &&
          zombiesRef.current.length < 28
        ) {
          zombiesRef.current.push(
            createZombieForWave(waveRef.current, toSpawnRef.current)
          );
          setZombiesRemainingToSpawn((n) => Math.max(0, n - 1));
        }

        // 3. Player Auto-Aim & Shooting (Targets Zombies, Barrels if zombies nearby, or Polygon Dummies)
        const wId = equippedWeaponIdRef.current;
        const wProg = weaponsRef.current[wId] || { unlocked: true, level: 1 };
        const wStats = getWeaponStats(wId, wProg.level);
        const fireRateBoost =
          (isOverdrive ? 0.62 : 1) * (isOvercharged ? 0.55 : 1);
        const effectiveFireInterval = Math.max(
          55,
          Math.round(wStats.fireIntervalMs * fireRateBoost)
        );

        let nearestTarget: {
          x: number;
          y: number;
          dist: number;
          isZombie: boolean;
        } | null = null;

        // Priority 1: Explosive barrel if >=2 zombies are clustered right next to it!
        for (const brl of barrelsRef.current) {
          if (brl.hp <= 0) continue;
          const db = Math.hypot(brl.x - pPos.x, brl.y - pPos.y);
          if (db > wStats.range) continue;
          let nearbyZombies = 0;
          for (const z of zombiesRef.current) {
            if (Math.hypot(z.x - brl.x, z.y - brl.y) < 125) {
              nearbyZombies++;
            }
          }
          if (nearbyZombies >= 2) {
            nearestTarget = { x: brl.x, y: brl.y, dist: db, isZombie: true };
            break;
          }
        }

        // Priority 2: Nearest Zombie in weapon range
        if (!nearestTarget) {
          for (const z of zombiesRef.current) {
            const d = Math.hypot(z.x - pPos.x, z.y - pPos.y);
            if (d <= wStats.range && (!nearestTarget || d < nearestTarget.dist)) {
              nearestTarget = { x: z.x, y: z.y, dist: d, isZombie: true };
            }
          }
        }

        // Priority 3: Practice targets during Polygon phase
        if (
          !nearestTarget &&
          wavePhaseRef.current === 'polygon' &&
          joystickRef.current.active
        ) {
          for (const pt of practiceTargetsRef.current) {
            const d = Math.hypot(pt.x - pPos.x, pt.y - pPos.y);
            if (
              d <= wStats.range * 0.85 &&
              (!nearestTarget || d < nearestTarget.dist)
            ) {
              nearestTarget = { x: pt.x, y: pt.y, dist: d, isZombie: false };
            }
          }
        }

        if (nearestTarget) {
          const aimRad = Math.atan2(
            nearestTarget.y - pPos.y,
            nearestTarget.x - pPos.x
          );
          playerAimDegRef.current = (aimRad * 180) / Math.PI;

          if (now - lastPlayerShotTimeRef.current >= effectiveFireInterval) {
            lastPlayerShotTimeRef.current = now;
            muzzleFlashTimerRef.current = 4;

            if (stg.hapticsEnabled && nearestTarget.isZombie) {
              Haptics.selectionAsync().catch(() => {});
            }
            if (wId === 'shotgun' || wId === 'sniper' || wId === 'railgun') {
              triggerShake(wId === 'railgun' ? 4.5 : 2.8);
            }

            const critChance = Math.min(0.85, sk.critLevel * 0.06);
            const isCrit = Math.random() < critChance;
            const shotDmg = Math.round(
              wStats.damage * (isCrit ? 2 : 1) * (isOverdrive ? 1.25 : 1)
            );

            for (let p = 0; p < wStats.pellets; p++) {
              const offsetAngle =
                wStats.pellets > 1
                  ? (p - (wStats.pellets - 1) / 2) *
                      (wStats.spreadRad / wStats.pellets) +
                    randomBetween(-0.04, 0.04)
                  : randomBetween(-wStats.spreadRad, wStats.spreadRad);
              const finalAngle = aimRad + offsetAngle;
              bulletsRef.current.push({
                id: `b-${now}-${p}-${Math.random()}`,
                x: pPos.x + Math.cos(aimRad) * 18,
                y: pPos.y + Math.sin(aimRad) * 18,
                vx: Math.cos(finalAngle) * wStats.bulletSpeed,
                vy: Math.sin(finalAngle) * wStats.bulletSpeed,
                damage: shotDmg,
                pierceLeft: wStats.pierce,
                life: Math.ceil(wStats.range / wStats.bulletSpeed),
                color: isOverdrive
                  ? '#FDE047'
                  : isCrit
                  ? '#F59E0B'
                  : wStats.color,
                explosive: isOverdrive,
              });
            }
          }
        } else if (playerIsMovingRef.current) {
          playerAimDegRef.current =
            (Math.atan2(joystickRef.current.dy, joystickRef.current.dx) * 180) /
            Math.PI;
        }

        if (muzzleFlashTimerRef.current > 0) {
          muzzleFlashTimerRef.current--;
        }

        // 4. Watchtower / Village / Citadel Auto-Turrets Firing
        const effectiveTurretFireMs = Math.round(
          baseDef.turretFireMs * (isOvercharged ? 0.48 : 1)
        );
        if (
          baseDef.turretCount > 0 &&
          zombiesRef.current.length > 0 &&
          now - lastTurretShotTimeRef.current >= effectiveTurretFireMs
        ) {
          let closestToBase: ZombieEntity | null = null;
          let minBaseDist = 520;
          for (const z of zombiesRef.current) {
            const d = Math.hypot(z.x - BASE_CENTER_X, z.y - BASE_CENTER_Y);
            if (d < minBaseDist) {
              minBaseDist = d;
              closestToBase = z;
            }
          }

          if (closestToBase) {
            lastTurretShotTimeRef.current = now;
            const tRad = Math.atan2(
              closestToBase.y - BASE_CENTER_Y,
              closestToBase.x - BASE_CENTER_X
            );
            turretAimDegRef.current = (tRad * 180) / Math.PI;
            const turretDmg = Math.round(
              baseDef.turretDamage *
                (1 + (turretUpgradeLevelRef.current - 1) * 0.25)
            );

            bulletsRef.current.push({
              id: `tb-${now}-${Math.random()}`,
              x: BASE_CENTER_X + Math.cos(tRad) * 20,
              y: BASE_CENTER_Y + Math.sin(tRad) * 20,
              vx: Math.cos(tRad) * 19,
              vy: Math.sin(tRad) * 19,
              damage: turretDmg,
              pierceLeft: bStage >= 4 ? 2 : 1,
              life: 36,
              color: isOvercharged ? '#FDE047' : COLORS.accentCyan,
              fromTurret: true,
            });
          }
        }

        // 5. Update All Bullets (Friendly + Enemy Acid Projectiles)
        const survivingBullets: BulletEntity[] = [];
        for (const b of bulletsRef.current) {
          b.x += b.vx;
          b.y += b.vy;
          b.life--;
          if (b.life <= 0) continue;

          if (!b.fromTurret && isBulletBlockedByWall(b.x, b.y)) {
            spawnParticles(b.x, b.y, '#94A3B8', 3, 2.2);
            continue;
          }

          // Enemy Acid Projectile -> Check Hit on Survivor
          if (b.fromEnemy) {
            const dp = Math.hypot(pPos.x - b.x, pPos.y - b.y);
            if (dp < 20) {
              if (dashFramesLeftRef.current <= 0) {
                const armorRed = Math.min(0.7, sk.armorLevel * 0.05);
                const finalDmg = Math.max(3, Math.round(b.damage * (1 - armorRed)));
                spawnParticles(b.x, b.y, '#A3E635', 6, 3.2);
                triggerShake(4);
                addPopup(`−${finalDmg} КИСЛ.`, '#A3E635', pPos.x, pPos.y - 26);
                setPlayerHp((prev) => {
                  const next = prev - finalDmg;
                  if (next <= 0) {
                    saveCurrentProgress();
                    setShowReviveModal(true);
                    return 0;
                  }
                  return next;
                });
              }
              continue;
            }
            survivingBullets.push(b);
            continue;
          }

          // Friendly Bullet vs Explosive Fuel Barrels
          let hitBarrel = false;
          for (const brl of barrelsRef.current) {
            if (brl.hp <= 0) continue;
            if (Math.hypot(brl.x - b.x, brl.y - b.y) < 22) {
              brl.hp -= b.damage;
              brl.hitFlash = 5;
              spawnParticles(b.x, b.y, '#F59E0B', 4, 3);
              b.pierceLeft--;
              hitBarrel = true;
              break;
            }
          }
          if (hitBarrel && b.pierceLeft <= 0) continue;

          // Friendly Bullet vs Practice Targets
          for (const pt of practiceTargetsRef.current) {
            if (Math.hypot(pt.x - b.x, pt.y - b.y) < 20) {
              pt.hitTimer = 8;
              b.pierceLeft = 0;
              spawnParticles(pt.x, pt.y, '#FEF08A', 4, 2.6);
              if (stg.showDamageNumbers) {
                addPopup(`${b.damage}`, '#FEF08A', pt.x, pt.y - 20);
              }
              break;
            }
          }
          if (b.pierceLeft <= 0) continue;

          // Friendly Bullet vs Zombies
          for (const z of zombiesRef.current) {
            if (z.hp <= 0) continue;
            if (Math.hypot(z.x - b.x, z.y - b.y) < z.radius + 5) {
              z.hp -= b.damage;
              z.hitFlash = 5;
              const kb = b.fromTurret ? 3.5 : 4.8;
              const bLen = Math.hypot(b.vx, b.vy) || 1;
              const pushed = resolveMapCollision(
                z.x,
                z.y,
                z.x + (b.vx / bLen) * kb,
                z.y + (b.vy / bLen) * kb,
                z.radius,
                bStage
              );
              z.x = pushed.x;
              z.y = pushed.y;

              spawnParticles(
                b.x,
                b.y,
                z.type === 'spitter' ? '#A3E635' : '#F87171',
                3,
                3.2
              );

              if (b.explosive) {
                spawnShockwave(b.x, b.y, 46, '#F59E0B');
              }

              if (stg.showDamageNumbers) {
                addPopup(
                  `${b.damage}`,
                  b.color === '#FDE047' || b.color === '#F59E0B'
                    ? '#FEF08A'
                    : '#FFFFFF',
                  z.x,
                  z.y - 18
                );
              }

              b.pierceLeft--;
              if (b.pierceLeft <= 0) break;
            }
          }

          if (b.pierceLeft > 0) {
            survivingBullets.push(b);
          }
        }
        bulletsRef.current = survivingBullets;

        // Resolve Detonated Explosive Fuel Barrels!
        const intactBarrels: ExplosiveBarrel[] = [];
        for (const brl of barrelsRef.current) {
          if (brl.hitFlash > 0) brl.hitFlash--;
          if (brl.hp <= 0) {
            triggerExplosion(
              brl.x,
              brl.y,
              150,
              185 + waveRef.current * 42,
              0,
              '#EF4444'
            );
          } else {
            intactBarrels.push(brl);
          }
        }
        barrelsRef.current = intactBarrels;

        for (const pt of practiceTargetsRef.current) {
          if (pt.hitTimer > 0) pt.hitTimer--;
        }

        // 6. Update Zombies (6 Types, Gate Routing, Spitter Acid, Exploder Chain Blast)
        const survivingZombies: ZombieEntity[] = [];
        const scavengeMult =
          (1 + sk.scavengeLevel * 0.14) *
          (isBloodMoon ? 2.5 : 1) *
          (1 + Math.min(8, comboCountRef.current) * 0.08);
        const playerDistFromBase = Math.hypot(
          pPos.x - BASE_CENTER_X,
          pPos.y - BASE_CENTER_Y
        );
        const playerInsideCourtyard = playerDistFromBase < WALL_MID_R;

        const gates = [
          { x: BASE_CENTER_X, y: BASE_CENTER_Y - 235 },
          { x: BASE_CENTER_X, y: BASE_CENTER_Y + 235 },
          { x: BASE_CENTER_X - 235, y: BASE_CENTER_Y },
          { x: BASE_CENTER_X + 235, y: BASE_CENTER_Y },
        ];

        for (const z of zombiesRef.current) {
          if (z.hp <= 0) {
            // Update Combo & Adrenaline Overdrive Charge
            comboCountRef.current = Math.min(25, comboCountRef.current + 1);
            comboTimerMsRef.current = 3800;
            setComboCount(comboCountRef.current);

            const chargeGain =
              (z.type === 'boss' || z.isBounty ? 30 : 7) +
              Math.floor(sk.critLevel * 0.5);
            overdriveChargeRef.current = Math.min(
              100,
              overdriveChargeRef.current + chargeGain
            );
            setOverdriveCharge(overdriveChargeRef.current);

            // Death burst particles
            spawnParticles(
              z.x,
              z.y,
              z.type === 'boss'
                ? '#F43F5E'
                : z.type === 'spitter'
                ? '#A3E635'
                : '#84CC16',
              z.type === 'boss' ? 16 : 6,
              4.6
            );

            // Exploder Mutant detonates on death!
            if (z.type === 'exploder') {
              triggerExplosion(
                z.x,
                z.y,
                120,
                95 + waveRef.current * 24,
                z.damage,
                '#FB923C'
              );
            }

            const earnedCash = Math.round(z.rewardCash * scavengeMult);
            const earnedScrap = Math.round(z.rewardScrap * scavengeMult);
            const dropsMedkit =
              z.type === 'boss' ||
              z.isBounty ||
              (z.type === 'armored' && Math.random() < 0.25) ||
              Math.random() < 0.06;

            lootDropsRef.current.push({
              id: `loot-${now}-${Math.random()}`,
              x: z.x,
              y: z.y,
              cash: earnedCash,
              scrap: earnedScrap,
              medkit: dropsMedkit,
              life: 760,
            });
            setTotalKills((k) => k + 1);
            continue;
          }

          if (z.hitFlash > 0) z.hitFlash--;
          if (z.attackCooldown > 0) z.attackCooldown--;
          z.walkPhase += 0.24;

          const zDxFromBase = z.x - BASE_CENTER_X;
          const zDyFromBase = z.y - BASE_CENTER_Y;
          const zDistFromBase = Math.hypot(zDxFromBase, zDyFromBase);
          const zInsideCourtyard = zDistFromBase < WALL_MID_R;
          const zAlignedWithGate =
            Math.abs(zDxFromBase) < GATE_HALF_WIDTH - 10 ||
            Math.abs(zDyFromBase) < GATE_HALF_WIDTH - 10;

          let steerX = pPos.x;
          let steerY = pPos.y;

          // If separated across the East River, steer toward the Wooden Bridge!
          const zEastOfRiver = z.x > 2100;
          const pEastOfRiver = pPos.x > 2100;
          if (zEastOfRiver !== pEastOfRiver && (z.y < 1235 || z.y > 1365)) {
            steerX = 2070;
            steerY = 1300;
          } else if (
            playerInsideCourtyard !== zInsideCourtyard &&
            !zAlignedWithGate
          ) {
            let bestGate = gates[0];
            let bestGateDist = 99999;
            for (const g of gates) {
              const gd = Math.hypot(z.x - g.x, z.y - g.y);
              if (gd < bestGateDist) {
                bestGateDist = gd;
                bestGate = g;
              }
            }
            steerX = bestGate.x;
            steerY = bestGate.y;
          }

          const distDirectPlayer = Math.hypot(pPos.x - z.x, pPos.y - z.y);

          // Spitter Mutant Ranged Acid Shot Behavior
          if (z.type === 'spitter') {
            z.rangedCooldown = (z.rangedCooldown ?? 80) - 1;
            if (
              distDirectPlayer < 320 &&
              z.rangedCooldown <= 0 &&
              !isBulletBlockedByWall((z.x + pPos.x) / 2, (z.y + pPos.y) / 2)
            ) {
              z.rangedCooldown = 135;
              const spitRad = Math.atan2(pPos.y - z.y, pPos.x - z.x);
              bulletsRef.current.push({
                id: `acid-${now}-${Math.random()}`,
                x: z.x + Math.cos(spitRad) * 14,
                y: z.y + Math.sin(spitRad) * 14,
                vx: Math.cos(spitRad) * 6.5,
                vy: Math.sin(spitRad) * 6.5,
                damage: z.damage,
                pierceLeft: 1,
                life: 58,
                color: '#A3E635',
                fromEnemy: true,
              });
            }
          }

          // Move Zombie (Spitters hold mid-range once inside 220px)
          const effectiveSpeed = z.speed * (isBloodMoon ? 1.24 : 1);
          if (!(z.type === 'spitter' && distDirectPlayer < 210)) {
            const dx = steerX - z.x;
            const dy = steerY - z.y;
            const distToTarget = Math.hypot(dx, dy) || 1;
            const resolvedZ = resolveMapCollision(
              z.x,
              z.y,
              z.x + (dx / distToTarget) * effectiveSpeed,
              z.y + (dy / distToTarget) * effectiveSpeed,
              z.radius,
              bStage
            );
            z.x = resolvedZ.x;
            z.y = resolvedZ.y;
          }

          // Watchtower Safe Perimeter Barrier
          if (baseDef.safeRadius > 0) {
            const distFromBase = Math.hypot(
              z.x - BASE_CENTER_X,
              z.y - BASE_CENTER_Y
            );
            const minAllowedDist = baseDef.safeRadius + z.radius;
            if (distFromBase < minAllowedDist) {
              const pushOutRad = Math.atan2(
                z.y - BASE_CENTER_Y,
                z.x - BASE_CENTER_X
              );
              z.x = BASE_CENTER_X + Math.cos(pushOutRad) * minAllowedDist;
              z.y = BASE_CENTER_Y + Math.sin(pushOutRad) * minAllowedDist;
            }
          }

          // Melee Contact Check (Ignored while player is Dashing!)
          const newDistToPlayer = Math.hypot(pPos.x - z.x, pPos.y - z.y);
          if (
            newDistToPlayer < z.radius + 15 &&
            z.attackCooldown <= 0 &&
            dashFramesLeftRef.current <= 0
          ) {
            if (z.type === 'exploder') {
              // Exploder self-destructs on contact!
              z.hp = 0;
              triggerExplosion(
                z.x,
                z.y,
                120,
                95 + waveRef.current * 24,
                z.damage,
                '#FB923C'
              );
              continue;
            }

            z.attackCooldown = 38;
            const armorReduction = Math.min(0.7, sk.armorLevel * 0.05);
            const finalDmg = Math.max(
              3,
              Math.round(z.damage * (1 - armorReduction))
            );

            triggerShake(5.5);
            if (stg.hapticsEnabled) {
              Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Warning
              ).catch(() => {});
            }

            addPopup(`−${finalDmg} ОЗ`, COLORS.accentRed, pPos.x, pPos.y - 25);

            setPlayerHp((prevHp) => {
              const nextHp = prevHp - finalDmg;
              if (nextHp <= 0) {
                saveCurrentProgress();
                setShowReviveModal(true);
                return 0;
              }
              return nextHp;
            });
          }

          survivingZombies.push(z);
        }
        zombiesRef.current = survivingZombies;

        // 7. Collect Loot Drops & Medkits
        const pickupRadius = 86 + sk.scavengeLevel * 12;
        const remainingLoot: LootDrop[] = [];
        for (const l of lootDropsRef.current) {
          l.life--;
          if (l.life <= 0) continue;

          const dx = pPos.x - l.x;
          const dy = pPos.y - l.y;
          const d = Math.hypot(dx, dy);

          if (d < pickupRadius) {
            l.x += dx * 0.26;
            l.y += dy * 0.26;
          }

          if (d < 28) {
            setCash((c) => c + l.cash);
            setScrap((s) => s + l.scrap);
            if (l.medkit) {
              const healVal = Math.round(maxHpRef.current * 0.32);
              setPlayerHp((hp) => Math.min(maxHpRef.current, hp + healVal));
              addPopup(`+${healVal} ОЗ`, COLORS.accentGreen, pPos.x, pPos.y - 30);
            }
            if (stg.hapticsEnabled && tick % 2 === 0) {
              Haptics.selectionAsync().catch(() => {});
            }
          } else {
            remainingLoot.push(l);
          }
        }
        lootDropsRef.current = remainingLoot;

        // 8. Check Wave Completion -> Transition to Seamless Endless Breather
        if (
          wavePhaseRef.current === 'combat' &&
          toSpawnRef.current <= 0 &&
          zombiesRef.current.length === 0
        ) {
          let bonusCash = 32 + waveRef.current * 14;
          let bonusScrap = 5 + waveRef.current * 2;
          for (const l of lootDropsRef.current) {
            bonusCash += l.cash;
            bonusScrap += l.scrap;
          }
          lootDropsRef.current = [];
          artilleryStrikesRef.current = [];

          const nextCash = cashRef.current + bonusCash;
          const nextScrap = scrapRef.current + bonusScrap;
          const completedWave = waveRef.current;

          setCash(nextCash);
          setScrap(nextScrap);
          setPlayerHp(maxHpRef.current);
          setWavePhase('polygon');
          intermissionMsRef.current = 10000;
          setIntermissionSec(10);

          if (stg.hapticsEnabled) {
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success
            ).catch(() => {});
          }

          addPopup(
            `ВОЛНА ${completedWave} ОТБИТА (+${bonusCash} МОН.)`,
            COLORS.accentGreen,
            pPos.x,
            pPos.y - 36
          );

          saveCurrentProgress(completedWave + 1, nextCash, nextScrap);
          setWave(completedWave + 1);
        }

        // 9. Animate Particles, Shockwaves, Dash Ghosts & Popups
        particlesRef.current = particlesRef.current
          .map((pt) => ({
            ...pt,
            x: pt.x + pt.vx,
            y: pt.y + pt.vy,
            vx: pt.vx * 0.92,
            vy: pt.vy * 0.92,
            alpha: pt.alpha - pt.decay,
          }))
          .filter((pt) => pt.alpha > 0);

        shockwavesRef.current = shockwavesRef.current
          .map((sw) => ({
            ...sw,
            radius: sw.radius + (sw.maxRadius - sw.radius) * 0.22 + 4,
            alpha: sw.alpha - 0.065,
          }))
          .filter((sw) => sw.alpha > 0);

        dashGhostsRef.current = dashGhostsRef.current
          .map((g) => ({ ...g, alpha: g.alpha - 0.09 }))
          .filter((g) => g.alpha > 0);

        popupsRef.current = popupsRef.current
          .map((p) => ({ ...p, y: p.y - 0.95, alpha: p.alpha - 0.026 }))
          .filter((p) => p.alpha > 0);
      }

      setFrameTick((t) => (t + 1) % 1000000);
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [
    addPopup,
    saveCurrentProgress,
    spawnParticles,
    spawnRandomEvent,
    spawnShockwave,
    startCombatWave,
    triggerExplosion,
    triggerShake,
  ]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { pageX, pageY } = evt.nativeEvent;
        joystickRef.current = {
          active: true,
          originX: pageX,
          originY: pageY,
          dx: 0,
          dy: 0,
        };
      },
      onPanResponderMove: (evt) => {
        const { pageX, pageY } = evt.nativeEvent;
        const j = joystickRef.current;
        const rawDx = pageX - j.originX;
        const rawDy = pageY - j.originY;
        const dist = Math.hypot(rawDx, rawDy);
        const maxDist = 52;
        if (dist > 3) {
          const factor = Math.min(dist, maxDist) / maxDist;
          j.dx = (rawDx / dist) * factor;
          j.dy = (rawDy / dist) * factor;
        } else {
          j.dx = 0;
          j.dy = 0;
        }
      },
      onPanResponderRelease: () => {
        joystickRef.current.active = false;
        joystickRef.current.dx = 0;
        joystickRef.current.dy = 0;
      },
      onPanResponderTerminate: () => {
        joystickRef.current.active = false;
        joystickRef.current.dx = 0;
        joystickRef.current.dy = 0;
      },
    })
  ).current;

  const handleCraftOrEquipWeapon = (weaponId: WeaponId) => {
    const prog = weapons[weaponId];
    const def = WEAPON_DEFS.find((w) => w.id === weaponId);
    if (!def) return;

    if (prog?.unlocked) {
      setEquippedWeaponId(weaponId);
      if (settings.hapticsEnabled) {
        Haptics.selectionAsync().catch(() => {});
      }
      setTimeout(() => saveCurrentProgress(wave, cash, scrap), 30);
      return;
    }

    if (cash >= def.craftCashCost && scrap >= def.craftScrapCost) {
      const nextCash = cash - def.craftCashCost;
      const nextScrap = scrap - def.craftScrapCost;
      const nextWeapons = {
        ...weapons,
        [weaponId]: { unlocked: true, level: 1 },
      };
      setCash(nextCash);
      setScrap(nextScrap);
      setWeapons(nextWeapons);
      setEquippedWeaponId(weaponId);
      if (settings.hapticsEnabled) {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success
        ).catch(() => {});
      }
      setTimeout(() => saveCurrentProgress(wave, nextCash, nextScrap), 50);
    }
  };

  const handleUpgradeWeapon = (weaponId: WeaponId) => {
    const prog = weapons[weaponId];
    if (!prog?.unlocked) return;
    const st = getWeaponStats(weaponId, prog.level);
    if (cash >= st.upgradeCashCost && scrap >= st.upgradeScrapCost) {
      const nextCash = cash - st.upgradeCashCost;
      const nextScrap = scrap - st.upgradeScrapCost;
      setCash(nextCash);
      setScrap(nextScrap);
      setWeapons((prev) => ({
        ...prev,
        [weaponId]: { unlocked: true, level: prev[weaponId].level + 1 },
      }));
      if (settings.hapticsEnabled) {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success
        ).catch(() => {});
      }
      setTimeout(() => saveCurrentProgress(wave, nextCash, nextScrap), 50);
    }
  };

  const handleUpgradeSkill = (skillKey: keyof SkillTreeState) => {
    const def = SKILL_DEFS.find((s) => s.key === skillKey);
    if (!def) return;
    const currLvl = skills[skillKey] || 0;
    if (currLvl >= def.maxLevel) return;
    const cost = Math.round(def.baseCost * Math.pow(1.48, currLvl));
    if (cash >= cost) {
      const nextCash = cash - cost;
      setCash(nextCash);
      setSkills((prev) => ({
        ...prev,
        [skillKey]: prev[skillKey] + 1,
      }));
      if (skillKey === 'maxHpLevel') {
        setPlayerHp((hp) => hp + 40);
      }
      if (settings.hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      setTimeout(() => saveCurrentProgress(wave, nextCash, scrap), 50);
    }
  };

  const handleUpgradeBaseStage = () => {
    if (baseStage >= 4) return;
    const nextStage = (baseStage + 1) as BaseStageId;
    const nextDef = BASE_STAGES[nextStage];
    if (cash >= nextDef.cashCost && scrap >= nextDef.scrapCost) {
      const nextCash = cash - nextDef.cashCost;
      const nextScrap = scrap - nextDef.scrapCost;
      setCash(nextCash);
      setScrap(nextScrap);
      setBaseStage(nextStage);
      if (settings.hapticsEnabled) {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success
        ).catch(() => {});
      }
      addPopup(
        `ПОСТРОЕНО: ${nextDef.title.toUpperCase()}`,
        COLORS.accentCyan,
        BASE_CENTER_X,
        BASE_CENTER_Y - 50
      );
      setTimeout(() => saveCurrentProgress(wave, nextCash, nextScrap), 50);
    }
  };

  const handleUpgradeTurrets = () => {
    const costCash = 320 + turretUpgradeLevel * 220;
    const costScrap = 40 + turretUpgradeLevel * 28;
    if (cash >= costCash && scrap >= costScrap) {
      const nextCash = cash - costCash;
      const nextScrap = scrap - costScrap;
      setCash(nextCash);
      setScrap(nextScrap);
      setTurretUpgradeLevel((l) => l + 1);
      if (settings.hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      setTimeout(() => saveCurrentProgress(wave, nextCash, nextScrap), 50);
    }
  };

  const handleRevive = (cost: number, targetWave: number) => {
    const nextCash = Math.max(0, cash - cost);
    setCash(nextCash);
    setWave(targetWave);
    setWavePhase('polygon');
    intermissionMsRef.current = 12000;
    setIntermissionSec(12);
    zombiesRef.current = [];
    bulletsRef.current = [];
    artilleryStrikesRef.current = [];
    activeEventRef.current = null;
    setActiveEvent(null);
    setZombiesRemainingToSpawn(0);
    playerPosRef.current = { x: BASE_CENTER_X, y: BASE_CENTER_Y + 38 };
    setPlayerHp(maxHp);
    setShowReviveModal(false);
    saveCurrentProgress(targetWave, nextCash, scrap);
  };

  const handleNewGame = () => {
    setWave(1);
    setBestWave(1);
    setEventsCompleted(0);
    setWavePhase('polygon');
    intermissionMsRef.current = 10000;
    setIntermissionSec(10);
    setCash(60);
    setScrap(8);
    setTotalKills(0);
    setEquippedWeaponId('pistol');
    setWeapons(INITIAL_WEAPONS_STATE);
    setSkills(INITIAL_SKILLS_STATE);
    setBaseStage(0);
    setTurretUpgradeLevel(1);
    setPlayerHp(100);
    zombiesRef.current = [];
    bulletsRef.current = [];
    lootDropsRef.current = [];
    barrelsRef.current = createWaveBarrels(5);
    artilleryStrikesRef.current = [];
    activeEventRef.current = null;
    setActiveEvent(null);
    overdriveChargeRef.current = 0;
    setOverdriveCharge(0);
    playerPosRef.current = { x: BASE_CENTER_X, y: BASE_CENTER_Y + 38 };
    setShowMainMenu(false);
    setTimeout(() => saveCurrentProgress(1, 60, 8), 50);
  };

  // Camera + Micro Screen Shake + Gyro Parallax
  const gyroOffsetX = settings.gyroEnabled
    ? Math.max(-12, Math.min(12, gyroRef.current.y * 9))
    : 0;
  const gyroOffsetY = settings.gyroEnabled
    ? Math.max(-12, Math.min(12, gyroRef.current.x * 9))
    : 0;
  const shakeX =
    shakeRef.current > 0
      ? (Math.random() - 0.5) * 2 * shakeRef.current
      : 0;
  const shakeY =
    shakeRef.current > 0
      ? (Math.random() - 0.5) * 2 * shakeRef.current
      : 0;

  const rawCamX = playerPosRef.current.x - SCREEN_W / 2 + gyroOffsetX;
  const rawCamY = playerPosRef.current.y - SCREEN_H / 2 + gyroOffsetY;
  const camX =
    Math.max(0, Math.min(Math.max(0, MAP_SIZE - SCREEN_W), rawCamX)) + shakeX;
  const camY =
    Math.max(0, Math.min(Math.max(0, MAP_SIZE - SCREEN_H), rawCamY)) + shakeY;

  const currentBaseDef = BASE_STAGES[baseStage] || BASE_STAGES[0];
  const distFromBaseCenter = Math.hypot(
    playerPosRef.current.x - BASE_CENTER_X,
    playerPosRef.current.y - BASE_CENTER_Y
  );
  const playerInSafeZone =
    currentBaseDef.safeRadius > 0 &&
    distFromBaseCenter <= currentBaseDef.safeRadius;
  const playerNearPolygon = distFromBaseCenter <= 250;
  const currentZoneLabel = getCurrentZoneName(
    playerPosRef.current.x,
    playerPosRef.current.y
  );

  const currentWeaponDef =
    WEAPON_DEFS.find((w) => w.id === equippedWeaponId) || WEAPON_DEFS[0];
  const currentWeaponLevel = weapons[equippedWeaponId]?.level || 1;
  const hpPct = Math.max(
    0,
    Math.min(100, Math.round((playerHp / maxHp) * 100))
  );
  const isBloodMoonActive = activeEvent?.type === 'blood_moon';
  const isOverdriveActive = overdriveTimeLeftMs > 0;
  const isOverchargeActive = overchargeTimeLeftMs > 0;

  return (
    <View style={styles.root}>
      {/* Unified Seamless 2600x2600 Hand-Painted World Canvas */}
      <View style={styles.arenaContainer} {...panResponder.panHandlers}>
        <Image
          source={MAP_WORLD_SOURCE}
          resizeMode="cover"
          style={[
            styles.unifiedMapImage,
            {
              left: -camX,
              top: -camY,
            },
          ]}
        />

        {/* Central Watchtower, Military Village / Citadel Buildings & Safe Dome */}
        <View
          pointerEvents="none"
          style={[
            styles.baseCompoundWrapper,
            {
              left: BASE_CENTER_X - camX - 260,
              top: BASE_CENTER_Y - camY - 260,
            },
          ]}
        >
          <BaseCompoundSvg
            baseStage={baseStage}
            turretAngleDeg={turretAimDegRef.current}
            playerInSafeZone={playerInSafeZone}
            isOvercharged={isOverchargeActive}
          />
        </View>

        {/* World Interactive SVG Layer: Events, Barrels, Targets, Loot, Particles, Shockwaves & Bullets */}
        <Svg width={SCREEN_W} height={SCREEN_H} style={StyleSheet.absoluteFill}>
          {/* Active Map Event Beacons (Airdrop Crate / Overcharge Energy Cell) */}
          {activeEvent &&
            (activeEvent.type === 'airdrop' ||
              activeEvent.type === 'overcharge') &&
            activeEvent.targetX &&
            activeEvent.targetY && (() => {
              const ex = activeEvent.targetX - camX;
              const ey = activeEvent.targetY - camY;
              const isDrop = activeEvent.type === 'airdrop';
              return (
                <G>
                  <Circle
                    cx={ex}
                    cy={ey}
                    r={isDrop ? 76 : 44}
                    fill={
                      isDrop
                        ? 'rgba(245, 158, 11, 0.14)'
                        : 'rgba(56, 189, 248, 0.16)'
                    }
                    stroke={activeEvent.accentColor}
                    strokeWidth={2.2}
                    strokeDasharray="8 6"
                  />
                  {isDrop ? (
                    <>
                      <Ellipse
                        cx={ex}
                        cy={ey + 14}
                        rx={19}
                        ry={7}
                        fill="rgba(0,0,0,0.48)"
                      />
                      <Rect
                        x={ex - 16}
                        y={ey - 14}
                        width={32}
                        height={26}
                        rx={4}
                        fill="#B45309"
                        stroke="#111827"
                        strokeWidth={2}
                      />
                      <Rect
                        x={ex - 12}
                        y={ey - 4}
                        width={24}
                        height={6}
                        fill="#FDE047"
                      />
                    </>
                  ) : (
                    <>
                      <Circle
                        cx={ex}
                        cy={ey}
                        r={15}
                        fill="#0284C7"
                        stroke="#E0F2FE"
                        strokeWidth={2.2}
                      />
                      <Polygon
                        points={`${ex + 2},${ey - 9} ${ex - 6},${ey + 1} ${ex},${ey + 1} ${ex - 2},${ey + 9} ${ex + 6},${ey - 1} ${ex},${ey - 1}`}
                        fill="#FEF08A"
                      />
                    </>
                  )}
                </G>
              );
            })()}

          {/* Friendly Artillery Targeting Reticles */}
          {artilleryStrikesRef.current.map((st) => {
            const ax = st.x - camX;
            const ay = st.y - camY;
            const innerR = Math.max(
              10,
              st.radius * (1 - st.timer / st.maxTimer)
            );
            return (
              <G key={st.id}>
                <Circle
                  cx={ax}
                  cy={ay}
                  r={st.radius}
                  fill="rgba(239, 68, 68, 0.14)"
                  stroke="#EF4444"
                  strokeWidth={2}
                  strokeDasharray="8 5"
                />
                <Circle
                  cx={ax}
                  cy={ay}
                  r={innerR}
                  fill="rgba(251, 146, 60, 0.25)"
                  stroke="#FDE047"
                  strokeWidth={1.6}
                />
              </G>
            );
          })}

          {/* Expanding Explosion & EMP Shockwaves */}
          {shockwavesRef.current.map((sw) => (
            <Circle
              key={sw.id}
              cx={sw.x - camX}
              cy={sw.y - camY}
              r={sw.radius}
              fill="none"
              stroke={sw.color}
              strokeWidth={4}
              strokeOpacity={sw.alpha}
            />
          ))}

          {/* Dash Afterimage Ghost Rings */}
          {dashGhostsRef.current.map((gh) => (
            <Circle
              key={gh.id}
              cx={gh.x - camX}
              cy={gh.y - camY}
              r={18}
              fill="rgba(56, 189, 248, 0.22)"
              fillOpacity={gh.alpha}
              stroke="#38BDF8"
              strokeWidth={1.8}
              strokeOpacity={gh.alpha}
            />
          ))}

          {/* Explosive Red Hazard Fuel Barrels */}
          {barrelsRef.current.map((brl) => {
            const bx = brl.x - camX;
            const by = brl.y - camY;
            if (
              bx < -40 ||
              bx > SCREEN_W + 40 ||
              by < -40 ||
              by > SCREEN_H + 40
            ) {
              return null;
            }
            return (
              <G key={brl.id}>
                <Ellipse
                  cx={bx}
                  cy={by + 13}
                  rx={12}
                  ry={4.5}
                  fill="rgba(0,0,0,0.48)"
                />
                <Rect
                  x={bx - 10}
                  y={by - 13}
                  width={20}
                  height={24}
                  rx={5}
                  fill={brl.hitFlash > 0 ? '#FFFFFF' : '#DC2626'}
                  stroke="#111827"
                  strokeWidth={1.8}
                />
                <Rect
                  x={bx - 9}
                  y={by - 4}
                  width={18}
                  height={6}
                  fill="#FDE047"
                />
                <Ellipse
                  cx={bx}
                  cy={by - 11}
                  rx={9}
                  ry={3}
                  fill="#991B1B"
                  stroke="#111827"
                  strokeWidth={1.2}
                />
              </G>
            );
          })}

          {/* Standing Humanoid Practice Targets on Polygon */}
          {practiceTargetsRef.current.map((pt) => {
            const sx = pt.x - camX;
            const sy = pt.y - camY;
            const isHit = pt.hitTimer > 0;
            return (
              <G key={pt.id}>
                <Ellipse
                  cx={sx}
                  cy={sy + 14}
                  rx={12}
                  ry={4.5}
                  fill="rgba(0,0,0,0.48)"
                />
                <Line
                  x1={sx}
                  y1={sy + 4}
                  x2={sx}
                  y2={sy + 14}
                  stroke="#78350F"
                  strokeWidth={3.5}
                />
                <Rect
                  x={sx - 9}
                  y={sy - 11}
                  width={18}
                  height={16}
                  rx={3.5}
                  fill={isHit ? '#FEF08A' : '#B45309'}
                  stroke="#111827"
                  strokeWidth={1.8}
                />
                <Circle
                  cx={sx}
                  cy={sy - 16.5}
                  r={5.5}
                  fill={isHit ? '#FEF08A' : '#D97706'}
                  stroke="#111827"
                  strokeWidth={1.8}
                />
                <Circle
                  cx={sx}
                  cy={sy - 3}
                  r={4.8}
                  fill="#FFFFFF"
                  stroke="#DC2626"
                  strokeWidth={1.8}
                />
                <Circle cx={sx} cy={sy - 3} r={2} fill="#DC2626" />
              </G>
            );
          })}

          {/* Dropped Loot (Gold Coins, Weapon Scrap & Green Medkits) */}
          {lootDropsRef.current.map((l) => {
            const sx = l.x - camX;
            const sy = l.y - camY;
            if (
              sx < -30 ||
              sx > SCREEN_W + 30 ||
              sy < -30 ||
              sy > SCREEN_H + 30
            )
              return null;
            return (
              <G key={l.id}>
                {l.medkit ? (
                  <>
                    <Rect
                      x={sx - 8}
                      y={sy - 7}
                      width={16}
                      height={14}
                      rx={3}
                      fill="#10B981"
                      stroke="#111827"
                      strokeWidth={1.5}
                    />
                    <Rect x={sx - 1.8} y={sy - 4.5} width={3.6} height={9} fill="#FFFFFF" />
                    <Rect x={sx - 4.5} y={sy - 1.8} width={9} height={3.6} fill="#FFFFFF" />
                  </>
                ) : (
                  <>
                    <Circle
                      cx={sx - 4}
                      cy={sy}
                      r={5}
                      fill="#F59E0B"
                      stroke="#111827"
                      strokeWidth={1.4}
                    />
                    <Rect
                      x={sx + 2}
                      y={sy - 4}
                      width={8.5}
                      height={7.5}
                      rx={2}
                      fill="#38BDF8"
                      stroke="#111827"
                      strokeWidth={1.4}
                    />
                  </>
                )}
              </G>
            );
          })}

          {/* Spark & Explosion Particles */}
          {particlesRef.current.map((pt) => (
            <Circle
              key={pt.id}
              cx={pt.x - camX}
              cy={pt.y - camY}
              r={pt.radius}
              fill={pt.color}
              fillOpacity={pt.alpha}
            />
          ))}

          {/* Bullets & Acid Orbs */}
          {bulletsRef.current.map((b) => {
            const sx = b.x - camX;
            const sy = b.y - camY;
            if (b.fromEnemy) {
              return (
                <Circle
                  key={b.id}
                  cx={sx}
                  cy={sy}
                  r={5.5}
                  fill="#A3E635"
                  stroke="#14532D"
                  strokeWidth={1.6}
                />
              );
            }
            return (
              <Line
                key={b.id}
                x1={sx}
                y1={sy}
                x2={sx - b.vx * 0.95}
                y2={sy - b.vy * 0.95}
                stroke={b.color}
                strokeWidth={b.explosive ? 4 : 3.2}
                strokeLinecap="round"
              />
            );
          })}

          {/* Floating Left-Hand Joystick */}
          {joystickRef.current.active && (
            <>
              <Circle
                cx={joystickRef.current.originX}
                cy={joystickRef.current.originY}
                r={44}
                fill="rgba(255, 255, 255, 0.06)"
                stroke="rgba(255, 255, 255, 0.24)"
                strokeWidth={1.5}
              />
              <Circle
                cx={joystickRef.current.originX + joystickRef.current.dx * 38}
                cy={joystickRef.current.originY + joystickRef.current.dy * 38}
                r={15}
                fill="rgba(255, 255, 255, 0.48)"
              />
            </>
          )}
        </Svg>

        {/* Render 2.5D Animated Zombies (All 6 Types + Bounty Crown) */}
        {zombiesRef.current.map((z) => {
          const sx = z.x - camX;
          const sy = z.y - camY;
          if (sx < -80 || sx > SCREEN_W + 80 || sy < -80 || sy > SCREEN_H + 80) {
            return null;
          }
          const angleToPlayer =
            (Math.atan2(
              playerPosRef.current.y - z.y,
              playerPosRef.current.x - z.x
            ) *
              180) /
            Math.PI;
          const zPct = Math.max(0, Math.min(100, (z.hp / z.maxHp) * 100));
          const boxOffset = z.type === 'boss' ? 48 : 35;

          return (
            <View
              key={z.id}
              pointerEvents="none"
              style={[
                styles.entityBox,
                { left: sx - boxOffset, top: sy - boxOffset },
              ]}
            >
              {(z.hp < z.maxHp || z.isBounty) && (
                <View style={styles.zombieHpBg}>
                  <View
                    style={[
                      styles.zombieHpFill,
                      {
                        width: `${zPct}%`,
                        backgroundColor: z.isBounty
                          ? COLORS.accentAmber
                          : COLORS.accentRed,
                      },
                    ]}
                  />
                </View>
              )}
              <ZombieSvg
                type={z.type}
                angleDeg={angleToPlayer}
                walkPhase={z.walkPhase}
                hitFlash={z.hitFlash > 0}
                isBounty={z.isBounty}
              />
            </View>
          );
        })}

        {/* Render 2.5D Animated Human Survivor */}
        <View
          pointerEvents="none"
          style={[
            styles.entityBox,
            {
              left: playerPosRef.current.x - camX - 43,
              top: playerPosRef.current.y - camY - 43,
            },
          ]}
        >
          <SurvivorSvg
            aimAngleDeg={playerAimDegRef.current}
            walkPhase={playerWalkPhaseRef.current}
            isMoving={playerIsMovingRef.current}
            isFiring={muzzleFlashTimerRef.current > 0}
            weaponId={equippedWeaponId}
            armorLevel={skills.armorLevel}
            isOverdrive={isOverdriveActive}
            isDashing={dashFramesLeftRef.current > 0}
          />
          {playerInSafeZone && (
            <View style={styles.safeShieldTag}>
              <Text style={styles.safeShieldText}>Под защитой вышки</Text>
            </View>
          )}
        </View>

        {/* Floating Damage & Reward Popups */}
        {popupsRef.current.map((p) => {
          const sx = p.x - camX;
          const sy = p.y - camY;
          return (
            <View
              key={p.id}
              pointerEvents="none"
              style={[
                styles.popupBox,
                { left: sx - 90, top: sy, opacity: p.alpha },
              ]}
            >
              <Text style={[styles.popupText, { color: p.color }]}>
                {p.text}
              </Text>
            </View>
          );
        })}

        {/* Atmospheric Crimson Tint during Blood Moon Random Event */}
        {isBloodMoonActive && (
          <View pointerEvents="none" style={styles.bloodMoonTint} />
        )}
      </View>

      {/* TACTICAL HUD */}
      <SafeAreaView pointerEvents="box-none" style={styles.hudSafe}>
        <View pointerEvents="box-none">
          <View pointerEvents="box-none" style={styles.topRow}>
            <View style={styles.statusCard}>
              <View style={styles.hpHeaderRow}>
                <Text style={styles.hpLabel}>ЗДОРОВЬЕ БОЙЦА</Text>
                <Text style={styles.hpVal}>
                  {playerHp} / {maxHp}
                </Text>
              </View>
              <View style={styles.hpBarBg}>
                <View
                  style={[
                    styles.hpBarFill,
                    {
                      width: `${hpPct}%`,
                      backgroundColor:
                        hpPct > 35 ? COLORS.accentGreen : COLORS.accentRed,
                    },
                  ]}
                />
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setShowWorkshopModal(true)}
                style={styles.hudWeaponSlot}
              >
                <WeaponIconSvg
                  weaponId={equippedWeaponId}
                  width={52}
                  height={24}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.weaponNameText} numberOfLines={1}>
                    {currentWeaponDef.name}
                  </Text>
                  <Text style={styles.weaponLvlText}>
                    Ур. {currentWeaponLevel}
                    {isOverchargeActive ? ' · ×2 ЭМИ' : ''}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.resRow}>
                <Text style={[styles.resBadge, { color: COLORS.accentAmber }]}>
                  Монеты: {cash}
                </Text>
                <Text style={[styles.resBadge, { color: COLORS.accentCyan }]}>
                  Детали: {scrap}
                </Text>
              </View>
            </View>

            <View style={styles.waveCard}>
              <View style={styles.waveTopRow}>
                <View>
                  <Text style={styles.waveKicker}>
                    {wavePhase === 'combat' ? 'БЕСКОНЕЧНЫЙ БОЙ' : 'ПОЛИГОН'}
                  </Text>
                  <Text style={styles.waveTitle}>Волна {wave}</Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    if (settings.hapticsEnabled) {
                      Haptics.selectionAsync().catch(() => {});
                    }
                    saveCurrentProgress();
                    setShowPauseModal(true);
                  }}
                  style={styles.pauseBtn}
                >
                  <View style={styles.pauseBars}>
                    <View style={styles.pauseBar} />
                    <View style={styles.pauseBar} />
                  </View>
                </TouchableOpacity>
              </View>

              <Text style={styles.waveSub}>
                {wavePhase === 'combat'
                  ? `Врагов: ${
                      zombiesRef.current.length + zombiesRemainingToSpawn
                    }`
                  : settings.autoWaveFlow
                  ? `Старт через ${intermissionSec}с`
                  : 'Режим подготовки'}
              </Text>
              <Text style={styles.baseTagText} numberOfLines={1}>
                {currentZoneLabel}
              </Text>
            </View>
          </View>

          {/* Dynamic Random Event Banner & Live Combo Badge */}
          <EventBannerHud
            activeEvent={activeEvent}
            playerX={playerPosRef.current.x}
            playerY={playerPosRef.current.y}
            comboCount={comboCount}
            isOverdrive={isOverdriveActive}
            overdriveTimeLeftMs={overdriveTimeLeftMs}
          />
        </View>

        {/* Bottom Combat Controls: Tactical Dash, Overdrive & Workshop/Wave Row */}
        <View pointerEvents="box-none" style={styles.bottomCol}>
          {/* Dynamic Action Triggers Row (Dash & Overdrive) */}
          <View pointerEvents="box-none" style={styles.combatAbilitiesRow}>
            {!playerNearPolygon ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  playerPosRef.current = {
                    x: BASE_CENTER_X,
                    y: BASE_CENTER_Y + 38,
                  };
                }}
                style={styles.returnBasePill}
              >
                <Text style={styles.returnBaseText}>
                  На полигон ({Math.round(distFromBaseCenter / 5)} м)
                </Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}

            <View style={styles.rightAbilityGroup}>
              {/* Overdrive Shockwave Trigger */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={triggerOverdrive}
                disabled={overdriveCharge < 100}
                style={[
                  styles.abilityBtn,
                  overdriveCharge >= 100 && styles.overdriveReadyBtn,
                ]}
              >
                <Text
                  style={[
                    styles.abilityKicker,
                    overdriveCharge >= 100 && { color: '#0D1014' },
                  ]}
                >
                  ФОРСАЖ
                </Text>
                <Text
                  style={[
                    styles.abilityVal,
                    overdriveCharge >= 100 && { color: '#0D1014' },
                  ]}
                >
                  {overdriveCharge >= 100 ? 'ЗАЛП!' : `${overdriveCharge}%`}
                </Text>
              </TouchableOpacity>

              {/* Tactical Dash / Dodge Roll Trigger */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={triggerDash}
                style={[
                  styles.abilityBtn,
                  styles.dashBtn,
                  dashCooldownPct < 100 && styles.abilityCooldownBtn,
                ]}
              >
                <Text style={styles.abilityKicker}>РЫВОК</Text>
                <Text style={styles.abilityVal}>
                  {dashCooldownPct >= 100 ? 'ГОТОВ' : `${dashCooldownPct}%`}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View pointerEvents="box-none" style={styles.bottomBtnsRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                if (settings.hapticsEnabled) {
                  Haptics.selectionAsync().catch(() => {});
                }
                setShowWorkshopModal(true);
              }}
              style={styles.workshopBtn}
            >
              <Text style={styles.workshopBtnKicker}>МАСТЕРСКАЯ И БАЗА</Text>
              <Text style={styles.workshopBtnTitle}>
                Крафт · Навыки · Вышка
              </Text>
            </TouchableOpacity>

            {wavePhase === 'polygon' && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => startCombatWave(wave, true)}
                style={styles.startWaveBtn}
              >
                <Text style={styles.startWaveKicker}>
                  {settings.autoWaveFlow
                    ? `АВТО ЧЕРЕЗ ${intermissionSec}С · +БОНУС`
                    : 'ГОТОВНОСТЬ'}
                </Text>
                <Text style={styles.startWaveTitle}>Волна {wave} сейчас</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </SafeAreaView>

      <CraftingAndSkillsModal
        visible={showWorkshopModal}
        cash={cash}
        scrap={scrap}
        equippedWeaponId={equippedWeaponId}
        weapons={weapons}
        skills={skills}
        baseStage={baseStage}
        turretUpgradeLevel={turretUpgradeLevel}
        hapticsEnabled={settings.hapticsEnabled}
        onCraftOrEquipWeapon={handleCraftOrEquipWeapon}
        onUpgradeWeapon={handleUpgradeWeapon}
        onUpgradeSkill={handleUpgradeSkill}
        onUpgradeBaseStage={handleUpgradeBaseStage}
        onUpgradeTurrets={handleUpgradeTurrets}
        onClose={() => setShowWorkshopModal(false)}
      />

      <PauseSettingsModal
        visible={showPauseModal}
        wave={wave}
        cash={cash}
        scrap={scrap}
        settings={settings}
        onUpdateSettings={(next) => {
          setSettings(next);
          setTimeout(() => saveCurrentProgress(), 50);
        }}
        onResume={() => setShowPauseModal(false)}
        onSaveAndExitToMenu={() => {
          saveCurrentProgress();
          setShowPauseModal(false);
          setShowMainMenu(true);
        }}
      />

      <ReviveModal
        visible={showReviveModal}
        currentWave={wave}
        cash={cash}
        onRevive={handleRevive}
      />

      <MainMenuOverlay
        visible={showMainMenu}
        hasActiveSave={hasActiveSave}
        wave={wave}
        bestWave={bestWave}
        eventsCompleted={eventsCompleted}
        cash={cash}
        scrap={scrap}
        totalKills={totalKills}
        equippedWeaponId={equippedWeaponId}
        baseStage={baseStage}
        armorLevel={skills.armorLevel}
        hapticsEnabled={settings.hapticsEnabled}
        onContinueGame={() => setShowMainMenu(false)}
        onNewGame={handleNewGame}
        onOpenSettings={() => setShowPauseModal(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#172816',
  },
  arenaContainer: {
    flex: 1,
    backgroundColor: '#172816',
  },
  unifiedMapImage: {
    position: 'absolute',
    width: MAP_SIZE,
    height: MAP_SIZE,
  },
  baseCompoundWrapper: {
    position: 'absolute',
    width: 520,
    height: 520,
  },
  entityBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zombieHpBg: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 0.8,
    borderColor: '#111827',
    overflow: 'hidden',
    marginBottom: -4,
  },
  zombieHpFill: {
    height: '100%',
    backgroundColor: COLORS.accentRed,
  },
  safeShieldTag: {
    marginTop: -6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.55)',
  },
  safeShieldText: {
    color: COLORS.accentCyan,
    fontSize: 9,
    fontWeight: '600',
  },
  popupBox: {
    position: 'absolute',
    width: 180,
    alignItems: 'center',
  },
  popupText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  bloodMoonTint: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(185, 28, 28, 0.16)',
  },
  hudSafe: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  statusCard: {
    flex: 1.18,
    backgroundColor: COLORS.glassBg,
    borderRadius: 16,
    padding: 11,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  hpHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  hpLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1,
  },
  hpVal: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hpBarBg: {
    width: '100%',
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginBottom: 7,
  },
  hpBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  hudWeaponSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(11, 14, 20, 0.75)',
    borderRadius: 9,
    paddingVertical: 4,
    paddingHorizontal: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    marginBottom: 6,
  },
  weaponNameText: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  weaponLvlText: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '500',
  },
  resRow: {
    flexDirection: 'row',
    gap: 12,
  },
  resBadge: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  waveCard: {
    flex: 0.88,
    backgroundColor: COLORS.glassBg,
    borderRadius: 16,
    padding: 11,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  waveTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  waveKicker: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  waveTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pauseBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseBars: {
    flexDirection: 'row',
    gap: 3.5,
  },
  pauseBar: {
    width: 2.5,
    height: 11,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 1,
  },
  waveSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  baseTagText: {
    color: COLORS.accentCyan,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
  },
  bottomCol: {
    gap: 8,
  },
  combatAbilitiesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  rightAbilityGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  abilityBtn: {
    minWidth: 74,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 13,
    backgroundColor: COLORS.glassBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
  },
  dashBtn: {
    borderColor: 'rgba(56, 189, 248, 0.5)',
  },
  overdriveReadyBtn: {
    backgroundColor: COLORS.accentAmber,
    borderColor: '#FEF08A',
  },
  abilityCooldownBtn: {
    opacity: 0.65,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  abilityKicker: {
    color: COLORS.textMuted,
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 1,
  },
  abilityVal: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  returnBasePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(13, 17, 24, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
  },
  returnBaseText: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  bottomBtnsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  workshopBtn: {
    flex: 1.12,
    backgroundColor: COLORS.glassBg,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  workshopBtnKicker: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  workshopBtnTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  startWaveBtn: {
    flex: 0.98,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  startWaveKicker: {
    color: '#475569',
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    fontVariant: ['tabular-nums'],
  },
  startWaveTitle: {
    color: '#0D1014',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
});
