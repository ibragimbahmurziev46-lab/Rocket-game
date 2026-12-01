/*
 * Проверка сетевого слоя без PeerJS: коды комнат, чистка сообщений,
 * границы снимков, геометрия поля и выход сессии в одиночный режим.
 */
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

const protocol = await server.ssrLoadModule('/src/rocket/net/protocol.ts');
const { DEFAULTS } = await server.ssrLoadModule('/src/rocket/config.ts');
const { NetSession } = await server.ssrLoadModule('/src/rocket/net/NetSession.ts');

const {
  NET_FIELD_W, NET_FIELD_H, NET_MAX_NAME, NET_ROOM_CODE_MIN, NET_ROOM_CODE_MAX,
  NET_ROOM_PREFIX, NET_SCENE_CHUNK, NET_MAX_FX_PER_MESSAGE,
  createRoomCode, normalizeRoomCode, isRoomCode, toPeerId, peerIdToCode,
  sanitizeName, pickNetSettings, mergeHostSettings, sanitizeNetSettings,
  fitField, sanitizeSnapshot, sanitizeSceneObject, sanitizeClientCommand,
  sanitizeClientMessage, sanitizeHostMessage, sanitizeFxEvents,
} = protocol;

let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`PASS  ${name}${extra ? ` (${extra})` : ''}`);
  else { failed++; console.log(`FAIL  ${name}${extra ? ` (${extra})` : ''}`); }
};

/* ---------- коды комнат ---------- */
check('normalizeRoomCode режет мусор и регистр', normalizeRoomCode('  Ab-C d! ') === 'abcd');
check('normalizeRoomCode не строку даёт пусто', normalizeRoomCode(null) === '' && normalizeRoomCode(42) === '');
check('normalizeRoomCode ограничивает длину', normalizeRoomCode('a'.repeat(30)).length === NET_ROOM_CODE_MAX);
check('isRoomCode: минимум', isRoomCode('a'.repeat(NET_ROOM_CODE_MIN)));
check('isRoomCode: короче минимума — нет', !isRoomCode('abc'));
check('isRoomCode: длиннее максимума обрезается и проходит', isRoomCode('b'.repeat(NET_ROOM_CODE_MAX + 5)));
check('isRoomCode: кириллица не проходит', !isRoomCode('комната'));

const codes = new Set();
for (let i = 0; i < 300; i++) codes.add(createRoomCode());
check('createRoomCode: длина 5 и алфавит без похожих символов',
  [...codes].every((c) => c.length === 5 && /^[a-z0-9]+$/.test(c) && !/[ilo01]/.test(c)),
  `${codes.size} уникальных из 300`);
check('createRoomCode: длина зажимается', createRoomCode(1).length === NET_ROOM_CODE_MIN
  && createRoomCode(99).length === NET_ROOM_CODE_MAX);

const peerId = toPeerId('ABCD');
check('toPeerId стабилен для одного кода', peerId === toPeerId('a-b-c-d') && peerId.startsWith(NET_ROOM_PREFIX));
check('peerIdToCode возвращает код', peerIdToCode(peerId) === 'abcd');
check('peerIdToCode чужой id — null', peerIdToCode('other-1234') === null && peerIdToCode(5) === null);

/* ---------- позывной ---------- */
check('sanitizeName: пусто → Пилот', sanitizeName('   ') === 'Пилот' && sanitizeName(undefined) === 'Пилот');
check('sanitizeName: пробелы схлопываются', sanitizeName('  Иг  рок 1 ') === 'Иг рок 1');
check('sanitizeName: управляющие символы вырезаны', sanitizeName('a\u0000b\u007fc') === 'abc');
check('sanitizeName: длина ограничена', sanitizeName('я'.repeat(80)).length === NET_MAX_NAME);


/* ---------- сетевые настройки ---------- */
const rangeSettings = { ...DEFAULTS, mode: 'range', theme: 'magma', tool: 'wall' };
const picked = pickNetSettings(rangeSettings);
check('pickNetSettings: range сводится к chase', picked.mode === 'chase');
check('pickNetSettings: build сохраняется', pickNetSettings({ ...DEFAULTS, mode: 'build' }).mode === 'build');
check('pickNetSettings: тема и инструмент едут к гостю', picked.theme === 'magma' && picked.tool === 'wall');
check('pickNetSettings: звук остаётся локальным', !('muted' in picked) && !('reticle' in picked));

const clamped = sanitizeNetSettings({
  mode: 'defense', speed: 5000, agility: -50, maxRockets: 99, theme: 'unknown',
  tool: 'bomb', wallVertical: 'yes', fuelOn: 1, salvoSize: 3.6,
}, DEFAULTS);
check('sanitizeNetSettings: нелегальный режим → chase', clamped.mode === 'chase');
check('sanitizeNetSettings: числа зажаты', clamped.speed <= 900 && clamped.agility >= 30 && clamped.maxRockets <= 12,
  `speed=${clamped.speed} agility=${clamped.agility}`);
check('sanitizeNetSettings: тема заменяется фолбэком', clamped.theme === DEFAULTS.theme);
check('sanitizeNetSettings: нелегальный инструмент → target', clamped.tool === 'target');
check('sanitizeNetSettings: не-bool значения уходят в фолбэк',
  clamped.wallVertical === DEFAULTS.wallVertical && clamped.fuelOn === DEFAULTS.fuelOn);
check('sanitizeNetSettings: дробное округляется в допустимый диапазон',
  Number.isFinite(clamped.salvoSize) && clamped.salvoSize >= 1 && clamped.salvoSize <= 12);

const merged = mergeHostSettings(picked, {
  ...DEFAULTS, muted: true, guide: false, reticle: false, showFuel: false, tool: 'erase', wallVertical: true,
});
check('mergeHostSettings: режим диктует хост', merged.mode === 'chase');
check('mergeHostSettings: локальные предпочтения сохраняются',
  merged.muted === true && merged.guide === false && merged.reticle === false && merged.showFuel === false);
check('mergeHostSettings: инструмент гостя сохраняется', merged.tool === 'erase' && merged.wallVertical === true);
check('mergeHostSettings: поля хоста применяются', merged.theme === 'magma' && merged.speed === picked.speed);

/* ---------- геометрия ---------- */
const box = fitField(1000, 1000);
check('fitField: квадратный контейнер по центру', box.scale === 0.625 && box.x === 0 && box.y === 218.75,
  `scale=${box.scale} x=${box.x} y=${box.y}`);
const wide = fitField(3200, 900);
check('fitField: широкий контейнер без обрезки', wide.scale === 1 && wide.x === 800 && wide.y === 0);
const broken = fitField(0, Number.NaN, 0, 0);
check('fitField: нули/NaN не дают Infinity', Number.isFinite(broken.scale) && broken.scale > 0 && Number.isFinite(broken.x));

/* ---------- снимки ---------- */
check('sanitizeSnapshot: не объект → null', sanitizeSnapshot(null) === null && sanitizeSnapshot('x') === null);
const snap = sanitizeSnapshot({
  t: -10, mode: 'defense', paused: 'yes', scene: -5,
  hits: [-3, 9e9],
  cursor: [99999, -400, 1],
  rockets: [
    [1, 2, 3, 4, 5, 1, 6, 7, 8, 9, 7, 1, 1],
    [2, 2, 3],
    'nope',
  ],
  fighter: { x: 1e9, y: 2, a: 3, b: 9, s: -1, locked: 'x', hp: [[7, 1, 99], 'bad'] },
  hp: [[1, 99999], [2, -4], ['x', 1], [3]],
});
check('sanitizeSnapshot: время и сцена не отрицательны', snap.t === 0 && snap.scene === 0);
check('sanitizeSnapshot: режим вне сети → chase', snap.mode === 'chase');
check('sanitizeSnapshot: paused только при true', snap.paused === false);
check('sanitizeSnapshot: попадания зажаты', snap.hits[0] === 0 && snap.hits[1] === 1e6);
check('sanitizeSnapshot: курсор в поле', snap.cursor[0] === NET_FIELD_W && snap.cursor[1] === 0 && snap.cursor[2] === 1);
check('sanitizeSnapshot: битые ракеты отброшены', snap.rockets.length === 1 && snap.rockets[0][0] === 1);
check('sanitizeSnapshot: владелец ракеты только 1 или 2', snap.rockets[0][10] === 1);
check('sanitizeSnapshot: у ракеты 13 полей', snap.rockets[0].length === 13);
check('sanitizeSnapshot: истребитель зажат', snap.fighter != null
  && snap.fighter.x <= 4000 && snap.fighter.b === 3 && snap.fighter.s === 0 && snap.fighter.locked === null);
check('sanitizeSnapshot: hp истребителя чистится', snap.fighter.hp.length === 1 && snap.fighter.hp[0][0] === 2);
check('sanitizeSnapshot: hp объектов чистится', snap.hp.length === 2
  && snap.hp[0][1] === 1200 && snap.hp[1][1] === 0);
const manyRockets = sanitizeSnapshot({ rockets: Array.from({ length: 200 }, (_, i) => [i + 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]) });
check('sanitizeSnapshot: лимит ракет', manyRockets.rockets.length === 64, `${manyRockets.rockets.length}`);

check('sanitizeSceneObject: битый id → null', sanitizeSceneObject({ id: 'x' }) === null);
const wall = sanitizeSceneObject({ id: 7, k: 'wall', x: 1e6, y: -1e6, w: 0, h: 99999, hp: -5, mhp: 0 });
check('sanitizeSceneObject: границы и hp', wall.id === 7 && wall.k === 'wall'
  && wall.x === 4000 && wall.y === -4000 && wall.w === 1 && wall.h === 2000 && wall.hp === 0 && wall.mhp === 1);
check('sanitizeSceneObject: неизвестный тип → target', sanitizeSceneObject({ id: 1, k: 'ufo' }).k === 'target');

/* ---------- команды ---------- */
check('sanitizeClientCommand: неизвестное действие → null', sanitizeClientCommand({ action: 'nuke' }) === null);
check('sanitizeClientCommand: не объект → null', sanitizeClientCommand('down') === null);
const click = sanitizeClientCommand({ action: 'down', x: -50, y: 1e9, button: 5, tool: 'wall', vertical: true, id: 3.7 });
check('sanitizeClientCommand: координаты зажаты в поле', click.x === 0 && click.y === NET_FIELD_H);
check('sanitizeClientCommand: кнопка только 0 или 2', click.button === 0);
check('sanitizeClientCommand: инструмент и ориентация едут', click.tool === 'wall' && click.vertical === true);
check('sanitizeClientCommand: id округляется', click.id === 4);
const badTool = sanitizeClientCommand({ action: 'launch', tool: 'bomb', vertical: 'yes' });
check('sanitizeClientCommand: нелегальный инструмент отброшен', badTool.tool === undefined && badTool.vertical === undefined);
check('sanitizeClientCommand: lock с id=null', sanitizeClientCommand({ action: 'lock', id: null }).id === null);

/* ---------- сообщения ---------- */
check('sanitizeClientMessage: hello', sanitizeClientMessage({ type: 'hello', v: 9, name: ' Гость ' }).name === 'Гость');
check('sanitizeClientMessage: hello v зажат', sanitizeClientMessage({ type: 'hello', v: 9 }).v === 2);
check('sanitizeClientMessage: неизвестный тип → null', sanitizeClientMessage({ type: 'welcome' }) === null);
check('sanitizeClientMessage: JSON-строка парсится', sanitizeClientMessage('{"type":"cursor","x":10,"y":20,"i":1}').x === 10);
check('sanitizeClientMessage: битый JSON → null', sanitizeClientMessage('{oops') === null);
check('sanitizeClientMessage: down без команды → null', sanitizeClientMessage({ type: 'cmd', cmd: { action: 'nope' } }) === null);

const welcome = sanitizeHostMessage({
  type: 'welcome', v: 1, name: 'Хост', settings: { mode: 'build' },
  snapshot: { t: 5, mode: 'build', cursor: [10, 10, 0], rockets: [], hp: [] },
});
check('sanitizeHostMessage: welcome с настройками', welcome.type === 'welcome' && welcome.settings.mode === 'build');
check('sanitizeHostMessage: welcome без снимка → null', sanitizeHostMessage({ type: 'welcome', v: 1 }) === null);
check('sanitizeHostMessage: state без снимка → null', sanitizeHostMessage({ type: 'state' }) === null);
check('sanitizeHostMessage: bye чистит текст', sanitizeHostMessage({ type: 'bye', reason: '  Хост   вышел  ' }).reason === 'Хост вышел');

const scene = sanitizeHostMessage({
  type: 'scene', v: 1, seq: -1, from: -3, total: 0,
  objects: [...Array.from({ length: NET_SCENE_CHUNK + 50 }, (_, i) => ({ id: i + 1, k: 'target' })), { id: -1 }],
});
check('sanitizeHostMessage: сцена режется по чанку', scene.objects.length === NET_SCENE_CHUNK,
  `${scene.objects.length}`);
check('sanitizeHostMessage: индексы сцены зажаты', scene.seq === 0 && scene.from === 0 && scene.total === 1);

const fx = sanitizeFxEvents([
  { k: 'boom', x: 1e6, y: 0, p: 99, w: 999, m: 1 },
  { k: 'whoosh', x: 1, y: 2 },
  { k: 'blip', f: 1 },
  { k: 'steam' },
  { k: 'hack' },
  'junk',
]);
check('sanitizeFxEvents: неизвестное отброшено', fx.length === 4);
check('sanitizeFxEvents: параметры взрыва зажаты', fx[0].p === 4 && fx[0].w === 200 && fx[0].x === 4000);
check('sanitizeFxEvents: частота блипа в диапазоне', fx[2].f === 20);
check('sanitizeFxEvents: лимит событий', sanitizeFxEvents(Array.from({ length: 200 }, () => ({ k: 'lock' }))).length === NET_MAX_FX_PER_MESSAGE);

/* ---------- NetSession ---------- */
const engineCalls = [];
const stubEngine = {
  setNetRole: (role) => engineCalls.push(['role', role]),
  resetNetState: () => engineCalls.push(['reset']),
  setNetSinks: (sinks) => engineCalls.push(['sinks', sinks ? Object.keys(sinks) : null]),
  leaveNet: (wasGuest) => engineCalls.push(['leave', wasGuest]),
};
const statuses = [];
const toasts = [];
const session = new NetSession({
  engine: stubEngine,
  getSettings: () => DEFAULTS,
  onStatus: (status) => statuses.push(status),
  onToast: (text) => toasts.push(text),
  onApplySettings: () => {},
});

session.startGuest('Гость', 'x');
const badStatus = statuses[statuses.length - 1];
check('NetSession: негодный код не открывает соединение',
  badStatus.phase === 'error' && badStatus.role === 'solo' && !!badStatus.error);
check('NetSession: движок не переключался на гостя',
  !engineCalls.some((c) => c[0] === 'role'));

session.startGuest('Гость', 'abcd');
session.stop('тест');
const last = statuses[statuses.length - 1];
check('NetSession: startGuest готовит движок гостем',
  engineCalls.some((c) => c[0] === 'role' && c[1] === 'guest'));
check('NetSession: stop возвращает одиночный режим',
  last.role === 'solo' && last.phase === 'idle' && last.error === 'тест');
check('NetSession: stop отдаёт движку признак гостя',
  engineCalls.some((c) => c[0] === 'leave' && c[1] === true));
check('NetSession: stop шлёт сообщение игроку', toasts.includes('тест'));
session.destroy();

await server.close();
console.log('');
if (failed) {
  console.log(`ПРОВАЛЕНО: ${failed}`);
  process.exit(1);
}
console.log('Все сетевые проверки пройдены');
