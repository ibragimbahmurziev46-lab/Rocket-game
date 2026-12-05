/* Системы режима «Рейд на дредноут»: модули, фазы, наведение и патруль корпуса.
   Чистые функции без canvas — используются движком и проверяются в scripts/verify-boss.mjs. */

import { clamp, turnToward } from '../modules_engine/math';
import {
  BOSS_BASE_HP, BOSS_CORE_HP, BOSS_LEVEL_FIRE_MULT,
  BOSS_LEVEL_HP_MULT, BOSS_RELOAD_MAX, BOSS_RELOAD_MIN,
  BOSS_SHIELD_HP, BOSS_TURRET_HP,
} from './bossTuning';
import type {
  BossAnchor, BossModule, BossModuleId, BossModuleKind,
  BossModuleReadout, BossPhase, BossState,
} from './bossTypes';

/* Раскладка модулей на корпусе: два генератора по бортам, две башни и реактор в центре. */
interface BossModuleLayout {
  id: BossModuleId;
  kind: BossModuleKind;
  label: string;
  ox: number;
  oy: number;
  radius: number;
  hp: number;
}

export const BOSS_MODULE_LAYOUT: readonly BossModuleLayout[] = [
  { id: 'shield-l', kind: 'shield', label: 'ГЕНЕРАТОР Л', ox: -188, oy: -16, radius: 30, hp: BOSS_SHIELD_HP },
  { id: 'shield-r', kind: 'shield', label: 'ГЕНЕРАТОР П', ox: 188, oy: -16, radius: 30, hp: BOSS_SHIELD_HP },
  { id: 'turret-l', kind: 'turret', label: 'БАШНЯ Л', ox: -92, oy: 34, radius: 25, hp: BOSS_TURRET_HP },
  { id: 'turret-r', kind: 'turret', label: 'БАШНЯ П', ox: 92, oy: 34, radius: 25, hp: BOSS_TURRET_HP },
  { id: 'core', kind: 'core', label: 'РЕАКТОР', ox: 0, oy: 4, radius: 36, hp: BOSS_CORE_HP },
];

/* Уровень рейда усиливает модули, но с потолком — иначе бой станет непроходимым. */
export const bossLevelHpMult = (level: number) =>
  Math.pow(BOSS_LEVEL_HP_MULT, clamp(Math.floor(level) - 1, 0, 8));

/* Множитель темпа огня: каждый следующий уровень стреляет чаще. */
export const bossLevelFireMult = (level: number) =>
  Math.pow(BOSS_LEVEL_FIRE_MULT, clamp(Math.floor(level) - 1, 0, 8));

/* Собираем модули дредноута для указанного уровня рейда. */
export function createBossModules(level = 1): BossModule[] {
  const mult = bossLevelHpMult(level);
  return BOSS_MODULE_LAYOUT.map((layout) => {
    const maxHp = Math.max(1, Math.round(layout.hp * mult));
    return {
      id: layout.id,
      kind: layout.kind,
      label: layout.label,
      ox: layout.ox,
      oy: layout.oy,
      radius: layout.radius,
      hp: maxHp,
      maxHp,
      flash: 0,
      aim: -Math.PI / 2,
      offline: false,
    };
  });
}

export function bossModuleById(modules: BossModule[], id: BossModuleId | null): BossModule | null {
  if (!id) return null;
  return modules.find((m) => m.id === id) ?? null;
}

/* Мировые координаты крепления модуля: корпус наклоняется, поэтому поворачиваем смещение. */
export function bossModuleWorld(anchor: BossAnchor, module: BossModule) {
  const sc = Number.isFinite(anchor.sc) && anchor.sc > 0 ? anchor.sc : 1;
  const angle = Number.isFinite(anchor.angle) ? anchor.angle : 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ox = module.ox * sc;
  const oy = module.oy * sc;
  return {
    x: anchor.x + ox * cos - oy * sin,
    y: anchor.y + ox * sin + oy * cos,
    radius: Math.max(6, module.radius * sc),
  };
}

/* Модуль под точкой (для прицела): сначала живые, потом добитые. */
export function bossModuleAtPoint(
  anchor: BossAnchor,
  modules: BossModule[],
  x: number,
  y: number,
  pad = 6,
): BossModule | null {
  let best: BossModule | null = null;
  let bestD = Infinity;
  for (const m of modules) {
    const world = bossModuleWorld(anchor, m);
    const d = Math.hypot(x - world.x, y - world.y) - (world.radius + pad);
    if (d > 0) continue;
    const bias = m.offline ? 4 : 0;
    if (d + bias < bestD) {
      bestD = d + bias;
      best = m;
    }
  }
  return best;
}

/* Фаза выводится из состояния модулей: пока живы генераторы — держится купол. */
export function bossPhaseFor(modules: BossModule[]): Exclude<BossPhase, 'dying' | 'dead'> {
  if (modules.some((m) => m.kind === 'shield' && !m.offline)) return 'shield';
  if (modules.some((m) => m.kind === 'turret' && !m.offline)) return 'turret';
  return 'core';
}

/* Остаточная прочность купола 0..1 — по ней гаснет голограмма щита. */
export function bossShieldStrength(modules: BossModule[]): number {
  const shields = modules.filter((m) => m.kind === 'shield');
  if (shields.length === 0) return 0;
  let hp = 0;
  let maxHp = 0;
  for (const m of shields) {
    hp += Math.max(0, m.hp);
    maxHp += Math.max(1, m.maxHp);
  }
  return clamp(hp / maxHp, 0, 1);
}

/* Ближайший живой генератор: он принимает урон, прошедший через купол. */
export function bossAbsorb(
  anchor: BossAnchor,
  modules: BossModule[],
  x: number,
  y: number,
): BossModule | null {
  let best: BossModule | null = null;
  let bestD = Infinity;
  for (const m of modules) {
    if (m.kind !== 'shield' || m.offline) continue;
    const world = bossModuleWorld(anchor, m);
    const d = Math.hypot(x - world.x, y - world.y);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/* Урон модулю: возвращаем 'destroyed' только в момент сноса. */
export function damageBossModule(module: BossModule, amount: number): 'damaged' | 'destroyed' | 'ignored' {
  if (module.offline) return 'ignored';
  const dmg = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (dmg <= 0) return 'ignored';
  module.hp = Math.max(0, module.hp - dmg);
  module.flash = 1;
  if (module.hp > 0) return 'damaged';
  module.offline = true;
  return 'destroyed';
}

/* Компактный срез для HUD: React получает новые массивы, а не мутабельные модули. */
export function bossModuleReadout(modules: BossModule[]): BossModuleReadout[] {
  return modules.map((m) => ({
    id: m.id,
    label: m.label,
    hp: m.maxHp > 0 ? clamp(m.hp / m.maxHp, 0, 1) : 0,
    offline: m.offline,
  }));
}

/* Суммарная прочность корпуса для верхней полосы HUD. */
export function bossHullHp(modules: BossModule[]) {
  let hp = 0;
  let maxHp = 0;
  for (const m of modules) {
    hp += Math.max(0, m.hp);
    maxHp += Math.max(1, m.maxHp);
  }
  return { hp, maxHp };
}

/* Точка патруля: дредноут медленно ходит по синусоиде в верхней трети экрана. */
export function bossPatrolPoint(width: number, height: number, time: number, level = 1) {
  const w = Number.isFinite(width) ? Math.max(320, width) : 1280;
  const h = Number.isFinite(height) ? Math.max(320, height) : 720;
  const t = Number.isFinite(time) ? time : 0;
  const lvl = clamp(Math.floor(level) || 1, 1, 12);
  const speed = 0.3 + 0.035 * lvl;
  /* Амплитуду держим так, чтобы корпус не уезжал за границы окна. */
  const amp = clamp(w * 0.26, 0, Math.max(0, w / 2 - 250));
  const x = w / 2 + Math.sin(t * speed) * amp;
  const y = clamp(h * 0.22 + Math.sin(t * 0.55 + 1.1) * 32, 96, Math.max(96, h * 0.42));
  const angle = Math.cos(t * speed) * 0.045;
  return { x, y, angle };
}

/* Приоритет цели для новой ракеты: щит → башни → реактор. */
export function bossPriorityModule(modules: BossModule[], phase: BossPhase): BossModule | null {
  const alive = modules.filter((m) => !m.offline);
  if (alive.length === 0) return null;
  if (phase === 'shield') {
    const shield = alive.find((m) => m.kind === 'shield');
    if (shield) return shield;
  }
  if (phase === 'shield' || phase === 'turret') {
    const turret = alive.find((m) => m.kind === 'turret');
    if (turret) return turret;
  }
  return alive.find((m) => m.kind === 'core') ?? alive[0];
}

/* Подписи фаз для HUD и баннеров. */
export const BOSS_PHASE_LABEL: Record<BossPhase, string> = {
  shield: 'ЩИТ',
  turret: 'БАШНИ',
  core: 'РЕАКТОР',
  dying: 'ДЕТОНАЦИЯ',
  dead: 'УНИЧТОЖЕН',
};

/* Баннеры событий: тексты в одном месте, чтобы не расползались по движку. */
export function bossBannerFor(
  phase: BossPhase | 'victory' | 'defeat',
  level: number,
): { title: string; sub: string } {
  const lvl = clamp(Math.floor(level) || 1, 1, 99);
  switch (phase) {
    case 'shield':
      return {
        title: `ДРЕДНОУТ · УРОВЕНЬ ${lvl}`,
        sub: 'Купол держит удар: выбейте генераторы по бортам',
      };
    case 'turret':
      return {
        title: 'ЩИТ ПАЛ · ЗЕНИТКИ',
        sub: 'Башни сбивают ракеты — подавите обе',
      };
    case 'core':
      return {
        title: 'РЕАКТОР ОТКРЫТ',
        sub: 'Бейте в центр корпуса, пока «ланцеты» летят в платформу',
      };
    case 'dying':
      return { title: 'КАСКАДНАЯ ДЕТОНАЦИЯ', sub: 'Реактор пошёл вразнос' };
    case 'victory':
      return { title: 'ДРЕДНОУТ УНИЧТОЖЕН', sub: `Уровень ${lvl} зачищен — следующий корпус крепче` };
    case 'defeat':
      return { title: 'ПЛАТФОРМА УНИЧТОЖЕНА', sub: 'Рейд провален: соберите новый расчёт' };
    default:
      return { title: 'РЕЙД ЗАВЕРШЁН', sub: `Уровень ${lvl}` };
  }
}

/* Начальное состояние рейда: позицию выставит positionBoss() на первом кадре. */
export function createBossState(level = 1, baseHpMax = BOSS_BASE_HP, reloadMax = 0.6): BossState {
  const lvl = clamp(Math.floor(level) || 1, 1, 99);
  const base = clamp(Math.round(baseHpMax), 20, 1000);
  const start = bossBannerFor('shield', lvl);
  return {
    x: 0, y: 0,
    sc: 1,
    angle: 0,
    flash: 0,
    level: lvl,
    phase: 'shield',
    phaseT: 0,
    over: false,
    victory: false,
    banner: start.title,
    bannerSub: start.sub,
    bannerT: 0,
    modules: createBossModules(lvl),
    missiles: [],
    shots: [],
    aim: -Math.PI / 2,
    reload: 0,
    reloadMax: clamp(reloadMax, BOSS_RELOAD_MIN, BOSS_RELOAD_MAX),
    salvoQueue: 0,
    salvoTimer: 0,
    baseHp: base,
    baseHpMax: base,
    baseFlash: 0,
    baseRecoil: 0,
    coreOpen: 0,
    shieldHit: 0,
    shieldHitX: 0,
    shieldHitY: 0,
    turretCd: 1.4,
    lanceCd: 3,
    cascade: 0,
    score: 0,
    kills: 0,
    shotsFired: 0,
  };
}

/* Наведение ствола башни на точку с ограничением скорости поворота, °/с. */
export function aimBossTurret(
  aim: number,
  fromX: number, fromY: number,
  toX: number, toY: number,
  turnDeg: number,
  dt: number,
) {
  const want = Math.atan2(toY - fromY, toX - fromX);
  return turnToward(aim, want, (turnDeg * Math.PI / 180) * Math.max(0, dt));
}

/* Опережение цели для зенитного выстрела: целимся туда, где будет ракета. */
export function leadPoint(
  fromX: number, fromY: number,
  targetX: number, targetY: number,
  targetVx: number, targetVy: number,
  speed: number,
) {
  const sp = Math.max(1, speed);
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  const dist = Math.hypot(dx, dy);
  const t = clamp(dist / sp, 0, 1.6);
  return { x: targetX + targetVx * t, y: targetY + targetVy * t };
}
