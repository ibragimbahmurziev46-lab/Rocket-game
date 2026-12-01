/* Чистая логика систем обороны: модули корпуса, наведение CIWS, магазин кассеты. */

import type { DefenseEnemy, DefenseEnemyShot, DefenseMissile } from '../rocket/config';
import { clamp, dist, normAngle } from './math';
import {
  CASSETTE_SIZE, CIWS_CARRIER_PENALTY, CIWS_HEAT_CRITICAL, CIWS_MISSILE_PENALTY,
  CIWS_MOUNTS, CIWS_RANGE, CIWS_WARSHIP_BONUS, ESCORT_HULL_BEAM, ESCORT_HP, ESCORT_LAYOUT,
  LAUNCHER_TARGET_BIAS, MODULE_HP, MODULE_LAYOUT,
  MODULE_OFFLINE_TIME, ROUTE_DIAGONAL_MAX, ROUTE_DIAGONAL_MIN, ROUTE_DIAGONAL_RISE,
  ROUTE_END_FRACTION, ROUTE_START_FRACTION, WARSHIP_LANE_FAR, WARSHIP_LANE_NEAR,
} from './defenseTuning';
import type {
  CiwsState, CruiserModule, CruiserModuleId, DefenseEscort, DefenseRoute, ModuleReadout,
} from './defenseTypes';

export const createCiws = (): CiwsState[] =>
  CIWS_MOUNTS.map((m, i) => ({
    id: i,
    ox: m.ox,
    oy: m.oy,
    angle: -Math.PI / 2,
    heat: 0,
    overheated: false,
    cd: 0,
    recoil: 0,
    flash: 0,
    targetId: null,
    acquire: 0,
  }));

export const createModules = (): CruiserModule[] =>
  MODULE_LAYOUT.map((m) => ({
    id: m.id,
    label: m.label,
    ox: m.ox,
    oy: m.oy,
    radius: m.radius,
    hp: MODULE_HP,
    maxHp: MODULE_HP,
    offline: 0,
  }));

/* Эскадра охранения: три малых крейсера, на каждом одна зенитка. */
export const createEscorts = (): DefenseEscort[] =>
  ESCORT_LAYOUT.map((spec, i) => ({
    id: i,
    label: spec.label,
    ox: spec.ox,
    oy: spec.oy,
    x: 0,
    y: 0,
    hp: ESCORT_HP,
    maxHp: ESCORT_HP,
    flash: 0,
    sink: 0,
    alive: true,
    seed: 1.7 + i * 2.3,
    ciws: [{
      id: i,
      /* Ствол по центру корпуса эскорта, чуть выше палубы. */
      ox: 0,
      oy: -ESCORT_HULL_BEAM * 0.4,
      angle: -Math.PI / 2,
      heat: 0,
      overheated: false,
      cd: 0,
      recoil: 0,
      flash: 0,
      targetId: null,
      acquire: 0,
    }],
  }));

/* Маршрут конвоя в мировых координатах: старт слева, финиш справа-вверху. */
export function defenseRouteFor(width: number, height: number): DefenseRoute {
  const mobile = width <= 760;
  const startX = mobile
    ? clamp(width * 0.18, 70, Math.max(70, width - 70))
    : clamp(width * ROUTE_START_FRACTION, 110, Math.max(110, width - 110));
  // Мир обороны шире панели HUD: финиш у самой кромки, HUD можно скрыть по H.
  const endLimit = mobile ? width - 70 : Math.max(startX + 80, width - 150);
  const endX = clamp(
    width * ROUTE_END_FRACTION,
    startX + 80,
    Math.max(startX + 80, mobile ? endLimit : Math.min(endLimit, width * ROUTE_END_FRACTION)),
  );
  const startY = mobile ? height * 0.4 : height - 96;
  // Диагональ: чем выше экран, тем заметнее подъём конвоя к горизонту.
  const rise = clamp(
    height * ROUTE_DIAGONAL_RISE,
    ROUTE_DIAGONAL_MIN,
    Math.min(ROUTE_DIAGONAL_MAX, Math.max(ROUTE_DIAGONAL_MIN, startY - (mobile ? 104 : 148))),
  );
  const endY = startY - rise;
  const length = Math.max(1, Math.hypot(endX - startX, endY - startY));
  const angle = Math.atan2(endY - startY, endX - startX);
  const checkpoints = [0.25, 0.5, 0.75].map((k) => startX + (endX - startX) * k);
  return { startX, endX, y: startY, startY, endY, angle, length, checkpoints };
}

/* Точка на диагональном маршруте: k = 0 — старт, k = 1 — финиш. */
export const routePointAt = (route: DefenseRoute, k: number) => {
  const t = clamp(k, 0, 1);
  return {
    x: route.startX + (route.endX - route.startX) * t,
    y: route.startY + (route.endY - route.startY) * t,
  };
};

/*
 * Линия боевого курса вражеских кораблей: параллельна диагонали конвоя.
 * Полоса 0 — дальняя (у горизонта), 1 — ближняя к конвою.
 */
export function warshipLanePoint(route: DefenseRoute, lane: number, x: number) {
  const angle = route.angle;
  const offset = lane === 0 ? WARSHIP_LANE_FAR : WARSHIP_LANE_NEAR;
  const mid = routePointAt(route, 0.5);
  // Нормаль вверх-влево от курса конвоя: враги держатся над маршрутом.
  const baseX = mid.x + Math.sin(angle) * offset;
  const baseY = mid.y - Math.cos(angle) * offset;
  return { x, y: baseY + (x - baseX) * Math.tan(angle), angle };
}

export const turnToward = (angle: number, desired: number, maxTurn: number) =>
  normAngle(angle + clamp(normAngle(desired - angle), -maxTurn, maxTurn));

export const moduleById = (modules: CruiserModule[], id: CruiserModuleId | string | null | undefined) =>
  id ? modules.find((m) => m.id === id) ?? null : null;

export const moduleWorld = (
  m: CruiserModule, cx: number, cy: number, sc: number, angle = 0,
) => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: cx + (m.ox * cos - m.oy * sin) * sc,
    y: cy + (m.ox * sin + m.oy * cos) * sc,
    r: m.radius * sc,
  };
};

/* Модуль, в который попала точка. Радиус слегка расширяем, чтобы попадания не терялись. */
export function moduleAtPoint(
  modules: CruiserModule[], x: number, y: number, cx: number, cy: number, sc: number,
  pad = 6, angle = 0,
): CruiserModule | null {
  let best: CruiserModule | null = null;
  let bestD = Infinity;
  for (const m of modules) {
    const p = moduleWorld(m, cx, cy, sc, angle);
    const d = dist(x, y, p.x, p.y);
    if (d <= p.r + pad && d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/* Попадание по корпусу: сначала выбираем модуль, затем снимаем его прочность. */
export function damageModuleAt(
  modules: CruiserModule[], x: number, y: number,
  cx: number, cy: number, sc: number, amount: number, angle = 0,
): CruiserModule | null {
  const m = moduleAtPoint(modules, x, y, cx, cy, sc, 6, angle);
  if (!m) return null;
  if (m.offline <= 0) {
    m.hp = Math.max(0, m.hp - Math.max(1, amount));
    if (m.hp <= 0) {
      m.hp = 0;
      m.offline = MODULE_OFFLINE_TIME;
    }
  }
  return m;
}

/* Ремонт: выведенный модуль восстанавливается по таймеру, затем чинится до полного. */
export function syncModules(modules: CruiserModule[], dt: number) {
  for (const m of modules) {
    if (m.offline > 0) {
      m.offline = Math.max(0, m.offline - dt);
      if (m.offline === 0) m.hp = m.maxHp * 0.5;
      continue;
    }
    if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + (m.maxHp / 6) * dt);
  }
}

export const moduleReadout = (modules: CruiserModule[]): ModuleReadout[] =>
  modules.map((m) => ({
    id: m.id,
    label: m.label,
    hp: clamp(m.hp / Math.max(1, m.maxHp), 0, 1),
    offline: m.offline > 0,
  }));

export const isModuleOnline = (m: CruiserModule | null | undefined) => !m || m.offline <= 0;

export const ciwsReady = (c: CiwsState) => !c.overheated && c.heat < CIWS_HEAT_CRITICAL;

/* Куда целиться кассетой: курсор игрока, иначе центр массы врагов. */
export function cassetteAimPoint(
  cursor: { x: number; y: number; inside: boolean },
  enemies: DefenseEnemy[], width: number, height: number,
) {
  if (cursor.inside && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
    return { x: clamp(cursor.x, 30, width - 30), y: clamp(cursor.y, 30, height - 30) };
  }
  if (enemies.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const e of enemies) { sx += e.x; sy += e.y; }
    return { x: sx / enemies.length, y: sy / enemies.length };
  }
  return { x: width * 0.5, y: height * 0.22 };
}

export interface CiwsTarget {
  id: number;
  x: number; y: number;
  vx: number; vy: number;
  /* Приоритет выбора: чем выше, тем охотнее установка стреляет. */
  priority: number;
}

/* Каждая установка ищет цель сама: одна охотится за ракетами, вторая — за носильщиками. */
export function pickCiwsTarget(
  mount: { x: number; y: number },
  enemies: DefenseEnemy[],
  shots: DefenseEnemyShot[],
  preferMissiles: boolean,
): CiwsTarget | null {
  let best: CiwsTarget | null = null;
  let bestScore = Infinity;

  for (const e of enemies) {
    const d = dist(mount.x, mount.y, e.x, e.y);
    if (d > CIWS_RANGE + e.r) continue;
    const priority = e.kind === 'launcher'
      ? 26
      : e.kind === 'warship' ? CIWS_WARSHIP_BONUS : 0;
    const score = d - priority + (preferMissiles ? CIWS_CARRIER_PENALTY : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { id: e.id, x: e.x, y: e.y, vx: e.vx, vy: e.vy, priority };
    }
  }

  for (const shot of shots) {
    const d = dist(mount.x, mount.y, shot.x, shot.y);
    if (d > CIWS_RANGE) continue;
    const priority = shot.kind === 'missile' ? 150 : 45;
    const score = d - priority + (preferMissiles ? 0 : CIWS_MISSILE_PENALTY);
    if (score < bestScore) {
      bestScore = score;
      best = { id: shot.id, x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, priority };
    }
  }

  return best;
}

/* Корабельный CIWS врага выбирает ближайшую ракету игрока в своей зоне. */
export function pickWarshipCiwsTarget(
  mount: { x: number; y: number }, missiles: DefenseMissile[], range: number,
): DefenseMissile | null {
  let best: DefenseMissile | null = null;
  let bestD = range;
  for (const m of missiles) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    const d = dist(mount.x, mount.y, m.x, m.y);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/* Вражеская ракета целится в конкретный модуль: чаще всего в пусковые. */
export function pickEnemyTargetModule(modules: CruiserModule[]): CruiserModule | null {
  const alive = modules.filter((m) => m.offline <= 0);
  if (alive.length === 0) return null;
  const launchers = alive.filter((m) => m.id === 'launcher1' || m.id === 'launcher2');
  if (launchers.length > 0 && Math.random() < LAUNCHER_TARGET_BIAS) {
    return launchers[Math.floor(Math.random() * launchers.length)];
  }
  return alive[Math.floor(Math.random() * alive.length)];
}

/* Магазин кассет: каждый залп серии тратит одну кассету. */
export function spendCassetteRounds(ammo: number, salvos: number) {
  const spent = clamp(Math.round(salvos), 0, Math.max(0, ammo));
  const next = Math.max(0, ammo - spent);
  return { ammo: next, spent, empty: next <= 0 };
}

export const refillCassette = () => CASSETTE_SIZE;
