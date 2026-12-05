import {
  BODY_R, DEFAULTS, DEFENSE_HEAVY_SCALE,
  DEFENSE_SUB_SCALE, DEFENSE_VIEW_SCALE, FIGHTER_ROCKET_FUEL, FIGHTER_WING,
  MAX_DEFENSE_ENEMIES_HARD, MAX_DEFENSE_ENEMY_SHOTS_HARD, MAX_DEFENSE_MISSILES_HARD,
  MAX_DEFENSE_SHELLS_HARD, MAX_PARTICLES, MAX_RANGE_MISSILES_HARD,
  MAX_ROCKETS_HARD, MAX_SHELLS_HARD, MAX_WRECKS,
  NOSE_LEN, NOZZLE_LEN, RANGE_SALVO_GAP, RANGE_SALVO_MAX, RETARGET_RADIUS,
  TARGET_HP, THEMES, TRAIL_SOFT_LIMIT, WALL_HP,
  clamp, isOfflineOnlyMode, normAngle, rand, segCircle, segRect,
  type Boom, type DefenseEnemy, type DefenseEnemyKind, type DefenseEnemyShot,
  type DefenseMissile, type Dust, type Fighter, type Hardpoint,
  type Mode, type ObjKind, type Particle, type RangeMissile, type RangeMotion,
  type RangeTarget, type RangeTargetKind, type Rocket, type SceneObject,
  type ScorePopup, type Settings, type Shell, type Theme, type ThemeKey,
} from './config';
import { RocketAudio } from './audio';
import {
  cassetteAimPoint, createCiws, createEscorts, createModules, damageModuleAt, defenseRouteFor,
  isModuleOnline, moduleAtPoint, moduleById, moduleReadout, moduleWorld, pickCiwsTarget,
  pickEnemyTargetModule, pickWarshipCiwsTarget, refillCassette, routePointAt, spendCassetteRounds,
  syncModules, turnToward, warshipLanePoint,
} from '../modules_engine/defenseSystems';
import {
  CASSETTE_BOOSTER_LOFT, CASSETTE_BOOSTER_SCALE, CASSETTE_BOOSTER_SPEED_MAX,
  CASSETTE_BOOSTER_SPEED_START, CASSETTE_BOOSTER_TURN, CASSETTE_FAN_SPREAD, CASSETTE_LOFT_ANGLE,
  CASSETTE_RELOAD_MULT, CASSETTE_ROCKET_BLAST, CASSETTE_ROCKET_DAMAGE,
  CASSETTE_ROCKET_SPEED, CASSETTE_ROCKET_TURN,
  CASSETTE_SALVO_ROCKETS, CASSETTE_SIZE, CIWS_ACQUIRE_MAX,
  CIWS_ACQUIRE_MIN, CIWS_BULLET_SPEED,
  CIWS_DAMAGE, CIWS_FIRE_CONE, CIWS_FIRE_INTERVAL, CIWS_HEAT_CRITICAL, CIWS_HEAT_PER_SHOT,
  CIWS_HOT_WARN, CIWS_MOUNTS, CIWS_RATE_MAX, CIWS_RATE_MIN, CIWS_TURN_RATE,
  CRUISER_HULL_SCALE, ENGINE_STALL_CHANCE, ENGINE_STALL_COOLDOWN,
  ENGINE_STALL_HP_FRACTION, ENGINE_STALL_MAX, ENGINE_STALL_MIN, ESCORT_CIWS_SCALE,
  ESCORT_HULL_BEAM, ESCORT_HULL_HALF, ESCORT_MISSILE_BIAS, ESCORT_SCALE, ESCORT_SINK_SPEED,
  HEAVY_BLAST, HEAVY_DAMAGE, HEAVY_SALVO_GAP, HEAVY_SALVO_MAX,
  HEAVY_SPEED_MAX, HEAVY_SPEED_START, HEAVY_TURN_RATE, LAUNCHER_SILENCE_TIME,
  ROUTE_SPEED_WORLD, WARSHIP_ACCEL, WARSHIP_BURST, WARSHIP_CIWS_BULLET_SPEED,
  WARSHIP_CIWS_CONE, WARSHIP_CIWS_INTERVAL, WARSHIP_CIWS_LIFETIME, WARSHIP_CIWS_RANGE,
  WARSHIP_CIWS_TURN, WARSHIP_DAMAGE_BASE, WARSHIP_DAMAGE_DIFF,
  WARSHIP_DAMAGE_WAVE, WARSHIP_DRIFT, WARSHIP_FIRE_RANGE, WARSHIP_HP_BASE, WARSHIP_SPEED,
  WARSHIP_STANDOFF, WARSHIP_STANDOFF_SWAY, WARSHIP_TURN_RATE,
  ENEMY_SPEED_MULT, SQUAD_DRONE_MAX, SQUAD_DRONE_MIN, SQUAD_FILE_GAP, SQUAD_GAP_BASE,
  SQUAD_GAP_DIFF_STEP, SQUAD_GAP_MIN, SQUAD_GAP_WAVE_STEP, SQUAD_JITTER,
  SQUAD_LAUNCHER_DEPTH, SQUAD_RANK_GAP, SQUAD_RETRY_GAP, WAVE_DRONE_GROWTH,
  WAVE_DRONES_BASE, WAVE_DRONES_MAX, WAVE_LAUNCHER_EVERY, WAVE_LAUNCHERS_BASE,
  WAVE_LAUNCHERS_MAX,
} from '../modules_engine/defenseTuning';
import type { CiwsState, CruiserModule, DefenseEscort } from '../modules_engine/defenseTypes';
import {
  drawCassettePreview, drawDefenseCruiserUnits, drawDefenseEscortUnit, drawDefenseLock,
  drawDefenseRoute, drawDefenseWarship,
} from '../modules_engine/renderDefense';
import { drawDefenseSea } from '../modules_engine/renderDefenseSea';
import { drawRangeUnits } from '../modules_engine/renderRangeUnits';
import {
  BOSS_BASE_HP_MAX, BOSS_BASE_HP_MIN, BOSS_CASCADE_TIME, BOSS_FLAK_LIFE,
  BOSS_FLAK_RADIUS, BOSS_FLAK_SPEED, BOSS_KILL_SCORE, BOSS_LANCE_DAMAGE,
  BOSS_LANCE_INTERVAL,
  BOSS_LANCE_LIFE, BOSS_LANCE_RADIUS, BOSS_LANCE_SPEED, BOSS_MISSILE_DAMAGE,
  BOSS_MISSILE_LIFE, BOSS_MISSILE_SCALE, BOSS_MISSILE_SPEED, BOSS_MISSILE_START_SPEED,
  BOSS_MISSILE_TURN, BOSS_MODULE_SCORE, BOSS_RELOAD_MAX, BOSS_RELOAD_MIN, BOSS_SALVO_GAP,
  BOSS_SHIELD_ABSORB, BOSS_TURRET_INTERVAL, BOSS_TURRET_RANGE, BOSS_TURRET_SPREAD,
  BOSS_TURRET_TURN, MAX_BOSS_MISSILES_HARD, MAX_BOSS_SHOTS_HARD,
} from '../boss_engine/bossTuning';
import {
  bossAbsorb, bossBannerFor, bossHullHp, bossLevelFireMult, bossModuleAtPoint,
  bossModuleById, bossModuleReadout, bossModuleWorld, bossPatrolPoint, bossPhaseFor,
  bossPriorityModule, bossShieldStrength, createBossState, damageBossModule, leadPoint,
} from '../boss_engine/bossSystems';
import type { BossMissile, BossModule, BossPhase, BossState } from '../boss_engine/bossTypes';
import {
  drawBoss, drawBossBanner, drawBossBase, drawBossShots, drawBossStatus,
} from '../boss_engine/renderBoss';

const isIgniting = (r: Rocket) => !r.powered && r.ignitionTimer !== undefined;
const sideOrder = (h: Hardpoint) => (h.side === 'left' ? 0 : h.side === 'right' ? 1 : 2);

/* Единая модель и динамика ракет во всех трёх режимах. */
const RANGE_MISSILE_SCALE = 0.52;
const RANGE_TURN_RATE = 10;
const TURN_GAIN = 7;
const TURN_ACCEL_FACTOR = 7;

export interface HudState {
  targets: number;
  flying: number;
  wrecks: number;
  hits: number;
  collisions: number;
  fps: number;
  speed: number;
  fuel: number;
  fuelPct: number;
  fighterLoaded: number;
  fighterTotal: number;
  // Тир / ПВО
  score: number;
  accuracy: number;
  shells: number;
  missiles: number;
  reloadPct: number;
  // Защита
  defenseHp: number;
  defenseHpMax: number;
  defenseWave: number;
  defenseKills: number;
  defenseEnemies: number;
  defenseCd1: number;
  defenseCd2: number;
  defenseOverheated: boolean;
  defenseHeatA: number;
  defenseHeatB: number;
  defenseOverheatedA: boolean;
  defenseOverheatedB: boolean;
  cassetteAmmo: number;
  cassetteMax: number;
  defenseModules: number[];
  defenseModulesOffline: boolean[];
  defenseModuleLabels: string[];
  defenseOver: boolean;
  defenseVictory: boolean;
  defenseRoute: number;
  defenseLocked: boolean;
  /* Сколько тяжёлых ракет серии ещё ждёт пуска. */
  defenseSalvoQueue: number;
  /* Прочность и состояние кораблей охранения (доли 0..1 для полос). */
  defenseEscorts: number[];
  defenseEscortsMax: number[];
  defenseEscortLabels: string[];
  defenseEscortsAlive: boolean[];
  /* Остаток ремонта двигателя крейсера (0 — двигатель в норме). */
  defenseEngineStall: number;
  // Дредноут
  bossHp: number;
  bossHpMax: number;
  bossPhase: BossPhase;
  bossModules: number[];
  bossModuleLabels: string[];
  bossModulesOffline: boolean[];
  bossOver: boolean;
  bossVictory: boolean;
  bossLevel: number;
  bossBaseHp: number;
  bossBaseHpMax: number;
  bossReloadPct: number;
  /* Ракеты игрока и выстрелы дредноута в воздухе. */
  bossIncoming: number;
  bossShieldPct: number;
}

interface DefenseState {
  x: number; y: number;
  scale: number;
  /* Курс конвоя: корпус и строй разворачиваются вдоль диагонали. */
  angle: number;
  hp: number; maxHp: number;
  flash: number;
  over: boolean;
  victory: boolean;
  /* Прогресс маршрута 0..1; крейсер идёт по диагонали вправо-вверх. */
  route: number;
  wave: number;
  waveActive: boolean;
  waveTimer: number;
  kills: number;
  /* Плоская очередь волны для HUD/совместимости и сами отряды в порядке выхода. */
  spawnQueue: DefenseEnemyKind[];
  squads: DefenseEnemyKind[][];
  spawnTimer: number;
  banner: string;
  bannerT: number;
  enemies: DefenseEnemy[];
  missiles: DefenseMissile[];
  enemyShots: DefenseEnemyShot[];
  shells: Shell[];
  ciws: CiwsState[];
  modules: CruiserModule[];
  cassetteAmmo: number;
  cassetteMax: number;
  cd1: number; cd1max: number;
  cd2: number; cd2max: number;
  /* Очередь серии тяжёлых ракет: остаток и пауза до следующего пуска. */
  heavyQueue: number;
  heavyTimer: number;
  heavyTargetId: number | null;
  escorts: DefenseEscort[];
  lockedId: number | null;
  launcher1: number;
  launcher2: number;
  engineAcc: number;
  smokeAcc: number;
  /* Ремонт двигателя: пока engineStall > 0, маршрут не продвигается. */
  engineStall: number;
  engineRepairCd: number;
}

export interface ToastRequest {
  text: string;
  actionLabel?: string;
  action?: () => void;
}




export class RocketEngine {
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (h: HudState) => void;
  private onToast: (t: ToastRequest) => void;

  private audio = new RocketAudio();
  private settings: Settings = { ...DEFAULTS };

  private raf = 0;
  private last = 0;
  private dpr = 1;
  private ro: ResizeObserver | null = null;
  private dead = false;
  private paused = false;

  private time = 0;
  private width = 0;
  private height = 0;

  private objects: SceneObject[] = [];
  private rockets: Rocket[] = [];
  private particles: Particle[] = [];
  private booms: Boom[] = [];
  private dust: Dust[] = [];
  private cleared: SceneObject[] | null = null;

  private fighter: Fighter | null = null;
  private nextHardpointId = 1;
  private fighterTrailAcc = 0;
  /* Множитель частоты шлейфа: снижается, когда в воздухе много ракет. */
  private trailDensity = 1;
  private lastDryFireToast = -Infinity;
  private salvoQueue: {
    h: Hardpoint;
    tx: number;
    ty: number;
    targetId: number | null;
    t: number;
  }[] = [];

  /* ---------- Тир / ПВО ---------- */
  private shells: Shell[] = [];
  private rangeMissiles: RangeMissile[] = [];
  private rangeTargets: RangeTarget[] = [];
  private popups: ScorePopup[] = [];
  private rangeSalvoQueue: {
    tx: number;
    ty: number;
    targetId: number | null;
    t: number;
    spread: number;
  }[] = [];
  private firing = false;
  private rangeScore = 0;
  private rangeHits = 0;
  private rangeShots = 0;
  private rangeSpawnTimer = 0;
  private missileTube = 0;
  private turret = {
    x: 0, y: 0,
    angle: -Math.PI / 2,
    reload: 0,
    reloadMax: 1,
    recoil: 0,
    flash: 0,
    flakCd: 0,
  };

  /* ---------- Защита ---------- */
  private defense: DefenseState = {
    x: 0, y: 0, scale: 1, angle: 0,
    hp: 0, maxHp: 0,
    flash: 0,
    over: false,
    victory: false,
    route: 0,
    wave: 0,
    waveActive: false,
    waveTimer: 0,
    kills: 0,
    spawnQueue: [],
    squads: [],
    spawnTimer: 0,
    banner: '',
    bannerT: 0,
    enemies: [],
    missiles: [],
    enemyShots: [],
    shells: [],
    ciws: createCiws(),
    modules: createModules(),
    cassetteAmmo: CASSETTE_SIZE,
    cassetteMax: CASSETTE_SIZE,
    cd1: 0, cd1max: 1,
    cd2: 0, cd2max: 1,
    heavyQueue: 0,
    heavyTimer: 0,
    heavyTargetId: null,
    escorts: createEscorts(),
    lockedId: null,
    launcher1: -Math.PI / 2,
    launcher2: -Math.PI / 2,
    engineAcc: 0,
    smokeAcc: 0,
    engineStall: 0,
    engineRepairCd: 0,
  };

  private bg: HTMLCanvasElement | null = null;
  private bgTheme: ThemeKey | null = null;

  /* ---------- Дредноут ---------- */
  /* Состояние рейда живёт всегда: режим офлайн, массивы пусты вне боя. */
  private boss: BossState = createBossState();
  /* Флаг сетевой сессии: офлайн-режимы в сети недоступны. */
  private networkSession = false;

  private shake = 0;
  private spawnTimer = 0.3;
  private nextId = 1;
  private hitsChase = 0;
  private hitsBuild = 0;
  private collisions = 0;
  private fps = 60;
  private hudTimer = 0;
  private cursor = { x: 0, y: 0, inside: false, known: false };

  constructor(
    canvas: HTMLCanvasElement,
    container: HTMLElement,
    onHud: (h: HudState) => void,
    onToast: (t: ToastRequest) => void,
  ) {
    this.canvas = canvas;
    this.container = container;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.onHud = onHud;
    this.onToast = onToast;

    this.resize();
    this.seedScene();
    this.resetDefense(true);

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(container);
    }
    window.addEventListener('resize', this.onWindowResize);

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ---------- публичное API ---------- */

  setSettings(next: Settings) {
    const prev = this.settings;
    this.settings = next;
    this.audio.setMuted(next.muted);
    if (next.theme !== prev.theme) this.buildBackground();

    if (next.mode !== prev.mode) {
      this.applyMode(next.mode);
    } else if (next.mode === 'build' && next.fighterEnabled !== prev.fighterEnabled) {
      // Истребитель включается/выключается на лету, не трогая уже построенную сцену.
      if (next.fighterEnabled) this.buildFighter();
      else {
        this.fighter = null;
        this.salvoQueue = [];
        this.fighterTrailAcc = 0;
      }
    } else if (next.mode === 'range' && next.rangePath !== prev.rangePath) {
      // Смена типа траекторий пересобирает волну мишеней без «призраков».
      this.rangeTargets = [];
      this.rangeSpawnTimer = 0;
    } else if (next.mode === 'defense') {
      this.applyDefenseSettings(prev, next);
    } else if (next.mode === 'boss') {
      this.applyBossSettings(prev, next);
    }

    // Страховка на случай неполного/повторного обновления настроек.
    if (next.mode === 'build' && next.fighterEnabled) {
      if (!this.fighter) this.buildFighter();
    } else if (this.fighter) {
      this.fighter = null;
      this.salvoQueue = [];
      this.fighterTrailAcc = 0;
    }

    // В классической стройке бак бесконечный, но ракеты истребителя всегда
    // ограничены по времени, чтобы не могли бесконечно кружить над целью.
    const infiniteFuel = !next.fuelOn || (next.mode === 'build' && !next.fighterEnabled);
    if (infiniteFuel) {
      for (const r of this.rockets) {
        if (r.powered && r.hardpointId == null && Number.isFinite(r.maxFuel)) {
          r.fuel = Infinity;
          r.maxFuel = Infinity;
        }
      }
    }
  }

  unlockAudio() { this.audio.unlock(); }

  setPaused(value: boolean) {
    this.paused = value;
    if (value) {
      this.firing = false;
      this.audio.setEngine(0, 240);
    }
  }

  togglePause() {
    this.setPaused(!this.paused);
    return this.paused;
  }

  /* Камера фиксирована: колесо больше не меняет масштаб сцены. */
  private screenToWorld(x: number, y: number) {
    return { x, y };
  }

  pointerMove(x: number, y: number) {
    const p = this.screenToWorld(x, y);
    this.cursor.x = p.x;
    this.cursor.y = p.y;
    this.cursor.inside = true;
    this.cursor.known = true;
  }

  pointerLeave() {
    this.cursor.inside = false;
    this.firing = false;
  }

  pointerUp() { this.firing = false; }

  pointerDown(screenX: number, screenY: number, button: number) {
    const { x, y } = this.screenToWorld(screenX, screenY);
    this.pointerMove(screenX, screenY);

    const s = this.settings;

    if (s.mode === 'range') {
      // ПКМ и Space всегда дают залп ЗУР; ЛКМ — огонь выбранным боеприпасом.
      if (button === 2) {
        this.launchRangeSalvo();
        return;
      }
      if (button !== 0) return;
      if (s.rangeWeapon === 'missile') {
        this.launchRangeSalvo();
        return;
      }
      this.firing = true;
      this.fireFlak();
      return;
    }

    if (s.mode === 'defense') {
      if (this.defense.over) return;
      // ПКМ — кассетный залп, ЛКМ — захват цели и пуск тяжёлой ракеты.
      if (button === 2) this.fireDefenseCassette();
      else if (button === 0) this.handleDefenseClick(x, y);
      return;
    }

    if (s.mode === 'boss') {
      // ПКМ — залп по вееру, ЛКМ — одиночный пуск по выбранному модулю.
      if (this.boss?.over) return;
      if (button === 2) this.launchBossSalvo();
      else if (button === 0) this.launchBossMissile();
      return;
    }

    if (s.mode === 'chase') {
      if (button !== 2) this.launch();
      return;
    }

    // ПКМ всегда удаляет объект в режиме постройки, даже с активным истребителем.
    if (button === 2) {
      this.removeAt(x, y);
      return;
    }

    // Клик по существующему объекту захватывает его как цель для истребителя.
    // Клик по пустому месту продолжает работать инструментом постройки, а ластик
    // по объекту удаляет его, не мешая строительным инструментам.
    if (s.fighterEnabled && this.fighter && s.tool !== 'erase') {
      const obj = this.objectAt(x, y);
      if (obj) {
        this.lockTarget(obj.id);
        this.audio.blip(760);
        this.onToast({ text: obj.kind === 'wall' ? 'Стена захвачена' : 'Цель захвачена' });
        return;
      }
    }

    this.placeAt(x, y);
  }

  launch() {
    if (this.settings.mode === 'defense') {
      this.fireDefenseCassette();
      return;
    }
    if (this.settings.mode === 'boss') {
      this.launchBossSalvo();
      return;
    }
    if (this.settings.mode === 'range') {
      this.launchRangeSalvo();
      return;
    }
    if (this.settings.mode === 'build' && this.settings.fighterEnabled) {
      // В режиме постройки с истребителем обычный авто-пуск отключён —
      // ракеты выпускает только самолёт.
      this.fireSalvo();
      return;
    }
    if (this.rockets.length >= MAX_ROCKETS_HARD) return;
    if (this.settings.mode === 'build' && this.objects.length === 0) {
      this.onToast({ text: 'Сначала поставьте цель — кликните по сцене' });
      return;
    }
    this.spawnRocket();
    this.spawnTimer = this.delay();
  }

  scatter() {
    const w = this.width;
    const h = this.height;
    for (let i = 0; i < 5; i++) {
      this.addObject('target', rand(w * 0.08, w * 0.7), rand(h * 0.14, h * 0.8));
    }
    this.addObject('wall', rand(w * 0.22, w * 0.6), rand(h * 0.25, h * 0.7), Math.random() > 0.5);
    this.audio.blip(700);
    this.onToast({ text: 'Случайная расстановка готова' });
  }

  clearObjects() {
    if (this.settings.mode !== 'build') return;
    if (this.objects.length === 0) {
      this.onToast({ text: 'Сцена уже пуста' });
      return;
    }
    this.cleared = this.objects.slice();
    this.objects = [];
    this.onToast({
      text: `Удалено объектов: ${this.cleared.length}`,
      actionLabel: 'Вернуть',
      action: () => this.undoClear(),
    });
  }

  clearWrecks() {
    const wrecks = this.rockets.filter((r) => !r.powered && !isIgniting(r));
    if (wrecks.length === 0) {
      this.onToast({ text: 'Обломков на сцене нет' });
      return;
    }
    for (const w of wrecks) this.puff(w.x, w.y, 6);
    this.rockets = this.rockets.filter((r) => r.powered || isIgniting(r));
    this.audio.blip(260);
    this.onToast({ text: `Убрано обломков: ${wrecks.length}` });
  }

  clearScene() {
    if (this.settings.mode === 'defense') {
      this.restartDefense();
      return;
    }
    if (this.settings.mode === 'boss') {
      this.restartBoss();
      return;
    }
    if (this.settings.mode === 'range') {
      this.resetRange();
      return;
    }
    if (this.settings.mode === 'chase') {
      this.clearWrecks();
      return;
    }
    this.clearObjects();
  }

  resetRange() {
    if (this.settings.mode !== 'range') return;
    this.shells = [];
    this.rangeMissiles = [];
    this.rangeTargets = [];
    this.rangeSalvoQueue = [];
    this.popups = [];
    this.firing = false;
    this.rangeScore = 0;
    this.rangeHits = 0;
    this.rangeShots = 0;
    this.rangeSpawnTimer = 0.8;
    this.missileTube = 0;
    this.turret.reload = 0;
    this.turret.reloadMax = 1;
    this.turret.recoil = 0;
    this.turret.flash = 0;
    this.turret.flakCd = 0;
    this.positionTurret();
    const wanted = this.rangeTargetGoal();
    for (let i = 0; i < wanted; i++) this.spawnRangeTarget(true);
    this.audio.blip(420);
    this.onToast({ text: 'Тир очищен' });
  }

  /* ---------- Защита: публичное API ---------- */

  resetDefense(silent = false) {
    const s = this.settings;
    const maxHp = clamp(s.defenseMaxHp, 20, 500);
    const cd1max = clamp(s.defenseReload1, 1, 30);
    const cd2max = clamp(s.defenseReload2, 0.8, 20);
    this.defense = {
      x: 0, y: 0, scale: 1, angle: 0,
      hp: maxHp, maxHp,
      flash: 0,
      over: false,
      victory: false,
      route: 0,
      wave: 0,
      waveActive: false,
      waveTimer: 1.5,
      kills: 0,
      spawnQueue: [],
      squads: [],
      spawnTimer: 0,
      banner: '',
      bannerT: 0,
      enemies: [],
      missiles: [],
      enemyShots: [],
      shells: [],
      ciws: createCiws(),
      modules: createModules(),
      cassetteAmmo: CASSETTE_SIZE,
      cassetteMax: CASSETTE_SIZE,
      cd1: 0, cd1max,
      cd2: 0, cd2max,
      heavyQueue: 0,
      heavyTimer: 0,
      heavyTargetId: null,
      escorts: createEscorts(),
      lockedId: null,
      launcher1: -Math.PI / 2,
      launcher2: -Math.PI / 2,
      engineAcc: 0,
      smokeAcc: 0,
      engineStall: 0,
      engineRepairCd: 0,
    };
    this.positionDefenseCruiser();
    if (!silent) {
      this.particles = [];
      this.booms = [];
      this.shake = 0;
      this.audio.waveAlarm();
      this.onToast({ text: 'Оборона: крейсер в строю. Отбивайте волны!' });
    }
  }

  restartDefense() {
    if (this.settings.mode !== 'defense') return;
    this.resetDefense(false);
  }

  /* ---------- Дредноут: публичное API ---------- */

  /* Офлайн-режимы в сетевой сессии недоступны — единая точка проверки для UI. */
  canEnterMode(mode: Mode) {
    return !(this.networkSession && isOfflineOnlyMode(mode));
  }

  setNetworkSession(active: boolean) {
    this.networkSession = !!active;
  }

  /* Новый рейд: сброс уровня, модулей, платформы и оружия. */
  resetBoss(silent = false, level = 1) {
    const s = this.settings;
    this.boss = createBossState(
      level,
      clamp(s.bossBaseHp, BOSS_BASE_HP_MIN, BOSS_BASE_HP_MAX),
      clamp(s.bossReload, BOSS_RELOAD_MIN, BOSS_RELOAD_MAX),
    );
    this.positionBoss();
    if (!silent) {
      this.particles = [];
      this.booms = [];
      this.shake = 0;
      this.audio.bossAlarm();
      this.onToast({ text: 'Дредноут на орбите: щит → башни → реактор' });
    }
  }

  restartBoss() {
    if (this.settings.mode !== 'boss') return;
    this.resetBoss(false, 1);
  }

  /* Следующий корпус: уровень +1, прочность и темп огня выше. */
  nextBossLevel() {
    if (this.settings.mode !== 'boss') return;
    const level = Math.max(1, (this.boss?.level ?? 1) + 1);
    this.resetBoss(false, level);
    this.onToast({ text: `Рейд: уровень ${level}` });
  }

  /* Одиночный пуск ракеты платформы. */
  launchBossMissile() {
    if (this.settings.mode !== 'boss') return;
    const b = this.boss;
    if (!b || b.over) return;
    if (b.reload > 0) {
      this.toastDryFire(`Перезарядка платформы: ${b.reload.toFixed(1)} с`);
      return;
    }
    if (b.missiles.length >= MAX_BOSS_MISSILES_HARD) {
      this.toastDryFire('Пусковые ячейки пусты');
      return;
    }
    this.spawnBossMissile(b.aim + rand(-0.02, 0.02));
    b.reload = b.reloadMax;
    b.baseRecoil = 1;
    this.audio.whoosh();
  }

  /* Залп веером: ракеты выходят из ячеек с интервалом BOSS_SALVO_GAP. */
  launchBossSalvo() {
    if (this.settings.mode !== 'boss') return;
    const b = this.boss;
    if (!b || b.over) return;
    if (b.reload > 0) {
      this.toastDryFire(`Перезарядка платформы: ${b.reload.toFixed(1)} с`);
      return;
    }
    const want = clamp(Math.round(this.settings.bossSalvo), 1, 6);
    const room = Math.max(0, MAX_BOSS_MISSILES_HARD - b.missiles.length);
    const count = Math.min(want, room);
    if (count <= 0) {
      this.toastDryFire('Пусковые ячейки пусты');
      return;
    }
    for (let i = 0; i < count; i++) {
      const centred = i - (count - 1) / 2;
      this.spawnBossMissile(b.aim + centred * 0.085 + rand(-0.012, 0.012), i * BOSS_SALVO_GAP);
    }
    b.reload = b.reloadMax * (1 + 0.1 * (count - 1));
    b.baseRecoil = 1;
    this.audio.whoosh();
    this.audio.blip(520);
  }

  /* Кассетный пуск: одна кассета — один бустер, раскрывающийся на семь ракет. */
  fireDefenseCassette() {
    if (this.settings.mode !== 'defense') return;
    const d = this.defense;
    if (d.over) return;

    const launcher = moduleById(d.modules, 'launcher1');
    if (!launcher || !isModuleOnline(launcher)) {
      this.onToast({ text: 'Кассетная пусковая выведена из строя' });
      this.audio.blip(210);
      return;
    }
    if (d.cd1 > 0) {
      this.onToast({ text: `Кассетная установка: перезарядка ${Math.ceil(d.cd1)} с` });
      this.audio.blip(210);
      return;
    }
    this.launchDefenseCassette();
  }

  /* Тяжёлая ракета: серия из 1–4 ракет по захваченной/наведённой цели. */
  fireDefenseHeavy() {
    if (this.settings.mode !== 'defense') return;
    const d = this.defense;
    if (d.over) return;

    let target: DefenseEnemy | null = d.enemies.find((e) => e.id === d.lockedId && e.hp > 0) ?? null;
    if (!target && this.cursor.known) {
      target = this.defenseEnemyAtPoint(this.cursor.x, this.cursor.y, 16);
    }
    if (!target) {
      this.onToast({ text: 'Нет цели: наведите курсор на врага или кликните по нему' });
      this.audio.blip(200);
      return;
    }
    if (d.cd2 > 0 || d.heavyQueue > 0) {
      d.lockedId = target.id;
      const left = d.heavyQueue > 0 ? d.heavyQueue : 0;
      this.onToast({
        text: left > 0
          ? `Серия в воздухе: осталось ${left} ракет`
          : `Тяжёлая ракета: перезарядка ${d.cd2.toFixed(1)} с`,
      });
      this.audio.blip(200);
      return;
    }
    this.launchDefenseHeavy(target);
  }

  fireRangePrimary() {
    if (this.settings.mode !== 'range') return;
    if (this.settings.rangeWeapon === 'missile') this.launchRangeSalvo();
    else this.fireFlak();
  }

  undoClear() {
    if (!this.cleared || this.cleared.length === 0) return;
    const existing = new Set(this.objects.map((o) => o.id));
    for (const o of this.cleared) if (!existing.has(o.id)) this.objects.push(o);
    this.cleared = null;
    this.audio.blip(520);
    this.onToast({ text: 'Объекты возвращены на сцену' });
  }

  exportPng() {
    try {
      const a = document.createElement('a');
      a.href = this.canvas.toDataURL('image/png');
      a.download = `rocket-${this.settings.mode}.png`;
      a.click();
      this.onToast({ text: 'Кадр сохранён в PNG' });
    } catch {
      this.onToast({ text: 'Браузер не дал сохранить кадр' });
    }
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onWindowResize);
    this.ro?.disconnect();
    this.ro = null;
    this.audio.destroy();
    this.particles = [];
    this.rockets = [];
    this.booms = [];
    this.salvoQueue = [];
    this.fighter = null;
    this.hudTimer = 0;
    this.fighterTrailAcc = 0;
    this.lastDryFireToast = -Infinity;
    this.shells = [];
    this.rangeMissiles = [];
    this.rangeTargets = [];
    this.rangeSalvoQueue = [];
    this.popups = [];
    this.firing = false;
    this.rangeScore = 0;
    this.rangeHits = 0;
    this.rangeShots = 0;
    this.rangeSpawnTimer = 0;
    this.paused = false;
    /* Босс-рейд: гасим массивы, чтобы после destroy() не текли ссылки. */
    if (this.boss) {
      this.boss.missiles = [];
      this.boss.shots = [];
      this.boss = createBossState();
    }
  }

  /* ---------- API истребителя ---------- */

  fireSalvo() {
    const f = this.fighter;
    if (!f) return;
    const s = this.settings;

    let tx: number, ty: number;
    if (f.lockedId !== null) {
      const o = this.objects.find((it) => it.id === f.lockedId);
      if (o) { tx = o.x; ty = o.y; }
      else { f.lockedId = null; tx = this.cursor.x; ty = this.cursor.y; }
    } else {
      tx = this.cursor.x;
      ty = this.cursor.y;
    }

    const ready = f.hardpoints
      .filter((h) => h.loaded)
      .sort((a, b) => sideOrder(a) - sideOrder(b));

    if (ready.length === 0) {
      this.toastDryFire('Все пилоны пусты — ждём перезарядки');
      return;
    }

    // Залп не должен обходить общий лимит ракет: учитываем уже летящие
    // и ещё не выпущенные ракеты из очереди.
    const room = Math.max(0, MAX_ROCKETS_HARD - this.rockets.length - this.salvoQueue.length);
    if (room === 0) {
      this.toastDryFire('Небо переполнено — ждём, пока ракеты уйдут');
      return;
    }

    const count = Math.min(
      Number.isFinite(s.salvoSize) ? Math.max(1, Math.floor(s.salvoSize)) : 2,
      ready.length,
      room,
    );
    if (count === 0) return;

    const targetId = f.lockedId;
    const salvoDelay = Number.isFinite(s.salvoDelay) ? Math.max(0, s.salvoDelay) : 0.12;
    const reloadTime = Number.isFinite(s.reloadTime) ? Math.max(0, s.reloadTime) : 0.5;
    const lefts = ready.filter((h) => h.side === 'left');
    const rights = ready.filter((h) => h.side === 'right');
    const centers = ready.filter((h) => h.side === 'center');
    const chosen: Hardpoint[] = [];
    for (let i = 0; i < count; i++) {
      if (i % 2 === 0 && lefts.length) chosen.push(lefts.shift()!);
      else if (rights.length) chosen.push(rights.shift()!);
      else if (lefts.length) chosen.push(lefts.shift()!);
      else if (centers.length) chosen.push(centers.shift()!);
    }

    // Заносим в очередь СРАЗУ, помечая пилоны занятыми — иначе зажатый Space
    // за один кадр наберёт дубли. Обработка очереди идёт в update() по dt.
    chosen.forEach((h, i) => {
      h.loaded = false;
      h.reloading = reloadTime;
      this.salvoQueue.push({ h, tx, ty, targetId, t: i * salvoDelay });
    });

    // жёсткий предохранитель очереди
    if (this.salvoQueue.length > 24) this.salvoQueue.splice(0, this.salvoQueue.length - 24);

    this.audio.blip(520);
  }

  private toastDryFire(text: string) {
    if (this.time - this.lastDryFireToast < 1.2) return;
    this.lastDryFireToast = this.time;
    this.onToast({ text });
  }

  lockTarget(id: number | null) {
    if (this.fighter) this.fighter.lockedId = id;
  }

  reloadAllHardpoints() {
    if (!this.fighter) return;
    for (const h of this.fighter.hardpoints) {
      h.loaded = true;
      h.reloading = 0;
    }
    this.audio.blip(660);
    this.onToast({ text: 'Все пилоны перезаряжены' });
  }

  getFighterStatus() {
    const f = this.fighter;
    if (!f) return null;
    return {
      loaded: f.hardpoints.filter((h) => h.loaded).length,
      total: f.hardpoints.length,
      lockedId: f.lockedId,
    };
  }

  /* ---------- API режима «Тир / ПВО» ---------- */

  launchRangeSalvo() {
    const s = this.settings;
    if (s.mode !== 'range') return;

    if (this.turret.reload > 0) {
      this.toastDryFire('Пусковые контейнеры перезаряжаются');
      return;
    }

    const room = Math.max(
      0,
      MAX_RANGE_MISSILES_HARD - this.rangeMissiles.length - this.rangeSalvoQueue.length,
    );
    if (room === 0) {
      this.toastDryFire('Небо переполнено — ждём, пока ракеты уйдут');
      return;
    }

    const wanted = Number.isFinite(s.rangeSalvo) ? Math.floor(s.rangeSalvo) : 2;
    const count = Math.min(clamp(wanted, 1, RANGE_SALVO_MAX), room);
    if (count <= 0) return;

    const locked = this.rangeTargetAtPoint(this.cursor.x, this.cursor.y, 16);
    const tx = Number.isFinite(this.cursor.x) ? this.cursor.x : this.width / 2;
    const ty = Number.isFinite(this.cursor.y) ? this.cursor.y : this.height * 0.3;

    // Веер: каждая ракета получает свой угол и точку прицеливания, а очередь
    // разносит пуски во времени, чтобы 10 ракет не сливались в одну точку.
    const spreadStep = 0.045;
    for (let i = 0; i < count; i++) {
      const centred = i - (count - 1) / 2;
      this.rangeSalvoQueue.push({
        tx: clamp(tx + rand(-10, 10), 4, Math.max(4, this.width - 4)),
        ty: clamp(ty + rand(-10, 10), 4, Math.max(4, this.height - 4)),
        targetId: locked && locked.hp > 0 ? locked.id : null,
        t: i * RANGE_SALVO_GAP,
        spread: centred * spreadStep + rand(-0.012, 0.012),
      });
    }
    if (this.rangeSalvoQueue.length > MAX_RANGE_MISSILES_HARD) {
      this.rangeSalvoQueue.splice(0, this.rangeSalvoQueue.length - MAX_RANGE_MISSILES_HARD);
    }

    const reload = Number.isFinite(s.rangeReload) ? clamp(s.rangeReload, 0.3, 10) : 2.4;
    this.turret.reload = reload;
    this.turret.reloadMax = reload;
    this.audio.blip(560);
  }

  private rangeTargetGoal() {
    const n = Number.isFinite(this.settings.rangeTargetCount)
      ? Math.floor(this.settings.rangeTargetCount)
      : 5;
    return clamp(n, 2, 10);
  }

  private positionTurret() {
    this.turret.x = this.width / 2;
    this.turret.y = Math.max(90, this.height - 46);
  }

  private waterLine() {
    return clamp(
      this.height * 0.74,
      this.height * 0.48,
      Math.max(this.height * 0.48, this.height - 84),
    );
  }

  private turretMuzzle(angle = this.turret.angle) {
    const len = 58;
    return {
      x: this.turret.x + Math.cos(angle) * len,
      y: this.turret.y + Math.sin(angle) * len,
    };
  }

  private clampTurretAngle(a: number) {
    const edge = Math.PI - 0.12;
    if (!Number.isFinite(a)) return -Math.PI / 2;
    return clamp(normAngle(a), -edge, -0.12);
  }

  /* Башня наводится только в верхнюю полусферу: под ноги не стреляем. */
  private turretAimAngle() {
    let dx = this.cursor.x - this.turret.x;
    let dy = this.cursor.y - this.turret.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return -Math.PI / 2;
    if (Math.hypot(dx, dy) < 4) { dx = 0; dy = -1; }
    let a = Math.atan2(dy, dx);
    if (!Number.isFinite(a)) return -Math.PI / 2;
    if (a > 0) a = a <= Math.PI / 2 ? -0.12 : -Math.PI + 0.12;
    return this.clampTurretAngle(a);
  }

  private rangeTargetAtPoint(x: number, y: number, pad = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    let best: RangeTarget | null = null;
    let bestDist = Infinity;
    for (const t of this.rangeTargets) {
      const d = Math.hypot(t.x - x, t.y - y);
      if (d <= t.r + pad && d < bestDist) { best = t; bestDist = d; }
    }
    return best;
  }

  private rangeTargetAtSegment(x1: number, y1: number, x2: number, y2: number) {
    for (let i = this.rangeTargets.length - 1; i >= 0; i--) {
      const t = this.rangeTargets[i];
      // Небольшой радиовзрыватель: ЗУР подрывается рядом с целью, а не строго
      // при геометрическом попадании в её центр.
      if (segCircle(x1 - t.x, y1 - t.y, x2 - t.x, y2 - t.y, t.r + 10)) return t;
    }
    return null;
  }

  private fireFlak() {
    const s = this.settings;
    if (s.mode !== 'range' || s.rangeWeapon !== 'flak') return;
    if (this.turret.flakCd > 0) return;
    if (this.shells.length >= MAX_SHELLS_HARD) return;

    const rate = Number.isFinite(s.rangeRate) ? clamp(s.rangeRate, 1, 20) : 6;
    this.turret.flakCd = 1 / rate;

    const angle = this.clampTurretAngle(this.turret.angle + rand(-0.035, 0.035));
    const m = this.turretMuzzle(angle);
    const tx = Number.isFinite(this.cursor.x) ? this.cursor.x : m.x;
    const ty = Number.isFinite(this.cursor.y) ? this.cursor.y : m.y;
    const dist = clamp(Math.hypot(tx - m.x, ty - m.y), 40, 1700);
    const shellSpeed = 980;
    const flight = clamp(dist / shellSpeed + 0.04, 0.08, 1.8);

    this.shells.push({
      id: this.nextId++,
      x: m.x, y: m.y, px: m.x, py: m.y,
      vx: Math.cos(angle) * shellSpeed,
      vy: Math.sin(angle) * shellSpeed,
      life: 0, maxLife: flight,
      damage: 1,
      radius: 3,
    });

    this.rangeShots += 1;
    this.turret.recoil = Math.min(1, this.turret.recoil + 0.75);
    this.turret.flash = 1;

    for (let i = 0; i < 4; i++) {
      const a = angle + rand(-0.35, 0.35);
      this.particles.push({
        x: m.x, y: m.y,
        vx: Math.cos(a) * rand(70, 210),
        vy: Math.sin(a) * rand(70, 210),
        life: 0, maxLife: rand(0.08, 0.16),
        size: rand(2, 4), type: 'flame', seed: Math.random() * 10,
      });
    }
    this.audio.blip(rand(760, 920));
  }

  private spawnRangeMissile(
    q: { tx: number; ty: number; targetId: number | null; spread?: number },
  ) {
    if (this.rangeMissiles.length >= MAX_RANGE_MISSILES_HARD) return;
    const angle = this.clampTurretAngle(this.turret.angle + (q.spread ?? 0));
    const side = this.missileTube++ % 2 === 0 ? -1 : 1;
    const off = 10 * side;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const mx = this.turret.x + cos * 40 - sin * off;
    const my = this.turret.y + sin * 40 + cos * off;

    this.rangeMissiles.push({
      id: this.nextId++,
      x: mx, y: my, px: mx, py: my,
      vx: cos * 160, vy: sin * 160,
      angle, speed: 160,
      turnRate: 0,
      boost: rand(0.15, 0.25),
      targetId: q.targetId,
      aimX: q.tx, aimY: q.ty,
      life: 0,
      trailAcc: 0,
    });

    this.rangeShots += 1;
    this.turret.recoil = Math.min(1, this.turret.recoil + 0.55);
    this.turret.flash = Math.max(this.turret.flash, 0.8);
    this.puff(mx, my, 5);
    this.audio.blip(620);
  }

  private spawnRangeTarget(initial = false) {
    const w = this.width;
    const h = this.height;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 40 || h < 40) return;

    const sel = this.settings.rangePath;
    const motions: RangeMotion[] = ['horizontal', 'wave', 'circle'];
    const motion: RangeMotion = sel === 'all'
      ? motions[Math.floor(Math.random() * motions.length)]
      : sel;

    const water = this.waterLine();
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const speedK = rand(0.85, 1.25);
    const seed = Math.random() * 10;

    let kind: RangeTargetKind;
    let r: number;
    let hp: number;
    let baseScore: number;
    let x: number;
    let y = h * 0.3;
    let baseY = y;
    let cx = w * 0.5;
    let cy = h * 0.3;
    let orbitR = 70;
    const orbitAngle = rand(0, Math.PI * 2);
    let amp = 0;
    let freq = 1;
    let spin = 0;

    if (motion === 'horizontal') {
      const boat = Math.random() < 0.45;
      if (boat) {
        kind = 'boat'; r = 36; hp = 4; baseScore = 240;
        baseY = clamp(water + rand(2, 18), water, this.height - 46);
      } else if (Math.random() < 0.5) {
        kind = 'shield'; r = 24; hp = 2; baseScore = 110;
        baseY = rand(h * 0.16, Math.max(h * 0.2, water - 90));
      } else {
        kind = 'drone'; r = 17; hp = 1; baseScore = 170;
        baseY = rand(h * 0.14, Math.max(h * 0.18, water - 70));
      }
      y = baseY;
      x = initial ? rand(w * 0.12, w * 0.85) : (dir > 0 ? -r - 24 : w + r + 24);
    } else if (motion === 'wave') {
      if (Math.random() < 0.6) {
        kind = 'drone'; r = 17; hp = 1; baseScore = 170;
      } else {
        kind = 'shield'; r = 24; hp = 2; baseScore = 110;
      }
      baseY = rand(h * 0.18, Math.max(h * 0.22, water - 70));
      x = rand(w * 0.16, w * 0.86);
      y = baseY;
      amp = rand(26, 65);
      freq = rand(0.7, 1.5);
      spin = rand(-0.7, 0.7);
    } else {
      if (Math.random() < 0.7) {
        kind = 'drone'; r = 17; hp = 1; baseScore = 170;
      } else {
        kind = 'shield'; r = 24; hp = 2; baseScore = 110;
      }
      const maxR = Math.max(42, Math.min(110, w * 0.16));
      orbitR = rand(42, maxR);
      cx = rand(w * 0.24, w * 0.76);
      cy = rand(h * 0.18, Math.max(h * 0.2, water - orbitR - 40));
      x = cx + Math.cos(orbitAngle) * orbitR;
      y = cy + Math.sin(orbitAngle) * orbitR;
      spin = rand(-1.4, 1.4);
    }

    const baseSpeed = Number.isFinite(this.settings.rangeTargetSpeed)
      ? clamp(this.settings.rangeTargetSpeed, 20, 240)
      : 90;
    const score = Math.max(
      40,
      Math.round(
        baseScore *
        (0.75 + clamp(baseSpeed * speedK, 20, 240) / 180) *
        (26 / Math.max(14, r)),
      ),
    );

    this.rangeTargets.push({
      id: this.nextId++,
      kind, motion,
      x, y, baseY,
      cx, cy, orbitR, orbitAngle,
      dir, speedK,
      amp, freq,
      phase: rand(0, Math.PI * 2),
      angle: rand(0, Math.PI * 2),
      spin,
      r, hp, maxHp: hp,
      flash: 0,
      score,
      born: this.time,
      seed,
    });
  }

  private damageRangeTarget(t: RangeTarget, amount: number, hx: number, hy: number) {
    if (t.hp <= 0) return;
    if (!Number.isFinite(amount) || amount <= 0) return;

    t.hp -= amount;
    t.flash = 1;

    if (t.hp > 0) {
      const spark = THEMES[this.settings.theme].spark;
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(50, 190);
        this.particles.push({
          x: hx, y: hy,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
          life: 0, maxLife: rand(0.18, 0.45), size: rand(1.5, 3.5),
          type: 'spark', color: spark[i % spark.length],
          seed: Math.random() * 10,
        });
      }
      this.audio.blip(720);
      return;
    }

    const idx = this.rangeTargets.indexOf(t);
    if (idx >= 0) this.rangeTargets.splice(idx, 1);

    this.rangeHits += 1;
    this.rangeScore += t.score;
    this.popups.push({
      x: t.x, y: t.y - t.r - 6,
      text: `+${t.score}`,
      t: 0, life: 1.15,
      color: t.score >= 260 ? '#ffd166' : '#e9eefc',
    });

    const power = Math.max(0.5, this.settings.power * (t.kind === 'boat' ? 0.95 : 0.7));
    const wood = t.kind === 'boat' ? 38 : t.kind === 'shield' ? 16 : 10;
    this.explode(t.x, t.y, power, wood, t.kind !== 'shield');
  }

  private flakBurst(x: number, y: number, direct: RangeTarget | null) {
    const s = this.settings;
    const power = clamp(s.power * 0.3, 0.18, 0.65);
    this.explode(x, y, power, 0, false);

    const spark = THEMES[s.theme].spark;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(60, 260);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0, maxLife: rand(0.2, 0.55), size: rand(1.5, 3.4),
        type: 'spark', color: spark[i % spark.length], seed: Math.random() * 10,
      });
    }

    const R = 58;
    for (let i = this.rangeTargets.length - 1; i >= 0; i--) {
      const t = this.rangeTargets[i];
      const d = Math.hypot(t.x - x, t.y - y);
      if (d > R + t.r) continue;
      const amount = t === direct
        ? 2
        : clamp(1.15 - (d / (R + t.r)) * 0.65, 0.35, 1.15);
      this.damageRangeTarget(t, amount, x, y);
    }
  }

  private missileBurst(x: number, y: number, direct: RangeTarget | null) {
    const s = this.settings;
    const power = clamp(s.power * 0.8, 0.4, 1.8);
    this.explode(x, y, power, 20, true);

    const R = 70;
    for (let i = this.rangeTargets.length - 1; i >= 0; i--) {
      const t = this.rangeTargets[i];
      const d = Math.hypot(t.x - x, t.y - y);
      if (d > R + t.r) continue;
      const amount = t === direct
        ? 4
        : clamp(2.2 - (d / (R + t.r)) * 1.7, 0.5, 2.2);
      this.damageRangeTarget(t, amount, x, y);
    }
  }

  private updateRange(dt: number) {
    const s = this.settings;
    this.positionTurret();

    this.turret.flakCd = Math.max(0, this.turret.flakCd - dt);
    this.turret.reload = Math.max(0, this.turret.reload - dt);
    this.turret.recoil = Math.max(0, this.turret.recoil - dt * 5.5);
    this.turret.flash = Math.max(0, this.turret.flash - dt * 9);

    const desired = this.turretAimAngle();
    const diff = normAngle(desired - this.turret.angle);
    const turnRate = Number.isFinite(s.rangeTurn) ? clamp(s.rangeTurn, 10, 360) : 160;
    const maxTurn = (turnRate * Math.PI / 180) * dt;
    this.turret.angle = this.clampTurretAngle(
      this.turret.angle + clamp(diff, -maxTurn, maxTurn),
    );

    if (this.firing && s.rangeWeapon === 'flak' && this.cursor.inside) this.fireFlak();

    for (let i = this.rangeSalvoQueue.length - 1; i >= 0; i--) {
      const q = this.rangeSalvoQueue[i];
      q.t -= dt;
      if (q.t <= 0) {
        this.spawnRangeMissile(q);
        this.rangeSalvoQueue.splice(i, 1);
      }
    }

    this.updateRangeTargets(dt);
    this.updateShells(dt);
    this.updateRangeMissiles(dt);

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.t += dt;
      p.y -= 36 * dt;
      if (p.t >= p.life) this.popups.splice(i, 1);
    }
    if (this.popups.length > 16) this.popups.splice(0, this.popups.length - 16);
  }

  private updateRangeTargets(dt: number) {
    const s = this.settings;
    const goal = this.rangeTargetGoal();
    if (this.rangeTargets.length > goal) {
      this.rangeTargets.splice(goal, this.rangeTargets.length - goal);
    }

    this.rangeSpawnTimer -= dt;
    if (this.rangeTargets.length < goal && this.rangeSpawnTimer <= 0) {
      this.rangeSpawnTimer = rand(0.45, 0.9);
      this.spawnRangeTarget(false);
    }

    const water = this.waterLine();
    const baseSpeed = Number.isFinite(s.rangeTargetSpeed)
      ? clamp(s.rangeTargetSpeed, 20, 240)
      : 90;
    const margin = 140;

    for (let i = this.rangeTargets.length - 1; i >= 0; i--) {
      const t = this.rangeTargets[i];
      if (
        !Number.isFinite(t.x) || !Number.isFinite(t.y) ||
        !Number.isFinite(t.angle) || !Number.isFinite(t.speedK)
      ) {
        this.rangeTargets.splice(i, 1);
        continue;
      }

      t.flash = Math.max(0, t.flash - dt * 3.2);
      t.angle = normAngle(t.angle + t.spin * dt);
      const spd = baseSpeed * t.speedK;

      if (t.motion === 'horizontal') {
        t.x += t.dir * spd * dt;
        t.y = t.baseY + (t.kind === 'boat' ? Math.sin(this.time * 2 + t.seed) * 1.6 : 0);
        if (t.dir > 0 && t.x > this.width + margin) {
          t.x = -margin;
          t.baseY = t.kind === 'boat'
            ? clamp(water + rand(2, 18), water, this.height - 46)
            : rand(this.height * 0.14, Math.max(this.height * 0.18, water - 70));
        } else if (t.dir < 0 && t.x < -margin) {
          t.x = this.width + margin;
          t.baseY = t.kind === 'boat'
            ? clamp(water + rand(2, 18), water, this.height - 46)
            : rand(this.height * 0.14, Math.max(this.height * 0.18, water - 70));
        }
      } else if (t.motion === 'wave') {
        t.phase += t.freq * dt * (0.55 + spd / 150);
        t.x += t.dir * spd * 0.45 * dt;
        t.y = t.baseY + Math.sin(t.phase) * t.amp;
        if (t.x > this.width + margin) t.x = -margin;
        else if (t.x < -margin) t.x = this.width + margin;
      } else {
        t.orbitAngle += (spd / Math.max(24, t.orbitR)) * dt * t.dir;
        t.x = t.cx + Math.cos(t.orbitAngle) * t.orbitR;
        t.y = t.cy + Math.sin(t.orbitAngle) * t.orbitR;
      }

      if (t.kind === 'boat') {
        t.y = clamp(t.y, water - 8, Math.max(water, this.height - 40));
      } else {
        t.y = clamp(t.y, 40, Math.max(42, water - 24));
      }
    }
  }

  private updateShells(dt: number) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life += dt;
      sh.px = sh.x;
      sh.py = sh.y;

      if (
        !Number.isFinite(sh.x) || !Number.isFinite(sh.y) ||
        !Number.isFinite(sh.vx) || !Number.isFinite(sh.vy)
      ) {
        this.shells.splice(i, 1);
        continue;
      }

      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;

      const hit = this.rangeTargetAtSegment(sh.px, sh.py, sh.x, sh.y);
      if (hit) {
        this.flakBurst(sh.x, sh.y, hit);
        this.shells.splice(i, 1);
        continue;
      }

      const out = sh.x < -80 || sh.x > this.width + 80 || sh.y < -120 || sh.y > this.height + 80;
      if (sh.life >= sh.maxLife || out) {
        this.flakBurst(sh.x, sh.y, null);
        this.shells.splice(i, 1);
      }
    }
  }

  /**
   * Пропорциональный регулятор курса с пределом угловой скорости и
   * углового ускорения. Одинаково работает для обычных ракет и ЗУР:
   * при смене цели/курсора ракета не «щёлкает» носом, а плавно доворачивает.
   */
  private steerMissile(
    angle: number,
    turnRate: number,
    desired: number,
    maxRate: number,
    dt: number,
  ): { angle: number; turnRate: number } {
    const diff = normAngle(desired - angle);
    const wantedRate = clamp(diff * TURN_GAIN, -maxRate, maxRate);
    const maxDelta = maxRate * TURN_ACCEL_FACTOR * dt;
    const nextRate = turnRate + clamp(wantedRate - turnRate, -maxDelta, maxDelta);
    return {
      angle: normAngle(angle + nextRate * dt),
      turnRate: nextRate,
    };
  }

  private updateRangeMissiles(dt: number) {
    for (let i = this.rangeMissiles.length - 1; i >= 0; i--) {
      const m = this.rangeMissiles[i];
      m.life += dt;
      m.px = m.x;
      m.py = m.y;

      if (
        !Number.isFinite(m.x) || !Number.isFinite(m.y) ||
        !Number.isFinite(m.angle) || !Number.isFinite(m.speed)
      ) {
        this.rangeMissiles.splice(i, 1);
        continue;
      }

      let tracked: RangeTarget | undefined;
      if (m.targetId !== null) {
        tracked = this.rangeTargets.find((t) => t.id === m.targetId && t.hp > 0);
      }
      if (!tracked) {
        // Цель потеряна или не была захвачена — ищем ближайшую живую.
        // Если целей на экране нет, ракета не подрывается, а летит по
        // инерции, пока не покинет экран или не истечёт время жизни.
        tracked = this.retargetRangeMissile(m) ?? undefined;
      }
      if (tracked) {
        m.aimX = tracked.x;
        m.aimY = tracked.y;
      } else {
        m.aimX = m.x + Math.cos(m.angle) * 140;
        m.aimY = m.y + Math.sin(m.angle) * 140;
      }
      if (!Number.isFinite(m.aimX) || !Number.isFinite(m.aimY)) {
        m.aimX = this.width / 2;
        m.aimY = this.height * 0.3;
      }

      if (m.boost > 0) {
        // Фаза разгона: строго вдоль направляющей, без наведения.
        m.boost = Math.max(0, m.boost - dt);
        m.turnRate = 0;
        m.speed = Math.min(760, m.speed + 1500 * dt);
      } else {
        const dx = m.aimX - m.x;
        const dy = m.aimY - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const steered = this.steerMissile(
            m.angle, m.turnRate, Math.atan2(dy, dx), RANGE_TURN_RATE, dt,
          );
          m.angle = steered.angle;
          m.turnRate = steered.turnRate;
        }
        // Терминальный режим: вблизи цели ракета сбрасывает скорость, чтобы
        // радиус виража позволял довернуть, а не кружить вокруг мишени.
        const terminal = !!tracked && dist < 320;
        const maxSpeed = terminal ? 260 : 720;
        const accel = terminal ? 1600 : 1300;
        if (m.speed < maxSpeed) m.speed = Math.min(maxSpeed, m.speed + accel * dt);
        else m.speed = Math.max(maxSpeed, m.speed - accel * dt);
      }

      m.vx = Math.cos(m.angle) * m.speed;
      m.vy = Math.sin(m.angle) * m.speed;
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      m.trailAcc = this.emitExhaust(
        m.x, m.y, m.px, m.py, m.angle,
        RANGE_MISSILE_SCALE, dt, m.trailAcc, false,
      );

      const hit = this.rangeTargetAtSegment(m.px, m.py, m.x, m.y);
      if (hit) {
        this.missileBurst(m.x, m.y, hit);
        this.rangeMissiles.splice(i, 1);
        continue;
      }

      const out = m.x < -160 || m.x > this.width + 160 || m.y < -180 || m.y > this.height + 160;
      if (m.life > 9 || out) {
        // Без живых целей ракета не подрывается в воздухе — просто снимаем её.
        if (!out && this.rangeTargets.some((t) => t.hp > 0)) {
          this.missileBurst(m.x, m.y, null);
        }
        this.rangeMissiles.splice(i, 1);
      }
    }
  }

  /* ---------- Защита: симуляция ---------- */

  private applyDefenseSettings(prev: Settings, next: Settings) {
    const d = this.defense;
    if (next.defenseMaxHp !== prev.defenseMaxHp) {
      const newMax = clamp(next.defenseMaxHp, 20, 500);
      const bonus = Math.max(0, newMax - d.maxHp);
      d.maxHp = newMax;
      d.hp = clamp(d.hp + bonus, 1, newMax);
    }
    const cd1max = clamp(next.defenseReload1, 1, 30);
    if (cd1max !== d.cd1max) {
      d.cd1max = cd1max;
      d.cd1 = Math.min(d.cd1, cd1max);
    }
    const cd2max = clamp(next.defenseReload2, 0.8, 20);
    if (cd2max !== d.cd2max) {
      d.cd2max = cd2max;
      d.cd2 = Math.min(d.cd2, cd2max);
    }
  }

  private positionDefenseCruiser() {
    const d = this.defense;
    if (!d) return;
    const route = defenseRouteFor(this.width, this.height);
    // Широкий фиксированный обзор: вокруг крейсера больше моря и манёвра.
    // Флагман крупнее прочих кораблей эскадры: корпус увеличен на четверть.
    d.scale = clamp((Math.min(this.width, this.height) / 900) * DEFENSE_VIEW_SCALE, 0.4, 0.66)
      * CRUISER_HULL_SCALE;
    const routeK = clamp(Number.isFinite(d.route) ? d.route : 0, 0, 1);
    // Крейсер идёт по диагональному маршруту: старт слева, финиш справа-вверху.
    const point = routePointAt(route, routeK);
    d.x = point.x;
    d.y = point.y;
    d.angle = route.angle;
    this.positionDefenseEscorts();
  }

  /* Строй охранения: эскортники держатся на своих местах относительно флагмана. */
  private positionDefenseEscorts() {
    const d = this.defense;
    if (!d || !d.escorts) return;
    const cos = Math.cos(d.angle);
    const sin = Math.sin(d.angle);
    for (const ship of d.escorts) {
      // Строевые места разворачиваются вместе с курсом конвоя.
      ship.x = d.x + (ship.ox * cos - ship.oy * sin) * d.scale;
      ship.y = d.y + (ship.ox * sin + ship.oy * cos) * d.scale
        + Math.sin(this.time * 1.25 + ship.seed) * 1.8;
      // Тонущий корабль оседает в воду и уходит за корму.
      if (!ship.alive) {
        ship.y += ship.sink * 12;
        ship.x -= ship.sink * 10;
      }
    }
  }

  /* Габариты корпуса эскорта в мировых пикселях (с запасом под ракету). */
  private defenseEscortRect(ship: DefenseEscort, pad = 0) {
    const d = this.defense;
    const sc = d.scale * ESCORT_SCALE;
    const cos = Math.abs(Math.cos(d.angle));
    const sin = Math.abs(Math.sin(d.angle));
    // Повёрнутый корпус описываем честным AABB, чтобы попадания не терялись.
    const hw = (ESCORT_HULL_HALF * cos + ESCORT_HULL_BEAM * sin) * sc;
    const hh = (ESCORT_HULL_HALF * sin + ESCORT_HULL_BEAM * cos) * sc;
    return {
      x: ship.x - hw - pad,
      y: ship.y - hh - pad,
      w: hw * 2 + pad * 2,
      h: hh * 2 + pad * 2,
    };
  }

  private defenseMounts() {
    const d = this.defense;
    const bob = Math.sin(this.time * 1.15) * 2.2;
    const cx = d.x;
    const cy = d.y + bob;
    const sc = d.scale;
    const cos = Math.cos(d.angle);
    const sin = Math.sin(d.angle);
    // Все точки на корпусе поворачиваются вместе с курсом конвоя.
    const at = (ox: number, oy: number) => ({
      x: cx + (ox * cos - oy * sin) * sc,
      y: cy + (ox * sin + oy * cos) * sc,
    });
    return {
      cx, cy, bob, sc,
      l1: at(-94, -9),
      l2: at(94, -9),
      /* Две независимые зенитные установки на своих штатных местах. */
      ciws: CIWS_MOUNTS.map((m) => at(m.ox, m.oy)),
    };
  }

  private defenseCruiserRect() {
    const d = this.defense;
    const cos = Math.abs(Math.cos(d.angle));
    const sin = Math.abs(Math.sin(d.angle));
    const hw = (154 * cos + 38 * sin) * d.scale;
    const hh = (154 * sin + 38 * cos) * d.scale;
    return { x: d.x - hw, y: d.y - hh, w: hw * 2, h: hh * 2 };
  }

  private pointOnCruiser(x: number, y: number, pad = 0) {
    const r = this.defenseCruiserRect();
    return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
  }

  private updateDefense(dt: number) {
    const d = this.defense;

    this.positionDefenseCruiser();
    d.flash = Math.max(0, d.flash - dt * 2.4);
    d.bannerT += dt;
    for (const c of d.ciws) {
      c.recoil = Math.max(0, c.recoil - dt * 6);
      c.flash = Math.max(0, c.flash - dt * 14);
      c.cd = Math.max(0, c.cd - dt);
    }
    // Корабли охранения: свои зенитки, вспышки попаданий и погружение.
    for (const ship of d.escorts) {
      ship.flash = Math.max(0, ship.flash - dt * 2.2);
      for (const c of ship.ciws) {
        c.recoil = Math.max(0, c.recoil - dt * 6);
        c.flash = Math.max(0, c.flash - dt * 14);
        c.cd = Math.max(0, c.cd - dt);
      }
      if (!ship.alive && ship.sink < 1) {
        ship.sink = Math.min(1, ship.sink + dt * ESCORT_SINK_SPEED);
        if (this.particles.length < MAX_PARTICLES && Math.random() < dt * 14) {
          this.particles.push({
            x: ship.x + rand(-22, 22), y: ship.y + rand(-6, 6),
            vx: rand(-18, 18), vy: rand(-52, -14),
            life: 0, maxLife: rand(0.6, 1.3), size: rand(3, 7),
            type: 'smoke', color: '#23252d', seed: Math.random() * 10,
          });
        }
      }
    }
    // Модули корпуса: ремонт после вывода из строя.
    syncModules(d.modules, dt);
    d.cd1 = Math.max(0, d.cd1 - dt);
    d.cd2 = Math.max(0, d.cd2 - dt);
    d.engineRepairCd = Math.max(0, d.engineRepairCd - dt);
    if (d.engineStall > 0) {
      d.engineStall = Math.max(0, d.engineStall - dt);
      if (d.engineStall === 0) {
        this.audio.blip(760);
        this.onToast({ text: 'Двигатель отремонтирован — крейсер продолжает путь' });
      }
    }

    // Конвой идёт вперёд даже под боем: маршрут — вторая «полоска жизни».
    // Повреждённый двигатель останавливает крейсер на время ремонта.
    if (!d.over && d.engineStall <= 0) {
      const route = defenseRouteFor(this.width, this.height);
      const prevRoute = Number.isFinite(d.route) ? d.route : 0;
      d.route = clamp(prevRoute + (ROUTE_SPEED_WORLD * dt) / route.length, 0, 1);
      if (d.route !== prevRoute) this.positionDefenseCruiser();
      if (d.route >= 1) {
        d.victory = true;
        d.over = true;
        d.banner = 'КОНВОЙ ПРОРВАЛСЯ';
        d.bannerT = 0;
        this.firing = false;
        d.spawnQueue = [];
        d.squads = [];
        d.enemies = [];
        d.enemyShots = [];
        d.missiles = [];
        d.heavyQueue = 0;
        d.heavyTimer = 0;
        d.heavyTargetId = null;
        d.shells = [];
        this.audio.waveAlarm();
        this.onToast({
          text: `Конвой прорвался! Волн: ${d.wave}, сбито: ${d.kills}`,
        });
      }
    }

    // Пустой магазин кассет автоматически перезаряжается.
    if (d.cassetteAmmo <= 0 && d.cd1 <= 0 && !d.over) {
      d.cassetteAmmo = refillCassette();
      this.audio.blip(640);
      this.onToast({
        text: `Кассетный магазин перезаряжен: ${CASSETTE_SIZE} кассет по ${CASSETTE_SALVO_ROCKETS} ракет`,
      });
    }

    // Всплывающие очки живут и после поражения, чтобы не замирали на экране.
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.t += dt;
      p.y -= 34 * dt;
      if (p.t >= p.life) this.popups.splice(i, 1);
    }
    if (this.popups.length > 18) this.popups.splice(0, this.popups.length - 18);

    if (d.over) return;

    // Волны: отряд выходит целиком каждые несколько секунд, а не по одному.
    if (!d.waveActive) {
      d.waveTimer -= dt;
      if (d.waveTimer <= 0) this.startDefenseWave();
    } else if (d.squads.length > 0) {
      d.spawnTimer -= dt;
      if (d.spawnTimer <= 0) {
        const squad = d.squads[0];
        const room = MAX_DEFENSE_ENEMIES_HARD - d.enemies.length;
        if (room <= 0) {
          d.spawnTimer = SQUAD_RETRY_GAP;
        } else {
          // Сцена заполнена — отряд выходит частями, очередь при этом не теряется.
          const batch = squad.splice(0, Math.min(room, squad.length));
          if (batch.length > 0) {
            this.spawnDefenseSquad(batch);
            d.spawnQueue.splice(0, batch.length);
          }
          if (squad.length === 0) {
            d.squads.shift();
            d.spawnTimer = this.defenseSquadGap();
          } else {
            d.spawnTimer = SQUAD_RETRY_GAP;
          }
        }
      }
    } else if (d.enemies.length === 0) {
      d.waveActive = false;
      d.waveTimer = 2.8;
      this.audio.blip(660);
      this.onToast({ text: `Волна ${d.wave} зачищена` });
    }

    this.updateDefenseEnemies(dt);
    this.updateDefenseEnemyShots(dt);
    this.updateDefenseHeavySalvo(dt);
    this.updateDefenseMissiles(dt);
    this.updateDefenseShells(dt);
    this.updateDefenseCiws(dt);
    this.updateDefenseHullFx(dt);

    if (d.enemies.length > MAX_DEFENSE_ENEMIES_HARD) {
      d.enemies.splice(0, d.enemies.length - MAX_DEFENSE_ENEMIES_HARD);
    }
    if (d.missiles.length > MAX_DEFENSE_MISSILES_HARD) {
      d.missiles.splice(0, d.missiles.length - MAX_DEFENSE_MISSILES_HARD);
    }
    if (d.shells.length > MAX_DEFENSE_SHELLS_HARD) {
      d.shells.splice(0, d.shells.length - MAX_DEFENSE_SHELLS_HARD);
    }
    if (d.enemyShots.length > MAX_DEFENSE_ENEMY_SHOTS_HARD) {
      d.enemyShots.splice(0, d.enemyShots.length - MAX_DEFENSE_ENEMY_SHOTS_HARD);
    }
  }

  private startDefenseWave() {
    const s = this.settings;
    const d = this.defense;
    const diff = clamp(Math.round(s.defenseDifficulty), 1, 5);
    d.wave += 1;
    d.waveActive = true;
    d.waveTimer = 0;
    d.spawnTimer = 0.15;
    d.banner = `ВОЛНА ${d.wave}`;
    d.bannerT = 0;

    // Плотность держим в целевом коридоре: 12–16 дронов и 4–6 ракетниц.
    // На сложности 5 / волне 5 выходит ровно 16 дронов и 6 ракетниц.
    const drones = Math.min(
      WAVE_DRONES_MAX,
      WAVE_DRONES_BASE + Math.ceil((d.wave - 1) * WAVE_DRONE_GROWTH) + diff,
    );
    const launchers = Math.min(
      WAVE_LAUNCHERS_MAX,
      WAVE_LAUNCHERS_BASE
        + Math.floor((d.wave - 1) / WAVE_LAUNCHER_EVERY)
        + Math.floor(diff / 2),
    );
    // Корабли охранения выходят в двух полосах: у горизонта и на переднем плане.
    const warships = Math.min(2, 1 + Math.floor((d.wave - 1) / 3));

    // Воздух выходит тактическими отрядами: 3–5 дронов и 1–2 ракетницы в клине.
    const airSquads = this.buildDefenseAirSquads(drones, launchers);
    for (let i = airSquads.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = airSquads[i];
      airSquads[i] = airSquads[j];
      airSquads[j] = tmp;
    }
    // Корабли перемежаем с воздушными отрядами, чтобы тяжёлые цели не выходили стаей.
    const squads: DefenseEnemyKind[][] = [];
    let airIndex = 0;
    let shipIndex = 0;
    while (airIndex < airSquads.length || shipIndex < warships) {
      if (airIndex < airSquads.length) squads.push(airSquads[airIndex++]);
      if (shipIndex < warships) {
        squads.push(['warship']);
        shipIndex++;
      }
    }
    d.squads = squads;
    d.spawnQueue = squads.flat();
    this.audio.waveAlarm();
  }

  /* Делит дронов и ракетниц на отряды 3–5 + 1–2 без потери целей. */
  private buildDefenseAirSquads(drones: number, launchers: number): DefenseEnemyKind[][] {
    const minSquads = Math.max(1, Math.ceil(drones / SQUAD_DRONE_MAX));
    const maxSquads = Math.max(minSquads, Math.floor(drones / SQUAD_DRONE_MIN));
    const target = clamp(Math.round(drones / 4), minSquads, maxSquads);
    // В каждом отряде должна быть хотя бы одна ракетница.
    const count = Math.max(1, Math.min(target, launchers));
    const droneBase = Math.floor(drones / count);
    const droneExtra = drones % count;
    const launcherExtra = Math.max(0, Math.min(count, launchers - count));
    const squads: DefenseEnemyKind[][] = [];
    for (let i = 0; i < count; i++) {
      const squad: DefenseEnemyKind[] = [];
      const droneCount = droneBase + (i < droneExtra ? 1 : 0);
      for (let k = 0; k < droneCount; k++) squad.push('drone');
      const launcherCount = 1 + (i < launcherExtra ? 1 : 0);
      for (let k = 0; k < launcherCount; k++) squad.push('launcher');
      squads.push(squad);
    }
    return squads;
  }

  /* Пауза между пачками: к поздним волнам и высокой сложности короче. */
  private defenseSquadGap() {
    const s = this.settings;
    const d = this.defense;
    return Math.max(
      SQUAD_GAP_MIN,
      SQUAD_GAP_BASE - d.wave * SQUAD_GAP_WAVE_STEP - s.defenseDifficulty * SQUAD_GAP_DIFF_STEP,
    );
  }

  /* Выводит отряд компактным клином по верхнему краю арены. */
  private spawnDefenseSquad(batch: DefenseEnemyKind[]) {
    if (batch.length === 0) return;
    for (const kind of batch) {
      if (kind === 'warship') this.spawnDefenseEnemy(kind);
    }
    const air = batch.filter((kind) => kind !== 'warship');
    if (air.length === 0) return;

    const droneTotal = air.filter((kind) => kind === 'drone').length;
    const launcherTotal = air.length - droneTotal;
    // На узких экранах клин сжимается, чтобы ведомые не упирались в кромку.
    const fileGap = Math.min(SQUAD_FILE_GAP, Math.max(26, (this.width - 120) / 5));
    const launcherGap = fileGap * 1.15;
    const halfSpread = Math.max(
      ((droneTotal - 1) / 2) * fileGap,
      ((launcherTotal - 1) / 2) * launcherGap,
    );
    const margin = 30 + halfSpread;
    const anchorX = this.width > margin * 2
      ? rand(margin, this.width - margin)
      : this.width / 2;
    const baseY = -50 - rand(0, 22);

    let di = 0;
    let li = 0;
    for (const kind of air) {
      if (kind === 'drone') {
        const slot = di - (droneTotal - 1) / 2;
        this.spawnDefenseEnemy('drone', {
          x: anchorX + slot * fileGap + rand(-SQUAD_JITTER, SQUAD_JITTER),
          y: baseY - Math.abs(slot) * SQUAD_RANK_GAP - rand(0, SQUAD_JITTER),
        });
        di++;
      } else {
        const slot = li - (launcherTotal - 1) / 2;
        this.spawnDefenseEnemy('launcher', {
          x: anchorX + slot * launcherGap + rand(-SQUAD_JITTER, SQUAD_JITTER),
          y: baseY - SQUAD_LAUNCHER_DEPTH
            - Math.abs(slot) * SQUAD_RANK_GAP * 0.8 - rand(0, SQUAD_JITTER),
        });
        li++;
      }
    }
  }

  private spawnDefenseEnemy(kind: DefenseEnemyKind, at?: { x: number; y: number }) {
    const s = this.settings;
    const d = this.defense;
    if (d.enemies.length >= MAX_DEFENSE_ENEMIES_HARD) return;
    const diff = clamp(s.defenseDifficulty, 1, 5);
    const waveK = 1 + (d.wave - 1) * 0.12;
    const route = defenseRouteFor(this.width, this.height);

    if (kind === 'warship') {
      // Корабль охранения входит с фланга в своей полосе и ложится на параллельный курс.
      const waterY = clamp(this.height * 0.2, 96, Math.max(96, route.y - 200));
      // Полосы разводим: второй корабль волны не встаёт в кильватер первому.
      const lane0Taken = d.enemies.some((en) => en.kind === 'warship' && (en.lane ?? 0) === 0);
      const lane1Taken = d.enemies.some((en) => en.kind === 'warship' && (en.lane ?? 0) === 1);
      const lane: 0 | 1 = lane0Taken && !lane1Taken
        ? 1
        : lane1Taken && !lane0Taken
          ? 0
          : Math.random() < 0.5 ? 0 : 1;
      // Две полосы хода: обе параллельны диагонали конвоя.
      const fromLeft = Math.random() < 0.65;
      const dir = fromLeft ? 1 : -1;
      const x = fromLeft ? -rand(90, 150) : this.width + rand(90, 150);
      const laneLine = warshipLanePoint(route, lane, x);
      const y = clamp(laneLine.y, waterY + 34, Math.max(waterY + 34, route.y - 72));
      const angle = fromLeft ? route.angle : normAngle(route.angle + Math.PI);
      const speed = WARSHIP_SPEED * 1.12;
      const hp = Math.round(WARSHIP_HP_BASE + diff * 7 + (d.wave - 1) * 5.5);
      d.enemies.push({
        id: this.nextId++,
        kind,
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        speed,
        hp, maxHp: hp,
        r: 38,
        fireCd: rand(1.2, 2.2),
        strafe: dir,
        seed: Math.random() * Math.PI * 2,
        flash: 0,
        born: this.time,
        length: rand(148, 168),
        aim: angle,
        muzzle: 0,
        lane,
        maneuver: Math.random() * Math.PI * 2,
        ciwsAngle: angle,
        ciwsCd: rand(0.8, 1.6),
        ciwsFlash: 0,
      });
      return;
    }

    const x = at
      ? clamp(at.x, 24, Math.max(24, this.width - 24))
      : rand(38, Math.max(42, this.width - 38));
    const y = at ? at.y : -46 - rand(0, 36);
    const angle = Math.atan2(d.y - 30 - y, d.x - x);
    const speed = (kind === 'drone'
      ? (92 + diff * 7 + d.wave * 3) * Math.min(1.45, waveK)
      : 44 + diff * 2.2) * ENEMY_SPEED_MULT;
    const hp = kind === 'drone'
      ? Math.round(3 + diff * 0.55 + (d.wave - 1) * 0.6)
      : Math.round(12 + diff * 2 + d.wave * 2.1);
    const r = kind === 'drone' ? 15 * DEFENSE_VIEW_SCALE : 25 * DEFENSE_VIEW_SCALE;
    d.enemies.push({
      id: this.nextId++,
      kind,
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      speed,
      hp, maxHp: hp,
      r,
      fireCd: kind === 'drone' ? rand(1.1, 2.1) : rand(1.4, 2.6),
      strafe: Math.random() > 0.5 ? 1 : -1,
      seed: Math.random() * Math.PI * 2,
      flash: 0,
      born: this.time,
    });
  }

  private updateDefenseEnemies(dt: number) {
    const s = this.settings;
    const d = this.defense;
    const diff = clamp(s.defenseDifficulty, 1, 5);
    const shipX = d.x;
    const shipY = d.y - 8 * d.scale;
    const route = defenseRouteFor(this.width, this.height);
    const waterY = clamp(this.height * 0.2, 96, Math.max(96, route.y - 200));

    for (let i = d.enemies.length - 1; i >= 0; i--) {
      const e = d.enemies[i];
      e.flash = Math.max(0, e.flash - dt * 4);
      e.fireCd = Math.max(0, e.fireCd - dt);
      // Полоска HP тянется к фактическому значению, чтобы попадания не «прыгали».
      const hpTarget = Math.max(0, e.hp);
      if (e.hpView === undefined || !Number.isFinite(e.hpView)) e.hpView = hpTarget;
      e.hpView += (hpTarget - e.hpView) * Math.min(1, dt * 6);
      if (Math.abs(hpTarget - e.hpView) < 0.05) e.hpView = hpTarget;
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) {
        d.enemies.splice(i, 1);
        continue;
      }

      const dx = shipX - e.x;
      const dy = shipY - e.y;
      const dist = Math.hypot(dx, dy);
      const toShip = Math.atan2(dy, dx);

      if (e.kind === 'warship') {
        // Тяжёлый корабль держит свою полосу и плавно маневрирует вдоль курса конвоя.
        e.muzzle = Math.max(0, (e.muzzle ?? 0) - dt * 8);
        const lane = e.lane ?? 0;
        const dir = e.strafe >= 0 ? 1 : -1;
        const len = e.length ?? 154;
        // Полосы не пересекаются: корабль ходит вдоль своей параллели курсу конвоя.
        // Точка удержания «дышит» вдоль курса и медленно уходит по вертикали.
        const sway = Math.sin(this.time * 0.32 + (e.maneuver ?? e.seed));
        const stationX = clamp(
          shipX + dir * (WARSHIP_STANDOFF + sway * WARSHIP_STANDOFF_SWAY),
          110,
          Math.max(110, this.width - 110),
        );
        const laneY = warshipLanePoint(route, lane, stationX).y;
        const stationY = clamp(
          laneY + Math.sin(this.time * 0.5 + e.seed) * WARSHIP_DRIFT * 3.2,
          waterY + 40,
          Math.max(waterY + 40, route.y - 96),
        );
        const errX = stationX - e.x;
        const errY = stationY - e.y;
        const err = Math.hypot(errX, errY);
        // Вблизи точки удержания корабль идёт параллельно диагонали конвоя.
        const desired = err > 42
          ? Math.atan2(errY, errX)
          : normAngle(route.angle + (dir > 0 ? 0 : Math.PI));
        e.angle = turnToward(e.angle, desired, WARSHIP_TURN_RATE * dt);
        const cruise = WARSHIP_SPEED * (lane === 0 ? 1 : 0.92);
        const want = err > 240
          ? cruise * 1.2
          : cruise * (0.4 + 0.6 * clamp(err / 240, 0, 1));
        // Мягкий разгон и торможение: без рывков и резких разворотов.
        e.speed += (want - e.speed) * Math.min(1, WARSHIP_ACCEL * dt);
        e.vx = Math.cos(e.angle) * e.speed;
        e.vy = Math.sin(e.angle) * e.speed;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        // Фланговый вход не «телепортируем»: корабль может быть за кромкой экрана.
        e.x = clamp(e.x, -200, Math.max(-200, this.width + 200));
        e.y = clamp(e.y, waterY + 20, Math.max(waterY + 20, route.y - 96));

        // Артиллерия доводится отдельно от корпуса, с заметной инерцией.
        const aimWant = Math.atan2(shipY - e.y, shipX - e.x);
        e.aim = turnToward(e.aim ?? e.angle, aimWant, 2.6 * dt);

        // Подбитый корабль дымит длинным шлейфом, но остаётся на ходу.
        if (e.hp < e.maxHp * 0.6
          && this.particles.length < MAX_PARTICLES
          && Math.random() < dt * 14) {
          const along = rand(-0.3, 0.25) * len;
          this.particles.push({
            x: e.x + Math.cos(e.angle) * along,
            y: e.y + Math.sin(e.angle) * along,
            vx: rand(-16, 16) - e.vx * 0.12,
            vy: rand(-52, -16),
            life: 0, maxLife: rand(0.7, 1.6), size: rand(3, 7),
            type: 'smoke', color: '#241f28', seed: Math.random() * 10,
          });
        }

        // Залп главного калибра: три снаряда с небольшим разбросом.
        if (e.x > 12 && e.x < this.width - 12 && dist < WARSHIP_FIRE_RANGE && e.fireCd <= 0) {
          e.muzzle = 1;
          for (let k = 0; k < WARSHIP_BURST; k++) {
            this.spawnDefenseEnemyShot(e, 'burst', 0.7);
          }
          this.defenseBurst(
            e.x + Math.cos(e.aim) * len * 0.34,
            e.y + Math.sin(e.aim) * len * 0.34,
            0.2, 4,
          );
          e.fireCd = Math.max(1.7, 3.1 - diff * 0.12 - d.wave * 0.03);
        }

        // Корабельный CIWS: бьёт по ракетам игрока, но захлёбывается от залпа.
        e.ciwsFlash = Math.max(0, (e.ciwsFlash ?? 0) - dt * 6);
        e.ciwsCd = Math.max(0, (e.ciwsCd ?? 0) - dt);
        if (e.x > -60 && e.x < this.width + 60) {
          const mount = {
            x: e.x + Math.cos(e.angle) * len * 0.1,
            y: e.y + Math.sin(e.angle) * len * 0.1,
          };
          const target = pickWarshipCiwsTarget(mount, d.missiles, WARSHIP_CIWS_RANGE);
          const want = target
            ? Math.atan2(target.y - mount.y, target.x - mount.x)
            : e.aim ?? e.angle;
          e.ciwsAngle = turnToward(e.ciwsAngle ?? e.angle, want, WARSHIP_CIWS_TURN * dt);
          if (target
            && (e.ciwsCd ?? 0) <= 0
            && Math.abs(normAngle(want - (e.ciwsAngle ?? want))) < WARSHIP_CIWS_CONE) {
            this.fireWarshipCiws(e, mount, e.ciwsAngle ?? want);
            e.ciwsCd = WARSHIP_CIWS_INTERVAL * rand(0.9, 1.15);
          }
        }
      } else if (e.kind === 'drone') {
        // Камикадзе: агрессивное сближение с рысканием, чтобы его было сложнее поймать.
        const wobble = Math.sin(this.time * 2.1 + e.seed) * 0.24;
        const desired = toShip + wobble;
        const maxTurn = 2.6 * dt;
        e.angle = normAngle(e.angle + clamp(normAngle(desired - e.angle), -maxTurn, maxTurn));
        const wantSpeed = e.speed * (dist < 210 ? 1.16 : 1);
        e.speed += (wantSpeed - e.speed) * Math.min(1, dt * 2.4);
        e.vx = Math.cos(e.angle) * e.speed;
        e.vy = Math.sin(e.angle) * e.speed;
        e.x += e.vx * dt;
        e.y += e.vy * dt;

        if (this.pointOnCruiser(e.x, e.y, e.r * 0.55)) {
          this.damageDefenseCruiser(9 + diff * 1.8 + d.wave * 0.4, e.x, e.y);
          this.defenseBurst(e.x, e.y, 0.42, 8);
          d.enemies.splice(i, 1);
          continue;
        }

        // Промахнувшийся по флагману дрон может врезаться в корабль охранения.
        const rammed = d.escorts.find((es) => {
          if (!es.alive) return false;
          const r = this.defenseEscortRect(es, e.r * 0.4);
          return e.x >= r.x && e.x <= r.x + r.w && e.y >= r.y && e.y <= r.y + r.h;
        });
        if (rammed) {
          this.damageDefenseEscort(rammed, 9 + diff * 1.8 + d.wave * 0.4, e.x, e.y);
          this.defenseBurst(e.x, e.y, 0.42, 8);
          d.enemies.splice(i, 1);
          continue;
        }

        // Обстрел вблизи: короткая очередь, которую можно сбить зениткой.
        if (dist < 300 && e.fireCd <= 0) {
          this.spawnDefenseEnemyShot(e, 'burst');
          this.spawnDefenseEnemyShot(e, 'burst');
          e.fireCd = Math.max(0.95, 2.35 - diff * 0.16);
        }
      } else {
        // Ракетница держит дистанцию и маневрирует по дуге.
        let desired: number;
        if (dist > 370) desired = toShip + Math.sin(this.time * 0.9 + e.seed) * 0.16;
        else if (dist < 245) desired = toShip + Math.PI * 0.72 * e.strafe;
        else desired = toShip + Math.PI * 0.5 * e.strafe;
        const maxTurn = 1.25 * dt;
        e.angle = normAngle(e.angle + clamp(normAngle(desired - e.angle), -maxTurn, maxTurn));
        e.vx = Math.cos(e.angle) * e.speed;
        e.vy = Math.sin(e.angle) * e.speed;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.x = clamp(e.x, 34, Math.max(34, this.width - 34));
        // Верхнюю кромку не прижимаем: отряд входит клином сверху, без телепорта.
        e.y = clamp(e.y, -180, Math.max(46, d.y - 160));

        if (dist < 680 && e.fireCd <= 0) {
          this.spawnDefenseEnemyShot(e, 'missile');
          e.fireCd = Math.max(1.5, 3.45 - diff * 0.19 - d.wave * 0.04);
        }
      }

      if (e.x < -90 || e.x > this.width + 90 || e.y < -160 || e.y > this.height + 90) {
        // Улетевшие вниз враги считаются потерянными, чтобы волна не зависала.
        if (e.y > this.height + 60) d.enemies.splice(i, 1);
      }
    }
  }

  private spawnDefenseEnemyShot(e: DefenseEnemy, kind: 'missile' | 'burst', power = 1) {
    const s = this.settings;
    const d = this.defense;
    if (d.enemyShots.length >= MAX_DEFENSE_ENEMY_SHOTS_HARD) return;
    const diff = clamp(s.defenseDifficulty, 1, 5);
    // Ракета выбирает конкретный модуль корпуса; часть залпов идёт по охранению.
    const aliveEscorts = d.escorts.filter((es) => es.alive);
    const escort = kind === 'missile' && aliveEscorts.length > 0
      && Math.random() < ESCORT_MISSILE_BIAS
      ? aliveEscorts[Math.floor(Math.random() * aliveEscorts.length)]
      : null;
    const module = kind === 'missile' && !escort ? pickEnemyTargetModule(d.modules) : null;
    const modulePoint = module ? moduleWorld(module, d.x, d.y, d.scale, d.angle) : null;
    const shipX = escort ? escort.x : modulePoint ? modulePoint.x : d.x;
    const shipY = escort ? escort.y : modulePoint ? modulePoint.y : d.y - 8 * d.scale;
    // Корабль охранения стреляет вдоль своей турели, остальные — точно в корпус.
    const baseAim = kind === 'burst' && e.kind === 'warship' && e.aim !== undefined
      ? e.aim
      : Math.atan2(shipY - e.y, shipX - e.x);
    const aim = baseAim + rand(-0.055, 0.055) * power;
    const muzzle = e.length ? e.length * 0.26 : e.r * 0.8;
    const x = e.x + Math.cos(aim) * muzzle;
    const y = e.y + Math.sin(aim) * muzzle;
    if (kind === 'missile') {
      const speed = 145 * Math.sqrt(power);
      d.enemyShots.push({
        id: this.nextId++,
        kind,
        x, y, px: x, py: y,
        vx: Math.cos(aim) * speed,
        vy: Math.sin(aim) * speed,
        angle: aim,
        speed,
        turnRate: 1.35,
        life: 0,
        damage: (7 + diff * 1.3 + d.wave * 0.3) * power,
        radius: 8 * Math.sqrt(power),
        trailAcc: 0,
        moduleId: module ? module.id : null,
        escortId: escort ? escort.id : null,
      });
      this.audio.blip(150);
    } else {
      const warshipShot = e.kind === 'warship';
      const speed = warshipShot ? 620 : (470 + diff * 26) * Math.sqrt(power);
      d.enemyShots.push({
        id: this.nextId++,
        kind,
        x, y, px: x, py: y,
        vx: Math.cos(aim) * speed,
        vy: Math.sin(aim) * speed,
        angle: aim,
        speed,
        turnRate: 0,
        life: 0,
        damage: warshipShot
          ? (WARSHIP_DAMAGE_BASE + diff * WARSHIP_DAMAGE_DIFF + d.wave * WARSHIP_DAMAGE_WAVE) * power
          : (2.5 + diff * 0.55) * power,
        radius: warshipShot ? 3 : 4 * Math.sqrt(power),
        trailAcc: 0,
      });
    }
    this.puff(x, y, 2);
  }

  /* Корабельный CIWS: короткая очередь трассеров по ракетам игрока. */
  private fireWarshipCiws(e: DefenseEnemy, mount: { x: number; y: number }, aim: number) {
    const d = this.defense;
    if (d.shells.length >= MAX_DEFENSE_SHELLS_HARD) return;
    const len = e.length ?? 154;
    const angle = aim + rand(-0.012, 0.012);
    const muzzleX = mount.x + Math.cos(angle) * len * 0.08;
    const muzzleY = mount.y + Math.sin(angle) * len * 0.08;
    d.shells.push({
      id: this.nextId++,
      x: muzzleX, y: muzzleY,
      px: muzzleX, py: muzzleY,
      vx: Math.cos(angle) * WARSHIP_CIWS_BULLET_SPEED,
      vy: Math.sin(angle) * WARSHIP_CIWS_BULLET_SPEED,
      life: 0,
      maxLife: WARSHIP_CIWS_LIFETIME,
      damage: 1,
      radius: 2.2,
      owner: 'enemy',
    });
    e.ciwsFlash = 1;
    if (Math.random() < 0.35) this.audio.ciws();
    for (let k = 0; k < 2 && this.particles.length < MAX_PARTICLES; k++) {
      this.particles.push({
        x: muzzleX, y: muzzleY,
        vx: Math.cos(angle) * rand(40, 120) + rand(-30, 30),
        vy: Math.sin(angle) * rand(40, 120) + rand(-30, 30),
        life: 0, maxLife: rand(0.07, 0.16), size: rand(1, 2),
        type: 'spark', color: '#ffd6a0', seed: Math.random() * 10,
      });
    }
  }

  private updateDefenseEnemyShots(dt: number) {
    const d = this.defense;
    const shipX = d.x;
    const shipY = d.y - 8 * d.scale;
    const rect = this.defenseCruiserRect();

    for (let i = d.enemyShots.length - 1; i >= 0; i--) {
      const shot = d.enemyShots[i];
      shot.life += dt;
      shot.px = shot.x;
      shot.py = shot.y;
      if (!Number.isFinite(shot.x) || !Number.isFinite(shot.y)) {
        d.enemyShots.splice(i, 1);
        continue;
      }

      if (shot.kind === 'missile') {
        // Наведение на выбранный модуль; если он уничтожен — в центр корпуса.
        const aimEscort = shot.escortId != null
          ? d.escorts.find((es) => es.id === shot.escortId && es.alive) ?? null
          : null;
        const aimModule = aimEscort ? null : moduleById(d.modules, shot.moduleId);
        const point = aimEscort
          ? { x: aimEscort.x, y: aimEscort.y }
          : aimModule
            ? moduleWorld(aimModule, d.x, d.y, d.scale, d.angle)
            : { x: shipX, y: shipY };
        const want = Math.atan2(point.y - shot.y, point.x - shot.x);
        const maxTurn = shot.turnRate * dt;
        shot.angle = normAngle(shot.angle + clamp(normAngle(want - shot.angle), -maxTurn, maxTurn));
        shot.speed = Math.min(330, shot.speed + 95 * dt);
      }
      shot.vx = Math.cos(shot.angle) * shot.speed;
      shot.vy = Math.sin(shot.angle) * shot.speed;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;

      if (shot.kind === 'missile') {
        shot.trailAcc = this.emitExhaust(
          shot.x, shot.y, shot.px, shot.py, shot.angle,
          0.36, dt, shot.trailAcc, false,
        );
      }

      // Ракета/снаряд, промахнувшийся по флагману, попадает в охранение.
      let escortHit = false;
      for (const es of d.escorts) {
        if (!es.alive) continue;
        if (segRect(shot.px, shot.py, shot.x, shot.y, this.defenseEscortRect(es, shot.radius))) {
          this.damageDefenseEscort(es, shot.damage, shot.x, shot.y);
          this.defenseBurst(shot.x, shot.y, 0.3, 5);
          escortHit = true;
          break;
        }
      }
      if (escortHit) {
        d.enemyShots.splice(i, 1);
        continue;
      }

      const inflated = {
        x: rect.x - shot.radius,
        y: rect.y - shot.radius,
        w: rect.w + shot.radius * 2,
        h: rect.h + shot.radius * 2,
      };
      if (segRect(shot.px, shot.py, shot.x, shot.y, inflated)) {
        this.damageDefenseCruiser(shot.damage, shot.x, shot.y);
        this.defenseBurst(shot.x, shot.y, 0.3, 5);
        // Гибель крейсера очищает очередь выстрелов: старый индекс больше не валиден.
        if (d.over) return;
        d.enemyShots.splice(i, 1);
        continue;
      }

      const out = shot.x < -90 || shot.x > this.width + 90 || shot.y < -120 || shot.y > this.height + 90;
      if (out || shot.life > 10) {
        if (shot.kind === 'missile') this.defenseBurst(shot.x, shot.y, 0.2, 4);
        d.enemyShots.splice(i, 1);
      }
    }
  }

  private defenseCiwsTarget(mount: { x: number; y: number }, preferMissiles: boolean) {
    const d = this.defense;
    // Первая установка страхует корпус от ракет, вторая выцеливает носителей.
    return pickCiwsTarget(mount, d.enemies, d.enemyShots, preferMissiles);
  }

  /* Множитель скорострельности зениток из панели настроек. */
  private ciwsRate() {
    const raw = this.settings.defenseCiwsRate;
    return clamp(Number.isFinite(raw) ? raw : 1, CIWS_RATE_MIN, CIWS_RATE_MAX);
  }

  /* Число тяжёлых ракет в серии из панели настроек (1–4). */
  private heavySalvoSetting() {
    const raw = this.settings.defenseHeavySalvo;
    return clamp(Math.round(Number.isFinite(raw) ? raw : 1), 1, HEAVY_SALVO_MAX);
  }

  /* Интервал между выстрелами с учётом регулятора скорострельности. */
  ciwsFireInterval() {
    return CIWS_FIRE_INTERVAL / this.ciwsRate();
  }

  /* Единый список зениток эскадры: две на флагмане, по одной на эскорте. */
  private defenseCiwsUnits() {
    const d = this.defense;
    const mounts = this.defenseMounts();
    const units: {
      ciws: CiwsState;
      mount: { x: number; y: number };
      sc: number;
      label: string;
      module: CruiserModule | null;
      preferMissiles: boolean;
      announce: boolean;
    }[] = [];

    for (let i = 0; i < d.ciws.length; i++) {
      units.push({
        ciws: d.ciws[i],
        mount: mounts.ciws[Math.min(i, mounts.ciws.length - 1)],
        sc: d.scale,
        label: `Зенитка №${i + 1}`,
        module: moduleById(d.modules, i === 0 ? 'ciws1' : 'ciws2') ?? null,
        preferMissiles: i === 0,
        announce: true,
      });
    }

    for (const ship of d.escorts) {
      if (!ship.alive) continue;
      // Ствол эскорта нарисован крупнее корпуса — те же пропорции у среза.
      const sc = d.scale * ESCORT_SCALE * ESCORT_CIWS_SCALE;
      for (const ciws of ship.ciws) {
        units.push({
          ciws,
          mount: { x: ship.x + ciws.ox * sc, y: ship.y + ciws.oy * sc },
          sc,
          label: ship.label,
          module: null,
          preferMissiles: true,
          // Три эскорта не должны забивать журнал сообщениями о перегреве.
          announce: false,
        });
      }
    }
    return units;
  }

  private updateDefenseCiws(dt: number) {
    const s = this.settings;
    const d = this.defense;
    const cooling = clamp(s.defenseCooling, 5, 100);
    const sparkColors = THEMES[s.theme].spark;
    const interval = this.ciwsFireInterval();

    // Установки эскадры независимы: своя цель, свой нагрев, свой отказ.
    for (const unit of this.defenseCiwsUnits()) {
      const { ciws, mount, sc } = unit;
      if (unit.module && !isModuleOnline(unit.module)) {
        ciws.heat = Math.max(0, ciws.heat - cooling * dt);
        ciws.targetId = null;
        ciws.acquire = 0;
        continue;
      }

      const target = this.defenseCiwsTarget(mount, unit.preferMissiles);
      if (!target) {
        ciws.targetId = null;
        ciws.acquire = 0;
      }

      if (target && !ciws.overheated) {
        // Смена цели требует времени на наводку — очередь не открывается мгновенно.
        if (ciws.targetId !== target.id) {
          ciws.targetId = target.id;
          ciws.acquire = rand(CIWS_ACQUIRE_MIN, CIWS_ACQUIRE_MAX);
        }
        ciws.acquire = Math.max(0, ciws.acquire - dt);

        const dist = Math.hypot(target.x - mount.x, target.y - mount.y);
        const flight = dist / CIWS_BULLET_SPEED;
        const aimX = target.x + target.vx * flight;
        const aimY = target.y + target.vy * flight;
        const desired = Math.atan2(aimY - mount.y, aimX - mount.x);
        const maxTurn = CIWS_TURN_RATE * dt;
        ciws.angle = normAngle(
          ciws.angle + clamp(normAngle(desired - ciws.angle), -maxTurn, maxTurn),
        );

        if (ciws.acquire <= 0
          && Math.abs(normAngle(desired - ciws.angle)) < CIWS_FIRE_CONE
          && ciws.cd <= 0) {
          ciws.cd = interval;
          ciws.recoil = 1;
          ciws.flash = 1;
          ciws.heat = Math.min(100, ciws.heat + CIWS_HEAT_PER_SHOT);

          const angle = ciws.angle + rand(-0.008, 0.008);
          const muzzleX = mount.x + Math.cos(angle) * 18 * sc;
          const muzzleY = mount.y + Math.sin(angle) * 18 * sc;
          d.shells.push({
            id: this.nextId++,
            x: muzzleX, y: muzzleY,
            px: muzzleX, py: muzzleY,
            vx: Math.cos(angle) * CIWS_BULLET_SPEED,
            vy: Math.sin(angle) * CIWS_BULLET_SPEED,
            life: 0,
            maxLife: 0.62,
            damage: CIWS_DAMAGE,
            radius: 2.4,
          });
          // Пять стволов эскадры не должны захлёбывать звук: эскорты тише.
          if (unit.announce || Math.random() < 0.4) this.audio.ciws();

          for (let k = 0; k < 2 && this.particles.length < MAX_PARTICLES; k++) {
            this.particles.push({
              x: muzzleX, y: muzzleY,
              vx: Math.cos(angle) * rand(40, 130) + rand(-40, 40),
              vy: Math.sin(angle) * rand(40, 130) + rand(-40, 40),
              life: 0, maxLife: rand(0.08, 0.2), size: rand(1, 2.2),
              type: 'spark', color: sparkColors[k % sparkColors.length],
              seed: Math.random() * 10,
            });
          }
        }
      }

      // Порог перегрева проверяем до остывания: иначе накопленный за выстрел
      // нагрев успевает «съесться» охлаждением и отказ никогда не наступает.
      if (ciws.heat >= CIWS_HEAT_CRITICAL && !ciws.overheated) {
        ciws.overheated = true;
        ciws.heat = CIWS_HEAT_CRITICAL;
        ciws.cd = Math.max(ciws.cd, 0.45);
        this.audio.steam();
        if (unit.announce) {
          this.onToast({ text: `${unit.label} перегрета! Стволы стравливают пар` });
        }
        for (let k = 0; k < 8 && this.particles.length < MAX_PARTICLES; k++) {
          this.particles.push({
            x: mount.x + rand(-5, 5), y: mount.y + rand(-4, 2),
            vx: rand(-25, 25), vy: rand(-55, -15),
            life: 0, maxLife: rand(0.35, 0.8), size: rand(2, 4.5),
            type: 'smoke', color: '#dceeff', seed: Math.random() * 10,
          });
        }
      } else if (ciws.overheated && ciws.heat <= 0) {
        ciws.overheated = false;
        ciws.heat = 0;
        if (unit.announce) {
          this.audio.blip(540);
          this.onToast({ text: `${unit.label} остыла — можно стрелять` });
        }
      }

      // Остывание стволов: перегретая установка остывает быстрее.
      ciws.heat = Math.max(0, ciws.heat - cooling * dt * (ciws.overheated ? 1.35 : 1));

      // Раскалённые стволы: искры и пар даже между выстрелами.
      if (ciws.heat > CIWS_HOT_WARN
        && this.particles.length < MAX_PARTICLES && Math.random() < dt * 9) {
        this.particles.push({
          x: mount.x + Math.cos(ciws.angle) * 16 * sc,
          y: mount.y + Math.sin(ciws.angle) * 16 * sc,
          vx: rand(-35, 35), vy: rand(-60, 5),
          life: 0, maxLife: rand(0.12, 0.3), size: rand(1, 2),
          type: 'spark', color: '#ff9a4a', seed: Math.random() * 10,
        });
      }
    }
  }

  private updateDefenseHullFx(dt: number) {
    const d = this.defense;
    const s = this.settings;
    const theme = THEMES[s.theme];
    const mount = this.defenseMounts();

    d.engineAcc += dt;
    const stalled = d.engineStall > 0;
    const step = stalled ? 0.06 : 0.07;
    while (d.engineAcc >= step) {
      d.engineAcc -= step;
      if (this.particles.length >= MAX_PARTICLES) break;
      const sternX = mount.cx - 150 * mount.sc;
      const sternY = mount.cy + rand(-6, 6);
      if (stalled) {
        // Заглушённый двигатель: густой дым и редкие искры вместо пламени.
        this.particles.push({
          x: sternX + rand(-4, 4), y: sternY,
          vx: rand(-26, 8), vy: rand(-52, -14),
          life: 0, maxLife: rand(0.5, 1.2), size: rand(3, 7) * mount.sc,
          type: 'smoke', color: '#23252d', seed: Math.random() * 10,
        });
        continue;
      }
      this.particles.push({
        x: sternX + rand(-2, 2), y: sternY,
        vx: rand(-80, -30), vy: rand(-8, 8),
        life: 0, maxLife: rand(0.08, 0.2), size: rand(2, 4.5) * mount.sc,
        type: 'flame', color: theme.flame[1], seed: Math.random() * 10,
      });
    }

    if (stalled
      && this.particles.length < MAX_PARTICLES
      && Math.random() < dt * 5) {
      this.particles.push({
        x: mount.cx - 150 * mount.sc, y: mount.cy + rand(-8, 8),
        vx: rand(-70, -20), vy: rand(-40, 10),
        life: 0, maxLife: rand(0.12, 0.3), size: rand(1, 2.2),
        type: 'spark', color: '#ff9a4a', seed: Math.random() * 10,
      });
    }

    if (d.hp / Math.max(1, d.maxHp) < 0.38) {
      d.smokeAcc += dt;
      const interval = 0.16;
      while (d.smokeAcc >= interval) {
        d.smokeAcc -= interval;
        if (this.particles.length >= MAX_PARTICLES) break;
        const x = mount.cx + rand(-80, 90) * mount.sc;
        const y = mount.cy - rand(4, 22) * mount.sc;
        this.particles.push({
          x, y,
          vx: rand(-15, 15), vy: rand(-38, -10),
          life: 0, maxLife: rand(0.6, 1.4), size: rand(2, 5) * mount.sc,
          type: 'smoke', seed: Math.random() * 10,
        });
      }
    } else {
      d.smokeAcc = 0;
    }
  }

  private handleDefenseClick(x: number, y: number) {
    const d = this.defense;
    if (d.over) return;
    const e = this.defenseEnemyAtPoint(x, y, 18);
    if (!e) {
      this.onToast({ text: 'Кликните по вражеской цели, чтобы захватить её' });
      return;
    }
    d.lockedId = e.id;
    this.audio.lock();
    if (d.cd2 <= 0 && d.heavyQueue <= 0) {
      this.launchDefenseHeavy(e);
    } else {
      this.onToast({
        text: d.heavyQueue > 0
          ? `Цель захвачена. В серии осталось ${d.heavyQueue} ракет`
          : `Цель захвачена. Тяжёлая ракета: ${d.cd2.toFixed(1)} с`,
      });
    }
  }

  private defenseEnemyAtPoint(x: number, y: number, pad: number): DefenseEnemy | null {
    const d = this.defense;
    for (let i = d.enemies.length - 1; i >= 0; i--) {
      const e = d.enemies[i];
      if (Math.hypot(e.x - x, e.y - y) <= e.r + pad) return e;
    }
    return null;
  }

  private defenseNearestEnemy(x: number, y: number, excludeId?: number | null) {
    let best: DefenseEnemy | null = null;
    let bestD = Infinity;
    for (const e of this.defense.enemies) {
      if (excludeId != null && e.id === excludeId) continue;
      const dist = Math.hypot(e.x - x, e.y - y);
      if (dist < bestD) {
        bestD = dist;
        best = e;
      }
    }
    return best;
  }

  private defenseRetargetMissile(m: DefenseMissile): DefenseEnemy | null {
    const d = this.defense;
    if (d.enemies.length === 0) return null;
    if (m.kind === 'heavy') {
      // Тяжёлая ракета после потери цели переводится на ближайшего врага.
      return this.defenseNearestEnemy(m.x, m.y);
    }
    // Суб-боеголовки распределяются по целям, которые ещё никто не атакует.
    const claims = new Map<number, number>();
    for (const other of d.missiles) {
      if (other === m || other.kind !== 'sub' || other.targetId == null) continue;
      claims.set(other.targetId, (claims.get(other.targetId) ?? 0) + 1);
    }
    let best: DefenseEnemy | null = null;
    let bestScore = Infinity;
    for (const e of d.enemies) {
      const score = (claims.get(e.id) ?? 0) * 10000 + Math.hypot(e.x - m.x, e.y - m.y);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private launchDefenseCassette() {
    const s = this.settings;
    const d = this.defense;
    const launcher = moduleById(d.modules, 'launcher1');
    if (!launcher || !isModuleOnline(launcher)) return;
    if (d.cassetteAmmo <= 0) {
      this.onToast({ text: 'Магазин кассеты пуст — идёт перезарядка' });
      this.audio.blip(240);
      return;
    }
    // Одна кассета — один бустер и семь суббоеголовок: нужно место в воздухе.
    if (d.missiles.length + 1 + CASSETTE_SALVO_ROCKETS > MAX_DEFENSE_MISSILES_HARD) {
      this.onToast({ text: 'Слишком много ракет в воздухе: дождитесь раскрытия кассеты' });
      this.audio.blip(240);
      return;
    }

    const mount = this.defenseMounts().l1;
    const aim = cassetteAimPoint(this.cursor, d.enemies, this.width, this.height);
    const angle = Math.atan2(aim.y - mount.y, aim.x - mount.x);
    const x = mount.x + Math.cos(angle) * 18 * d.scale;
    const y = mount.y + Math.sin(angle) * 18 * d.scale;

    // Бустер стартует вверх с задержкой: раскрытие происходит над полем боя.
    d.missiles.push({
      id: this.nextId++,
      kind: 'booster',
      x, y, px: mount.x, py: mount.y,
      vx: Math.cos(angle) * CASSETTE_BOOSTER_SPEED_START,
      vy: Math.sin(angle) * CASSETTE_BOOSTER_SPEED_START,
      angle: normAngle(angle - CASSETTE_LOFT_ANGLE),
      speed: CASSETTE_BOOSTER_SPEED_START,
      turnRate: CASSETTE_BOOSTER_TURN,
      targetId: null,
      aimX: aim.x,
      aimY: aim.y,
      life: 0,
      fuse: 0,
      damage: 0,
      blast: 0,
      trailAcc: 0,
      splitIn: CASSETTE_BOOSTER_LOFT,
      splitX: aim.x,
      splitY: aim.y,
      hp: 2,
    });

    const spent = spendCassetteRounds(d.cassetteAmmo, 1);
    d.cassetteAmmo = spent.ammo;
    d.cd1max = clamp(s.defenseReload1, 1, 30) * (spent.empty ? CASSETTE_RELOAD_MULT : 1);
    d.cd1 = d.cd1max;
    d.launcher1 = angle;
    this.puff(mount.x, mount.y, 10);
    this.audio.whoosh();
    this.audio.blip(620);
  }

  /* Раскрытие кассеты: бустер выгорает и выпускает семь суббоеголовок веером. */
  private splitDefenseBooster(booster: DefenseMissile) {
    const d = this.defense;
    const base = Math.atan2(booster.aimY - booster.y, booster.aimX - booster.x);
    const room = Math.max(0, MAX_DEFENSE_MISSILES_HARD - d.missiles.length);
    const parts = Math.min(CASSETTE_SALVO_ROCKETS, room);
    const born: DefenseMissile[] = [];
    for (let i = 0; i < parts; i++) {
      const fan = parts > 1
        ? (i / (parts - 1) - 0.5) * 2 * CASSETTE_FAN_SPREAD
        : 0;
      const angle = normAngle(base + fan);
      const speed = CASSETTE_ROCKET_SPEED * rand(0.94, 1.06);
      const sub: DefenseMissile = {
        id: this.nextId++,
        kind: 'sub',
        x: booster.x + Math.cos(angle) * 6,
        y: booster.y + Math.sin(angle) * 6,
        px: booster.x, py: booster.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        speed,
        turnRate: CASSETTE_ROCKET_TURN,
        targetId: null,
        aimX: booster.aimX,
        aimY: booster.aimY,
        life: 0,
        fuse: 0,
        damage: CASSETTE_ROCKET_DAMAGE,
        blast: CASSETTE_ROCKET_BLAST,
        trailAcc: 0,
        hp: 1,
      };
      d.missiles.push(sub);
      born.push(sub);
    }
    // Суббоеголовки сразу расходятся по ближайшим к точке раскрытия целям.
    born.forEach((m, i) => {
      const target = this.cassetteTargetFor(booster.aimX, booster.aimY, i);
      if (!target) return;
      m.targetId = target.id;
      m.aimX = target.x;
      m.aimY = target.y;
    });
    this.defenseBurst(booster.x, booster.y, 0.32, 10);
    this.audio.blip(rand(880, 1040));
  }

  /* Очередь серии тяжёлых ракет: пуски идут с интервалом, а не одним залпом. */
  private updateDefenseHeavySalvo(dt: number) {
    const d = this.defense;
    if (d.heavyQueue <= 0) return;
    if (d.over) {
      d.heavyQueue = 0;
      d.heavyTimer = 0;
      d.heavyTargetId = null;
      return;
    }
    d.heavyTimer -= dt;
    if (d.heavyTimer > 0) return;
    const locked = d.heavyTargetId != null
      ? d.enemies.find((e) => e.id === d.heavyTargetId && e.hp > 0) ?? null
      : null;
    const target = locked ?? this.defenseNearestEnemy(d.x, d.y - 60 * d.scale);
    if (!target) {
      // Целей не осталось: серия сгорает, перезарядка не начинается.
      d.heavyQueue = 0;
      d.heavyTargetId = null;
      return;
    }
    d.heavyQueue -= 1;
    this.fireDefenseHeavyRocket(target);
    d.heavyTimer = HEAVY_SALVO_GAP;
    // Перезарядка стартует только после выхода последней ракеты серии.
    if (d.heavyQueue <= 0) {
      d.cd2max = clamp(this.settings.defenseReload2, 0.8, 20);
      d.cd2 = d.cd2max;
      d.heavyTargetId = null;
    }
  }

  /* Цели залпа: ракеты расходятся по ближайшим к прицелу врагам. */
  private cassetteTargetFor(aimX: number, aimY: number, index: number): DefenseEnemy | null {
    const pool = this.defense.enemies.filter((e) => e.hp > 0);
    if (pool.length === 0) return null;
    pool.sort(
      (a, b) => Math.hypot(a.x - aimX, a.y - aimY) - Math.hypot(b.x - aimX, b.y - aimY),
    );
    const near = pool.slice(0, Math.min(pool.length, CASSETTE_SALVO_ROCKETS));
    return near[index % near.length];
  }

  /* Старт серии тяжёлых ракет: пуски идут с интервалом HEAVY_SALVO_GAP. */
  private launchDefenseHeavy(target: DefenseEnemy) {
    const d = this.defense;
    const launcher = moduleById(d.modules, 'launcher2');
    if (!launcher || !isModuleOnline(launcher)) {
      this.onToast({ text: 'Тяжёлая пусковая выведена из строя' });
      this.audio.blip(210);
      return;
    }
    if (d.missiles.length >= MAX_DEFENSE_MISSILES_HARD) {
      this.onToast({ text: 'Слишком много ракет в воздухе' });
      this.audio.blip(240);
      return;
    }
    d.heavyTargetId = target.id;
    d.lockedId = target.id;
    d.heavyQueue = this.heavySalvoSetting();
    d.heavyTimer = 0;
    // Перезарядка начнётся только после выхода последней ракеты серии.
    this.updateDefenseHeavySalvo(0);
  }

  /* Пуск одной тяжёлой ракеты серии по выбранной цели. */
  private fireDefenseHeavyRocket(target: DefenseEnemy) {
    const d = this.defense;
    if (d.missiles.length >= MAX_DEFENSE_MISSILES_HARD) return;
    const launcher = moduleById(d.modules, 'launcher2');
    if (!launcher || !isModuleOnline(launcher)) return;
    const mount = this.defenseMounts().l2;
    // Точное наведение: упреждение по вектору цели на время подлёта.
    const flight = Math.hypot(target.x - mount.x, target.y - mount.y) / HEAVY_SPEED_START;
    const aimX = target.x + target.vx * flight;
    const aimY = target.y + target.vy * flight;
    const angle = Math.atan2(aimY - mount.y, aimX - mount.x);
    d.missiles.push({
      id: this.nextId++,
      kind: 'heavy',
      x: mount.x + Math.cos(angle) * 18 * d.scale,
      y: mount.y + Math.sin(angle) * 18 * d.scale,
      px: mount.x, py: mount.y,
      vx: Math.cos(angle) * HEAVY_SPEED_START,
      vy: Math.sin(angle) * HEAVY_SPEED_START,
      angle,
      speed: HEAVY_SPEED_START,
      turnRate: HEAVY_TURN_RATE,
      targetId: target.id,
      aimX, aimY,
      life: 0,
      fuse: 0,
      damage: HEAVY_DAMAGE,
      blast: HEAVY_BLAST,
      trailAcc: 0,
      hp: 3,
    });
    d.launcher2 = angle;
    this.puff(mount.x, mount.y, 12);
    this.audio.whoosh();
    this.audio.blip(520);
  }

  private damageDefenseEnemy(e: DefenseEnemy, amount: number, x: number, y: number) {
    const d = this.defense;
    if (e.hp <= 0) return;
    e.hp -= amount;
    e.flash = 1;

    if (e.hp <= 0) {
      const idx = d.enemies.indexOf(e);
      if (idx >= 0) d.enemies.splice(idx, 1);
      d.kills += 1;
      const score = e.kind === 'warship' ? 75 : e.kind === 'launcher' ? 60 : 25;
      this.popups.push({
        x: e.x, y: e.y - e.r - 6,
        text: `+${score}`, t: 0, life: 1.05,
        color: e.kind === 'drone' ? '#e9eefc' : '#ffd166',
      });
      const blast = e.kind === 'warship' ? 0.95 : e.kind === 'launcher' ? 0.85 : 0.48;
      this.defenseBurst(
        e.x, e.y, blast,
        e.kind === 'warship' ? 22 : e.kind === 'launcher' ? 18 : 10,
      );
      this.audio.boom(e.kind === 'warship' ? 0.62 : e.kind === 'launcher' ? 0.55 : 0.26);
      if (d.lockedId === e.id) d.lockedId = null;
    } else {
      const theme = THEMES[this.settings.theme];
      for (let i = 0; i < 4 && this.particles.length < MAX_PARTICLES; i++) {
        const a = rand(0, Math.PI * 2);
        const sp = rand(50, 180);
        this.particles.push({
          x, y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
          life: 0, maxLife: rand(0.12, 0.35), size: rand(1.2, 2.8),
          type: 'spark', color: theme.spark[i % theme.spark.length],
          seed: Math.random() * 10,
        });
      }
      this.audio.blip(rand(740, 900));
      // Корабль не вспыхивает белым: из пробоины валит дым, а не заливка корпуса.
      if (e.kind === 'warship') {
        for (let i = 0; i < 3 && this.particles.length < MAX_PARTICLES; i++) {
          this.particles.push({
            x: x + rand(-4, 4), y: y + rand(-4, 4),
            vx: rand(-22, 22), vy: rand(-46, -10),
            life: 0, maxLife: rand(0.6, 1.4), size: rand(3, 7),
            type: 'smoke', color: '#1d1922', seed: Math.random() * 10,
          });
        }
      }
    }
  }

  private defenseBurst(x: number, y: number, power: number, sparks: number) {
    if (this.booms.length > 48) this.booms.shift();
    this.booms.push({ x, y, t: 0, power });
    if (power >= 0.5) this.shake = Math.max(this.shake, 9 * power);
    const theme = THEMES[this.settings.theme];
    const budget = Math.max(0, MAX_PARTICLES - this.particles.length);
    const n = Math.min(sparks, budget);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(60, 260) * (0.7 + power * 0.5);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 45,
        life: 0, maxLife: rand(0.18, 0.5), size: rand(1.4, 3.2),
        type: 'spark', color: theme.spark[i % theme.spark.length],
        seed: Math.random() * 10,
      });
    }
    if (budget > n + 2) {
      for (let i = 0; i < 2; i++) {
        this.particles.push({
          x: x + rand(-4, 4), y: y + rand(-4, 4),
          vx: rand(-30, 30), vy: rand(-45, -5),
          life: 0, maxLife: rand(0.4, 0.9), size: rand(4, 10),
          type: 'smoke', seed: Math.random() * 10,
        });
      }
    }
  }

  /* Урон кораблю охранения: у эскорта своя прочность, гибель миссию не прерывает. */
  private damageDefenseEscort(ship: DefenseEscort, amount: number, x: number, y: number) {
    if (!ship.alive) return;
    ship.hp = Math.max(0, ship.hp - Math.max(1, amount));
    ship.flash = 1;

    const theme = THEMES[this.settings.theme];
    for (let i = 0; i < 5 && this.particles.length < MAX_PARTICLES; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(40, 170);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
        life: 0, maxLife: rand(0.2, 0.5), size: rand(1.4, 3),
        type: 'spark', color: theme.spark[i % theme.spark.length],
        seed: Math.random() * 10,
      });
    }
    this.audio.blip(168);

    if (ship.hp > 0) return;

    // Корабль охранения потерян: зенитка замолкает, корпус медленно тонет.
    ship.alive = false;
    ship.sink = 0;
    for (const c of ship.ciws) {
      c.heat = 0;
      c.overheated = false;
      c.targetId = null;
      c.acquire = 0;
      c.cd = 0;
    }
    this.defenseBurst(ship.x, ship.y, 1.15, 30);
    this.booms.push({ x: ship.x, y: ship.y, t: 0, power: 1.25 });
    this.shake = Math.max(this.shake, 14);
    this.audio.boom(0.95);
    this.audio.steam();
    this.onToast({ text: `${ship.label} потерян: охранение тонет. Флагман продолжает бой` });
  }

  private damageDefenseCruiser(amount: number, x: number, y: number) {
    const d = this.defense;
    if (d.over) return;
    d.hp = Math.max(0, d.hp - Math.max(1, amount));
    d.flash = 1;
    this.shake = Math.max(this.shake, 8 + Math.min(14, amount * 0.5));

    // Осколки калечат ближайший модуль корпуса.
    const hitModule = moduleAtPoint(d.modules, x, y, d.x, d.y, d.scale, 6, d.angle);
    const wasOffline = hitModule ? hitModule.offline > 0 : true;
    const module = damageModuleAt(d.modules, x, y, d.x, d.y, d.scale, amount, d.angle);
    if (module && !wasOffline && module.offline > 0) {
      this.onToast({ text: `${module.label} выведен из строя` });
      this.audio.steam();
      d.flash = 1;
    }
    const theme = THEMES[this.settings.theme];
    for (let i = 0; i < 6 && this.particles.length < MAX_PARTICLES; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(50, 210);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0, maxLife: rand(0.2, 0.55), size: rand(1.5, 3.4),
        type: 'spark', color: theme.spark[i % theme.spark.length],
        seed: Math.random() * 10,
      });
    }
    this.audio.blip(150);

    // Повреждение двигателя: крейсер замирает, пока идёт ремонт.
    const hpPct = d.hp / Math.max(1, d.maxHp);
    if (!d.over && d.hp > 0
      && d.engineStall <= 0 && d.engineRepairCd <= 0
      && hpPct <= ENGINE_STALL_HP_FRACTION
      && Math.random() < ENGINE_STALL_CHANCE) {
      d.engineStall = rand(ENGINE_STALL_MIN, ENGINE_STALL_MAX);
      d.engineRepairCd = ENGINE_STALL_COOLDOWN;
      this.audio.sputter();
      this.onToast({
        text: `Двигатель повреждён: ремонт ${d.engineStall.toFixed(1)} с — конвой остановлен`,
      });
    }

    if (d.hp <= 0) {
      d.over = true;
      d.victory = false;
      this.firing = false;
      d.spawnQueue = [];
      d.squads = [];
      d.missiles = [];
      d.enemyShots = [];
      d.shells = [];
      d.banner = 'КРЕЙСЕР ПОТЕРЯН';
      d.bannerT = 0;
      this.defenseBurst(d.x, d.y, 2.4, 64);
      this.booms.push({ x: d.x - 60, y: d.y, t: 0, power: 1.7 });
      this.booms.push({ x: d.x + 55, y: d.y - 10, t: 0, power: 1.5 });
      this.shake = 54;
      this.audio.boom(1.8);
      this.audio.steam();
      this.onToast({ text: 'Крейсер уничтожен. Волна прервана.' });
    }
  }

  private updateDefenseMissiles(dt: number) {
    const d = this.defense;

    for (let i = d.missiles.length - 1; i >= 0; i--) {
      const m = d.missiles[i];
      m.life += dt;
      m.px = m.x;
      m.py = m.y;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || !Number.isFinite(m.angle)) {
        d.missiles.splice(i, 1);
        continue;
      }

      if (m.kind === 'booster') {
        // Бустер кассеты не ищет цель: он летит по дуге и раскрывается по таймеру.
        m.splitIn = (m.splitIn ?? 0) - dt;
        const left = Math.max(0, m.splitIn);
        const want = Math.atan2((m.splitY ?? m.aimY) - m.y, (m.splitX ?? m.aimX) - m.x);
        const loft = CASSETTE_LOFT_ANGLE * clamp(left / CASSETTE_BOOSTER_LOFT, 0, 1);
        const desired = normAngle(want - loft);
        const maxTurn = m.turnRate * dt;
        m.angle = normAngle(m.angle + clamp(normAngle(desired - m.angle), -maxTurn, maxTurn));
        m.speed = Math.min(CASSETTE_BOOSTER_SPEED_MAX, m.speed + 320 * dt);
        m.vx = Math.cos(m.angle) * m.speed;
        m.vy = Math.sin(m.angle) * m.speed;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.trailAcc = this.emitExhaust(
          m.x, m.y, m.px, m.py, m.angle,
          DEFENSE_HEAVY_SCALE * CASSETTE_BOOSTER_SCALE, dt, m.trailAcc, false,
        );
        if (m.splitIn <= 0) {
          d.missiles.splice(i, 1);
          this.splitDefenseBooster(m);
          continue;
        }
        const outBooster = m.x < -80 || m.x > this.width + 80 || m.y < -80 || m.y > this.height + 80;
        if (outBooster) {
          this.defenseBurst(m.x, m.y, 0.2, 4);
          d.missiles.splice(i, 1);
        }
        continue;
      }

      let target = m.targetId != null
        ? d.enemies.find((e) => e.id === m.targetId && e.hp > 0) ?? null
        : null;
      if (!target) {
        target = this.defenseRetargetMissile(m);
        m.targetId = target ? target.id : null;
      }
      if (target) {
        m.aimX = target.x;
        m.aimY = target.y;
      } else {
        m.aimX = m.x + Math.cos(m.angle) * 160;
        m.aimY = m.y + Math.sin(m.angle) * 160;
      }

      const want = Math.atan2(m.aimY - m.y, m.aimX - m.x);
      const maxTurn = m.turnRate * dt;
      m.angle = normAngle(m.angle + clamp(normAngle(want - m.angle), -maxTurn, maxTurn));
      const maxSpeed = m.kind === 'heavy' ? HEAVY_SPEED_MAX : CASSETTE_ROCKET_SPEED + 40;
      m.speed = Math.min(maxSpeed, m.speed + (m.kind === 'heavy' ? 520 : 260) * dt);
      m.vx = Math.cos(m.angle) * m.speed;
      m.vy = Math.sin(m.angle) * m.speed;
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      m.trailAcc = this.emitExhaust(
        m.x, m.y, m.px, m.py, m.angle,
        m.kind === 'heavy' ? DEFENSE_HEAVY_SCALE : DEFENSE_SUB_SCALE,
        dt, m.trailAcc, false,
      );

      // Ракеты игрока сбивают и вражеские ракеты, не расходуясь на них.
      let intercepted = false;
      for (let j = d.enemyShots.length - 1; j >= 0; j--) {
        const shot = d.enemyShots[j];
        if (segCircle(
          m.px - shot.px, m.py - shot.py,
          m.x - shot.x, m.y - shot.y,
          shot.radius + 7,
        )) {
          this.defenseBurst(shot.x, shot.y, 0.28, 6);
          d.enemyShots.splice(j, 1);
          intercepted = true;
          break;
        }
      }
      if (intercepted) continue;

      let hit: DefenseEnemy | null = null;
      for (const e of d.enemies) {
        if (segCircle(
          m.px - e.x, m.py - e.y,
          m.x - e.x, m.y - e.y,
          e.r + 6,
        )) {
          hit = e;
          break;
        }
      }
      if (hit) {
        this.defenseImpact(m, hit);
        d.missiles.splice(i, 1);
        continue;
      }

      const out = m.x < -160 || m.x > this.width + 160 || m.y < -160 || m.y > this.height + 160;
      if (out || m.life > (m.kind === 'heavy' ? 9 : 5)) {
        if (m.kind === 'heavy') this.defenseBurst(m.x, m.y, 0.45, 8);
        d.missiles.splice(i, 1);
      }
    }
  }

  private defenseImpact(m: DefenseMissile, direct: DefenseEnemy) {
    const d = this.defense;
    const radius = Math.max(20, m.blast);
    const targets = d.enemies.slice();
    for (const e of targets) {
      if (e.hp <= 0) continue;
      const dist = Math.hypot(e.x - m.x, e.y - m.y);
      if (e !== direct && dist > radius + e.r) continue;
      const amount = e === direct
        ? m.damage
        : m.damage * clamp(1 - dist / (radius + e.r), 0, 0.8);
      if (amount >= 0.4) this.damageDefenseEnemy(e, amount, m.x, m.y);
    }
    this.defenseBurst(m.x, m.y, m.kind === 'heavy' ? 1.05 : 0.55, m.kind === 'heavy' ? 20 : 10);
    this.audio.boom(m.kind === 'heavy' ? 0.8 : 0.32);

    // Точное попадание тяжёлой ракеты глушит пусковую на время.
    if (m.kind === 'heavy' && direct.kind === 'launcher') {
      direct.fireCd = Math.max(direct.fireCd, LAUNCHER_SILENCE_TIME);
      this.popups.push({
        x: direct.x, y: direct.y - direct.r - 10,
        text: 'ПУСКОВАЯ ПОДАВЛЕНА', t: 0, life: 1.4, color: '#ffd166',
      });
      this.onToast({ text: `Тяжёлая ракета подавила вражескую пусковую на ${Math.round(LAUNCHER_SILENCE_TIME)} с` });
    }
  }

  private updateDefenseShells(dt: number) {
    const d = this.defense;
    for (let i = d.shells.length - 1; i >= 0; i--) {
      const sh = d.shells[i];
      sh.life += dt;
      sh.px = sh.x;
      sh.py = sh.y;
      if (!Number.isFinite(sh.x) || !Number.isFinite(sh.y)) {
        d.shells.splice(i, 1);
        continue;
      }
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;

      let hit = false;
      if (sh.owner === 'enemy') {
        // Корабельный CIWS врага стреляет только по ракетам игрока.
        for (let j = d.missiles.length - 1; j >= 0; j--) {
          const m = d.missiles[j];
          if (!segCircle(
            sh.px - m.x, sh.py - m.y,
            sh.x - m.x, sh.y - m.y,
            (m.kind === 'heavy' ? 9 : 7) + sh.radius,
          )) continue;
          m.hp = (m.hp ?? 1) - sh.damage;
          this.defenseBurst(sh.x, sh.y, 0.18, 4);
          if (m.hp <= 0) {
            this.defenseBurst(m.x, m.y, m.kind === 'heavy' ? 0.4 : 0.26, 8);
            if (m.kind === 'booster') this.audio.blip(220);
            d.missiles.splice(j, 1);
          }
          hit = true;
          break;
        }
      } else {
        for (const e of d.enemies) {
          if (segCircle(
            sh.px - e.x, sh.py - e.y,
            sh.x - e.x, sh.y - e.y,
            e.r + sh.radius,
          )) {
            this.damageDefenseEnemy(e, sh.damage, sh.x, sh.y);
            hit = true;
            break;
          }
        }
        if (!hit) {
          for (let j = d.enemyShots.length - 1; j >= 0; j--) {
            const shot = d.enemyShots[j];
            if (segCircle(
              sh.px - shot.px, sh.py - shot.py,
              sh.x - shot.x, sh.y - shot.y,
              shot.radius + sh.radius + 3,
            )) {
              this.defenseBurst(shot.x, shot.y, 0.26, 5);
              d.enemyShots.splice(j, 1);
              if (Math.random() < 0.35) this.audio.blip(1180);
              hit = true;
              break;
            }
          }
        }
      }

      const out = sh.x < -60 || sh.x > this.width + 60 || sh.y < -60 || sh.y > this.height + 60;
      if (hit || out || sh.life >= sh.maxLife) d.shells.splice(i, 1);
    }
  }

  /* ---------- служебное ---------- */

  private onWindowResize = () => this.resize();

  private delay() {
    return this.settings.mode === 'chase' ? this.settings.respawnDelay : this.settings.launchDelay;
  }

  /* ---------- Дредноут: симуляция ---------- */

  /* Пересчёт позиции/масштаба корпуса после смены режима или размера окна. */
  private positionBoss() {
    const b = this.boss;
    if (!b) return;
    b.sc = clamp(Math.min(this.width, this.height) / 820, 0.5, 1.05);
    const p = bossPatrolPoint(this.width, this.height, this.time, b.level);
    b.x = p.x;
    b.y = p.y;
    b.angle = p.angle;
  }

  /* Точка береговой платформы игрока: низ кадра по центру. */
  private bossBasePoint() {
    return {
      x: this.width / 2,
      y: this.height - clamp(this.height * 0.1, 48, 96),
    };
  }

  private bossBaseScale() {
    return clamp(Math.min(this.width, this.height) / 900, 0.55, 1);
  }

  /* Живое обновление настроек: прочность платформы и перезарядка. */
  private applyBossSettings(prev: Settings, next: Settings) {
    const b = this.boss;
    if (!b) return;
    if (next.bossBaseHp !== prev.bossBaseHp) {
      const maxHp = clamp(next.bossBaseHp, BOSS_BASE_HP_MIN, BOSS_BASE_HP_MAX);
      /* Прибавку к максимуму сразу отдаём платформе — так слайдер «лечит» её. */
      const bonus = Math.max(0, maxHp - b.baseHpMax);
      b.baseHpMax = maxHp;
      b.baseHp = clamp(b.baseHp + bonus, 1, maxHp);
    }
    const reload = clamp(next.bossReload, BOSS_RELOAD_MIN, BOSS_RELOAD_MAX);
    if (reload !== b.reloadMax) {
      b.reloadMax = reload;
      b.reload = Math.min(b.reload, reload);
    }
  }

  /* Приоритетная цель текущей фазы — используется новой ракетой по умолчанию. */
  private bossPriorityTarget(): BossModule | null {
    const b = this.boss;
    if (!b) return null;
    return bossPriorityModule(b.modules, b.phase);
  }

  /* Наведение: модуль под курсором (если по нему можно бить), иначе приоритет фазы. */
  private bossAimTarget(): BossModule | null {
    const b = this.boss;
    if (!b) return null;
    if (this.cursor.known) {
      const hovered = bossModuleAtPoint(b, b.modules, this.cursor.x, this.cursor.y, 8);
      if (hovered && this.bossModuleDamageable(hovered, b.phase)) return hovered;
    }
    return this.bossPriorityTarget();
  }

  /* Что реально принимает урон в текущей фазе: купол → башни → реактор. */
  private bossModuleDamageable(m: BossModule, phase: BossPhase) {
    if (m.offline) return false;
    if (phase === 'shield') return m.kind === 'shield';
    if (phase === 'turret') return m.kind === 'turret';
    if (phase === 'core' || phase === 'dying') return m.kind === 'core';
    return false;
  }

  /* Ракета платформы: стартует из ячейки и самонаводится на модуль корпуса. */
  private spawnBossMissile(angle: number, delay = 0) {
    const b = this.boss;
    if (!b) return;
    const base = this.bossBasePoint();
    const bx = base.x + Math.cos(angle) * 42;
    const by = base.y - 20 + Math.sin(angle) * 42;
    const target = this.bossAimTarget();
    const world = target ? bossModuleWorld(b, target) : null;
    b.missiles.push({
      id: this.nextId++,
      x: bx, y: by, px: bx, py: by,
      vx: Math.cos(angle) * BOSS_MISSILE_START_SPEED,
      vy: Math.sin(angle) * BOSS_MISSILE_START_SPEED,
      angle,
      speed: BOSS_MISSILE_START_SPEED,
      targetId: target ? target.id : null,
      aimX: world ? world.x : this.width / 2,
      aimY: world ? world.y : this.height * 0.2,
      /* Отрицательный life — ракета ещё «в трубе», выйдет через |life| секунд. */
      life: -Math.max(0, delay),
      trailAcc: 0,
    });
    b.shotsFired += 1;
  }

  /* Главный шаг симуляции рейда: патруль, фазы, зенитки, «ланцеты», снаряды. */
  private updateBoss(dt: number) {
    const b = this.boss;
    if (!b) return;
    const s = this.settings;

    b.phaseT += dt;
    b.bannerT += dt;
    b.flash = Math.max(0, b.flash - dt * 2.4);
    b.baseFlash = Math.max(0, b.baseFlash - dt * 2.2);
    b.baseRecoil = Math.max(0, b.baseRecoil - dt * 5);
    b.shieldHit = Math.max(0, b.shieldHit - dt * 2.6);
    b.reload = Math.max(0, b.reload - dt);
    b.turretCd = Math.max(0, b.turretCd - dt);
    b.lanceCd = Math.max(0, b.lanceCd - dt);
    const coreTarget = b.phase === 'core' || b.phase === 'dying' ? 1 : 0;
    b.coreOpen = clamp(b.coreOpen + (coreTarget - b.coreOpen) * Math.min(1, dt * 2.4), 0, 1);
    for (const m of b.modules) m.flash = Math.max(0, m.flash - dt * 2.6);

    /* Патруль корпуса по синусоиде — позиция пересчитывается каждый кадр. */
    const patrol = bossPatrolPoint(this.width, this.height, this.time, b.level);
    b.x = patrol.x;
    b.y = patrol.y;
    b.angle = patrol.angle;

    /* Наводка пусковой платформы на курсор. */
    const base = this.bossBasePoint();
    const aimX = this.cursor.known ? this.cursor.x : this.width / 2;
    const aimY = this.cursor.known ? Math.min(this.cursor.y, base.y - 80) : this.height * 0.3;
    b.aim = turnToward(
      b.aim,
      Math.atan2(aimY - (base.y - 20), aimX - base.x),
      (520 * Math.PI / 180) * dt,
    );

    if (b.phase === 'dying') {
      /* Каскад: серия взрывов по корпусу, затем финальный «выхлоп». */
      b.cascade += dt;
      if (this.particles.length < MAX_PARTICLES - 30 && Math.random() < dt * 9) {
        const a = rand(-Math.PI, Math.PI);
        const r = rand(20, 270) * b.sc;
        this.explode(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r * 0.32, rand(0.4, 1.1), 0, true);
      }
      if (b.cascade >= BOSS_CASCADE_TIME) this.finishBoss();
      this.updateBossProjectiles(dt);
      return;
    }
    if (b.phase === 'dead') {
      this.updateBossProjectiles(dt);
      return;
    }

    /* Фаза всегда выводится из состояния модулей — единый источник правды. */
    const nextPhase = bossPhaseFor(b.modules);
    if (nextPhase !== b.phase) this.enterBossPhase(nextPhase);

    const difficulty = clamp(s.bossDifficulty, 1, 5);
    const fireMult = bossLevelFireMult(b.level) * (0.8 + 0.2 * difficulty);

    /* Зенитки: стволы ведут ближайшую ракету, огонь — по таймеру. */
    const turrets = b.modules.filter((m) => m.kind === 'turret' && !m.offline);
    if (turrets.length > 0) {
      for (const turret of turrets) {
        const mount = bossModuleWorld(b, turret);
        const target = this.nearestBossMissile(mount.x, mount.y, BOSS_TURRET_RANGE);
        const want = target
          ? Math.atan2(target.y - mount.y, target.x - mount.x)
          : Math.atan2(base.y - mount.y, base.x - mount.x);
        turret.aim = turnToward(turret.aim, want, (BOSS_TURRET_TURN * Math.PI / 180) * dt);
      }
      if (b.turretCd <= 0) {
        b.turretCd = clamp(
          (BOSS_TURRET_INTERVAL / Math.max(0.35, fireMult)) * (b.phase === 'core' ? 0.7 : 1),
          0.4, 2.4,
        );
        for (const turret of turrets) this.fireBossFlak(turret);
      }
    }

    /* «Ланцеты» по платформе: со второй фазы, в фазе реактора — чаще. */
    if ((b.phase === 'turret' || b.phase === 'core') && b.baseHp > 0 && b.lanceCd <= 0) {
      b.lanceCd = clamp(
        (BOSS_LANCE_INTERVAL / Math.max(0.4, fireMult)) * (b.phase === 'core' ? 0.65 : 1),
        1.6, 6,
      );
      this.fireBossLance();
    }

    this.updateBossProjectiles(dt);
  }

  /* Полёт ракет и выстрелов дредноута, попадания и сбития. */
  private updateBossProjectiles(dt: number) {
    const b = this.boss;
    if (!b) return;
    const base = this.bossBasePoint();

    for (let i = b.missiles.length - 1; i >= 0; i--) {
      const m = b.missiles[i];
      m.px = m.x;
      m.py = m.y;
      if (m.life < 0) {
        m.life = Math.min(0, m.life + dt);
        continue;
      }
      m.life += dt;

      /* Перецеливаемся на живой модуль, если прежний уже уничтожен. */
      const stored = bossModuleById(b.modules, m.targetId);
      const live = stored && !stored.offline ? stored : this.bossPriorityTarget();
      if (live) {
        m.targetId = live.id;
        const world = bossModuleWorld(b, live);
        m.aimX = world.x;
        m.aimY = world.y;
      }

      const want = Math.atan2(m.aimY - m.y, m.aimX - m.x);
      m.angle = turnToward(m.angle, want, (BOSS_MISSILE_TURN * Math.PI / 180) * dt);
      m.speed = Math.min(BOSS_MISSILE_SPEED, m.speed + BOSS_MISSILE_SPEED * dt);
      m.vx = Math.cos(m.angle) * m.speed;
      m.vy = Math.sin(m.angle) * m.speed;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.trailAcc = this.emitExhaust(
        m.x, m.y, m.px, m.py, m.angle, BOSS_MISSILE_SCALE, dt, m.trailAcc, false,
      );

      const hit = this.bossHitModule(m.px, m.py, m.x, m.y);
      if (hit) {
        this.bossImpact(m.x, m.y, hit);
        b.missiles.splice(i, 1);
        continue;
      }
      const offscreen = m.x < -60 || m.x > this.width + 60 || m.y < -80 || m.y > this.height + 80;
      if (m.life >= BOSS_MISSILE_LIFE || offscreen) {
        this.puff(m.x, m.y, 2);
        b.missiles.splice(i, 1);
      }
    }

    for (let i = b.shots.length - 1; i >= 0; i--) {
      const sh = b.shots[i];
      sh.px = sh.x;
      sh.py = sh.y;
      sh.life -= dt;

      if (sh.kind === 'flak') {
        /* Флак подруливает к цели: сперва к назначенной ракете, затем к любой. */
        const target = b.missiles.find((m) => m.id === sh.targetMissileId) ?? b.missiles[0];
        if (target && target.life >= 0) {
          const want = Math.atan2(target.y - sh.y, target.x - sh.x);
          sh.angle = turnToward(sh.angle, want, (260 * Math.PI / 180) * dt);
          sh.vx = Math.cos(sh.angle) * sh.speed;
          sh.vy = Math.sin(sh.angle) * sh.speed;
        }
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.trailAcc += dt;

        let downed = false;
        for (let j = b.missiles.length - 1; j >= 0; j--) {
          const m = b.missiles[j];
          if (m.life < 0) continue;
          if (segCircle(sh.px - m.x, sh.py - m.y, sh.x - m.x, sh.y - m.y, sh.radius + 6)) {
            this.puff(m.x, m.y, 4);
            this.audio.blip(240);
            b.missiles.splice(j, 1);
            downed = true;
            break;
          }
        }
        if (downed || sh.life <= 0 || sh.y < -60 || sh.x < -60 || sh.x > this.width + 60) {
          b.shots.splice(i, 1);
        }
        continue;
      }

      /* «Ланцет» летит к платформе и снимает её прочность. */
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.trailAcc += dt;
      const reached = Math.hypot(sh.x - base.x, sh.y - (base.y - 14)) < BOSS_LANCE_RADIUS + 28;
      if (reached) {
        this.damageBossBase(sh.damage);
        b.shots.splice(i, 1);
        continue;
      }
      if (sh.life <= 0 || sh.y > this.height + 80 || sh.x < -80 || sh.x > this.width + 80) {
        b.shots.splice(i, 1);
      }
    }
  }

  /* Модуль, в который попала ракета на отрезке пути (обломки пропускаем). */
  private bossHitModule(px: number, py: number, x: number, y: number): BossModule | null {
    const b = this.boss;
    if (!b) return null;
    for (const m of b.modules) {
      if (m.offline) continue;
      const world = bossModuleWorld(b, m);
      if (segCircle(px - world.x, py - world.y, x - world.x, y - world.y, world.radius + 4)) return m;
    }
    return null;
  }

  private nearestBossMissile(x: number, y: number, range: number): BossMissile | null {
    const b = this.boss;
    if (!b) return null;
    let best: BossMissile | null = null;
    let bestD = Math.max(1, range);
    for (const m of b.missiles) {
      if (m.life < 0) continue;
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  /* Попадание ракеты: купол гасит удар, корпус держит, модуль получает урон. */
  private bossImpact(x: number, y: number, hit: BossModule) {
    const b = this.boss;
    if (!b) return;
    if (this.particles.length < MAX_PARTICLES - 12) this.puff(x, y, 3);

    if (b.phase === 'shield') {
      const generator = bossAbsorb(b, b.modules, x, y);
      b.shieldHitX = x;
      b.shieldHitY = y;
      if (generator) {
        b.shieldHit = 1;
        b.flash = Math.min(1, b.flash + 0.25);
        this.audio.shieldHit();
        this.damageBossModule(generator, BOSS_MISSILE_DAMAGE * BOSS_SHIELD_ABSORB);
        return;
      }
    }

    if (!this.bossModuleDamageable(hit, b.phase)) {
      /* Броня держит: искры и глухой рикошет, урона нет. */
      b.flash = Math.min(1, b.flash + 0.3);
      this.audio.blip(300);
      return;
    }
    this.damageBossModule(hit, BOSS_MISSILE_DAMAGE);
  }

  private damageBossModule(module: BossModule, amount: number) {
    const b = this.boss;
    if (!b) return;
    const result = damageBossModule(module, amount);
    if (result === 'damaged') {
      this.audio.blip(420);
      return;
    }
    if (result !== 'destroyed') return;

    const world = bossModuleWorld(b, module);
    this.explode(world.x, world.y, 1.3, 4, true);
    b.score += BOSS_MODULE_SCORE * b.level;
    b.kills += 1;

    if (module.kind === 'core') {
      /* Реактор снесён — запускаем каскадную детонацию. */
      b.phase = 'dying';
      b.phaseT = 0;
      b.cascade = 0;
      this.enterBossBanner('dying');
      this.audio.shieldDown();
      this.onToast({ text: 'Реактор разрушен: каскадная детонация!' });
      return;
    }

    const nextPhase = bossPhaseFor(b.modules);
    if (nextPhase !== b.phase) this.enterBossPhase(nextPhase);
  }

  private enterBossPhase(phase: BossPhase) {
    const b = this.boss;
    if (!b) return;
    b.phase = phase;
    b.phaseT = 0;
    this.enterBossBanner(phase);
    if (phase === 'turret') {
      this.audio.shieldDown();
      this.shake = Math.max(this.shake, 16);
      this.onToast({ text: 'Купол пал: подавите зенитные башни' });
    } else if (phase === 'core') {
      this.audio.lock();
      this.shake = Math.max(this.shake, 12);
      this.onToast({ text: 'Реактор открыт: бейте в центр корпуса' });
    }
  }

  /* Баннер события рейда: текст берём из bossSystems, чтобы не дублировать. */
  private enterBossBanner(phase: BossPhase | 'victory' | 'defeat') {
    const b = this.boss;
    if (!b) return;
    const text = bossBannerFor(phase, b.level);
    b.banner = text.title;
    b.bannerSub = text.sub;
    b.bannerT = 0;
  }

  private finishBoss() {
    const b = this.boss;
    if (!b || b.phase === 'dead') return;
    b.phase = 'dead';
    b.over = true;
    b.victory = true;
    b.score += BOSS_KILL_SCORE * b.level;
    this.enterBossBanner('victory');
    this.explode(b.x, b.y, 3, 30, true);
    this.audio.coreBurst();
    this.onToast({
      text: `Дредноут уровня ${b.level} уничтожен`,
      actionLabel: 'Следующий',
      action: () => this.nextBossLevel(),
    });
  }

  /* «Ланцет» попал в платформу: просадка HP и поражение при нуле. */
  private damageBossBase(amount: number) {
    const b = this.boss;
    if (!b || b.over) return;
    const dmg = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    if (dmg <= 0) return;

    b.baseHp = Math.max(0, b.baseHp - dmg);
    b.baseFlash = 1;
    this.shake = Math.max(this.shake, 18);
    this.audio.boom(1.1);
    const base = this.bossBasePoint();
    if (this.particles.length < MAX_PARTICLES - 20) this.puff(base.x, base.y - 10, 6);
    if (b.baseHp > 0) return;

    b.over = true;
    b.victory = false;
    b.phase = 'dead';
    this.enterBossBanner('defeat');
    this.explode(base.x, base.y - 10, 2.4, 40, true);
    this.audio.coreBurst();
    this.onToast({
      text: 'Платформа уничтожена. Нажмите «Новый рейд»',
      actionLabel: 'Новый рейд',
      action: () => this.restartBoss(),
    });
  }

  /* Зенитный выстрел башни: ведёт ракету с опережением и сбивает её. */
  private fireBossFlak(turret: BossModule) {
    const b = this.boss;
    if (!b || b.shots.length >= MAX_BOSS_SHOTS_HARD) return;
    const mount = bossModuleWorld(b, turret);
    const target = this.nearestBossMissile(mount.x, mount.y, BOSS_TURRET_RANGE);
    if (!target) return;

    const lead = leadPoint(mount.x, mount.y, target.x, target.y, target.vx, target.vy, BOSS_FLAK_SPEED);
    const angle = Math.atan2(lead.y - mount.y, lead.x - mount.x) +
      rand(-BOSS_TURRET_SPREAD, BOSS_TURRET_SPREAD);
    turret.flash = 1;
    b.shots.push({
      id: this.nextId++,
      kind: 'flak',
      x: mount.x, y: mount.y,
      px: mount.x, py: mount.y,
      vx: Math.cos(angle) * BOSS_FLAK_SPEED,
      vy: Math.sin(angle) * BOSS_FLAK_SPEED,
      angle,
      speed: BOSS_FLAK_SPEED,
      life: BOSS_FLAK_LIFE,
      damage: 0,
      radius: BOSS_FLAK_RADIUS,
      targetMissileId: target.id,
      trailAcc: 0,
    });
    this.audio.ciws();
  }

  /* Тяжёлый «ланцет» по платформе: выпускается с уцелевшего крепления. */
  private fireBossLance() {
    const b = this.boss;
    if (!b || b.shots.length >= MAX_BOSS_SHOTS_HARD) return;
    const base = this.bossBasePoint();
    const mounts = b.modules.filter((m) => !m.offline && m.kind !== 'core');
    const from = mounts.length > 0
      ? bossModuleWorld(b, mounts[Math.floor(Math.random() * mounts.length)])
      : { x: b.x, y: b.y, radius: 0 };
    const difficulty = clamp(this.settings.bossDifficulty, 1, 5);
    const damage = BOSS_LANCE_DAMAGE * (0.8 + 0.12 * difficulty) * (b.phase === 'core' ? 1.25 : 1);
    const angle = Math.atan2(base.y - 14 - from.y, base.x - from.x);

    b.shots.push({
      id: this.nextId++,
      kind: 'lance',
      x: from.x, y: from.y,
      px: from.x, py: from.y,
      vx: Math.cos(angle) * BOSS_LANCE_SPEED,
      vy: Math.sin(angle) * BOSS_LANCE_SPEED,
      angle,
      speed: BOSS_LANCE_SPEED,
      life: BOSS_LANCE_LIFE,
      damage,
      radius: BOSS_LANCE_RADIUS,
      targetMissileId: null,
      trailAcc: 0,
    });
    this.audio.lock();
  }

  /* ---------- Дредноут: отрисовка ---------- */

  /* Фон рейда: планета с кольцом, пыль и линия горизонта платформы. */
  private drawBossBackdrop(t: Theme) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const px = w * 0.78;
    const py = h * 0.26;
    const pr = Math.min(w, h) * 0.28;

    const halo = ctx.createRadialGradient(px, py, pr * 0.4, px, py, pr * 2.2);
    halo.addColorStop(0, `${t.nebula[0]}55`);
    halo.addColorStop(0.5, `${t.nebula[1]}22`);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(px - pr * 2.3, py - pr * 2.3, pr * 4.6, pr * 4.6);

    const body = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.18, px, py, pr);
    body.addColorStop(0, `${t.nebula[0]}aa`);
    body.addColorStop(0.68, `${t.bgTop}ee`);
    body.addColorStop(1, `${t.bgBottom}ff`);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.35);
    ctx.strokeStyle = `${t.accent}44`;
    ctx.lineWidth = Math.max(2, pr * 0.05);
    for (const k of [1.5, 1.74]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, pr * k, pr * k * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    /* Горизонт: тёмная полоса под платформой, чтобы она «стояла» на грунте. */
    const horizon = this.bossBasePoint().y + 34;
    const ground = ctx.createLinearGradient(0, horizon - 30, 0, h);
    ground.addColorStop(0, `${t.bgTop}00`);
    ground.addColorStop(1, `${t.bgBottom}ff`);
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon - 30, w, h - horizon + 30);
    ctx.strokeStyle = `${t.accent}33`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(w, horizon);
    ctx.stroke();
  }

  /* Сцена рейда: платформа, корпус, ракеты, выстрелы босса и служебный HUD. */
  private drawBossScene(t: Theme) {
    const b = this.boss;
    if (!b) return;
    const ctx = this.ctx;
    const base = this.bossBasePoint();

    drawBossBase(ctx, t, {
      time: this.time,
      x: base.x, y: base.y,
      sc: this.bossBaseScale(),
      hp: b.baseHp, hpMax: b.baseHpMax,
      reloadPct: b.reloadMax > 0 ? clamp(1 - b.reload / b.reloadMax, 0, 1) : 1,
      flash: b.baseFlash,
      aim: b.aim,
      recoil: b.baseRecoil,
    });

    drawBoss(ctx, t, {
      time: this.time,
      cx: b.x, cy: b.y,
      sc: b.sc,
      angle: b.angle,
      level: b.level,
      phase: b.phase,
      flash: b.flash,
      coreOpen: b.coreOpen,
      shieldStrength: bossShieldStrength(b.modules),
      shieldHit: b.shieldHit,
      shieldHitX: b.shieldHitX,
      shieldHitY: b.shieldHitY,
      dying: clamp(b.cascade / BOSS_CASCADE_TIME, 0, 1),
      modules: b.modules,
    });

    /* Ракеты платформы рисуются той же моделью, что и в «Тире». */
    for (const m of b.missiles) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.scale(BOSS_MISSILE_SCALE, BOSS_MISSILE_SCALE);
      this.drawMissileVisual(t, {
        powered: true,
        wreck: false,
        range: true,
        id: m.id,
        glow: this.settings.glow,
      });
      ctx.restore();
    }

    drawBossShots(ctx, t, b.shots, this.time);

    const hull = bossHullHp(b.modules);
    drawBossStatus(ctx, t, {
      time: this.time,
      width: this.width,
      hpPct: hull.maxHp > 0 ? hull.hp / hull.maxHp : 0,
      shieldPct: bossShieldStrength(b.modules),
      phase: b.phase,
      level: b.level,
      modules: b.modules,
    });

    /* Баннер события гаснет за 4 секунды после смены фазы. */
    if (b.bannerT < 4) {
      drawBossBanner(ctx, t, {
        width: this.width,
        alpha: clamp(4 - b.bannerT, 0, 1),
        title: b.banner,
        sub: b.bannerSub,
      });
    }

    if (b.over) {
      ctx.save();
      ctx.fillStyle = b.victory ? 'rgba(4, 12, 20, 0.26)' : 'rgba(30, 4, 8, 0.42)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  private applyMode(mode: Mode) {
    this.rockets = [];
    this.spawnTimer = 0.25;
    this.salvoQueue = [];
    this.fighterTrailAcc = 0;
    this.particles = [];
    this.booms = [];
    this.shake = 0;
    this.lastDryFireToast = -Infinity;

    // Полная зачистка состояния «Тира»: при выходе из режима не остаётся
    // ни снарядов, ни мишеней, ни очередей, ни «призраков» в счётчиках.
    this.shells = [];
    this.rangeMissiles = [];
    this.rangeTargets = [];
    this.rangeSalvoQueue = [];
    this.popups = [];
    this.firing = false;
    this.rangeScore = 0;
    this.rangeHits = 0;
    this.rangeShots = 0;
    this.rangeSpawnTimer = 0;
    this.missileTube = 0;
    this.turret.reload = 0;
    this.turret.reloadMax = 1;
    this.turret.recoil = 0;
    this.turret.flash = 0;
    this.turret.flakCd = 0;
    this.turret.angle = -Math.PI / 2;

    if (mode === 'chase' && !this.cursor.known) {
      this.cursor.x = this.width * 0.55;
      this.cursor.y = this.height * 0.45;
    }
    if (mode === 'build' && this.settings.fighterEnabled) this.buildFighter();
    else this.fighter = null;

    if (mode === 'range') {
      this.positionTurret();
      if (!this.cursor.known) {
        this.cursor.x = this.width * 0.5;
        this.cursor.y = this.height * 0.28;
      }
      // Стартовая волна: не ждём спавнера, сразу наполняем сцену.
      const wanted = this.rangeTargetGoal();
      for (let i = 0; i < wanted; i++) this.spawnRangeTarget(true);
      this.rangeSpawnTimer = 0.8;
    }

    if (mode === 'defense') {
      if (!this.cursor.known) {
        this.cursor.x = this.width * 0.5;
        this.cursor.y = this.height * 0.3;
      }
      this.resetDefense(false);
    }

    if (mode === 'boss') {
      if (!this.cursor.known) {
        this.cursor.x = this.width * 0.5;
        this.cursor.y = this.height * 0.34;
      }
      this.resetBoss(false);
    } else if (this.boss) {
      // Вне рейда дредноут не должен «доживать» в памяти сцены.
      this.boss.missiles = [];
      this.boss.shots = [];
    }
  }

  private resize() {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, rect.width || window.innerWidth);
    this.height = Math.max(1, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (!this.cursor.known) {
      this.cursor.x = this.width * 0.55;
      this.cursor.y = this.height * 0.45;
    }
    this.cursor.x = clamp(this.cursor.x, 0, this.width);
    this.cursor.y = clamp(this.cursor.y, 0, this.height);

    for (const o of this.objects) {
      o.x = clamp(o.x, o.w / 2 + 2, Math.max(o.w / 2 + 2, this.width - o.w / 2 - 2));
      o.y = clamp(o.y, o.h / 2 + 2, Math.max(o.h / 2 + 2, this.height - o.h / 2 - 2));
    }
    if (this.settings.mode === 'range') {
      this.positionTurret();
      const water = this.waterLine();
      for (const target of this.rangeTargets) {
        target.cx = clamp(target.cx, 80, Math.max(80, this.width - 80));
        target.cy = clamp(target.cy, 80, Math.max(80, water - target.orbitR - 20));
      }
    }
    if (this.settings.mode === 'boss') this.positionBoss();
    this.buildBackground();
  }

  private seedScene() {
    this.addObject('target', this.width * 0.6, this.height * 0.3);
    this.addObject('target', this.width * 0.32, this.height * 0.62);
    this.addObject('target', this.width * 0.68, this.height * 0.68);
    this.addObject('wall', this.width * 0.47, this.height * 0.45, false);
  }

  private addObject(kind: ObjKind, x: number, y: number, vertical = false) {
    const w = kind === 'target' ? 46 : vertical ? 28 : 118;
    const h = kind === 'target' ? 46 : vertical ? 118 : 28;
    this.objects.push({
      id: this.nextId++,
      kind,
      x: clamp(x, w / 2 + 4, Math.max(w / 2 + 4, this.width - w / 2 - 4)),
      y: clamp(y, h / 2 + 4, Math.max(h / 2 + 4, this.height - h / 2 - 4)),
      w, h,
      hp: kind === 'target' ? TARGET_HP : WALL_HP,
      maxHp: kind === 'target' ? TARGET_HP : WALL_HP,
      flash: 0,
      born: this.time,
    });
  }

  private objectAt(x: number, y: number) {
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const o = this.objects[i];
      if (Math.abs(x - o.x) <= o.w / 2 + 4 && Math.abs(y - o.y) <= o.h / 2 + 4) return o;
    }
    return null;
  }

  private placeAt(x: number, y: number) {
    const s = this.settings;
    if (s.tool === 'erase') { this.removeAt(x, y); return; }
    this.addObject(s.tool, x, y, s.wallVertical);
    this.audio.blip(s.tool === 'wall' ? 320 : 620);
  }

  private removeAt(x: number, y: number) {
    const o = this.objectAt(x, y);
    if (!o) return;
    this.objects = this.objects.filter((it) => it.id !== o.id);
    const t = THEMES[this.settings.theme];
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x: o.x, y: o.y,
        vx: Math.cos(a) * rand(40, 170), vy: Math.sin(a) * rand(40, 170) - 40,
        life: 0, maxLife: rand(0.3, 0.75), size: rand(3, 8),
        type: 'debris', color: t.wood[i % 2], seed: Math.random() * 10,
      });
    }
    this.audio.blip(220);
  }

  /**
   * Случайная живая цель для ракеты. Сначала ищем в радиусе вокруг ракеты,
   * затем — по всему экрану. Внутри выбранной зоны предпочитаем цели, в
   * которые ещё не летит другая ракета: залп из 10 ракет расходится веером.
   */
  private pickRandomRetarget<T extends { id: number; x: number; y: number }>(
    x: number, y: number,
    candidates: T[],
    claimed: Set<number>,
    excludeId: number | null = null,
  ): T | null {
    const live = candidates.filter(
      (t) => t.id !== excludeId && Number.isFinite(t.x) && Number.isFinite(t.y),
    );
    if (live.length === 0) return null;
    const near = live.filter((t) => Math.hypot(t.x - x, t.y - y) <= RETARGET_RADIUS);
    const pool = near.length > 0 ? near : live;
    const free = pool.filter((t) => !claimed.has(t.id));
    const choose = free.length > 0 ? free : pool;
    return choose[Math.floor(Math.random() * choose.length)];
  }

  /** Цели, в которые уже летят другие управляемые ракеты полигона. */
  private claimedObjectTargets(self?: Rocket) {
    const claimed = new Set<number>();
    for (const r of this.rockets) {
      if (r === self || !r.powered || r.targetId === null) continue;
      claimed.add(r.targetId);
    }
    return claimed;
  }

  /** Цели, в которые уже летят другие ЗУР. */
  private claimedRangeTargets(self?: RangeMissile) {
    const claimed = new Set<number>();
    for (const m of this.rangeMissiles) {
      if (m === self || m.targetId === null) continue;
      claimed.add(m.targetId);
    }
    return claimed;
  }

  /** Новая живая цель для ракеты полигона/истребителя; null — целей нет. */
  private retargetRocket(r: Rocket) {
    const found = this.pickRandomRetarget(
      r.x, r.y,
      this.objects.filter((o) => o.hp > 0),
      this.claimedObjectTargets(r),
      r.targetId,
    );
    r.targetId = found ? found.id : null;
    r.orphan = !found;
    if (found) { r.aimX = found.x; r.aimY = found.y; }
    return found;
  }

  /** Новая живая цель для ЗУР; null — ракета продолжает полёт по инерции. */
  private retargetRangeMissile(m: RangeMissile) {
    const found = this.pickRandomRetarget(
      m.x, m.y,
      this.rangeTargets.filter((t) => t.hp > 0),
      this.claimedRangeTargets(m),
      m.targetId,
    );
    m.targetId = found ? found.id : null;
    if (found) { m.aimX = found.x; m.aimY = found.y; }
    return found;
  }

  private pickTarget(x: number, y: number, self?: Rocket) {
    return this.pickRandomRetarget(
      x, y,
      this.objects.filter((o) => o.hp > 0),
      this.claimedObjectTargets(self),
    );
  }

  private puff(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * rand(15, 70), vy: Math.sin(a) * rand(15, 70),
        life: 0, maxLife: rand(0.4, 1), size: rand(6, 16),
        type: 'smoke', seed: Math.random() * 10,
      });
    }
  }

  private spawnRocket() {
    const s = this.settings;
    const wrecks = this.rockets.filter((r) => !r.powered && !isIgniting(r));
    if (wrecks.length >= MAX_WRECKS) {
      let oldest = wrecks[0];
      for (const w of wrecks) if (w.drift > oldest.drift) oldest = w;
      this.puff(oldest.x, oldest.y, 5);
      this.rockets = this.rockets.filter((r) => r.id !== oldest.id);
    }

    const w = this.width;
    const h = this.height;
    const m = 60;
    let x = m; let y = m;
    for (let i = 0; i < 8; i++) {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) { x = rand(m, w - m); y = m; }
      else if (side === 1) { x = w - m; y = rand(m, h - m); }
      else if (side === 2) { x = rand(m, w - m); y = h - m; }
      else { x = m; y = rand(m, h - m); }
      const ok = s.mode === 'chase'
        ? Math.hypot(x - this.cursor.x, y - this.cursor.y) > 200
        : !this.objectAt(x, y);
      if (ok) break;
    }

    const target = s.mode === 'build' ? this.pickTarget(x, y) : null;
    const aimX = s.mode === 'chase' ? this.cursor.x : target ? target.x : w / 2;
    const aimY = s.mode === 'chase' ? this.cursor.y : target ? target.y : h / 2;
    const tank = s.mode === 'chase' && s.fuelOn ? s.fuel : Infinity;

    this.rockets.push({
      id: this.nextId++,
      x, y, px: x, py: y,
      angle: Math.atan2(aimY - y, aimX - x),
      speed: 0, vx: 0, vy: 0,
      turnRate: 0,
      targetId: target ? target.id : null,
      trailAcc: 0, life: 0,
      orphan: s.mode === 'build' && !target,
      fuel: tank, maxFuel: tank,
      powered: true, drift: 0, spin: 0,
    });

    this.puff(x, y, 10);
    this.audio.whoosh();
  }

  private cutEngine(r: Rocket) {
    r.powered = false;
    r.ignitionTimer = undefined;
    r.fuel = 0;
    r.turnRate = 0;
    r.vx = Math.cos(r.angle) * r.speed;
    r.vy = Math.sin(r.angle) * r.speed;
    r.spin = rand(-0.7, 0.7);
    r.drift = 0;
    r.trailAcc = 0;
    const nozzle = NOZZLE_LEN * this.settings.scale;
    this.puff(r.x - Math.cos(r.angle) * nozzle, r.y - Math.sin(r.angle) * nozzle, 8);
    this.audio.sputter();
  }

  private explode(x: number, y: number, power: number, wood: number, metal = false) {
    const s = this.settings;
    const t = THEMES[s.theme];
    if (this.booms.length > 64) this.booms.shift();
    this.booms.push({ x, y, t: 0, power });
    this.shake = Math.max(this.shake, 24 * power);
    this.audio.boom(power);

    for (let i = 0; i < Math.round(80 * power); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(100, 540);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70,
        life: 0, maxLife: rand(0.35, 0.95), size: rand(2, 5),
        type: 'spark', color: t.spark[Math.floor(Math.random() * t.spark.length)],
        seed: Math.random() * 10,
      });
    }
    for (let i = 0; i < Math.round(wood * power); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(70, 330);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 130,
        life: 0, maxLife: rand(0.6, 1.3), size: rand(4, 10),
        type: 'debris', color: t.wood[Math.random() > 0.5 ? 0 : 1],
        seed: Math.random() * 10,
      });
    }
    if (metal) {
      for (let i = 0; i < Math.round(28 * power); i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(90, 380);
        this.particles.push({
          x, y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 140,
          life: 0, maxLife: rand(0.7, 1.4), size: rand(3, 9),
          type: 'debris', color: Math.random() > 0.5 ? '#cfd8dc' : '#78909c',
          seed: Math.random() * 10,
        });
      }
    }
    for (let i = 0; i < Math.round(30 * power); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(25, 130);
      this.particles.push({
        x: x + rand(-12, 12), y: y + rand(-12, 12),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0, maxLife: rand(0.8, 1.8), size: rand(14, 36),
        type: 'smoke', seed: Math.random() * 10,
      });
    }
  }

  private damage(o: SceneObject, x: number, y: number) {
    const s = this.settings;
    o.hp -= 1;
    o.flash = 1;
    this.hitsBuild += 1;
    if (o.hp <= 0) {
      this.explode(x, y, s.power, o.kind === 'wall' ? 46 : 30);
      this.objects = this.objects.filter((it) => it.id !== o.id);
    } else {
      this.explode(x, y, s.power * 0.6, 12);
    }
  }

  /**
   * Общий эмиттер выхлопа для обычных ракет и ЗУР.
   * Частицы стартуют ровно на срезе сопла и летят строго назад по оси,
   * поэтому шлейф не «раздувается» и не дёргается в стороны.
   */
  private emitExhaust(
    x: number, y: number,
    px: number, py: number,
    angle: number,
    visualScale: number,
    dt: number,
    acc: number,
    low: boolean,
  ): number {
    const s = this.settings;
    acc += dt * (low ? 0.45 : 1);
    // Бюджет частиц: при переполнении шлейф не спавним вовсе, чтобы не
    // вытеснять старые частицы и не ронять кадры.
    if (this.particles.length >= MAX_PARTICLES) return 0;
    // При большом числе ракет в воздухе шлейф автоматически прореживается.
    const density = this.trailDensity;
    const interval = 1 / clamp(s.trail * density, 16, 400);
    const nozzleOffset = NOZZLE_LEN * visualScale;
    const scale = Math.max(0.55, visualScale);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    let guard = 0;
    const totalToSpawn = Math.min(48, Math.floor(acc / interval));

    while (
      acc >= interval && guard < 48 &&
      this.particles.length < MAX_PARTICLES - 2
    ) {
      guard++;
      acc -= interval;
      if (low && Math.random() < 0.4) continue;

      const t = totalToSpawn > 1 ? guard / totalToSpawn : 1;
      const rx = px + (x - px) * t;
      const ry = py + (y - py) * t;
      const tailX = rx - cos * nozzleOffset;
      const tailY = ry - sin * nozzleOffset;
      const back = rand(105, 145) * (low ? 0.6 : 1);
      const lateral = rand(-5, 5) * scale;

      this.particles.push({
        x: tailX, y: tailY,
        vx: -cos * back - sin * lateral,
        vy: -sin * back + cos * lateral,
        life: 0, maxLife: rand(0.1, 0.18),
        size: rand(2.2, 3.4) * scale * (low ? 0.7 : 1),
        type: 'flame', seed: Math.random() * 10, aligned: true,
      });

      if (this.particles.length < MAX_PARTICLES && Math.random() < 0.22 * density) {
        this.particles.push({
          x: tailX, y: tailY,
          vx: -cos * rand(25, 55) - sin * rand(-1.5, 1.5),
          vy: -sin * rand(25, 55) + cos * rand(-1.5, 1.5),
          life: 0, maxLife: rand(0.45, 0.8),
          size: rand(2.8, 5.5) * Math.max(0.7, visualScale),
          type: 'smoke', seed: Math.random() * 10, aligned: true,
        });
      }
    }
    if (guard >= 48 || acc > interval) acc = 0;
    return acc;
  }

  /* ---------- Истребитель: инициализация ---------- */

  private buildFighter() {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const hardpoints: Hardpoint[] = [
      { id: this.nextHardpointId++, side: 'left',   offsetX: -18, offsetY: -14, loaded: true, reloading: 0 },
      { id: this.nextHardpointId++, side: 'right',  offsetX:  18, offsetY: -14, loaded: true, reloading: 0 },
      { id: this.nextHardpointId++, side: 'left',   offsetX: -30, offsetY:  -4, loaded: true, reloading: 0 },
      { id: this.nextHardpointId++, side: 'right',  offsetX:  30, offsetY:  -4, loaded: true, reloading: 0 },
      { id: this.nextHardpointId++, side: 'center', offsetX:   0, offsetY:   8, loaded: true, reloading: 0 },
      { id: this.nextHardpointId++, side: 'center', offsetX:   0, offsetY:  14, loaded: true, reloading: 0 },
    ];
    this.fighter = {
      x: cx, y: cy,
      angle: 0, bank: 0,
      speed: this.settings.fighterSpeed,
      target: null, lockedId: null,
      patrolAngle: 0, hardpoints,
    };
  }

  private spawnRocketFromHardpoint(
    h: Hardpoint,
    targetX: number,
    targetY: number,
    targetId: number | null,
  ) {
    const f = this.fighter;
    if (!f) return;
    if (this.rockets.length >= MAX_ROCKETS_HARD) return;
    const s = this.settings;

    // Точка прицеливания фиксируется в момент пуска. Если захваченная цель
    // погибнет, ракета продолжит полёт в последнюю известную точку.
    const aimX = Number.isFinite(targetX) ? targetX : f.x;
    const aimY = Number.isFinite(targetY) ? targetY : f.y;

    const cos = Math.cos(f.angle);
    const sin = Math.sin(f.angle);
    const wx = f.x + cos * h.offsetX - sin * h.offsetY;
    const wy = f.y + sin * h.offsetX + cos * h.offsetY;

    const sideSign = h.side === 'left' ? -1
      : h.side === 'right' ? 1
      : h.offsetY > 10 ? 1 : -1;
    const ejectAngle = f.angle + sideSign * 0.35;
    const impulse = Number.isFinite(s.ejectImpulse) ? s.ejectImpulse : 80;
    const ejectVx = Math.cos(ejectAngle) * impulse + Math.cos(f.angle) * 60;
    const ejectVy = Math.sin(ejectAngle) * impulse + Math.sin(f.angle) * 60;

    this.rockets.push({
      id: this.nextId++,
      x: wx, y: wy, px: wx, py: wy,
      angle: f.angle,
      speed: Number.isFinite(s.fighterSpeed) ? s.fighterSpeed : 180,
      turnRate: 0,
      vx: ejectVx, vy: ejectVy,
      targetId,
      aimX, aimY,
      trailAcc: 0, life: 0,
      orphan: false,
      fuel: FIGHTER_ROCKET_FUEL, maxFuel: FIGHTER_ROCKET_FUEL,
      powered: false,
      drift: 0, spin: 0,
      ignitionTimer: Number.isFinite(s.ignitionDelay) ? Math.max(0, s.ignitionDelay) : 0.35,
      ejectVx, ejectVy,
      hardpointId: h.id,
    });

    this.puff(wx, wy, 4);
    this.audio.blip(880);
  }

  /* ---------- симуляция ---------- */

  /**
   * Динамическое прореживание шлейфа: при залпе из 10 ракет частота искр на
   * каждую ракету снижается так, чтобы суммарный поток оставался прежним.
   */
  private updateTrailDensity() {
    let airborne = this.rangeMissiles.length;
    for (const r of this.rockets) {
      if (r.powered || isIgniting(r)) airborne++;
    }
    this.trailDensity = airborne <= TRAIL_SOFT_LIMIT
      ? 1
      : clamp(TRAIL_SOFT_LIMIT / airborne, 0.2, 1);
  }

  private update(dt: number) {
    const s = this.settings;
    this.time += dt;
    this.updateTrailDensity();
    this.shake = Math.max(0, this.shake - dt * 90);

    for (const o of this.objects) o.flash = Math.max(0, o.flash - dt * 3);

    const fighterActive = s.mode === 'build' && s.fighterEnabled && !!this.fighter;
    if (fighterActive) this.updateFighter(dt);

    // «Тир / ПВО» живёт отдельной симуляцией и не трогает ракеты/объекты.
    if (s.mode === 'range') this.updateRange(dt);
    if (s.mode === 'defense') this.updateDefense(dt);
    if (s.mode === 'boss') this.updateBoss(dt);

    if (fighterActive && this.fighter) {
      const f = this.fighter;
      this.fighterTrailAcc += dt;
      const fInterval = 1 / Math.min(120, clamp(s.trail * this.trailDensity, 20, 400));
      let fg = 0;
      while (this.fighterTrailAcc >= fInterval && fg < 20) {
        fg++;
        this.fighterTrailAcc -= fInterval;
        const cos = Math.cos(f.angle);
        const sin = Math.sin(f.angle);
        const bx = f.x - cos * 36 * s.fighterScale;
        const by = f.y - sin * 36 * s.fighterScale;
        const t = THEMES[s.theme];
        this.particles.push({
          x: bx + rand(-1, 1), y: by + rand(-1, 1),
          vx: -cos * rand(40, 90), vy: -sin * rand(40, 90),
          life: 0, maxLife: rand(0.1, 0.2),
          size: rand(2, 4) * s.fighterScale,
          type: 'flame', color: t.flame[1], seed: Math.random() * 10,
        });
      }
      if (fg >= 20) this.fighterTrailAcc = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) { this.particles.splice(i, 1); continue; }
      if (p.type === 'flame' || p.type === 'smoke') {
        const turb = p.aligned
          ? s.turbulence * (p.type === 'smoke' ? 0.16 : 0.05)
          : s.turbulence * 2.4;
        p.vx += Math.sin(this.time * 11 + p.seed) * turb * dt;
        p.vy += Math.cos(this.time * 9 + p.seed) * turb * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === 'spark' || p.type === 'debris') {
        p.vy += 450 * dt;
        p.vx *= 0.96; p.vy *= 0.96;
      } else if (p.type === 'smoke') {
        p.size += (p.aligned ? 9 : 28) * dt;
        p.vx *= 0.94; p.vy *= 0.94;
      }
    }

    let active = 0;
    for (const r of this.rockets) if (r.powered) active++;

    // Автоспавн обычных ракет работает только в классической стройке.
    // С включённым истребителем ракеты выпускает исключительно он.
    const canSpawn = s.mode === 'chase' ||
      (s.mode === 'build' && !s.fighterEnabled && this.objects.length > 0);

    for (let i = this.salvoQueue.length - 1; i >= 0; i--) {
      const q = this.salvoQueue[i];
      q.t -= dt;
      if (q.t <= 0) {
        this.spawnRocketFromHardpoint(q.h, q.tx, q.ty, q.targetId);
        this.salvoQueue.splice(i, 1);
      }
    }

    if (s.auto && canSpawn && active < s.maxRockets && this.rockets.length < MAX_ROCKETS_HARD) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) { this.spawnRocket(); this.spawnTimer = this.delay(); }
    } else if (this.spawnTimer < 0) { this.spawnTimer = 0; }

    const noseLen = NOSE_LEN * s.scale;

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life += dt;
      r.px = r.x;
      r.py = r.y;

      if (
        !Number.isFinite(r.x) || !Number.isFinite(r.y) ||
        !Number.isFinite(r.angle) || !Number.isFinite(r.speed) ||
        !Number.isFinite(r.vx) || !Number.isFinite(r.vy)
      ) {
        this.rockets.splice(i, 1);
        continue;
      }

      // ДВУХФАЗНЫЙ ПУСК: пока идёт ignitionTimer, ракета не управляется ГСН
      // и не может стать "обломком" (даже если таймер равен 0).
      if (!r.powered && r.ignitionTimer !== undefined) {
        if (!Number.isFinite(r.ignitionTimer)) r.ignitionTimer = 0;
        if (r.ignitionTimer > 0) {
          const drop = Number.isFinite(s.ejectDrop) ? s.ejectDrop : 140;
          r.ignitionTimer -= dt;
          r.vx += Math.cos(r.angle) * 20 * dt;
          r.vy += drop * dt;
          r.x += r.vx * dt;
          r.y += r.vy * dt;
          r.angle = normAngle(r.angle + r.spin * dt);
          r.speed = Math.hypot(r.vx, r.vy);
        }
        if (r.ignitionTimer <= 0) {
          r.powered = true;
          const fighterFuel = r.hardpointId != null ? FIGHTER_ROCKET_FUEL : Infinity;
          r.fuel = fighterFuel;
          r.maxFuel = fighterFuel;
          r.vx = 0; r.vy = 0;
          r.spin = 0;
          r.turnRate = 0;
          this.booms.push({ x: r.x, y: r.y, t: 0, power: 0.35 });
          this.puff(r.x, r.y, 6);
          this.audio.sputter();
        }
        continue;
      }

      if (r.powered && Number.isFinite(r.fuel)) {
        r.fuel -= dt;
        if (r.fuel <= 0) this.cutEngine(r);
      }

      if (r.powered) {
        let aimX: number;
        let aimY: number;
        const fighterRocket = r.hardpointId != null;
        let trackedTarget: SceneObject | undefined;

        if (s.mode === 'chase') {
          aimX = this.cursor.x; aimY = this.cursor.y;
        } else if (fighterRocket) {
          trackedTarget = r.targetId !== null
            ? this.objects.find((it) => it.id === r.targetId && it.hp > 0)
            : undefined;
          if (!trackedTarget) {
            // Цель потеряна (разрушена, в том числе другой ракетой) — ищем
            // рядом другую живую. Если целей на экране нет, ракета не
            // подрывается, а идёт по инерции, пока не выработает топливо.
            trackedTarget = this.retargetRocket(r) ?? undefined;
          }
          if (trackedTarget) {
            aimX = trackedTarget.x; aimY = trackedTarget.y;
          } else {
            aimX = r.x + Math.cos(r.angle) * 140;
            aimY = r.y + Math.sin(r.angle) * 140;
          }
          r.orphan = !trackedTarget;
        } else {
          let obj = r.targetId !== null
            ? this.objects.find((o) => o.id === r.targetId && o.hp > 0) ?? null
            : null;
          if (!obj) obj = this.retargetRocket(r);
          r.orphan = !obj;
          if (obj) {
            aimX = clamp(r.x, obj.x - obj.w / 2, obj.x + obj.w / 2);
            aimY = clamp(r.y, obj.y - obj.h / 2, obj.y + obj.h / 2);
          } else {
            aimX = r.x + Math.cos(r.angle) * 120;
            aimY = r.y + Math.sin(r.angle) * 120;
          }
        }

        const prevNoseX = r.x + Math.cos(r.angle) * noseLen;
        const prevNoseY = r.y + Math.sin(r.angle) * noseLen;
        const dx = aimX - r.x;
        const dy = aimY - r.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.5) {
          const want = Math.atan2(dy, dx);
          const maxRate = clamp(s.agility, 10, 900) * Math.PI / 180;
          const steered = this.steerMissile(r.angle, r.turnRate, want, maxRate, dt);
          r.angle = steered.angle;
          r.turnRate = steered.turnRate;
          const align = Math.max(0, Math.cos(normAngle(want - r.angle)));
          const wanted = s.speed * (0.55 + 0.45 * align);
          r.speed += (wanted - r.speed) * Math.min(1, dt * 4);
        } else {
          r.turnRate += (0 - r.turnRate) * Math.min(1, dt * 8);
          r.speed += (s.speed * 0.4 - r.speed) * Math.min(1, dt * 3);
        }

        r.vx = Math.cos(r.angle) * r.speed;
        r.vy = Math.sin(r.angle) * r.speed;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        const lowFuel = Number.isFinite(r.fuel) && r.fuel < 1.2;
        r.trailAcc = this.emitExhaust(
          r.x, r.y, r.px, r.py, r.angle,
          s.scale, dt, r.trailAcc, lowFuel,
        );

        const noseX = r.x + Math.cos(r.angle) * noseLen;
        const noseY = r.y + Math.sin(r.angle) * noseLen;

        if (s.mode === 'chase') {
          const catchR = 18 * s.scale + 10;
          const caught =
            Math.hypot(noseX - this.cursor.x, noseY - this.cursor.y) <= catchR || dist <= 10;
          if (caught) {
            this.explode(this.cursor.x, this.cursor.y, s.power, 0);
            this.hitsChase += 1;
            this.rockets.splice(i, 1);
            this.spawnTimer = Math.max(this.spawnTimer, this.delay());
            continue;
          }
        } else {
          let hit: SceneObject | null = null;
          for (const o of this.objects) {
            const rect = { x: o.x - o.w / 2 - 2, y: o.y - o.h / 2 - 2, w: o.w + 4, h: o.h + 4 };
            if (segRect(prevNoseX, prevNoseY, noseX, noseY, rect)) { hit = o; break; }
          }
          if (hit) { this.damage(hit, noseX, noseY); this.rockets.splice(i, 1); continue; }
        }

        if (r.life > 16) {
          // Если целей на сцене нет, ракета не подрывается в воздухе: она
          // уходит за границы экрана или вырабатывает топливо (см. ТЗ).
          const hasTargets = s.mode === 'chase' || this.objects.some((o) => o.hp > 0);
          if (hasTargets) this.explode(r.x, r.y, s.power * 0.6, 0);
          this.rockets.splice(i, 1);
          continue;
        }
      } else {
        const k = Math.exp(-s.drag * 1.8 * dt);
        r.vx *= k; r.vy *= k;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.angle = normAngle(r.angle + r.spin * dt);
        r.speed = Math.hypot(r.vx, r.vy);
        r.drift += dt;

        r.trailAcc += dt;
        if (r.drift < 1.6 && r.trailAcc > 0.2) {
          r.trailAcc = 0;
          this.puff(r.x - Math.cos(r.angle) * NOZZLE_LEN * s.scale, r.y - Math.sin(r.angle) * NOZZLE_LEN * s.scale, 1);
        }
        if (r.drift >= s.wreckLife) {
          this.puff(r.x, r.y, 5);
          this.rockets.splice(i, 1);
          continue;
        }
      }

      const out = r.x < -200 || r.x > this.width + 200 || r.y < -200 || r.y > this.height + 200;
      if (out) this.rockets.splice(i, 1);
    }

    this.resolveRocketCollisions();

    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      this.booms[i].t += dt;
      if (this.booms[i].t > 0.6) this.booms.splice(i, 1);
    }
    for (const d of this.dust) {
      d.y -= d.s * dt * 0.4;
      d.x += Math.sin(this.time * 0.6 + d.ph) * dt * 8;
      if (d.y < -4) { d.y = this.height + 4; d.x = Math.random() * this.width; }
    }

    this.audio.setEngine(
      active > 0 ? 0.02 + 0.035 * Math.min(1, active / 3) : 0,
      240 + s.speed * 0.9,
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      let speed = 0;
      let flying = 0;
      let poweredCount = 0;
      let wrecks = 0;
      let fuel = -1;
      let fuelPct = 1;
      let nearest = Infinity;
      for (const r of this.rockets) {
        if (r.powered) {
          flying++;
          poweredCount++;
          speed += r.speed;
          const d = Math.hypot(r.x - this.cursor.x, r.y - this.cursor.y);
          if (d < nearest) {
            nearest = d;
            fuel = Number.isFinite(r.fuel) ? Math.max(0, r.fuel) : -1;
            fuelPct = Number.isFinite(r.maxFuel) && r.maxFuel > 0
              ? clamp(r.fuel / r.maxFuel, 0, 1)
              : 1;
          }
        } else if (isIgniting(r)) {
          flying++;
        } else { wrecks++; }
      }
      const moduleState = moduleReadout(this.defense.modules);
      const bossModules = this.boss ? bossModuleReadout(this.boss.modules) : [];
      const bossHull = this.boss ? bossHullHp(this.boss.modules) : { hp: 0, maxHp: 1 };
      this.onHud({
        targets: this.objects.length,
        flying,
        wrecks,
        hits: s.mode === 'chase' ? this.hitsChase : s.mode === 'range' ? this.rangeHits : this.hitsBuild,
        collisions: this.collisions,
        fps: Math.round(this.fps),
        speed: poweredCount ? Math.round(speed / poweredCount) : 0,
        fuel, fuelPct,
        fighterLoaded: this.fighter
          ? this.fighter.hardpoints.filter((h) => h.loaded).length : 0,
        fighterTotal: this.fighter ? this.fighter.hardpoints.length : 0,
        score: s.mode === 'boss'
          ? Math.round(this.boss?.score ?? 0)
          : Math.round(this.rangeScore),
        accuracy: this.rangeShots > 0
          ? clamp(Math.round((this.rangeHits / this.rangeShots) * 1000) / 10, 0, 100)
          : 0,
        shells: this.shells.length,
        missiles: this.rangeMissiles.length,
        reloadPct: this.turret.reloadMax > 0
          ? clamp(1 - this.turret.reload / this.turret.reloadMax, 0, 1)
          : 1,
        defenseHp: this.defense.hp,
        defenseHpMax: Math.max(1, this.defense.maxHp),
        defenseWave: this.defense.wave,
        defenseKills: this.defense.kills,
        defenseEnemies: this.defense.enemies.length,
        defenseCd1: this.defense.cd1,
        defenseCd2: this.defense.cd2,
        defenseOverheated: this.defense.ciws.some((c) => c.overheated),
        defenseHeatA: this.defense.ciws[0]?.heat ?? 0,
        defenseHeatB: this.defense.ciws[1]?.heat ?? 0,
        defenseOverheatedA: this.defense.ciws[0]?.overheated ?? false,
        defenseOverheatedB: this.defense.ciws[1]?.overheated ?? false,
        cassetteAmmo: this.defense.cassetteAmmo,
        cassetteMax: this.defense.cassetteMax,
        defenseModules: moduleState.map((m) => m.hp),
        defenseModulesOffline: moduleState.map((m) => m.offline),
        defenseModuleLabels: moduleState.map((m) => m.label),
        defenseOver: this.defense.over,
        defenseVictory: this.defense.victory,
        defenseRoute: clamp(this.defense.route, 0, 1),
        defenseLocked: this.defense.lockedId !== null &&
          this.defense.enemies.some((e) => e.id === this.defense.lockedId),
        defenseSalvoQueue: this.defense.heavyQueue,
        defenseEscorts: this.defense.escorts.map((es) => clamp(es.hp / Math.max(1, es.maxHp), 0, 1)),
        defenseEscortsMax: this.defense.escorts.map((es) => es.maxHp),
        defenseEscortLabels: this.defense.escorts.map((es) => es.label),
        defenseEscortsAlive: this.defense.escorts.map((es) => es.alive),
        defenseEngineStall: Math.max(0, this.defense.engineStall),
        bossHp: bossHull.hp,
        bossHpMax: Math.max(1, bossHull.maxHp),
        bossPhase: this.boss?.phase ?? 'shield',
        bossModules: bossModules.map((m) => m.hp),
        bossModuleLabels: bossModules.map((m) => m.label),
        bossModulesOffline: bossModules.map((m) => m.offline),
        bossOver: this.boss?.over ?? false,
        bossVictory: this.boss?.victory ?? false,
        bossLevel: this.boss?.level ?? 1,
        bossBaseHp: this.boss?.baseHp ?? 0,
        bossBaseHpMax: Math.max(1, this.boss?.baseHpMax ?? 1),
        bossReloadPct: this.boss && this.boss.reloadMax > 0
          ? clamp(1 - this.boss.reload / this.boss.reloadMax, 0, 1)
          : 1,
        bossIncoming: (this.boss?.missiles.length ?? 0) + (this.boss?.shots.length ?? 0),
        bossShieldPct: this.boss ? bossShieldStrength(this.boss.modules) : 0,
      });
    }
  }

  /* ---------- Истребитель: обновление ---------- */

  private updateFighter(dt: number) {
    const f = this.fighter;
    if (!f) return;
    const s = this.settings;

    if (
      !Number.isFinite(f.x) || !Number.isFinite(f.y) ||
      !Number.isFinite(f.angle) || !Number.isFinite(f.bank)
    ) {
      f.x = this.width / 2;
      f.y = this.height / 2;
      f.angle = 0;
      f.bank = 0;
    }

    for (const h of f.hardpoints) {
      if (!h.loaded) {
        h.reloading -= dt;
        if (h.reloading <= 0) { h.loaded = true; h.reloading = 0; }
      }
    }

    let tx: number, ty: number;
    if (f.lockedId !== null) {
      const o = this.objects.find((it) => it.id === f.lockedId);
      if (o) { tx = o.x; ty = o.y; }
      else { f.lockedId = null; tx = this.cursor.x; ty = this.cursor.y; }
    } else {
      tx = this.cursor.x;
      ty = this.cursor.y;
    }

    if (s.autoPatrol && f.lockedId === null && !this.cursor.inside) {
      f.patrolAngle += dt * 0.35;
      const r = Math.min(this.width, this.height) * 0.28;
      tx = this.width / 2 + Math.cos(f.patrolAngle) * r;
      ty = this.height / 2 + Math.sin(f.patrolAngle) * r;
    }

    const dx = tx - f.x;
    const dy = ty - f.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      const desired = Math.atan2(dy, dx);
      const diff = normAngle(desired - f.angle);
      const turnRate = Number.isFinite(s.fighterTurn) ? s.fighterTurn : 90;
      const maxTurn = Math.max(1e-6, (turnRate * Math.PI / 180) * dt);
      const turn = clamp(diff, -maxTurn, maxTurn);
      f.angle = normAngle(f.angle + turn);
      f.bank = clamp(turn / maxTurn, -1, 1);
    } else {
      f.bank *= Math.exp(-3 * dt);
    }

    const flySpeed = Number.isFinite(s.fighterSpeed) ? s.fighterSpeed : 180;
    f.x += Math.cos(f.angle) * flySpeed * dt;
    f.y += Math.sin(f.angle) * flySpeed * dt;

    const margin = 60;
    if (f.x < margin || f.x > this.width - margin ||
        f.y < margin || f.y > this.height - margin) {
      f.patrolAngle = Math.atan2(this.height / 2 - f.y, this.width / 2 - f.x);
    }
    f.x = clamp(f.x, 10, this.width - 10);
    f.y = clamp(f.y, 10, this.height - 10);
  }

  /* ---------- Столкновения ракет ---------- */

  private resolveRocketCollisions() {
    const s = this.settings;
    if (!s.collisions || this.rockets.length < 2) return;

    const radius = BODY_R * 2 * s.scale;
    // Ракеты на этапе сброса/зажигания ещё не управляются и не должны
    // взрываться друг о друга сразу после выхода из пилонов.
    const list = this.rockets.filter((r) => !isIgniting(r));
    const gone = new Set<number>();

    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (gone.has(a.id)) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (gone.has(b.id)) continue;
        const hit = segCircle(
          a.px - b.px, a.py - b.py,
          a.x - b.x, a.y - b.y,
          radius,
        );
        if (hit) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          this.explode(mx, my, s.power * 1.25, 0, true);
          this.collisions += 1;
          gone.add(a.id);
          gone.add(b.id);
          break;
        }
      }
    }

    if (gone.size > 0) this.rockets = this.rockets.filter((r) => !gone.has(r.id));
  }

  /* ---------- фон ---------- */

  private buildBackground() {
    const w = this.width;
    const h = this.height;
    if (w < 2 || h < 2) return;
    const t = THEMES[this.settings.theme];
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * this.dpr));
    c.height = Math.max(1, Math.round(h * this.dpr));
    const g = c.getContext('2d');
    if (!g) return;
    g.scale(this.dpr, this.dpr);

    const base = g.createLinearGradient(0, 0, w * 0.35, h);
    base.addColorStop(0, t.bgTop);
    base.addColorStop(1, t.bgBottom);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    const neb = (x: number, y: number, r: number, color: string) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `${color}33`);
      gr.addColorStop(0.6, `${color}12`);
      gr.addColorStop(1, `${color}00`);
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    };
    neb(w * 0.22, h * 0.26, Math.max(w, h) * 0.55, t.nebula[0]);
    neb(w * 0.84, h * 0.76, Math.max(w, h) * 0.48, t.nebula[1]);
    neb(w * 0.55, h * 0.1, Math.max(w, h) * 0.3, t.accent);

    for (let i = 0; i < 170; i++) {
      g.globalAlpha = rand(0.15, 0.85);
      g.fillStyle = t.star;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, rand(0.4, 1.7), 0, Math.PI * 2);
      g.fill();
    }

    g.globalAlpha = 0.06;
    g.fillStyle = t.accent;
    for (let x = 24; x < w; x += 48) {
      for (let y = 24; y < h; y += 48) g.fillRect(x, y, 1.5, 1.5);
    }
    g.globalAlpha = 1;

    const vig = g.createRadialGradient(
      w / 2, h / 2, Math.min(w, h) * 0.32,
      w / 2, h / 2, Math.max(w, h) * 0.78,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = vig;
    g.fillRect(0, 0, w, h);

    this.bg = c;
    this.bgTheme = this.settings.theme;
    this.dust = Array.from({ length: 28 }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: rand(0.6, 2.2), s: rand(4, 14), ph: rand(0, Math.PI * 2),
    }));
  }

  /* ---------- отрисовка ---------- */

  private drawGuides(t: Theme) {
    const ctx = this.ctx;
    const s = this.settings;
    ctx.save();
    ctx.strokeStyle = t.accent;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 9]);
    ctx.lineDashOffset = -this.time * 40;
    for (const r of this.rockets) {
      if (!r.powered) continue;
      let tx = this.cursor.x;
      let ty = this.cursor.y;
      if (s.mode === 'build') {
        const o = this.objects.find((it) => it.id === r.targetId);
        if (o) {
          tx = o.x; ty = o.y;
        } else if (r.aimX !== undefined && r.aimY !== undefined) {
          tx = r.aimX; ty = r.aimY;
        } else {
          continue;
        }
      }
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawObject(o: SceneObject, t: Theme) {
    const ctx = this.ctx;
    const age = this.time - o.born;
    const pop = age < 0.3 ? 0.7 + 0.3 * (1 - Math.pow(1 - age / 0.3, 3)) : 1;
    const hw = o.w / 2;
    const hh = o.h / 2;

    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(pop, pop);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, hh + 7, hw * 0.95, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (o.kind === 'target') {
      ctx.fillStyle = t.wood[0];
      ctx.fillRect(-hw, -hh, o.w, o.h);
      ctx.strokeStyle = t.wood[1];
      ctx.lineWidth = 2;
      ctx.strokeRect(-hw, -hh, o.w, o.h);
      ctx.beginPath();
      ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh);
      ctx.stroke();

      ctx.fillStyle = t.hot;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.hot;
      ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#6b7280';
      ctx.fillRect(-hw, -hh, o.w, o.h);
      ctx.strokeStyle = '#3f4652';
      ctx.lineWidth = 1.5;
      const brickH = 14;
      let row = 0;
      for (let y = -hh; y < hh; y += brickH, row++) {
        ctx.beginPath();
        ctx.moveTo(-hw, y); ctx.lineTo(hw, y);
        ctx.stroke();
        const offset = row % 2 === 0 ? 0 : 14;
        for (let x = -hw + offset; x < hw; x += 28) {
          ctx.beginPath();
          ctx.moveTo(x, y); ctx.lineTo(x, Math.min(y + brickH, hh));
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#2b313c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-hw, -hh, o.w, o.h);

      const dmg = o.maxHp - o.hp;
      if (dmg > 0) {
        ctx.strokeStyle = 'rgba(18,18,24,0.85)';
        ctx.lineWidth = 2;
        for (let c = 0; c < dmg; c++) {
          const sx = -hw + ((o.id * 37 + c * 53) % Math.max(1, o.w - 12)) + 5;
          const sy = -hh + ((o.id * 21 + c * 31) % Math.max(1, o.h - 20)) + 3;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + 7, sy + 6);
          ctx.lineTo(sx + 2, sy + 12);
          ctx.lineTo(sx + 10, sy + 18);
          ctx.stroke();
        }
      }
    }

    if (o.flash > 0) {
      ctx.globalAlpha = o.flash * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-hw, -hh, o.w, o.h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (o.kind === 'wall' && o.hp < o.maxHp) {
      const bw = Math.max(o.w, 44);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(o.x - bw / 2, o.y - o.h / 2 - 12, bw, 5);
      ctx.fillStyle = o.hp === 1 ? t.hot : t.warn;
      ctx.fillRect(o.x - bw / 2, o.y - o.h / 2 - 12, bw * (o.hp / o.maxHp), 5);
    }
  }

  private drawGhost(t: Theme) {
    const s = this.settings;
    const p = this.cursor;
    if (!p.inside) return;
    const ctx = this.ctx;

    if (s.tool === 'erase') {
      const o = this.objectAt(p.x, p.y);
      if (!o) return;
      ctx.save();
      ctx.strokeStyle = t.hot;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -this.time * 24;
      ctx.strokeRect(o.x - o.w / 2 - 5, o.y - o.h / 2 - 5, o.w + 10, o.h + 10);
      ctx.restore();
      return;
    }

    // С активным истребителем наведение на объект означает захват, а не
    // постройку поверх него — подсвечиваем объект вместо призрака блока.
    if (s.fighterEnabled) {
      const o = this.objectAt(p.x, p.y);
      if (o) {
        ctx.save();
        ctx.strokeStyle = t.accent2;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -this.time * 28;
        ctx.globalAlpha = 0.9;
        ctx.strokeRect(o.x - o.w / 2 - 7, o.y - o.h / 2 - 7, o.w + 14, o.h + 14);
        ctx.restore();
        return;
      }
    }

    const w = s.tool === 'target' ? 46 : s.wallVertical ? 28 : 118;
    const h = s.tool === 'target' ? 46 : s.wallVertical ? 118 : 28;
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = t.accent;
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -this.time * 20;
    ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.restore();
  }

  private drawReticle(t: Theme) {
    const ctx = this.ctx;
    let nearest = Infinity;
    for (const r of this.rockets) {
      if (!r.powered) continue;
      nearest = Math.min(nearest, Math.hypot(r.x - this.cursor.x, r.y - this.cursor.y));
    }
    const near = clamp(1 - nearest / 240, 0, 1);
    const pulse = 0.85 + 0.15 * Math.sin(this.time * (4 + near * 10));

    ctx.save();
    ctx.translate(this.cursor.x, this.cursor.y);
    ctx.strokeStyle = near > 0.6 ? t.hot : t.accent;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.9;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -this.time * 26;
    ctx.beginPath();
    ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + this.time * 0.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 27, Math.sin(a) * 27);
      ctx.lineTo(Math.cos(a) * 33, Math.sin(a) * 33);
      ctx.stroke();
    }

    ctx.fillStyle = near > 0.6 ? t.hot : t.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawParticles(t: Theme) {
    const ctx = this.ctx;
    const s = this.settings;

    ctx.save();
    for (const p of this.particles) {
      if (p.type !== 'smoke') continue;
      const pr = clamp(p.life / p.maxLife, 0, 1);
      if (p.color) {
        ctx.globalAlpha = (1 - pr) * (p.aligned ? 0.32 : 0.48);
        ctx.fillStyle = p.color;
      } else {
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(${t.smoke[0]}, ${t.smoke[1]}, ${t.smoke[2]}, ${(1 - pr) * (p.aligned ? 0.28 : 0.42)})`;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.1, p.size), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glowBoost = 1 + s.glow / 140;
    for (const p of this.particles) {
      if (p.type === 'smoke') continue;
      const pr = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = 1 - pr;
      if (p.type === 'flame') {
        ctx.fillStyle = pr < 0.3 ? t.flame[0] : pr < 0.65 ? t.flame[1] : t.flame[2];
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.1, p.size * (1 - pr * 0.7) * glowBoost), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'spark') {
        ctx.fillStyle = p.color || t.flame[0];
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.1, p.size * (1 - pr * 0.4)), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const r = Math.max(0.1, p.size * (1 - pr * 0.3));
        ctx.fillStyle = p.color || t.debris;
        ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
      }
    }
    ctx.restore();
  }

  /**
   * Единая геометрия корпуса, оперения и сопла для всех режимов.
   * Координаты локальные; масштаб и поворот задаёт вызывающий код.
   * Пламя начинается ровно в точке среза сопла (-NOZZLE_LEN), без зазора.
   */
  private drawMissileVisual(
    t: Theme,
    opts: { powered: boolean; wreck: boolean; range: boolean; id: number; glow: number },
  ) {
    const ctx = this.ctx;
    const hi = opts.range ? '#edf3fa' : opts.wreck ? '#a7a79c' : '#9aa06b';
    const mid = opts.range ? '#c0c9d5' : opts.wreck ? '#7c7c72' : '#6f7448';
    const lo = opts.range ? '#74808f' : opts.wreck ? '#4a4a44' : '#41452a';
    const edge = opts.range ? '#26313c' : opts.wreck ? '#33332e' : '#2b2e1c';
    const R = BODY_R;
    const tail = -NOZZLE_LEN;

    if (opts.powered) {
      // Плоское пламя-факел: стартует на срезе сопла и не перекрывает корпус.
      const flicker = 0.5 + 0.5 * Math.sin(this.time * 38 + opts.id * 1.7);
      const sway = Math.sin(this.time * 23 + opts.id * 0.9) * 0.8;
      const flameLen = 17 + opts.glow * 0.15 + flicker * 5;
      const half = 4.1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const outer = ctx.createLinearGradient(tail, 0, tail - flameLen, 0);
      outer.addColorStop(0, t.flame[0]);
      outer.addColorStop(0.38, t.flame[1]);
      outer.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = outer;
      ctx.globalAlpha *= 0.82;
      ctx.beginPath();
      ctx.moveTo(tail, -half);
      ctx.quadraticCurveTo(tail - flameLen * 0.45, -half - 0.6 + sway, tail - flameLen, sway);
      ctx.quadraticCurveTo(tail - flameLen * 0.45, half + 0.6 + sway, tail, half);
      ctx.closePath();
      ctx.fill();

      const core = ctx.createLinearGradient(tail, 0, tail - flameLen * 0.62, 0);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.55, t.flame[0]);
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.globalAlpha *= 0.95;
      ctx.beginPath();
      ctx.moveTo(tail, -half * 0.46);
      ctx.quadraticCurveTo(tail - flameLen * 0.34, sway * 0.5, tail - flameLen * 0.62, sway * 0.5);
      ctx.quadraticCurveTo(tail - flameLen * 0.34, sway * 0.5, tail, half * 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const finGrad = ctx.createLinearGradient(0, -13, 0, 13);
    finGrad.addColorStop(0, hi);
    finGrad.addColorStop(0.5, mid);
    finGrad.addColorStop(1, lo);
    ctx.fillStyle = finGrad;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-12, -R);
    ctx.lineTo(-21, -R);
    ctx.lineTo(-26, -12);
    ctx.lineTo(-17.5, -R);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, R);
    ctx.lineTo(-21, R);
    ctx.lineTo(-26, 12);
    ctx.lineTo(-17.5, R);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const body = ctx.createLinearGradient(0, -R, 0, R);
    body.addColorStop(0, hi);
    body.addColorStop(0.35, mid);
    body.addColorStop(1, lo);
    ctx.fillStyle = body;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(NOSE_LEN, 0);
    ctx.bezierCurveTo(21, -1.4, 15, -4.4, 8, -R);
    ctx.lineTo(tail, -R);
    ctx.lineTo(tail, R);
    ctx.lineTo(8, R);
    ctx.bezierCurveTo(15, 4.4, 21, 1.4, NOSE_LEN, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Тёмный срез сопла рисуем поверх хвоста, пламя остаётся вплотную к нему.
    ctx.fillStyle = opts.wreck ? '#262a20' : '#2f3327';
    ctx.beginPath();
    ctx.moveTo(-20.5, -R + 1.3);
    ctx.lineTo(tail, -R + 2.1);
    ctx.lineTo(tail, R - 2.1);
    ctx.lineTo(-20.5, R - 1.3);
    ctx.closePath();
    ctx.fill();

    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * 0.62;
    ctx.strokeStyle = hi;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(17, -R * 0.58);
    ctx.lineTo(-19, -R * 0.58);
    ctx.stroke();
    ctx.globalAlpha = baseAlpha * 0.72;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(8, -R);
    ctx.lineTo(8, R);
    ctx.moveTo(-12, -R);
    ctx.lineTo(-12, R);
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;

    if (opts.range) {
      ctx.fillStyle = t.accent;
      ctx.fillRect(-16, -R + 0.6, 2.2, R * 2 - 1.2);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(NOSE_LEN - 4, -1.1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawRocket(r: Rocket, s: Settings, t: Theme) {
    const ctx = this.ctx;
    if (
      !Number.isFinite(r.x) || !Number.isFinite(r.y) ||
      !Number.isFinite(r.angle) || !Number.isFinite(r.speed) ||
      !Number.isFinite(r.vx) || !Number.isFinite(r.vy)
    ) return;
    const igniting = isIgniting(r);
    const alive = r.powered || igniting;
    const fade = alive ? 1 : clamp((s.wreckLife - r.drift) / 1.2, 0, 1);

    if (!alive && r.speed > 4) {
      ctx.save();
      ctx.globalAlpha = 0.28 * fade;
      ctx.strokeStyle = t.accent2;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(
        r.x + (r.vx / r.speed) * (30 + r.speed * 0.35),
        r.y + (r.vy / r.speed) * (30 + r.speed * 0.35),
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = fade * (alive ? 1 : 0.85);
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.scale(s.scale, s.scale);
    this.drawMissileVisual(t, {
      powered: r.powered,
      wreck: !alive,
      range: false,
      id: r.id,
      glow: s.glow,
    });
    ctx.restore();

    if (s.mode === 'chase' && s.showFuel && alive && Number.isFinite(r.maxFuel) && r.maxFuel > 0) {
      const pct = clamp(r.fuel / r.maxFuel, 0, 1);
      const bw = 30 * s.scale;
      const bx = r.x - bw / 2;
      const by = r.y - 30 * s.scale;
      const blink = pct < 0.25 ? 0.55 + 0.45 * Math.sin(this.time * 14) : 1;
      ctx.save();
      ctx.globalAlpha = 0.9 * blink;
      ctx.fillStyle = 'rgba(4,7,16,0.75)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = pct < 0.25 ? t.hot : pct < 0.55 ? t.warn : t.ok;
      ctx.fillRect(bx, by, bw * pct, 4);
      ctx.restore();
    }
  }

  /* ---------- Истребитель: отрисовка ---------- */

  private drawFighter(f: Fighter, s: Settings) {
    const ctx = this.ctx;
    if (
      !Number.isFinite(f.x) || !Number.isFinite(f.y) ||
      !Number.isFinite(f.angle) || !Number.isFinite(f.bank)
    ) return;
    const scale = Number.isFinite(s.fighterScale) && s.fighterScale > 0 ? s.fighterScale : 1;
    const bank = clamp(f.bank, -1, 1);

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.scale(scale, scale);
    ctx.transform(1, 0, 0, 1 - Math.abs(bank) * 0.15, 0, 0);

    const hi = '#b8c0a0';
    const mid = '#7a8260';
    const lo = '#4a5038';
    const edge = '#2a2e20';
    const glass = '#38bdf8';

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(4, 6, 42, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    const wingGrad = ctx.createLinearGradient(0, -FIGHTER_WING, 0, FIGHTER_WING);
    wingGrad.addColorStop(0, hi); wingGrad.addColorStop(0.5, mid); wingGrad.addColorStop(1, lo);

    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, -6); ctx.lineTo(-14, -FIGHTER_WING);
    ctx.lineTo(-26, -FIGHTER_WING); ctx.lineTo(-18, -6);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 6); ctx.lineTo(-14, FIGHTER_WING);
    ctx.lineTo(-26, FIGHTER_WING); ctx.lineTo(-18, 6);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = mid;
    ctx.beginPath();
    ctx.moveTo(-22, -4); ctx.lineTo(-34, -18);
    ctx.lineTo(-40, -18); ctx.lineTo(-30, -4);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-22, 4); ctx.lineTo(-34, 18);
    ctx.lineTo(-40, 18); ctx.lineTo(-30, 4);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = lo;
    ctx.beginPath();
    ctx.moveTo(-28, 0); ctx.lineTo(-38, -8);
    ctx.lineTo(-42, -8); ctx.lineTo(-36, 0);
    ctx.lineTo(-42, 8); ctx.lineTo(-38, 8);
    ctx.closePath(); ctx.fill();

    const bodyGrad = ctx.createLinearGradient(0, -9, 0, 9);
    bodyGrad.addColorStop(0, hi); bodyGrad.addColorStop(0.5, mid); bodyGrad.addColorStop(1, lo);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = edge;
    ctx.beginPath();
    ctx.moveTo(36, 0);
    ctx.bezierCurveTo(28, -3, 18, -7, 6, -9);
    ctx.lineTo(-30, -9); ctx.lineTo(-36, -6);
    ctx.lineTo(-36, 6); ctx.lineTo(-30, 9);
    ctx.lineTo(6, 9);
    ctx.bezierCurveTo(18, 7, 28, 3, 36, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = glass;
    ctx.strokeStyle = edge;
    ctx.beginPath();
    ctx.ellipse(12, 0, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(14, -1.5, 3, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const afterburner = 6 + Math.sin(this.time * 30) * 2;
    const flameGrad = ctx.createLinearGradient(-36, 0, -36 - afterburner, 0);
    flameGrad.addColorStop(0, 'rgba(255,240,180,0.95)');
    flameGrad.addColorStop(0.4, 'rgba(255,160,60,0.7)');
    flameGrad.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-34, -3); ctx.lineTo(-34 - afterburner, 0); ctx.lineTo(-34, 3);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-34, 3); ctx.lineTo(-34 - afterburner, 0); ctx.lineTo(-34, 9);
    ctx.closePath(); ctx.fill();

    for (const h of f.hardpoints) {
      if (!h.loaded) continue;
      const rx = h.offsetX;
      const ry = h.offsetY;
      ctx.fillStyle = edge;
      ctx.fillRect(rx - 1, ry - 1.5, 2, 3);
      const rLen = 14;
      const rR = 1.8;
      ctx.fillStyle = '#c8c8c0';
      ctx.strokeStyle = edge;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(rx + rLen, ry);
      ctx.lineTo(rx + 2, ry - rR);
      ctx.lineTo(rx - rLen + 2, ry - rR);
      ctx.lineTo(rx - rLen + 2, ry + rR);
      ctx.lineTo(rx + 2, ry + rR);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.moveTo(rx + rLen, ry);
      ctx.lineTo(rx + rLen - 3, ry - rR);
      ctx.lineTo(rx + rLen - 3, ry + rR);
      ctx.closePath(); ctx.fill();
    }

    ctx.restore();
  }

  private drawLock(f: Fighter, t: Theme) {
    if (f.lockedId === null) return;
    const o = this.objects.find((it) => it.id === f.lockedId);
    if (!o) return;
    const ctx = this.ctx;
    const pulse = 0.7 + 0.3 * Math.sin(this.time * 8);
    ctx.save();
    ctx.strokeStyle = t.hot;
    ctx.lineWidth = 2;
    ctx.globalAlpha = pulse;
    const pad = 10;
    const s = 14;
    const corners = [
      [o.x - o.w / 2 - pad, o.y - o.h / 2 - pad],
      [o.x + o.w / 2 + pad, o.y - o.h / 2 - pad],
      [o.x + o.w / 2 + pad, o.y + o.h / 2 + pad],
      [o.x - o.w / 2 - pad, o.y + o.h / 2 + pad],
    ];
    for (let i = 0; i < 4; i++) {
      const [x, y] = corners[i];
      const dx = i === 0 || i === 3 ? 1 : -1;
      const dy = i < 2 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(x, y + dy * s);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * s, y);
      ctx.stroke();
    }
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -this.time * 40;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(o.x, o.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawBooms(t: Theme) {
    const ctx = this.ctx;
    const s = this.settings;
    ctx.save();
    try {
      ctx.globalCompositeOperation = 'lighter';
      for (const b of this.booms) {
        // Отрицательный t давал alpha/hex за пределами диапазона (например #ff154),
        // addColorStop() кидал SyntaxError и render() останавливал RAF.
        if (!Number.isFinite(b.t) || b.t < 0) continue;
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.power)) continue;
        const ps = 0.75 + b.power * 0.35;
        if (b.t < 0.15) {
          const fp = clamp(b.t / 0.15, 0, 1);
          const r = Math.max(1, (40 + 160 * fp) * ps);
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
          const glow = Number.isFinite(s.glow) ? s.glow : 60;
          g.addColorStop(0, `rgba(255,255,255,${clamp((1 - fp * 0.5) * (0.5 + glow / 200), 0, 1)})`);
          g.addColorStop(0.45, `${t.flame[1]}${Math.round(clamp(1 - fp, 0, 1) * 255).toString(16).padStart(2, '0')}`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
        }
        if (b.t < 0.35) {
          const cp = clamp(b.t / 0.35, 0, 1);
          const r = Math.max(1, (25 + 90 * Math.sin(cp * Math.PI * 0.5)) * ps);
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
          g.addColorStop(0, `rgba(255,241,180,${(1 - cp) * 0.9})`);
          g.addColorStop(0.6, `rgba(255,140,60,${(1 - cp) * 0.65})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
        }
        if (b.t < 0.55) {
          const wp = clamp(b.t / 0.55, 0, 1);
          const eased = 1 - Math.pow(1 - wp, 3);
          ctx.strokeStyle = t.accent2;
          ctx.globalAlpha = (1 - wp) * 0.85;
          ctx.lineWidth = Math.max(0.5, 12 * (1 - wp));
          ctx.beginPath();
          ctx.arc(b.x, b.y, (15 + eased * 250) * ps, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    } finally {
      ctx.restore();
    }
  }

  private drawRangeBackdrop(t: Theme) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const water = this.waterLine();

    ctx.save();
    const sea = ctx.createLinearGradient(0, water, 0, h);
    sea.addColorStop(0, `${t.bgBottom}00`);
    sea.addColorStop(0.12, `${t.accent}22`);
    sea.addColorStop(1, `${t.bgTop}ee`);
    ctx.fillStyle = sea;
    ctx.fillRect(0, water, w, h - water);

    ctx.strokeStyle = t.accent;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, water);
    ctx.lineTo(w, water);
    ctx.stroke();

    ctx.globalAlpha = 0.13;
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const y = water + 10 + i * 15;
      if (y > h - 8) break;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const yy = y + Math.sin(x * 0.02 + this.time * (0.7 + i * 0.06) + i) * 2.2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Дальний берег: силуэт островов над водой.
    ctx.fillStyle = t.bgTop;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, water);
    for (let x = 0; x <= w; x += 24) {
      const yy = water - 10 - Math.abs(Math.sin(x * 0.004 + 1.7)) * 26;
      ctx.lineTo(x, yy);
    }
    ctx.lineTo(w, water);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawRangeTargets(t: Theme) {
    // Мишени полигона рисует отдельный модуль: катер, дрон и щитовой генератор.
    drawRangeUnits(this.ctx, t, this.time, this.rangeTargets);
  }

  private drawTurret(t: Theme) {
    const ctx = this.ctx;
    const s = this.settings;
    const { x, y, angle } = this.turret;
    const recoil = this.turret.recoil * 7;

    ctx.save();

    // Бетонная площадка.
    ctx.fillStyle = '#151b24';
    ctx.strokeStyle = `${t.accent}55`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 12, 58, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Линия наведения.
    if (this.cursor.inside && this.cursor.known) {
      const m = this.turretMuzzle(angle);
      ctx.save();
      ctx.strokeStyle = t.accent;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 10]);
      ctx.lineDashOffset = -this.time * 60;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(this.cursor.x, this.cursor.y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Пусковые контейнеры ЗУР (видны всегда, активные — ярче).
    const tubeActive = s.rangeWeapon === 'missile';
    ctx.globalAlpha = tubeActive ? 1 : 0.42;
    for (const side of [-1, 1]) {
      const oy = side * 8;
      ctx.fillStyle = '#374151';
      ctx.strokeStyle = tubeActive ? t.accent : `${t.accent}55`;
      ctx.lineWidth = 1.2;
      ctx.fillRect(-10 - recoil * 0.5, oy - 5, 48, 10);
      ctx.strokeRect(-10 - recoil * 0.5, oy - 5, 48, 10);
      if (tubeActive) {
        ctx.fillStyle = t.hot;
        ctx.beginPath();
        ctx.moveTo(38 - recoil * 0.5, oy - 4);
        ctx.lineTo(46 - recoil * 0.5, oy);
        ctx.lineTo(38 - recoil * 0.5, oy + 4);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Ствол автопушки (активен в режиме «Зенитка»).
    const gunActive = s.rangeWeapon === 'flak';
    ctx.globalAlpha = gunActive ? 1 : 0.4;
    ctx.fillStyle = '#4b5563';
    ctx.strokeStyle = gunActive ? t.accent : `${t.accent}55`;
    ctx.lineWidth = 1.4;
    ctx.fillRect(6, -4.5 - recoil, 58, 9);
    ctx.strokeRect(6, -4.5 - recoil, 58, 9);
    ctx.fillStyle = '#2b3440';
    ctx.fillRect(56 - recoil, -7, 8, 14);
    ctx.globalAlpha = 1;

    // Вспышка у среза ствола.
    if (this.turret.flash > 0.02) {
      const mz = gunActive ? 64 - recoil : 40 - recoil;
      const glow = ctx.createRadialGradient(mz, 0, 0, mz, 0, 26);
      glow.addColorStop(0, '#fffbe8');
      glow.addColorStop(0.4, `${t.flame[1]}cc`);
      glow.addColorStop(1, `${t.flame[2]}00`);
      ctx.fillStyle = glow;
      ctx.globalAlpha = clamp(this.turret.flash, 0, 1);
      ctx.beginPath();
      ctx.arc(mz, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Вращающаяся башня.
    ctx.fillStyle = '#202a36';
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `${t.accent}33`;
    ctx.beginPath();
    ctx.arc(-3, -3, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Индикатор перезарядки контейнеров.
    if (this.turret.reload > 0.001) {
      const pct = clamp(1 - this.turret.reload / this.turret.reloadMax, 0, 1);
      ctx.strokeStyle = `${t.warn}44`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 27, -Math.PI / 2, Math.PI * 1.5);
      ctx.stroke();
      ctx.strokeStyle = t.warn;
      ctx.beginPath();
      ctx.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawDefenseEnemies(t: Theme) {
    const ctx = this.ctx;

    for (const e of this.defense.enemies) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle);

      if (e.kind === 'drone') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const jet = ctx.createLinearGradient(-e.r, 0, -e.r - 22, 0);
        jet.addColorStop(0, `${t.hot}bb`);
        jet.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = jet;
        ctx.beginPath();
        ctx.moveTo(-e.r * 0.8, -3);
        ctx.lineTo(-e.r - 20, 0);
        ctx.lineTo(-e.r * 0.8, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#2c3540';
        ctx.strokeStyle = `${t.hot}cc`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(e.r, 0);
        ctx.lineTo(-e.r * 0.35, -e.r * 0.78);
        ctx.lineTo(-e.r * 0.95, -e.r * 0.4);
        ctx.lineTo(-e.r * 0.6, 0);
        ctx.lineTo(-e.r * 0.95, e.r * 0.4);
        ctx.lineTo(-e.r * 0.35, e.r * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = t.hot;
        ctx.shadowColor = t.hot;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(e.r * 0.25, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = `${t.star}66`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.95, -0.7, 0.7);
        ctx.stroke();
      } else if (e.kind === 'warship') {
        drawDefenseWarship(ctx, t, e, this.time, e.aim ?? e.angle);
      } else {
        const hull = ctx.createLinearGradient(0, -e.r, 0, e.r);
        hull.addColorStop(0, '#51445c');
        hull.addColorStop(1, '#241d2d');
        ctx.fillStyle = hull;
        ctx.strokeStyle = `${t.warn}cc`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const px = Math.cos(a) * e.r;
          const py = Math.sin(a) * e.r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#18121f';
        ctx.fillRect(-e.r * 0.42, -e.r * 0.52, e.r * 0.86, e.r * 1.04);
        ctx.strokeStyle = `${t.warn}77`;
        ctx.strokeRect(-e.r * 0.42, -e.r * 0.52, e.r * 0.86, e.r * 1.04);
        ctx.fillStyle = `${t.warn}dd`;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(e.r * 0.22, -e.r * 0.32 + i * e.r * 0.32, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#3a3048';
        ctx.strokeStyle = `${t.star}55`;
        ctx.beginPath();
        ctx.arc(-e.r * 0.25, 0, e.r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = t.hot;
        ctx.shadowColor = t.hot;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(e.r * 0.62, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // Белая вспышка только у мелких целей: корпус корабля она заливала целиком.
      if (e.flash > 0.02 && e.kind !== 'warship') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(e.flash, 0, 1);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      if (e.hp < e.maxHp) {
        const wBar = e.kind === 'warship'
          ? Math.max(e.r * 2, (e.length ?? 154) * 0.8)
          : e.r * 2;
        const barTop = e.kind === 'warship' ? e.y - (e.length ?? 154) * 0.3 : e.y - e.r - 10;
        const pct = clamp((e.hpView ?? e.hp) / Math.max(1, e.maxHp), 0, 1);
        ctx.save();
        ctx.fillStyle = 'rgba(4, 8, 14, 0.72)';
        ctx.fillRect(e.x - wBar / 2, barTop, wBar, 4);
        ctx.fillStyle = pct > 0.5 ? t.ok : pct > 0.22 ? t.warn : t.hot;
        ctx.fillRect(e.x - wBar / 2 + 1, barTop + 1, (wBar - 2) * pct, 2);
        ctx.restore();
      }
    }
  }

  private drawDefenseProjectiles(t: Theme) {
    const ctx = this.ctx;
    const d = this.defense;

    for (const sh of d.shells) {
      // Очередь вражеского CIWS — короткий горячий трассер, чтобы её отличали от своих.
      const enemyShell = sh.owner === 'enemy';
      ctx.save();
      ctx.strokeStyle = enemyShell ? t.hot : t.flame[0];
      ctx.shadowColor = enemyShell ? t.hot : t.flame[1];
      ctx.shadowBlur = enemyShell ? 6 : 9;
      ctx.lineWidth = enemyShell ? 1.6 : 2;
      ctx.beginPath();
      ctx.moveTo(sh.px, sh.py);
      ctx.lineTo(sh.x, sh.y);
      ctx.stroke();
      ctx.fillStyle = enemyShell ? t.warn : '#fff6d8';
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, enemyShell ? 1.7 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const shot of d.enemyShots) {
      if (shot.kind === 'burst') {
        ctx.save();
        ctx.strokeStyle = t.warn;
        ctx.shadowColor = t.hot;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(shot.px, shot.py);
        ctx.lineTo(shot.x, shot.y);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(shot.x, shot.y);
      ctx.rotate(shot.angle);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flame = ctx.createLinearGradient(-12, 0, -30, 0);
      flame.addColorStop(0, `${t.hot}dd`);
      flame.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-12, -3.2);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-12, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#4a3540';
      ctx.strokeStyle = `${t.hot}cc`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = t.hot;
      ctx.beginPath();
      ctx.arc(9, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawDefenseMissiles(t);
  }

  private drawDefenseMissiles(t: Theme) {
    const ctx = this.ctx;
    const d = this.defense;

    for (const m of d.missiles) {
      const scale = m.kind === 'heavy'
        ? DEFENSE_HEAVY_SCALE
        : m.kind === 'booster'
          ? DEFENSE_HEAVY_SCALE * CASSETTE_BOOSTER_SCALE
          : DEFENSE_SUB_SCALE;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.scale(scale, scale);
      this.drawMissileVisual(t, {
        powered: true,
        wreck: false,
        range: true,
        id: m.id,
        glow: this.settings.glow,
      });
      ctx.restore();
    }

    for (const p of this.popups) {
      const k = clamp(p.t / p.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = p.color;
      ctx.font = 'bold 14px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000000aa';
      ctx.shadowBlur = 4;
      ctx.fillText(p.text, p.x, p.y - k * 8);
      ctx.restore();
    }
  }

  private drawDefenseScene(t: Theme) {
    const ctx = this.ctx;
    const d = this.defense;
    const route = defenseRouteFor(this.width, this.height);

    // Маршрут конвоя рисуем под кораблями: диагональ от старта к финишу.
    drawDefenseRoute(
      ctx, t, this.time,
      route.startX, route.startY, route.endX, route.endY, d.route,
    );
    this.drawDefenseEscorts(t);
    this.drawDefenseEnemies(t);
    this.drawDefenseCruiser(t);

    // Прицел кассеты: видно, где рванёт залп, если нажать Q.
    const cassetteLauncher = moduleById(d.modules, 'launcher1');
    const cassetteReady = isModuleOnline(cassetteLauncher) && d.cd1 <= 0 && d.cassetteAmmo > 0;
    if (cassetteReady && !d.over) {
      const aim = cassetteAimPoint(this.cursor, d.enemies, this.width, this.height);
      drawCassettePreview(ctx, t, this.time, aim.x, aim.y, d.cassetteAmmo);
    }

    // Захваченная цель: рамка сопровождения.
    if (d.lockedId !== null) {
      const target = d.enemies.find((e) => e.id === d.lockedId);
      if (target) drawDefenseLock(ctx, t, this.time, target.x, target.y, target.r);
    }

    // Подсветка целей суб-боеголовок и тяжёлых ракет.
    for (const m of d.missiles) {
      if (m.targetId == null) continue;
      const target = d.enemies.find((e) => e.id === m.targetId);
      if (!target) continue;
      ctx.save();
      ctx.strokeStyle = m.kind === 'heavy' ? `${t.warn}bb` : `${t.accent}88`;
      ctx.lineWidth = m.kind === 'heavy' ? 1.6 : 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.restore();
    }

    // Угрозы за верхней кромкой экрана.
    for (const e of d.enemies) {
      if (e.y >= 18) continue;
      const x = clamp(e.x, 18, this.width - 18);
      ctx.save();
      ctx.fillStyle = t.warn;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(x - 7, 8);
      ctx.lineTo(x + 7, 8);
      ctx.lineTo(x, 19);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (d.banner && (d.over || d.bannerT < 2.6)) {
      const alpha = d.over
        ? 1
        : clamp(Math.min(d.bannerT * 4, (2.6 - d.bannerT) * 2), 0, 1);
      const subtitle = d.victory
        ? 'Конвой вышел из зоны обстрела. Нажмите «Заново», чтобы провести следующий'
        : d.over
          ? 'Нажмите «Заново», чтобы поднять новый крейсер'
          : 'Дроны и ракетницы заходят с воздуха, корабли охранения идут по воде';
      const accent = d.over ? (d.victory ? t.ok : t.hot) : '#ff6a3d';

      ctx.save();
      ctx.globalAlpha = alpha;
      // Плашка: на светлом небе и воде голый текст не читается.
      ctx.font = 'bold 34px ui-sans-serif, system-ui, sans-serif';
      const titleW = ctx.measureText(d.banner).width;
      ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
      const subW = Math.min(ctx.measureText(subtitle).width, this.width - 72);
      const plateW = Math.min(this.width - 24, Math.max(titleW, subW) + 56);
      const plateH = 78;
      const plateX = this.width * 0.5 - plateW / 2;
      const plateY = this.height * 0.18 - 44;
      const plate = ctx.createLinearGradient(0, plateY, 0, plateY + plateH);
      plate.addColorStop(0, 'rgba(7, 13, 24, 0.92)');
      plate.addColorStop(1, 'rgba(7, 13, 24, 0.7)');
      ctx.fillStyle = plate;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(plateX, plateY, plateW, plateH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Красная полоса-акцент над заголовком.
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = accent;
      ctx.fillRect(plateX + 18, plateY + 9, Math.min(64, plateW * 0.2), 2);
      ctx.globalAlpha = alpha;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f3f7ff';
      ctx.font = 'bold 30px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(d.banner, this.width * 0.5, plateY + 40, plateW - 32);
      ctx.fillStyle = d.over ? (d.victory ? t.ok : '#ffd0c9') : '#cfe0f5';
      ctx.font = '12.5px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(subtitle, this.width * 0.5, plateY + 62, plateW - 32);
      ctx.restore();
    }

    if (d.over) {
      ctx.save();
      ctx.fillStyle = 'rgba(3, 6, 14, 0.42)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  /* Корабли охранения: три малых крейсера в кильватерном строю флагмана. */
  private drawDefenseEscorts(t: Theme) {
    const ctx = this.ctx;
    const d = this.defense;
    const sc = d.scale * ESCORT_SCALE;

    for (const ship of d.escorts) {
      drawDefenseEscortUnit(ctx, t, {
        time: this.time,
        x: ship.x,
        y: ship.y,
        sc,
        angle: d.angle,
        hp: ship.hp,
        hpMax: ship.maxHp,
        flash: clamp(ship.flash, 0, 1),
        sink: clamp(ship.sink, 0, 1),
        alive: ship.alive,
        label: ship.label,
        seed: ship.seed,
        ciws: ship.ciws,
      });
    }
  }

  private drawDefenseCruiser(t: Theme) {
    // Корпус, модули и обе ЗУ рисует отдельный модуль отрисовки.
    const d = this.defense;
    const { cx, cy, sc } = this.defenseMounts();

    drawDefenseCruiserUnits(this.ctx, t, {
      time: this.time,
      cx, cy, sc,
      angle: d.angle,
      flash: clamp(d.flash, 0, 1),
      ciws: d.ciws,
      modules: d.modules,
      launchers: [d.launcher1, d.launcher2],
      cassetteAmmo: d.cassetteAmmo,
      heavyCd: d.cd2,
      cassetteCd: d.cd1,
      engineStall: d.engineStall,
    });
  }

  private drawRangeProjectiles(t: Theme) {
    const ctx = this.ctx;

    for (const sh of this.shells) {
      ctx.save();
      ctx.strokeStyle = t.flame[0];
      ctx.fillStyle = t.flame[0];
      ctx.shadowColor = t.flame[1];
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sh.px, sh.py);
      ctx.lineTo(sh.x, sh.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const m of this.rangeMissiles) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.scale(RANGE_MISSILE_SCALE, RANGE_MISSILE_SCALE);
      this.drawMissileVisual(t, {
        powered: true,
        wreck: false,
        range: true,
        id: m.id,
        glow: this.settings.glow,
      });
      ctx.restore();
    }

    for (const p of this.popups) {
      const k = clamp(p.t / p.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = p.color;
      ctx.font = 'bold 15px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000000aa';
      ctx.shadowBlur = 4;
      ctx.fillText(p.text, p.x, p.y - k * 8);
      ctx.restore();
    }
  }

  private render() {
    const s = this.settings;
    const t = THEMES[s.theme];
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    // Если предыдущий кадр упал между save()/restore(), состояние canvas
    // могло «залипнуть». reset() доступен в современных браузерах/Electron
    // и гарантирует чистое состояние перед отрисовкой. После reset()
    // обязательно возвращаем DPR-масштаб, иначе canvas рисует в половину размера.
    if (typeof ctx.reset === 'function') {
      ctx.reset();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    if (this.bgTheme !== s.theme) this.buildBackground();

    ctx.fillStyle = t.bgBottom;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    try {
      if (this.shake > 0) {
        ctx.translate(rand(-0.5, 0.5) * this.shake, rand(-0.5, 0.5) * this.shake);
      }
      if (this.bg) ctx.drawImage(this.bg, 0, 0, w, h);

      ctx.fillStyle = t.star;
      ctx.globalAlpha = 0.22;
      for (const d of this.dust) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Днём оборона рисует собственную широкую морскую сцену; полигон — прежний фон.
      if (s.mode === 'range') {
        this.drawRangeBackdrop(t);
      } else if (s.mode === 'defense') {
        const route = defenseRouteFor(w, h);
        const waterY = clamp(h * 0.2, 96, Math.max(96, route.y - 200));
        drawDefenseSea(ctx, this.time, w, h, waterY);
      } else if (s.mode === 'boss') {
        this.drawBossBackdrop(t);
      }

      if (s.guide && s.mode !== 'range') this.drawGuides(t);

      if (s.mode === 'range') {
        this.drawRangeTargets(t);
        if (s.reticle) this.drawReticle(t);
      } else if (s.mode === 'defense') {
        this.drawDefenseScene(t);
      } else if (s.mode === 'boss') {
        this.drawBossScene(t);
        if (s.reticle) this.drawReticle(t);
      } else if (s.mode === 'build') {
        for (const o of this.objects) this.drawObject(o, t);
        this.drawGhost(t);
      } else if (s.reticle) {
        this.drawReticle(t);
      }

      if (s.mode === 'build' && s.fighterEnabled && this.fighter) {
        this.drawFighter(this.fighter, s);
        if (s.showLock) this.drawLock(this.fighter, t);
      }

      this.drawParticles(t);
      if (s.mode === 'range') {
        this.drawTurret(t);
        this.drawRangeProjectiles(t);
      } else if (s.mode === 'defense') {
        this.drawDefenseProjectiles(t);
      } else if (s.mode !== 'boss') {
        for (const r of this.rockets) this.drawRocket(r, s, t);
      }
      this.drawBooms(t);
    } finally {
      // Всегда возвращаем canvas-state, даже если какой-то draw* бросил исключение.
      ctx.restore();
    }
  }

  private loop = (time: number) => {
    if (this.dead) return;

    // Следующий кадр планируем ДО update/render: исключение ниже больше
    // не может навсегда остановить игровой цикл.
    this.raf = requestAnimationFrame(this.loop);

    const dt = clamp((time - this.last) / 1000, 0, 0.05);
    this.last = time;

    try {
      if (dt > 0 && !this.paused) {
        this.fps = this.fps * 0.92 + (1 / dt) * 0.08;
        this.update(dt);
      }
    } catch (err) {
      console.error('Rocket update error:', err);
    }

    try {
      this.render();
    } catch (err) {
      console.error('Rocket render error:', err);
    }
  };
}
