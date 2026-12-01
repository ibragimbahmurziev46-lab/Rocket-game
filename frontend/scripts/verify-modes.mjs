/* Дымовой прогон всех режимов после разбиения движка: режимы не должны падать. */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
});

const { RocketEngine } = await server.ssrLoadModule('/src/rocket/engine.ts');
const { DEFAULTS } = await server.ssrLoadModule('/src/rocket/config.ts');
const systems = await server.ssrLoadModule('/src/modules_engine/defenseSystems.ts');
const tuning = await server.ssrLoadModule('/src/modules_engine/defenseTuning.ts');

let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`PASS  ${name}${extra ? ` (${extra})` : ''}`);
  else { failed++; console.log(`FAIL  ${name}${extra ? ` (${extra})` : ''}`); }
};

function makeEngine(mode, overrides = {}) {
  const e = Object.create(RocketEngine.prototype);
  e.settings = { ...DEFAULTS, mode, ...overrides };
  e.width = 1280;
  e.height = 720;
  e.dpr = 1;
  e.objects = [];
  e.rockets = [];
  e.particles = [];
  e.booms = [];
  e.popups = [];
  e.rangeTargets = [];
  e.rangeMissiles = [];
  e.rangeSalvoQueue = [];
  e.rangeScore = 0;
  e.rangeHits = 0;
  e.rangeShots = 0;
  e.rangeSpawnTimer = 0;
  e.shells = [];
  e.dust = [];
  e.salvoQueue = [];
  e.fighter = null;
  e.fighterTrailAcc = 0;
  e.hudTimer = 0;
  e.fps = 60;
  e.collisions = 0;
  e.hitsChase = 0;
  e.hitsBuild = 0;
  e.time = 0;
  e.nextId = 1;
  e.nextHardpointId = 1;
  e.trailDensity = 1;
  e.shake = 0;
  e.missileTube = 0;
  e.lastDryFireToast = -Infinity;
  e.spawnTimer = 9999;
  e.paused = false;
  e.firing = false;
  e.cursor = { x: 640, y: 240, inside: true, known: true };
  e.turret = {
    x: 640, y: 650, angle: -Math.PI / 2,
    reload: 0, reloadMax: 1, recoil: 0, flash: 0, flakCd: 0,
  };
  e.audio = new Proxy({}, { get: () => () => {} });
  e.toasts = [];
  e.onToast = (t) => e.toasts.push(t?.text ?? '');
  e.hud = [];
  e.onHud = (h) => e.hud.push(h);
  // Какие типы врагов реально появлялись за прогон: волны идут случайно.
  e.seenKinds = new Set();
  e.seedScene();
  // Обороны живёт в движке всегда: HUD и наведение модулей читают её
  // даже в режимах без крейсера.
  e.resetDefense(true);
  e.applyMode(mode);
  return e;
}

/* Прогон режима: 900 кадров, ловим исключения и NaN в состоянии. */
function runMode(mode, overrides = {}) {
  const e = makeEngine(mode, overrides);
  let error = '';
  try {
    for (let i = 0; i < 900; i++) {
      e.cursor.x = 640 + Math.sin(i / 40) * 260;
      e.cursor.y = 240 + Math.cos(i / 55) * 120;
      e.update(1 / 60);
      for (const en of e.defense.enemies) e.seenKinds.add(en.kind);
    }
  } catch (err) {
    error = err?.message ?? String(err);
  }
  const finite = (arr, keys) => arr.every((it) => keys.every((k) => Number.isFinite(it[k])));
  return { e, error, finite };
}

const { e: chase, error: chaseErr, finite } = runMode('chase');
check('Режим «Погоня»: симуляция без исключений', !chaseErr, chaseErr);
check('Режим «Погоня»: время идёт, цели на месте',
  chase.time > 14 && chase.objects.length === 4);
check('Режим «Погоня»: ракеты и снаряды без NaN',
  finite(chase.rockets, ['x', 'y', 'vx', 'vy']) && finite(chase.shells, ['x', 'y']));

const { e: build, error: buildErr, finite: buildFinite } =
  runMode('build', { auto: false });
check('Режим «Постройка»: симуляция без исключений', !buildErr, buildErr);
check('Режим «Постройка»: цели и стены живы',
  build.objects.length >= 4 && buildFinite(build.objects, ['x', 'y', 'hp'])
  && build.objects.some((o) => o.kind === 'target'),
  `${build.objects.length}: ${build.objects.map((o) => `${o.kind}/${o.hp}`).join(',')}`);

const { e: fighter, error: fighterErr, finite: fighterFinite } =
  runMode('build', { fighterEnabled: true });
check('Режим «Истребитель»: симуляция без исключений', !fighterErr, fighterErr);
check('Режим «Истребитель»: борт создан и цел',
  !!fighter.fighter && fighterFinite([fighter.fighter], ['x', 'y', 'angle', 'speed'])
  && fighter.fighter.hardpoints.length === 6);

const { e: range, error: rangeErr, finite: rangeFinite } = runMode('range');
check('Режим «Тир»: симуляция без исключений', !rangeErr, rangeErr);
check('Режим «Тир»: мишени и снаряды в норме',
  range.rangeTargets.length > 0 && rangeFinite(range.rangeTargets, ['cx', 'cy'])
  && rangeFinite(range.rangeMissiles, ['x', 'y']));

const { e: defense, error: defenseErr, finite: defenseFinite } = runMode('defense');
check('Режим «Оборона»: симуляция без исключений', !defenseErr, defenseErr);
check('Режим «Оборона»: крейсер, волна и HUD в норме',
  defense.defense.hp > 0 && defense.defense.wave >= 1
  && defense.seenKinds.size > 0 && defense.hud.length > 0
  && defenseFinite(defense.defense.missiles, ['x', 'y']),
  `hp=${Math.round(defense.defense.hp)} волна=${defense.defense.wave} врагов=${defense.defense.enemies.length}`);
check('Режим «Оборона»: враги без NaN, корабли охранения выходят в волнах',
  defenseFinite(defense.defense.enemies, ['x', 'y', 'angle', 'speed'])
  && defense.seenKinds.has('warship'),
  [...defense.seenKinds].join(','));

/* Диагональный конвой и вражеские полосы: геометрия режима «Оборона» цела. */
{
  const route = systems.defenseRouteFor(1280, 720);
  const mid = systems.routePointAt(route, 0.5);
  check('Режим «Оборона»: маршрут конвоя — диагональ',
    route.endX > route.startX && route.endY < route.startY &&
    Math.abs(route.angle - Math.atan2(route.endY - route.startY, route.endX - route.startX)) < 1e-9,
    `${Math.round(route.startX)},${Math.round(route.startY)}→${Math.round(route.endX)},${Math.round(route.endY)}`);
  const laneFar = systems.warshipLanePoint(route, 0, mid.x);
  const laneNear = systems.warshipLanePoint(route, 1, mid.x);
  const laneStart = systems.warshipLanePoint(route, 0, route.startX);
  const laneEnd = systems.warshipLanePoint(route, 0, route.endX);
  const laneSlope = (laneEnd.y - laneStart.y) / (laneEnd.x - laneStart.x);
  check('Режим «Оборона»: полосы врагов выше конвоя и параллельны ему',
    laneFar.y < laneNear.y && laneNear.y < mid.y &&
    Math.abs(laneSlope - Math.tan(route.angle)) < 1e-6,
    `${Math.round(laneFar.y)}/${Math.round(laneNear.y)} ∠${(Math.atan(laneSlope) * 180 / Math.PI).toFixed(1)}°`);
  const warshipEngine = makeEngine('defense');
  warshipEngine.spawnDefenseEnemy('warship');
  const warship = warshipEngine.defense.enemies.at(-1);
  const laneExpect = systems.warshipLanePoint(route, warship.lane, warship.x).y;
  check('Режим «Оборона»: у корабля врага свой CIWS и параметры без NaN',
    warship.kind === 'warship' && Number.isFinite(warship.ciwsAngle ?? NaN) &&
    Number.isFinite(warship.ciwsCd ?? NaN) && warship.ciwsAngle === warship.angle,
    `∠=${(warship.ciwsAngle ?? 0).toFixed(2)}`);
  check('Режим «Оборона»: корабль выходит на своей диагональной полосе',
    Math.abs(warship.y - Math.max(144 + 34, Math.min(laneExpect, route.y - 72))) < 0.01,
    `y=${warship.y.toFixed(1)}`);
  check('Режим «Оборона»: серия тяжёлых не превышает лимит',
    Number.isFinite(defense.defense.heavyQueue) &&
    defense.defense.heavyQueue >= 0 && defense.defense.heavyQueue <= tuning.HEAVY_SALVO_MAX,
    `${defense.defense.heavyQueue}`);
}

/* Переключение режимов на одном движке не должно оставлять «призраков». */
{
  const e = makeEngine('defense');
  let error = '';
  try {
    for (const mode of ['chase', 'range', 'build', 'defense']) {
      e.settings = { ...e.settings, mode, fighterEnabled: mode === 'build' };
      e.applyMode(mode);
      for (let i = 0; i < 120; i++) e.update(1 / 60);
    }
  } catch (err) {
    error = err?.message ?? String(err);
  }
  check('Переключение режимов без исключений', !error, error);
  check('Возврат в «Оборону» восстанавливает крейсер',
    e.defense.hp > 0 && e.defense.cassetteAmmo === e.defense.cassetteMax);
}

await server.close();

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО ПРОВЕРОК: ${failed}`);
process.exitCode = failed === 0 ? 0 : 1;
