/* Проверка перенацеливания, залпа из 10 ЗУР и бюджета частиц. */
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
const { DEFAULTS, MAX_PARTICLES } = await server.ssrLoadModule('/src/rocket/config.ts');

let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`PASS  ${name}${extra ? ` (${extra})` : ''}`);
  else { failed++; console.log(`FAIL  ${name}${extra ? ` (${extra})` : ''}`); }
};

function makeEngine(overrides = {}) {
  const e = Object.create(RocketEngine.prototype);
  e.settings = { ...DEFAULTS, mode: 'range', ...overrides };
  e.width = 1280;
  e.height = 720;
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
  e.time = 0;
  e.spawnTimer = 9999;
  e.missileTube = 0;
  e.nextId = 1;
  e.trailDensity = 1;
  e.shake = 0;
  e.cursor = { x: 640, y: 200, inside: true, known: true };
  e.turret = {
    x: 640, y: 650, angle: -Math.PI / 2,
    reload: 0, reloadMax: 1, recoil: 0, flash: 0, flakCd: 0,
  };
  e.audio = new Proxy({}, { get: () => () => {} });
  e.onToast = () => {};
  e.onHud = () => {};
  return e;
}

const target = (id, x, y, hp = 1) => ({ id, x, y, hp, r: 20 });
const missile = (id, x, y, targetId = null, angle = -Math.PI / 2) => ({
  id, x, y, px: x, py: y,
  vx: Math.cos(angle) * 100, vy: Math.sin(angle) * 100,
  angle, speed: 100, turnRate: 0, boost: 0,
  targetId, aimX: x, aimY: y, life: 0, trailAcc: 0,
});

const obj = (id, x, y, hp = 1) => ({ id, x, y, w: 40, h: 40, hp, flash: 0, kind: 'tank' });
const rocket = (id, x, y, extra = {}) => ({
  id, x, y, px: x, py: y,
  angle: -Math.PI / 2, speed: 240, turnRate: 0,
  vx: 0, vy: -240,
  targetId: null, trailAcc: 0, life: 0, orphan: false,
  fuel: 8, maxFuel: 8, powered: true, drift: 0, spin: 0,
  ...extra,
});

/* 1. Перенацеливание ЗУР: ближайшая живая цель в радиусе. */
{
  const e = makeEngine();
  e.rangeTargets = [
    target(1, 100, 100),
    target(2, 200, 100),
    target(3, 1000, 700),
  ];
  const m = missile(10, 120, 110, 999);
  const found = e.retargetRangeMissile(m);
  check('ЗУР: выбрана ближайшая живая цель', found !== null && m.targetId === found.id,
    `id=${found?.id}`);
  check('ЗУР: вне радиуса цель не выбирается первой', found !== null && found.id !== 3);
  check('ЗУР: точка прицеливания обновлена', m.aimX === found.x && m.aimY === found.y);
}

/* 2. Предпочтение необстрелянной цели. */
{
  const e = makeEngine();
  e.rangeTargets = [target(1, 100, 100), target(2, 220, 100)];
  const self = missile(10, 200, 100, 999);
  e.rangeMissiles = [missile(11, 0, 0, 1), self];
  const found = e.retargetRangeMissile(self);
  check('ЗУР: выбирает цель, в которую ещё никто не летит', found?.id === 2, `id=${found?.id}`);
}

/* 3. Все цели рядом заняты — берём занятую (fallback). */
{
  const e = makeEngine();
  e.rangeTargets = [target(1, 100, 100), target(2, 220, 100)];
  const self = missile(10, 200, 100, 999);
  e.rangeMissiles = [missile(11, 0, 0, 1), missile(12, 0, 0, 2), self];
  const found = e.retargetRangeMissile(self);
  check('ЗУР: при занятых целях берёт любую живую', found !== null && [1, 2].includes(found.id),
    `id=${found?.id}`);
}

/* 4. Вне радиуса, но живые цели есть — берём дальнюю. */
{
  const e = makeEngine();
  e.rangeTargets = [target(5, 1100, 650)];
  const m = missile(10, 100, 100, 999);
  const found = e.retargetRangeMissile(m);
  check('ЗУР: дальняя цель используется как fallback', found?.id === 5);
}

/* 5. Нет живых целей — ракета не подрывается, а летит по инерции. */
{
  const e = makeEngine();
  e.rangeTargets = [target(1, 100, 100, 0)];
  const m = missile(10, 640, 300, null);
  e.rangeMissiles = [m];
  const found = e.retargetRangeMissile(m);
  check('ЗУР: мёртвая цель игнорируется', found === null && m.targetId === null);

  e.updateRangeMissiles(1 / 60);
  check('ЗУР: не взрывается в старой точке прицеливания', e.rangeMissiles.length === 1);
}

/* 6. Наведение в полёте: цель умерла — ракета переключается на живую. */
{
  const e = makeEngine();
  e.rangeTargets = [target(7, 500, 200)];
  const m = missile(10, 640, 300, 999);
  e.rangeMissiles = [m];
  e.updateRangeMissiles(1 / 60);
  check('ЗУР: в полёте переключилась на живую цель', m.targetId === 7, `id=${m.targetId}`);
  check('ЗУР: aim обновлён на новую цель', m.aimX === 500 && m.aimY === 200);
}

/* 7. Залп из 10 ракет, интервал 0.1 с, веер по углам. */
{
  const e = makeEngine({ rangeSalvo: 10 });
  e.rangeTargets = [target(1, 640, 200)];
  e.launchRangeSalvo();
  check('Залп: в очереди 10 ракет', e.rangeSalvoQueue.length === 10,
    `len=${e.rangeSalvoQueue.length}`);
  const spacingOk = e.rangeSalvoQueue.every((q, i) => Math.abs(q.t - i * 0.1) < 1e-9);
  check('Залп: интервал пусков 0.1 с', spacingOk);
  check('Залп: все ракеты захватили цель', e.rangeSalvoQueue.every((q) => q.targetId === 1));

  for (const q of [...e.rangeSalvoQueue]) e.spawnRangeMissile(q);
  check('Залп: выпущено 10 ЗУР', e.rangeMissiles.length === 10,
    `len=${e.rangeMissiles.length}`);
  const angles = new Set(e.rangeMissiles.map((m) => m.angle.toFixed(4)));
  check('Залп: ракеты разведены веером', angles.size === 10, `углов=${angles.size}`);
}

/* 8. Ограничение настройки сверх 10 и защита от переполнения. */
{
  const e = makeEngine({ rangeSalvo: 25 });
  e.launchRangeSalvo();
  check('Залп: 25 в настройке обрезается до 10', e.rangeSalvoQueue.length === 10);
  e.rangeMissiles = Array.from({ length: 20 }, (_, i) => missile(i + 1, 0, 0));
  e.rangeSalvoQueue = [];
  e.turret.reload = 0;
  e.launchRangeSalvo();
  check('Залп: учитывается лимит 24 ракет в воздухе', e.rangeSalvoQueue.length === 4,
    `len=${e.rangeSalvoQueue.length}`);
}

/* 9. Динамическое прореживание шлейфа. */
{
  const e = makeEngine();
  e.rockets = Array.from({ length: 3 }, () => ({ powered: true }));
  e.updateTrailDensity();
  check('Шлейф: до 6 ракет плотность 1', e.trailDensity === 1);

  e.rockets = Array.from({ length: 10 }, () => ({ powered: true }));
  e.updateTrailDensity();
  check('Шлейф: 10 ракет — плотность 0.6', Math.abs(e.trailDensity - 0.6) < 1e-9,
    `density=${e.trailDensity}`);

  e.rockets = [];
  e.rangeMissiles = Array.from({ length: 24 }, () => ({}));
  e.updateTrailDensity();
  check('Шлейф: 24 ракеты — плотность у нижней границы',
    Math.abs(e.trailDensity - 0.25) < 1e-9, `density=${e.trailDensity}`);
}

/* 10. Суммарный поток частиц падает при залпе и не превышает MAX_PARTICLES. */
{
  const run = (density) => {
    const e = makeEngine();
    e.trailDensity = density;
    let acc = 0;
    for (let i = 0; i < 120; i++) {
      acc = e.emitExhaust(640, 300, 640, 302, -Math.PI / 2, 1, 1 / 60, acc, false);
    }
    return e.particles.length;
  };
  const dense = run(1);
  const sparse = run(0.2);
  check('Частицы: шлейф прореживается пропорционально', sparse > 0 && sparse < dense * 0.4,
    `1.0=${dense}, 0.2=${sparse}`);

  const e = makeEngine();
  e.particles = Array.from({ length: MAX_PARTICLES - 3 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, type: 'smoke', seed: 0,
  }));
  let acc = 0;
  for (let i = 0; i < 60; i++) {
    acc = e.emitExhaust(640, 300, 640, 302, -Math.PI / 2, 1, 1 / 60, acc, false);
  }
  check('Частицы: бюджет MAX_PARTICLES не превышен',
    e.particles.length <= MAX_PARTICLES, `len=${e.particles.length}/${MAX_PARTICLES}`);
}

/* 11. Ракета истребителя без цели больше не подрывается в точке прицела. */
{
  const e = makeEngine({ mode: 'build', auto: false, fighterEnabled: false });
  const r = rocket(1, 640, 300, {
    hardpointId: 3, aimX: 640, aimY: 300,
  });
  e.rockets = [r];
  e.update(1 / 60);
  check('Истребитель: ракета без цели продолжает полёт', e.rockets.length === 1,
    `len=${e.rockets.length}`);
  check('Истребитель: ракета помечена как orphan', r.orphan === true);
}

/* 12. Обычная ракета перенацеливается на живую цель в радиусе. */
{
  const e = makeEngine({ mode: 'build', auto: false, fighterEnabled: false });
  e.objects = [obj(1, 500, 250), obj(2, 560, 300)];
  const r = rocket(1, 640, 300, { targetId: 999, aimX: 640, aimY: 300 });
  e.rockets = [r];
  e.update(1 / 60);
  check('Полигон: ракета нашла новую живую цель',
    r.targetId === 1 || r.targetId === 2, `id=${r.targetId}`);
  check('Полигон: orphan снят после захвата', r.orphan === false);
}

/* 13. Нет живых целей — обычная ракета не подрывается, а уходит по инерции. */
{
  const e = makeEngine({ mode: 'build', auto: false, fighterEnabled: false });
  e.objects = [obj(1, 500, 250, 0)];
  const r = rocket(1, 640, 300, { targetId: 1, aimX: 640, aimY: 300 });
  e.rockets = [r];
  e.update(1 / 60);
  check('Полигон: без целей ракета не взрывается', e.rockets.length === 1,
    `len=${e.rockets.length}`);
  check('Полигон: мёртвая цель сброшена', r.targetId === null && r.orphan === true);
}

/* 14. Ракета полигона предпочитает необстрелянную цель. */
{
  const e = makeEngine({ mode: 'build' });
  e.objects = [obj(1, 500, 300), obj(2, 580, 300)];
  const other = rocket(90, 0, 0, { targetId: 1 });
  const r = rocket(91, 560, 300, { targetId: 999 });
  e.rockets = [other, r];
  const found = e.retargetRocket(r);
  check('Полигон: выбирает цель без «чужих» ракет', found?.id === 2, `id=${found?.id}`);
}

/* 15. Полный залп 10 ЗУР по трём целям: после гибели центральной ракеты
       перенацеливаются и добивают оставшиеся. */
{
  const e = makeEngine();
  e.rangeTargets = [
    target(1, 400, 200, 5),
    target(2, 640, 200, 5),
    target(3, 880, 200, 5),
  ];
  e.rangeMissiles = Array.from({ length: 10 }, (_, i) => ({
    ...missile(i + 1, 640 + (i - 4.5) * 6, 600, 2),
    angle: -Math.PI / 2 + (i - 4.5) * 0.02,
    speed: 160, boost: 0.2,
    aimX: 640, aimY: 200,
  }));
  let steps = 0;
  while (e.rangeMissiles.length > 0 && steps < 600) {
    e.updateRangeMissiles(1 / 60);
    steps++;
  }
  check('Симуляция: все три цели уничтожены', e.rangeTargets.length === 0,
    `осталось=${e.rangeTargets.length}, hits=${e.rangeHits}`);
  check('Симуляция: залп завершился за 10 с', steps < 600, `steps=${steps}`);
  check('Симуляция: все 10 ракет израсходованы', e.rangeMissiles.length === 0,
    `len=${e.rangeMissiles.length}`);
}

/* 16. Таймаут ЗУР без живых целей: ракета снимается без взрыва. */
{
  const e = makeEngine();
  const m = missile(1, 640, 300, null);
  m.life = 9.5;
  e.rangeMissiles = [m];
  e.updateRangeMissiles(1 / 60);
  check('Таймаут без целей: ракета снята', e.rangeMissiles.length === 0);
  check('Таймаут без целей: взрыва нет', e.booms.length === 0,
    `booms=${e.booms.length}`);
}

await server.close();

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО ПРОВЕРОК: ${failed}`);
process.exitCode = failed === 0 ? 0 : 1;
