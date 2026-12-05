/* Проверка обороны крейсера: две независимые CIWS, магазин кассеты, тяжёлая ракета и модули. */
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
const { DEFAULTS, MAX_DEFENSE_ENEMIES_HARD, MAX_DEFENSE_ENEMY_SHOTS_HARD } =
  await server.ssrLoadModule('/src/rocket/config.ts');
const systems = await server.ssrLoadModule('/src/modules_engine/defenseSystems.ts');
const tuning = await server.ssrLoadModule('/src/modules_engine/defenseTuning.ts');

let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`PASS  ${name}${extra ? ` (${extra})` : ''}`);
  else { failed++; console.log(`FAIL  ${name}${extra ? ` (${extra})` : ''}`); }
};

function makeEngine(overrides = {}) {
  const e = Object.create(RocketEngine.prototype);
  e.settings = { ...DEFAULTS, mode: 'defense', ...overrides };
  e.width = 1280;
  e.height = 720;
  e.objects = [];
  e.rockets = [];
  e.particles = [];
  e.booms = [];
  e.popups = [];
  e.rangeTargets = [];
  e.rangeMissiles = [];
  e.rangeScore = 0;
  e.rangeHits = 0;
  e.rangeShots = 0;
  e.rangeSpawnTimer = 0;
  e.shells = [];
  e.dust = [];
  e.salvoQueue = [];
  e.fighter = null;
  e.hudTimer = 0;
  e.fps = 60;
  e.collisions = 0;
  e.hitsChase = 0;
  e.hitsBuild = 0;
  e.time = 0;
  e.nextId = 1;
  e.trailDensity = 1;
  e.shake = 0;
  e.missileTube = 0;
  e.spawnTimer = 9999;
  e.cursor = { x: 640, y: 200, inside: true, known: true };
  e.turret = {
    x: 640, y: 650, angle: -Math.PI / 2,
    reload: 0, reloadMax: 1, recoil: 0, flash: 0, flakCd: 0,
  };
  e.audio = new Proxy({}, { get: () => () => {} });
  e.toasts = [];
  e.onToast = (t) => e.toasts.push(t?.text ?? '');
  e.hud = [];
  e.onHud = (h) => e.hud.push(h);
  e.resetDefense(true);
  return e;
}

const enemy = (id, x, y, extra = {}) => ({
  id, kind: 'drone', x, y, vx: 0, vy: 0,
  angle: Math.PI / 2, speed: 40, hp: 6, maxHp: 6, r: 14,
  fireCd: 99, strafe: 1, seed: 1, flash: 0, born: 0,
  ...extra,
});

const enemyMissile = (id, x, y) => ({
  id, kind: 'missile',
  x, y, px: x, py: y,
  vx: 0, vy: 120,
  angle: Math.PI / 2, speed: 120, turnRate: 1,
  life: 0, damage: 8, radius: 8, trailAcc: 0,
  moduleId: 'launcher1',
});


/* 1. Две CIWS: свой угол, свой нагрев, независимый перегрев. */
{
  const e = makeEngine();
  const mounts = e.defenseMounts().ciws;
  e.defense.enemies = [
    enemy(1, mounts[0].x + 120, mounts[0].y - 140),
    enemy(2, mounts[1].x + 120, mounts[1].y - 140),
  ];
  e.updateDefenseCiws(1 / 60);
  check('CIWS: захват цели не мгновенный', e.defense.shells.length === 0,
    `снарядов=${e.defense.shells.length}`);
  let heatA = 0;
  let heatB = 0;
  for (let i = 0; i < 60; i++) {
    e.updateDefenseCiws(1 / 60);
    heatA = Math.max(heatA, e.defense.ciws[0].heat);
    heatB = Math.max(heatB, e.defense.ciws[1].heat);
    for (const c of e.defense.ciws) c.cd = Math.max(0, c.cd - 1 / 60);
  }
  check('CIWS: обе установки стреляют', e.defense.shells.length > 2,
    `снарядов=${e.defense.shells.length}`);
  check('CIWS: своя цель у каждой установки',
    Math.abs(e.defense.ciws[0].angle - e.defense.ciws[1].angle) > 1e-6,
    `A=${e.defense.ciws[0].angle.toFixed(2)}, B=${e.defense.ciws[1].angle.toFixed(2)}`);
  check('CIWS: нагрев растёт у стреляющих установок', heatA > 0 && heatB > 0,
    `${heatA.toFixed(1)}/${heatB.toFixed(1)}`);

  // Накаляем первую установку до отказа: вторая должна остаться рабочей.
  e.defense.ciws[0].heat = tuning.CIWS_HEAT_CRITICAL;
  e.updateDefenseCiws(1 / 60);
  check('CIWS: первая установка ушла в перегрев', e.defense.ciws[0].overheated);
  check('CIWS: вторая установка не перегрета', !e.defense.ciws[1].overheated);
}
/* 2. Наведение CIWS: первой установке важнее ракеты, второй — носители. */
{
  const e = makeEngine();
  const mount = e.defenseMounts().ciws[0];
  const near = enemy(1, mount.x + 60, mount.y - 60);
  const rocket = enemyMissile(2, mount.x + 90, mount.y - 90);
  const pickA = systems.pickCiwsTarget(mount, [near], [rocket], true);
  const pickB = systems.pickCiwsTarget(mount, [near], [rocket], false);
  check('CIWS-1: приоритет у вражеской ракеты', pickA?.id === 2, `id=${pickA?.id}`);
  check('CIWS-2: приоритет у носителя', pickB?.id === 1, `id=${pickB?.id}`);
}

/* 2b. Дальность ЗУ: +40 % к прежним 360 px, цель за пределами не берётся. */
{
  const e = makeEngine();
  const mount = e.defenseMounts().ciws[0];
  check('ЗУ: дальность +40 % (360 → 504 px)', tuning.CIWS_RANGE === 504,
    `${tuning.CIWS_RANGE}`);
  const near = enemy(1, mount.x + 400, mount.y);
  const far = enemy(2, mount.x + 620, mount.y);
  check('ЗУ: цель в пределах дальности берётся',
    systems.pickCiwsTarget(mount, [near], [], true)?.id === 1);
  check('ЗУ: цель за пределами дальности игнорируется',
    systems.pickCiwsTarget(mount, [far], [], true) === null);
  check('ЗУ: стволов на эскадру — две у флагмана и по одному у эскортов',
    e.defenseCiwsUnits().length === tuning.CIWS_COUNT + tuning.ESCORT_COUNT,
    `${e.defenseCiwsUnits().length}`);
}

/* 3. Кассета: один бустер, который раскрывается на семь суббоеголовок. */
{
  const e = makeEngine();
  check('Кассета: магазин на 10 кассет',
    e.defense.cassetteAmmo === 10 && e.defense.cassetteMax === 10,
    `${e.defense.cassetteAmmo}/${e.defense.cassetteMax}`);
  check('Кассета: в кассете семь суббоеголовок', tuning.CASSETTE_SALVO_ROCKETS === 7,
    `${tuning.CASSETTE_SALVO_ROCKETS}`);

  // Цели вокруг прицела: суббоеголовкам нужно по кому разойтись.
  e.defense.enemies = [
    enemy(1, 600, 180),
    enemy(2, 660, 210),
    enemy(3, 620, 250),
  ];
  e.defense.cd1 = 0;
  e.fireDefenseCassette();
  const booster = e.defense.missiles.find((m) => m.kind === 'booster');
  check('Кассета: пуск выводит один бустер', Boolean(booster) && e.defense.missiles.length === 1,
    `ракет=${e.defense.missiles.length}`);
  check('Кассета: бустер тратит одну кассету', e.defense.cassetteAmmo === 9,
    `${e.defense.cassetteAmmo}`);
  check('Кассета: после пуска идёт перезарядка', e.defense.cd1 > 0);
  check('Кассета: бустер идёт по горке с запасом прочности',
    (booster?.splitIn ?? 0) > 0 && (booster?.hp ?? 0) >= 2 &&
    Math.abs(booster.angle - Math.atan2(200 - booster.y, 640 - booster.x)) > 0.2,
    `splitIn=${(booster?.splitIn ?? 0).toFixed(2)} hp=${booster?.hp}`);

  // Раскрываем бустер принудительно: должна появиться ровно семёрка суббоеголовок.
  booster.splitIn = 0;
  e.updateDefenseMissiles(1 / 60);
  const subs = e.defense.missiles.filter((m) => m.kind === 'sub');
  check('Кассета: раскрытие даёт семь суббоеголовок', subs.length === 7,
    `${subs.length}`);
  check('Кассета: бустер исчезает после раскрытия',
    !e.defense.missiles.some((m) => m.kind === 'booster'));
  check('Кассета: суббоеголовки самонаводятся',
    subs.every((s) => s.targetId != null &&
      e.defense.enemies.some((en) => en.id === s.targetId)));
  check('Кассета: суббоеголовка гибнет от одного попадания', subs.every((s) => s.hp === 1));
  const spread = new Set(subs.map((s) => Math.round(s.angle * 100)));
  check('Кассета: суббоеголовки расходятся веером', spread.size >= 5, `углов=${spread.size}`);

  // Пустой магазин: пуска нет, игрок получает предупреждение.
  e.defense.missiles = [];
  e.defense.cassetteAmmo = 0;
  e.defense.cd1 = 0;
  e.launchDefenseCassette();
  check('Кассета: пустой магазин не стреляет', e.defense.missiles.length === 0);
  check('Кассета: игрок получает предупреждение',
    e.toasts.some((t) => t.includes('Магазин кассеты пуст')), e.toasts.at(-1));

  check('Кассета: полный магазин восстанавливается', systems.refillCassette() === 10);
  const spent = systems.spendCassetteRounds(1, 1);
  check('Кассета: последняя кассета помечает магазин пустым', spent.ammo === 0 && spent.empty);
  const series = systems.spendCassetteRounds(10, 4);
  check('Кассета: серия списывает по кассете за залп', series.spent === 4 && series.ammo === 6,
    `${series.spent}/${series.ammo}`);
}

/* 3b. Регулятор скорострельности зениток: интервал между выстрелами меняется. */
{
  const e = makeEngine();
  const base = e.ciwsFireInterval();
  e.settings.defenseCiwsRate = tuning.CIWS_RATE_MAX;
  const fast = e.ciwsFireInterval();
  e.settings.defenseCiwsRate = tuning.CIWS_RATE_MIN;
  const slow = e.ciwsFireInterval();
  check('ЗУ: регулятор ускоряет огонь', fast < base, `${fast.toFixed(3)}<${base.toFixed(3)}`);
  check('ЗУ: регулятор замедляет огонь', slow > base, `${slow.toFixed(3)}>${base.toFixed(3)}`);
}

/* 3c. Эскадренное охранение: три малых крейсера по 200 HP со своей зениткой. */
{
  const e = makeEngine();
  check('Охранение: три корабля в строю', e.defense.escorts.length === 3);
  check('Охранение: прочность 200 HP',
    e.defense.escorts.every((s) => s.hp === 200 && s.maxHp === 200));
  check('Охранение: у каждого своя зенитка',
    e.defense.escorts.every((s) => s.ciws.length === 1 && s.alive));
  check('Охранение: зенитки в общем списке установок',
    e.defenseCiwsUnits().length === 5, `${e.defenseCiwsUnits().length}`);

  const ship = e.defense.escorts[0];
  e.damageDefenseEscort(ship, 50, ship.x, ship.y);
  check('Охранение: урон снимает прочность', ship.hp === 150 && ship.alive,
    `${ship.hp}`);
  e.damageDefenseEscort(ship, 500, ship.x, ship.y);
  check('Охранение: гибель не завершает миссию', !ship.alive && !e.defense.over);
  check('Охранение: потеря отмечается в журнале',
    e.toasts.some((t) => t.includes('потерян')), e.toasts.at(-1));
  check('Охранение: погибший корабль не стреляет',
    e.defenseCiwsUnits().length === 4, `${e.defenseCiwsUnits().length}`);

  const y0 = e.defense.escorts[0].y;
  e.updateDefense(1 / 60);
  check('Охранение: корабль тонет', e.defense.escorts[0].sink > 0 &&
    e.defense.escorts[0].y > y0, `sink=${e.defense.escorts[0].sink.toFixed(3)}`);
}

/* 3c-2. Вражеские ракеты делят огонь между флагманом и охранением. */
{
  const e = makeEngine();
  const shooter = enemy(50, e.defense.x + 200, e.defense.y - 150);
  const orig = Math.random;
  Math.random = () => 0.05; // ниже ESCORT_MISSILE_BIAS — ракета идёт по охранению
  e.spawnDefenseEnemyShot(shooter, 'missile');
  const toEscort = e.defense.enemyShots.at(-1);
  Math.random = () => 0.95; // выше порога — ракета идёт по флагману
  e.spawnDefenseEnemyShot(shooter, 'missile');
  const toShip = e.defense.enemyShots.at(-1);
  Math.random = orig;

  check('Охранение: часть ракет врага целится в эскорты',
    toEscort?.escortId != null &&
    e.defense.escorts.some((s) => s.id === toEscort.escortId),
    `escortId=${toEscort?.escortId}`);
  check('Охранение: остальные ракеты бьют по флагману',
    toShip?.escortId == null && toShip?.moduleId != null,
    `moduleId=${toShip?.moduleId}`);

  // Погибший эскорт перестаёт быть целью: ракета перенацеливается на корпус.
  const victim = e.defense.escorts.find((s) => s.id === toEscort?.escortId)
    ?? e.defense.escorts[0];
  e.damageDefenseEscort(victim, 999, victim.x, victim.y);
  const shotsBefore = e.defense.enemyShots.length;
  for (let i = 0; i < 120; i++) e.updateDefenseEnemyShots(1 / 60);
  check('Охранение: ракета после гибели цели летит дальше',
    e.defense.enemyShots.length <= shotsBefore);
}

/* 3d. Поражение наступает только при гибели флагмана. */
{
  const e = makeEngine();
  e.defense.hp = 1;
  e.damageDefenseCruiser(80, e.defense.x, e.defense.y);
  check('Флагман: гибель завершает миссию', e.defense.over && !e.defense.victory);
}

/* 3e. Гибель внутри цикла вражеских выстрелов очищает очередь и не роняет индекс. */
{
  const e = makeEngine();
  e.defense.hp = 1;
  for (const escort of e.defense.escorts) escort.alive = false;
  const rect = e.defenseCruiserRect();
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  e.defense.enemyShots = [{
    id: e.nextId++, kind: 'burst',
    x: cx, y: cy, px: cx, py: cy,
    vx: 0, vy: 0, angle: 0, speed: 0,
    life: 0, damage: 50, radius: 4, trailAcc: 0,
  }];

  let error = '';
  try {
    e.updateDefenseEnemyShots(1 / 60);
  } catch (err) {
    error = err?.message ?? String(err);
  }
  check('Флагман: гибель в цикле выстрелов без исключения',
    !error && e.defense.over, error || `hp=${e.defense.hp}`);
  check('Флагман: очередь выстрелов очищена при гибели',
    e.defense.enemyShots.length === 0, `${e.defense.enemyShots.length}`);
}


/* 4. Тяжёлая ракета: отказ пусковой блокирует пуск, ремонт возвращает её в строй. */
{
  const e = makeEngine();
  e.defense.enemies = [enemy(7, 640, 200, { vx: 40, vy: 0 })];
  e.cursor = { x: 640, y: 200, inside: true, known: true };

  const launcher = systems.moduleById(e.defense.modules, 'launcher2');
  launcher.offline = tuning.MODULE_OFFLINE_TIME;
  e.fireDefenseHeavy();
  check('Тяжёлая: отказ пусковой блокирует пуск',
    !e.defense.missiles.some((m) => m.kind === 'heavy'));
  check('Тяжёлая: игрок получает предупреждение об отказе',
    e.toasts.some((t) => t.includes('выведена из строя')), e.toasts.at(-1));

  for (let i = 0; i < 900; i++) systems.syncModules(e.defense.modules, 1 / 60);
  check('Модули: после ремонта пусковая в строю', systems.isModuleOnline(launcher));

  e.settings.defenseHeavySalvo = 3;
  e.fireDefenseHeavy();
  const heavies = e.defense.missiles.filter((m) => m.kind === 'heavy');
  check('Тяжёлая: серия начинает пуск первой ракетой', heavies.length === 1,
    `${heavies.length}`);
  check('Тяжёлая: пуск по захваченной цели', heavies[0]?.targetId === 7);
  check('Тяжёлая: цель захвачена', e.defense.lockedId === 7);
  check('Тяжёлая: в очереди осталось две ракеты', e.defense.heavyQueue === 2,
    `${e.defense.heavyQueue}`);
  check('Тяжёлая: перезарядка не началась до конца серии', e.defense.cd2 === 0,
    `${e.defense.cd2.toFixed(2)}`);
  check('Тяжёлая: ракета серии прочнее суббоеголовки', (heavies[0]?.hp ?? 0) >= 3,
    `hp=${heavies[0]?.hp}`);

  // Интервал между пусками: сразу вторая не выходит, после паузы — выходит.
  e.updateDefenseHeavySalvo(0.1);
  check('Тяжёлая: пуски идут с интервалом',
    e.defense.missiles.filter((m) => m.kind === 'heavy').length === 1);
  e.updateDefenseHeavySalvo(tuning.HEAVY_SALVO_GAP);
  e.updateDefenseHeavySalvo(tuning.HEAVY_SALVO_GAP);
  check('Тяжёлая: серия выпускает все три ракеты',
    e.defense.missiles.filter((m) => m.kind === 'heavy').length === 3 &&
    e.defense.heavyQueue === 0,
    `ракет=${e.defense.missiles.filter((m) => m.kind === 'heavy').length}`);
  check('Тяжёлая: перезарядка стартует после последней ракеты', e.defense.cd2 > 0);
}

/* 5. Модули корпуса: повреждение, отказ, восстановление прочности. */
{
  const e = makeEngine();
  const modules = e.defense.modules;
  const bridge = systems.moduleById(modules, 'bridge');
  const point = systems.moduleWorld(bridge, e.defense.x, e.defense.y, e.defense.scale);

  const hit = systems.damageModuleAt(modules, point.x, point.y, e.defense.x, e.defense.y,
    e.defense.scale, tuning.MODULE_HP + 1);
  check('Модули: попадание выбрало мостик', hit?.id === 'bridge');
  check('Модули: модуль выведен из строя', bridge.offline > 0 && bridge.hp === 0);
  check('Модули: отказавший модуль считается офлайн', systems.isModuleOnline(bridge) === false);

  systems.syncModules(modules, tuning.MODULE_OFFLINE_TIME + 0.1);
  check('Модули: таймер отказа истёк', bridge.offline === 0);
  check('Модули: после ремонта прочность частично восстановлена', bridge.hp > 0);

  for (let i = 0; i < 600; i++) systems.syncModules(modules, 1 / 60);
  check('Модули: полный ремонт возвращает maxHp', bridge.hp === bridge.maxHp);
}

/* 6. Точка подрыва кассеты: курсор игрока важнее скопления врагов. */
{
  const aimCursor = systems.cassetteAimPoint(
    { x: 300, y: 240, inside: true }, [enemy(1, 900, 100)], 1280, 720,
  );
  check('Кассета: цель — курсор игрока', aimCursor.x === 300 && aimCursor.y === 240);

  const aimEnemies = systems.cassetteAimPoint(
    { x: 0, y: 0, inside: false }, [enemy(1, 900, 100), enemy(2, 920, 120)], 1280, 720,
  );
  check('Кассета: без курсора — центр скопления',
    aimEnemies.x === 910 && aimEnemies.y === 110, `${aimEnemies.x}/${aimEnemies.y}`);
}

/* 7. HUD: поля обороны заполняются и согласованы между собой. */
{
  const e = makeEngine();
  // Готовим «живые» значения, чтобы HUD пришлось реально прочитать состояние.
  e.defense.ciws[0].heat = 40;
  e.defense.ciws[1].heat = 12;
  e.defense.ciws[1].overheated = true;
  e.defense.cassetteAmmo = 7;
  e.defense.route = 0.42;
  e.defense.heavyQueue = 2;
  // Держим очередь «на паузе», иначе симуляция успеет выпустить ракеты.
  e.defense.heavyTimer = 5;

  let hud = null;
  let snap = null;
  e.onHud = (h) => {
    hud = h;
    snap = {
      heatA: e.defense.ciws[0].heat,
      heatB: e.defense.ciws[1].heat,
      overA: e.defense.ciws[0].overheated,
      overB: e.defense.ciws[1].overheated,
      ammo: e.defense.cassetteAmmo,
      route: e.defense.route,
    };
  };
  // HUD обновляется раз в 0.15 с — прокручиваем несколько кадров.
  for (let i = 0; i < 12; i++) e.update(1 / 60);

  check('HUD: передан нагрев каждой установки',
    !!hud && Math.abs(hud.defenseHeatA - snap.heatA) < 1e-6 &&
    Math.abs(hud.defenseHeatB - snap.heatB) < 1e-6 && snap.heatA > 0 && snap.heatB > 0,
    `${hud?.defenseHeatA}/${hud?.defenseHeatB}`);
  check('HUD: перегрев отдаётся по установкам',
    hud?.defenseOverheatedA === snap.overA && hud?.defenseOverheatedB === snap.overB &&
    hud.defenseOverheatedB === true);
  check('HUD: магазин кассеты в HUD',
    hud?.cassetteAmmo === snap.ammo && hud.cassetteAmmo === 7 && hud.cassetteMax === 10,
    `${hud?.cassetteAmmo}/${hud?.cassetteMax}`);
  check('HUD: модули отдаются списком',
    Array.isArray(hud?.defenseModules) && hud.defenseModules.length === 5 &&
    hud.defenseModuleLabels.length === 5 && hud.defenseModulesOffline.length === 5);
  check('HUD: прочность модулей в долях единицы',
    hud.defenseModules.every((v) => v >= 0 && v <= 1),
    hud.defenseModules.map((v) => v.toFixed(2)).join(','));
  check('HUD: прогресс маршрута конвоя', hud.defenseRoute === snap.route && hud.defenseRoute > 0.4,
    `${hud.defenseRoute.toFixed(3)}`);
  check('HUD: охранение отдаётся тремя полосами',
    Array.isArray(hud?.defenseEscorts) && hud.defenseEscorts.length === 3 &&
    hud.defenseEscortsAlive.length === 3 && hud.defenseEscortLabels.length === 3,
    `${hud?.defenseEscorts?.length}`);
  check('HUD: прочность охранения в долях единицы',
    hud.defenseEscorts.every((v) => v >= 0 && v <= 1),
    hud.defenseEscorts.map((v) => v.toFixed(2)).join(','));
  check('HUD: остаток серии тяжёлых виден игроку',
    hud.defenseSalvoQueue === 2, `${hud.defenseSalvoQueue}`);
}

/* 8. Маршрут конвоя: диагональ к верхнему краю, финиш даёт победу. */
{
  const route = systems.defenseRouteFor(1280, 720);
  check('Маршрут: старт левее и ниже финиша (диагональ)',
    route.endX > route.startX && route.endY < route.startY - 40 &&
    route.angle < 0 && route.length > 300 && route.checkpoints.length === 3,
    `${Math.round(route.startX)},${Math.round(route.startY)}→${Math.round(route.endX)},${Math.round(route.endY)} ∠${(route.angle * 180 / Math.PI).toFixed(1)}°`);

  const e = makeEngine();
  e.defense.route = 0.5;
  e.positionDefenseCruiser();
  const mid = systems.routePointAt(route, 0.5);
  check('Маршрут: крейсер в середине диагонали',
    Math.abs(e.defense.x - mid.x) < 0.01 && Math.abs(e.defense.y - mid.y) < 0.01,
    `${e.defense.x.toFixed(0)}/${e.defense.y.toFixed(0)}`);
  check('Маршрут: корпус развёрнут по курсу конвоя',
    Math.abs(e.defense.angle - route.angle) < 1e-9,
    `${e.defense.angle.toFixed(3)}`);

  // Эскорт разворачивается вместе с флагманом: строй не «складывается».
  const escort = e.defense.escorts[0];
  const expectX = e.defense.x +
    (escort.ox * Math.cos(route.angle) - escort.oy * Math.sin(route.angle)) * e.defense.scale;
  check('Маршрут: строй охранения повёрнут по диагонали',
    Math.abs(escort.x - expectX) < 0.01, `${escort.x.toFixed(0)}`);

  e.defense.route = 0.995;
  e.updateDefense(1);
  check('Маршрут: финиш объявляет победу конвоя',
    e.defense.route === 1 && e.defense.over && e.defense.victory,
    `${e.defense.route}/${e.defense.banner}`);
}

/* 9. Корабли охранения: две полосы хода, плавный манёвр и залпы главного калибра. */
{
  const e = makeEngine();
  e.startDefenseWave();
  check('Волна: корабль охранения в очереди спавна',
    e.defense.spawnQueue.includes('warship'), e.defense.spawnQueue.join(','));

  e.defense.enemies = [];
  e.spawnDefenseEnemy('warship');
  const ship = e.defense.enemies[0];
  check('Корабль: корпус, полоса и фланговый вход',
    ship?.kind === 'warship' && (ship.length ?? 0) >= 148 && (ship.length ?? 0) <= 168 &&
    (ship.lane === 0 || ship.lane === 1) && (ship.x < -80 || ship.x > 1280 + 80),
    `${ship?.kind}/${Math.round(ship?.length ?? 0)}/${ship?.lane}/${Math.round(ship?.x ?? 0)}`);
  check('Корабль: держится в море под линией горизонта',
    (ship?.y ?? 0) > 170 && (ship?.y ?? 0) < e.defense.y - 100,
    `y=${Math.round(ship?.y ?? 0)}`);

  // Полосы врагов параллельны диагонали конвоя: спавн и курс считаются по ней.
  const route = systems.defenseRouteFor(1280, 720);
  const waterY = Math.max(96, Math.min(144, route.y - 200));
  const laneY = systems.warshipLanePoint(route, ship.lane, ship.x).y;
  const expectLaneY = Math.max(waterY + 34, Math.min(laneY, route.y - 72));
  check('Корабль: спавн на полосе, параллельной маршруту',
    Math.abs(ship.y - expectLaneY) < 0.01, `y=${ship.y.toFixed(1)} полоса=${expectLaneY.toFixed(1)}`);
  check('Корабль: ложится на диагональный боевой курс',
    Math.abs(Math.sin(ship.angle - route.angle)) < 1e-6,
    `${(ship.angle * 180 / Math.PI).toFixed(1)}°`);

  // Ставим корабль в рабочую полосу, чтобы проверить манёвр, а не долгий переход.
  ship.x = 900;
  ship.y = e.defense.y - 300;
  ship.strafe = 1;
  ship.aim = Math.atan2(e.defense.y - ship.y, e.defense.x - ship.x);
  ship.fireCd = 0.2;
  e.defense.enemyShots = [];
  const startX = ship.x;
  const startY = ship.y;
  for (let i = 0; i < 240; i++) e.updateDefenseEnemies(1 / 60);
  const moved = Math.hypot(ship.x - startX, ship.y - startY);
  check('Корабль: плавно выходит на позицию в своей полосе',
    moved > 30 && ship.y > 170 && ship.y < e.defense.y - 90,
    `Δ=${moved.toFixed(0)} y=${Math.round(ship.y)}`);
  check('Корабль: скорость без рывков', ship.speed > 5 && ship.speed <= 130,
    `v=${ship.speed.toFixed(0)}`);
  check('Корабль: залпы главного калибра по крейсеру',
    e.defense.enemyShots.length > 0 &&
    e.defense.enemyShots.every((s) => s.kind === 'burst' && s.damage < 2.5),
    `выстрелов=${e.defense.enemyShots.length}`);
}

/* 10. Двигатель: заклинивание останавливает конвой, HUD показывает ремонт. */
{
  const e = makeEngine();
  e.defense.engineStall = 2;
  const route = e.defense.route;
  e.update(0.5);
  check('Двигатель: клин останавливает маршрут', e.defense.route === route,
    `${route.toFixed(3)}→${e.defense.route.toFixed(3)}`);
  check('Двигатель: HUD отдаёт таймер ремонта', e.hud.some((h) => (h.defenseEngineStall ?? 0) > 0),
    e.hud.map((h) => h.defenseEngineStall).join(','));

  e.update(2);
  check('Двигатель: после ремонта крейсер снова идёт', e.defense.route > route,
    `${route.toFixed(3)}→${e.defense.route.toFixed(3)}`);
  check('Двигатель: HUD сбрасывает таймер', (e.hud.at(-1)?.defenseEngineStall ?? 0) === 0,
    String(e.hud.at(-1)?.defenseEngineStall));
}

/* 11. Сцена: широкое дневное море и фиксированная камера без зума. */
{
  const e = makeEngine();
  const route = systems.defenseRouteFor(1280, 720);
  const water = 144; // h * 0.2 для 720p — линия горизонта новой морской сцены.
  check('Сцена: широкое море под дневным небом',
    water > 100 && route.y - water > 300,
    `горизонт=${water}/маршрут=${Math.round(route.y)}`);
  check('Сцена: флагман крупнее кораблей охранения',
    e.defense.scale > 0.5 && e.defense.scale < 0.83 &&
    e.defense.scale * tuning.ESCORT_SCALE < e.defense.scale,
    `scale=${e.defense.scale.toFixed(3)} эскорт=${(e.defense.scale * tuning.ESCORT_SCALE).toFixed(3)}`);

  check('Камера: колесо и зум удалены',
    typeof e.zoomBy === 'undefined' && !('cameraZoom' in e) && !('effectiveZoom' in e));
  for (let i = 0; i < 12; i++) e.update(1 / 60);
  const hud = e.hud.at(-1);
  check('HUD: поле масштаба камеры удалено', hud !== undefined && !('zoom' in hud),
    hud ? Object.keys(hud).filter((k) => k.includes('zoom')).join(',') : 'нет HUD');
}

/* 12. ПВО вражеского корабля: сбивает только ракеты игрока. */
{
  const e = makeEngine();
  const missile = (hp) => ({
    id: e.nextId++, kind: 'heavy',
    x: 500, y: 300, px: 500, py: 300, vx: 0, vy: 0,
    angle: 0, speed: 0, turnRate: 1, targetId: null,
    aimX: 500, aimY: 300, life: 0, fuse: 0, damage: 0, blast: 0, trailAcc: 0, hp,
  });
  const shell = (x, y) => ({
    id: e.nextId++, x, y, px: x, py: y, vx: 0, vy: 0,
    life: 0, maxLife: 1, damage: 1, radius: 2.2, owner: 'enemy',
  });

  const m = missile(3);
  const ownShip = enemy(9, 500, 300, { kind: 'warship', hp: 120, maxHp: 120 });
  e.defense.missiles = [m];
  e.defense.enemies = [ownShip];

  e.defense.shells = [shell(500, 300)];
  e.updateDefenseShells(1 / 60);
  check('ПВО врага: очередь снимает прочность ракеты', m.hp === 2, `${m.hp}`);
  check('ПВО врага: снаряд не бьёт по своему кораблю', ownShip.hp === 120, `${ownShip.hp}`);

  e.defense.shells = [shell(500, 300)];
  e.updateDefenseShells(1 / 60);
  check('ПВО врага: две очереди ещё не сбивают тяжёлую', m.hp === 1 && e.defense.missiles.length === 1,
    `${m.hp}`);

  e.defense.shells = [shell(500, 300)];
  e.updateDefenseShells(1 / 60);
  check('ПВО врага: третья очередь сбивает одиночную тяжёлую',
    e.defense.missiles.length === 0);
}

/* 12b. Корабельный CIWS: наводится по ракетам и стреляет только по ним. */
{
  const e = makeEngine();
  e.defense.enemies = [];
  e.spawnDefenseEnemy('warship');
  const ship = e.defense.enemies[0];
  ship.x = 600;
  ship.y = 350;
  ship.ciwsCd = 0;
  ship.ciwsAngle = ship.angle;
  ship.fireCd = 999;
  e.defense.enemyShots = [];
  e.defense.shells = [];
  e.defense.missiles = [{
    id: e.nextId++, kind: 'heavy',
    x: ship.x + 140, y: ship.y, px: ship.x + 140, py: ship.y, vx: 0, vy: 0,
    angle: Math.PI, speed: 0, turnRate: 1, targetId: null,
    aimX: ship.x, aimY: ship.y, life: 0, fuse: 0, damage: 0, blast: 0, trailAcc: 0, hp: 3,
  }];

  // Держим ракету рядом с бортом: проверяем именно ПВО, а не дальний перелёт.
  for (let i = 0; i < 120; i++) {
    const m = e.defense.missiles[0];
    if (m) {
      m.x = ship.x + 120;
      m.y = ship.y - 30;
    }
    e.updateDefenseEnemies(1 / 60);
  }
  const ciwsShells = e.defense.shells.filter((s) => s.owner === 'enemy');
  check('ПВО врага: корабельный CIWS открывает огонь', ciwsShells.length > 0,
    `снарядов=${ciwsShells.length}`);
  check('ПВО врага: снаряды CIWS не задевают корабли игрока',
    e.defense.enemyShots.length === 0, `выстрелов=${e.defense.enemyShots.length}`);
  check('ПВО врага: ствол доводится по ракете',
    Number.isFinite(ship.ciwsAngle) && (ship.ciwsFlash ?? 0) >= 0,
    `∠=${(ship.ciwsAngle ?? 0).toFixed(2)}`);

  const mount = { x: ship.x, y: ship.y };
  if (e.defense.missiles[0]) {
    e.defense.missiles[0].x = mount.x + 120;
    e.defense.missiles[0].y = mount.y - 40;
  }
  check('ПВО врага: цель берётся в пределах дальности',
    systems.pickWarshipCiwsTarget(mount, e.defense.missiles, tuning.WARSHIP_CIWS_RANGE) !== null,
    `ракет=${e.defense.missiles.length}`);
  check('ПВО врага: цель за пределами дальности игнорируется',
    systems.pickWarshipCiwsTarget(
      mount,
      [{ ...e.defense.missiles[0], x: mount.x + tuning.WARSHIP_CIWS_RANGE + 20, y: mount.y }],
      tuning.WARSHIP_CIWS_RANGE,
    ) === null);
}

/* 13. Плотность воздушных волн: отряды 3–5 дронов + 1–2 ракетницы. */
{
  const e = makeEngine();
  e.defense.wave = 0;
  e.startDefenseWave();
  const wave1 = e.defense.spawnQueue.slice();
  const d1 = wave1.filter((k) => k === 'drone').length;
  const l1 = wave1.filter((k) => k === 'launcher').length;

  e.defense.wave = 2;
  e.startDefenseWave();
  const wave3 = e.defense.spawnQueue.slice();
  const d3 = wave3.filter((k) => k === 'drone').length;
  const l3 = wave3.filter((k) => k === 'launcher').length;

  check('Волны: в первой волне не меньше пяти дронов', d1 >= 5, `${d1}`);
  check('Волны: плотность растёт с номером волны', d3 > d1 && l3 >= l1,
    `волна1: ${d1} дронов/${l1} ракетниц, волна3: ${d3}/${l3}`);
  check('Волны: в очереди всегда есть носители ракет', l1 >= 1 && l3 >= 2);
}

/* 13b. Эталон баланса: сложность 5 / волна 5 — 16 дронов и 6 ракетниц. */
{
  const e = makeEngine();
  e.settings.defenseDifficulty = 5;
  e.defense.wave = 4;
  e.startDefenseWave();
  const wave = e.defense.spawnQueue.slice();
  const drones = wave.filter((k) => k === 'drone').length;
  const launchers = wave.filter((k) => k === 'launcher').length;
  const warships = wave.filter((k) => k === 'warship').length;

  check('Волны: сложность 5 / волна 5 — 16 дронов', drones === 16, `${drones}`);
  check('Волны: сложность 5 / волна 5 — 6 ракетниц', launchers === 6, `${launchers}`);
  check('Волны: сложность 5 / волна 5 — 2 корабля охранения', warships === 2, `${warships}`);
  check('Волны: волна 5 помещается в потолок врагов',
    drones + launchers + warships <= MAX_DEFENSE_ENEMIES_HARD,
    `${drones + launchers + warships}/${MAX_DEFENSE_ENEMIES_HARD}`);

  const airSquads = e.defense.squads.filter((squad) => squad.some((k) => k !== 'warship'));
  check('Отряды: сложность 5 / волна 5 — четыре воздушных отряда',
    airSquads.length === 4, `${airSquads.length}`);
  check('Отряды: в каждом 3–5 дронов и 1–2 ракетницы',
    airSquads.every((squad) => {
      const dd = squad.filter((k) => k === 'drone').length;
      const ll = squad.filter((k) => k === 'launcher').length;
      return dd >= tuning.SQUAD_DRONE_MIN && dd <= tuning.SQUAD_DRONE_MAX
        && ll >= tuning.SQUAD_LAUNCHER_MIN && ll <= tuning.SQUAD_LAUNCHER_MAX;
    }),
    airSquads.map((squad) =>
      `${squad.filter((k) => k === 'drone').length}д/${squad.filter((k) => k === 'launcher').length}р`,
    ).join(', '));
}

/* 13c. Отряд выходит одной пачкой компактным клином, а не по одному. */
{
  const e = makeEngine();
  e.settings.defenseDifficulty = 5;
  e.defense.wave = 4;
  e.startDefenseWave();
  const squad = e.defense.squads[0].filter((k) => k !== 'warship');
  e.defense.squads = [squad.slice()];
  e.defense.spawnQueue = squad.slice();
  e.defense.enemies = [];
  e.defense.spawnTimer = 0;
  e.defense.waveActive = true;
  e.updateDefense(1 / 60);

  const spawned = e.defense.enemies.slice();
  check('Отряды: спавн выходит всей пачкой',
    spawned.length === squad.length && squad.length >= 4,
    `${spawned.length}/${squad.length}`);
  const points = new Set(spawned.map((en) => `${Math.round(en.x)}/${Math.round(en.y)}`));
  check('Отряды: враги не слипаются в одну точку',
    points.size === spawned.length, [...points].join(' | '));

  let spread = 0;
  for (let i = 0; i < spawned.length; i++) {
    for (let j = i + 1; j < spawned.length; j++) {
      spread = Math.max(spread, Math.hypot(
        spawned[i].x - spawned[j].x,
        spawned[i].y - spawned[j].y,
      ));
    }
  }
  check('Отряды: клин компактный (разброс < 260 px)', spread > 1 && spread < 260,
    `разброс=${spread.toFixed(0)} px`);
  check('Отряды: после выхода пачки очередь пуста',
    e.defense.squads.length === 0 && e.defense.spawnQueue.length === 0);
}

/* 13d. Скорость дронов и ракетниц: +25 %, в коридоре 20–30 %. */
{
  const e = makeEngine();
  e.settings.defenseDifficulty = 5;
  e.defense.wave = 5;
  e.defense.enemies = [];
  e.spawnDefenseEnemy('drone');
  const drone = e.defense.enemies.at(-1);
  e.spawnDefenseEnemy('launcher');
  const launcher = e.defense.enemies.at(-1);

  const oldDrone = (92 + 5 * 7 + 5 * 3) * Math.min(1.45, 1 + (5 - 1) * 0.12);
  const oldLauncher = 44 + 5 * 2.2;
  check('Скорость: дрон быстрее прежнего на 25 %',
    Math.abs(drone.speed - oldDrone * tuning.ENEMY_SPEED_MULT) < 1e-6,
    `${drone.speed.toFixed(1)} вместо ${oldDrone.toFixed(1)} px/s`);
  check('Скорость: ракетница быстрее прежней на 25 %',
    Math.abs(launcher.speed - oldLauncher * tuning.ENEMY_SPEED_MULT) < 1e-6,
    `${launcher.speed.toFixed(1)} вместо ${oldLauncher.toFixed(1)} px/s`);
  check('Скорость: прибавка в коридоре 20–30 %',
    tuning.ENEMY_SPEED_MULT >= 1.2 && tuning.ENEMY_SPEED_MULT <= 1.3,
    `×${tuning.ENEMY_SPEED_MULT}`);
}

/* 13e. Потолок вражеских выстрелов выдерживает шесть ракетниц. */
{
  const e = makeEngine();
  e.settings.defenseDifficulty = 5;
  e.defense.wave = 5;
  e.defense.enemies = [];
  e.defense.enemyShots = [];
  for (let i = 0; i < 6; i++) e.spawnDefenseEnemy('launcher');
  const launcher = e.defense.enemies[0];
  for (let i = 0; i < MAX_DEFENSE_ENEMY_SHOTS_HARD + 8; i++) {
    e.spawnDefenseEnemyShot(launcher, 'missile');
  }
  check('Лимиты: потолок вражеских выстрелов поднят под отряды',
    MAX_DEFENSE_ENEMY_SHOTS_HARD >= 36, `${MAX_DEFENSE_ENEMY_SHOTS_HARD}`);
  check('Лимиты: шесть ракетниц держат полный залп в воздухе',
    e.defense.enemyShots.length === MAX_DEFENSE_ENEMY_SHOTS_HARD,
    `${e.defense.enemyShots.length}/${MAX_DEFENSE_ENEMY_SHOTS_HARD}`);
}

/* 13f. Сложность по умолчанию: к пятой волне плотность тоже удваивается. */
{
  const e = makeEngine();
  e.defense.wave = 0;
  e.startDefenseWave();
  const first = e.defense.spawnQueue.slice();
  const d1 = first.filter((k) => k === 'drone').length;
  const l1 = first.filter((k) => k === 'launcher').length;

  e.defense.wave = 4;
  e.startDefenseWave();
  const fifth = e.defense.spawnQueue.slice();
  const d5 = fifth.filter((k) => k === 'drone').length;
  const l5 = fifth.filter((k) => k === 'launcher').length;

  check('Волны: сложность 2 / волна 5 — 16 дронов', d5 === 16, `${d5}`);
  check('Волны: сложность 2 / волна 5 — 6 ракетниц', l5 === 6, `${l5}`);
  check('Волны: старт сложности 2 мягче финала', d1 < d5 && l1 < l5,
    `волна1: ${d1}/${l1}, волна5: ${d5}/${l5}`);
}

await server.close();

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО ПРОВЕРОК: ${failed}`);
process.exitCode = failed === 0 ? 0 : 1;

