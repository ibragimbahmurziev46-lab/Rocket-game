/* Проверка рейда на дредноут: фазы, щит, платформа, офлайн-гейт и оружие. */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
});

const { RocketEngine } = await server.ssrLoadModule('/src/rocket/engine.ts');
const { DEFAULTS, MODE_LABEL, OFFLINE_ONLY_MODES, isOfflineOnlyMode } =
  await server.ssrLoadModule('/src/rocket/config.ts');
const systems = await server.ssrLoadModule('/src/boss_engine/bossSystems.ts');
const tuning = await server.ssrLoadModule('/src/boss_engine/bossTuning.ts');

let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`PASS  ${name}${extra ? ` (${extra})` : ''}`);
  else { failed++; console.log(`FAIL  ${name}${extra ? ` (${extra})` : ''}`); }
};

function makeEngine(overrides = {}) {
  const e = Object.create(RocketEngine.prototype);
  e.settings = { ...DEFAULTS, mode: 'boss', ...overrides };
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
  e.hudTimer = 0;
  e.fps = 60;
  e.collisions = 0;
  e.hitsChase = 0;
  e.hitsBuild = 0;
  e.time = 12;
  e.nextId = 1;
  e.trailDensity = 1;
  e.shake = 0;
  e.missileTube = 0;
  e.spawnTimer = 9999;
  e.paused = false;
  e.firing = false;
  e.lastDryFireToast = -Infinity;
  e.cursor = { x: 640, y: 200, inside: true, known: true };
  e.turret = {
    x: 640, y: 650, angle: -Math.PI / 2,
    reload: 0, reloadMax: 1, recoil: 0, flash: 0, flakCd: 0,
  };
  e.audio = new Proxy({}, { get: () => () => {} });
  e.toasts = [];
  e.onToast = (t) => e.toasts.push(t?.text ?? '');
  e.networkSession = false;
  e.resetBoss(true);
  return e;
}

const moduleOf = (e, id) => e.boss.modules.find((m) => m.id === id);
const kindOf = (e, kind) => e.boss.modules.filter((m) => m.kind === kind);
const dummyMissile = (id, x, y) => ({
  id, x, y, px: x, py: y,
  vx: 0, vy: 0, angle: 0, speed: 100,
  targetId: null, aimX: x, aimY: y, life: 0, trailAcc: 0,
});

/* 1. Стартовая раскладка рейда. */
{
  const e = makeEngine();
  const b = e.boss;
  check('Рейд: пять модулей — два генератора, две башни, реактор',
    b.modules.length === 5 &&
    kindOf(e, 'shield').length === 2 &&
    kindOf(e, 'turret').length === 2 &&
    kindOf(e, 'core').length === 1,
    b.modules.map((m) => m.id).join(','));
  check('Рейд: старт в фазе щита', b.phase === 'shield' && !b.over && !b.victory);
  check('Рейд: прочность платформы из настроек',
    b.baseHp === DEFAULTS.bossBaseHp && b.baseHpMax === DEFAULTS.bossBaseHp,
    `${b.baseHp}/${b.baseHpMax}`);
  check('Рейд: перезарядка платформы из настроек',
    Math.abs(b.reloadMax - DEFAULTS.bossReload) < 1e-9, `${b.reloadMax}`);
  check('Рейд: корпус и модули без NaN',
    Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.sc) &&
    b.modules.every((m) => Number.isFinite(m.hp) && m.hp > 0),
    `x=${Math.round(b.x)}, y=${Math.round(b.y)}, sc=${b.sc.toFixed(2)}`);
}

/* 2. Уровень усиливает корпус дредноута. */
{
  const e = makeEngine();
  const core1 = moduleOf(e, 'core').maxHp;
  e.resetBoss(true, 4);
  const core4 = moduleOf(e, 'core').maxHp;
  check('Уровень: реактор крепче на 4-м уровне', core4 > core1, `${core1} → ${core4}`);
  check('Уровень: записан в состоянии рейда', e.boss.level === 4);
}

/* 3. Офлайн-гейт: рейд недоступен в сетевой сессии. */
{
  const e = makeEngine();
  check('Офлайн: рейд доступен', e.canEnterMode('boss'));
  e.setNetworkSession(true);
  check('Сеть: рейд закрыт', !e.canEnterMode('boss'));
  check('Сеть: остальные режимы открыты',
    e.canEnterMode('chase') && e.canEnterMode('range') && e.canEnterMode('defense'));
  e.setNetworkSession(false);
  check('Офлайн: после выхода из сети рейд снова доступен', e.canEnterMode('boss'));
  check('Конфиг: дредноут помечен офлайн-режимом',
    isOfflineOnlyMode('boss') && OFFLINE_ONLY_MODES.includes('boss') && MODE_LABEL.boss === 'Дредноут');
}

/* 4. Прицел: выбирается только тот модуль, который сейчас принимает урон. */
{
  const e = makeEngine();
  const shield = moduleOf(e, 'shield-l');
  const shieldWorld = systems.bossModuleWorld(e.boss, shield);
  e.cursor = { x: shieldWorld.x, y: shieldWorld.y, inside: true, known: true };
  check('Прицел: клик по генератору выбирает его', e.bossAimTarget()?.id === 'shield-l');

  const core = moduleOf(e, 'core');
  const coreWorld = systems.bossModuleWorld(e.boss, core);
  e.cursor = { x: coreWorld.x, y: coreWorld.y, inside: true, known: true };
  check('Прицел: реактор под куполом не выбирается',
    e.bossAimTarget()?.kind === 'shield', `${e.bossAimTarget()?.id}`);
}

/* 5. Пуск ракет: залп, перезарядка и предел ячеек. */
{
  const e = makeEngine();
  e.launchBossSalvo();
  check('Залп: ракеты вышли по настройке «ракет в залпе»',
    e.boss.missiles.length === DEFAULTS.bossSalvo, `${e.boss.missiles.length}`);
  check('Залп: перезарядка взведена', e.boss.reload > 0, `${e.boss.reload.toFixed(2)} с`);

  e.launchBossMissile();
  check('Перезарядка: одиночный пуск не проходит',
    e.boss.missiles.length === DEFAULTS.bossSalvo && e.toasts.some((t) => t.includes('Перезарядка')));

  e.boss.reload = 0;
  e.launchBossMissile();
  check('Перезарядка: после готовности пуск проходит',
    e.boss.missiles.length === DEFAULTS.bossSalvo + 1, `${e.boss.missiles.length}`);

  const full = makeEngine();
  full.boss.missiles = Array.from(
    { length: tuning.MAX_BOSS_MISSILES_HARD - 2 },
    (_, i) => dummyMissile(i + 1, 640, 400),
  );
  full.launchBossSalvo();
  check('Предел: залп не превышает предохранитель',
    full.boss.missiles.length === tuning.MAX_BOSS_MISSILES_HARD,
    `${full.boss.missiles.length}/${tuning.MAX_BOSS_MISSILES_HARD}`);
}

/* 6. Купол: удар уходит в ближайший живой генератор. */
{
  const e = makeEngine();
  const gen = moduleOf(e, 'shield-r');
  const world = systems.bossModuleWorld(e.boss, gen);
  const hpBefore = gen.hp;
  e.bossImpact(world.x, world.y, gen);
  check('Купол: генератор получает долю урона',
    Math.abs((hpBefore - gen.hp) - tuning.BOSS_MISSILE_DAMAGE * tuning.BOSS_SHIELD_ABSORB) < 1e-6,
    `${hpBefore} → ${gen.hp}`);
  check('Купол: волна отмечена на щите', e.boss.shieldHit === 1);

  const turret = moduleOf(e, 'turret-l');
  const turretWorld = systems.bossModuleWorld(e.boss, turret);
  const turretHp = turret.hp;
  for (const m of kindOf(e, 'shield')) m.offline = true;
  e.bossImpact(turretWorld.x, turretWorld.y, turret);
  check('Броня: до смены фазы башня урон не получает', turret.hp === turretHp);
}

/* 7. Фазы: щит → башни → реактор → детонация. */
{
  const e = makeEngine();
  for (const m of kindOf(e, 'shield')) e.damageBossModule(m, 9999);
  check('Фаза: генераторы сбиты — открылись башни',
    e.boss.phase === 'turret' && kindOf(e, 'shield').every((m) => m.offline));
  check('Счёт: за модули начислены очки',
    e.boss.score >= tuning.BOSS_MODULE_SCORE * 2 && e.boss.kills === 2,
    `score=${e.boss.score}, kills=${e.boss.kills}`);

  for (const m of kindOf(e, 'turret')) e.damageBossModule(m, 9999);
  check('Фаза: башни сбиты — открыт реактор', e.boss.phase === 'core');

  const core = moduleOf(e, 'core');
  const coreHp = core.hp;
  e.damageBossModule(core, tuning.BOSS_MISSILE_DAMAGE);
  check('Реактор: урон до сноса фазу не меняет',
    e.boss.phase === 'core' && core.hp === coreHp - tuning.BOSS_MISSILE_DAMAGE);
  e.damageBossModule(core, 9999);
  check('Реактор: снос запускает каскад',
    e.boss.phase === 'dying' && !e.boss.over && e.boss.cascade === 0);
}

/* 8. Каскад доводит рейд до победы. */
{
  const e = makeEngine();
  for (const m of e.boss.modules.slice()) {
    if (m.kind === 'core') continue;
    e.damageBossModule(m, 9999);
  }
  e.damageBossModule(moduleOf(e, 'core'), 9999);
  check('Каскад: фаза детонации', e.boss.phase === 'dying');
  const seconds = tuning.BOSS_CASCADE_TIME + 1.5;
  for (let i = 0; i < Math.ceil(seconds * 60); i++) e.updateBoss(1 / 60);
  check('Каскад: дредноут уничтожен', e.boss.over && e.boss.victory && e.boss.phase === 'dead',
    `phase=${e.boss.phase}, over=${e.boss.over}`);
  check('Каскад: очки за уничтожение начислены', e.boss.score >= tuning.BOSS_KILL_SCORE);
  check('Каскад: тост сообщает об уничтожении',
    e.toasts.some((t) => t.includes('уничтожен')));
}

/* 9. «Ланцет» и поражение платформы. */
{
  const e = makeEngine();
  const before = e.boss.shots.length;
  e.fireBossLance();
  check('Ланцет: выстрел по платформе создан',
    e.boss.shots.length === before + 1 && e.boss.shots[0].kind === 'lance');

  const base = e.bossBasePoint();
  e.boss.shots = [{
    id: 77, kind: 'lance',
    x: base.x, y: base.y - 14, px: base.x, py: base.y - 14,
    vx: 0, vy: 0, angle: 0, speed: 0, life: 1,
    damage: 10, radius: tuning.BOSS_LANCE_RADIUS,
    targetMissileId: null, trailAcc: 0,
  }];
  const baseHp = e.boss.baseHp;
  e.updateBossProjectiles(1 / 60);
  check('Ланцет: попадание снимает прочность платформы',
    Math.abs((baseHp - e.boss.baseHp) - 10) < 1e-9 && e.boss.shots.length === 0,
    `${baseHp} → ${e.boss.baseHp}`);

  e.damageBossBase(e.boss.baseHpMax + 50);
  check('Платформа: при нуле прочности — поражение',
    e.boss.over && !e.boss.victory && e.boss.phase === 'dead' && e.boss.baseHp === 0);
  check('Платформа: тост предлагает новый рейд',
    e.toasts.some((t) => t.includes('Платформа уничтожена')));
}

/* 10. Зенитки: флак наводится на ракету и сбивает её. */
{
  const e = makeEngine();
  const turret = moduleOf(e, 'turret-l');
  const mount = systems.bossModuleWorld(e.boss, turret);
  e.boss.missiles = [dummyMissile(99, mount.x + 120, mount.y - 120)];
  e.fireBossFlak(turret);
  const flak = e.boss.shots.find((s) => s.kind === 'flak');
  check('Зенитка: флак создан', !!flak);
  check('Зенитка: цель — конкретная ракета', flak?.targetMissileId === 99,
    `${flak?.targetMissileId}`);

  const hit = makeEngine();
  hit.boss.missiles = [dummyMissile(5, 400, 300)];
  hit.boss.shots = [{
    id: 6, kind: 'flak',
    x: 400, y: 300, px: 400, py: 300,
    vx: 0, vy: 0, angle: 0, speed: 0, life: 1,
    damage: 0, radius: tuning.BOSS_FLAK_RADIUS,
    targetMissileId: 5, trailAcc: 0,
  }];
  hit.updateBossProjectiles(1 / 60);
  check('Зенитка: ракета сбита на подлёте',
    hit.boss.missiles.length === 0 && hit.boss.shots.length === 0,
    `missiles=${hit.boss.missiles.length}, shots=${hit.boss.shots.length}`);
}

/* 11. Живые настройки: прочность платформы и перезарядка. */
{
  const e = makeEngine();
  const prev = { ...e.settings };
  e.applyBossSettings(prev, { ...prev, bossBaseHp: 300, bossReload: 2 });
  check('Настройки: прочность платформы применена',
    e.boss.baseHpMax === 300 && e.boss.baseHp === 300,
    `${e.boss.baseHp}/${e.boss.baseHpMax}`);
  check('Настройки: перезарядка применена',
    Math.abs(e.boss.reloadMax - 2) < 1e-9, `${e.boss.reloadMax}`);
}

/* 12. Рестарт, следующий уровень и уборка при смене режима. */
{
  const e = makeEngine();
  for (const m of kindOf(e, 'shield')) e.damageBossModule(m, 9999);
  e.restartBoss();
  check('Рестарт: модули восстановлены и фаза снова щит',
    e.boss.phase === 'shield' && e.boss.modules.every((m) => !m.offline && m.hp === m.maxHp) &&
    !e.boss.over && e.boss.level === 1);
  e.nextBossLevel();
  check('Следующий уровень: уровень +1', e.boss.level === 2, `${e.boss.level}`);
  e.applyMode('chase');
  check('Смена режима: оружие рейда очищено',
    e.boss.missiles.length === 0 && e.boss.shots.length === 0);
}

server.close();
console.log(failed === 0 ? '\nВсе проверки рейда пройдены.' : `\nПровалено проверок: ${failed}`);
process.exit(failed === 0 ? 0 : 1);

