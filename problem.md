# План: сетевая игра 1×1 (P2P/WebRTC) для Rocket_game

> **Статус:** Plan Mode. Файлы не изменялись. Ниже — аудит, проработка пяти капканов, пошаговый план по файлам и чек-лист самопроверки. Реализация начнётся только после вашего подтверждения и переключения в **Act mode**.

---

## 1. Краткий вывод

Проект **хорошо подходит** для схемы «хост-авторитет + снапшоты», потому что:

- `RocketEngine` — один RAF-цикл и одно изменяемое состояние (`engine.ts:164+`), React только рисует HUD/тосты (`RocketCanvas.tsx`). Достаточно одного источника истины — движка хоста.
- Нет физического движка и фиксированного шага: интегрирование идёт по `dt`, повсюду `Math.random()` (`explode`, `spawnRocket`, частицы). **Lockstep/детерминированная симуляция исключены** — рассинхрон гарантирован.
- Массивы уже ограничены: `MAX_PARTICLES = 1200`, `MAX_ROCKETS_HARD = 28`, `MAX_WRECKS = 10`, `booms ≤ 64` (`config.ts:464-466`, `engine.ts:3423`). Значит, снапшот имеет предсказуемый верхний размер.
- GitHub Pages — только статика, бэкенда нет. Единственный транспорт — WebRTC data channel, сигналинг — публичное облако PeerJS (`0.peerjs.com`). `peerjs` в зависимостях **нет**, версия в npm — **1.5.5** (`engines.node >= 14`), добавляется в `frontend`.

**Выбранная архитектура:** хост симулирует игру и 20 раз/с рассылает снапшоты; гость отправляет только команды ввода (курсор, клики, пуск, захват, перезарядка). Гость интерполирует позиции, хост владеет сценой, настройками, счётом, FX и звуком. Одиночная игра остаётся полностью офлайн: сеть подключается только по действию пользователя.

```
ГОСТЬ                                     ХОСТ
input → cmd ────────── WebRTC ──────────→ applyNetCommand()
                                            update(dt) 60 Гц
render ← state 20 Гц ←────────────────── createSnapshot()
render ← scene chunks ←────────────────── createSceneKeyframe()
звук/FX ← fx events ←─────────────────── audio tap + explode/launch
```

---

## 2. Что показал аудит (факты, на которые опирается план)

| Место | Факт | Следствие для сети |
|---|---|---|
| `engine.ts:376-378` | `screenToWorld()` сейчас **identity** (`return {x,y}`), камера фиксирована | Все вводы уже идут через одну точку — сюда и встраивается letterbox-преобразование |
| `engine.ts:3182-3210` | `resize()` берёт размеры контейнера, `width/height` = CSS-пиксели | Нужно разделить «поле» и «CSS-вьюпорт», иначе у гостя с другим окном координаты поедут |
| `RocketCanvas.tsx:267-269` | Координаты указателя = `clientX - rect.left` контейнера | Формула перевода в поле должна учитывать `view.x/y/scale` |
| `engine.ts:395-450` | `pointerDown` смешивает ввод и симуляцию (range/defense/chase/build) | Нужен `handlePointerAt(x,y,button,owner,…)`, а `pointerDown` гостя — короткое замыкание в сеть |
| `engine.ts:452-474` | `launch()` использует `this.cursor` и `spawnRocket()` без владельца | Нужны `launchFor(player)` / `spawnRocket(owner, aim…)`, иначе гость будет стрелять в курсор хоста |
| `engine.ts:720-785` | `fireSalvo()` берёт `this.cursor` и `f.lockedId` | Нужен `fireSalvoFor(player)`; истребитель один и общий |
| `engine.ts:3788-3789` | В chase ракета летит в `this.cursor` | Для 2P — в курсор **противника** владельца ракеты |
| `engine.ts:3357-3403` | `spawnRocket()` спавнит у края, избегая только локального курсора | Учитывать оба курсора; владелец — параметр |
| `engine.ts:3220-3265` | `addObject/removeAt` не версионируют сцену | Нужен `sceneSeq`, иначе гость не узнает о разрушении/постановке |
| `engine.ts:3475-3486` | `damage()` меняет `hp` и может удалить объект | HP-дельты в каждом снапшоте + `bumpScene()` при удалении |
| `engine.ts:3420-3473` | `explode()` — чистая визуалка + `audio.boom()` | Идеальная точка для сетевого FX-события `boom` |
| `audio.ts` | `boom()/whoosh()/sputter()` **без координат**, `blip/lock/steam/ciws/waveAlarm` — без пространственных данных | Пространственные FX шлём явно из движка, «плоские» звуки — через tap |
| `engine.ts:690-716` | `destroy()` останавливает RAF, `ResizeObserver`, audio | Сюда же — отписка tap и сброс сетевых полей |
| `scripts/verify-*.mjs` | Тесты создают движок через `Object.create(RocketEngine.prototype)` и вручную заполняют ~40 полей | **Новые поля будут `undefined` в тестах** → все сетевые чтения обязаны быть терпимыми (`this.netRole === 'guest'`, `??`, `?.`) |
| `frontend/package.json` | Нет `peerjs`, нет `lint`-скрипта; build = `tsc -b && vite build`; есть `vite-plugin-pwa` | `peerjs` ставим в `dependencies`; peerjs-чанк попадёт в precache PWA |
| `.github/workflows/deploy.yml` | Pages собирает статику | Никаких изменений в деплое не требуется |

---

## 3. Ответы на капканы №1–5

### Капкан 1. Нормализация координат между разными экранами

**Решение:** ввести «поле» (field) и «вьюпорт» (CSS).

- Хост при старте комнаты фиксирует поле: `NET_FIELD_W = 1600`, `NET_FIELD_H = 900` (16:9). Поле не меняется при ресайзе и не зависит от DPR.
- `this.width/height` в сетевом режиме = размеры **поля**; в соло — как сейчас (CSS-пиксели).
- В `resize()` считаем:
  ```ts
  cssW/cssH = размеры контейнера
  scale = min(cssW / fieldW, cssH / fieldH)
  view = { scale, x: (cssW - fieldW*scale)/2, y: (cssH - fieldH*scale)/2, cssW, cssH }
  ```
  При соло `field = css`, `scale = 1`, `x = y = 0` → поведение не меняется.
- `screenToWorld()`:
  ```ts
  fx = (x - view.x) / view.scale
  fy = (y - view.y) / view.scale
  ```
  Ввод и снапшоты всегда в координатах поля. Letterbox-полосы заполняются фоном темы.
- `render()`: фон на весь вьюпорт, затем `translate(view.x, view.y); scale(view.scale)` и существующая отрисовка поля. `buildBackground()` рисует в размерах поля.
- Гость шлёт `cursor` в полевых координатах; хост клампит их в `[0, fieldW/H]`.
- Частицы/сцена остаются в полевых координатах; количество `dust` при ресайзе не зависит от сети (косметика).
- DPR уже ограничен `min(dpr,2)` — не трогаем.

**Крайние случаи:** портретная ориентация (поле вписывается по ширине, сверху/снизу полосы), ресайз во время игры (поле не меняется), свёрнутое окно (`rect=0` → защита `Math.max(1, …)` уже есть).

---

### Капкан 2. Изолированный `NetworkManager` и полный teardown

**Решение:** три слоя, каждый можно убить независимо.

1. `net/protocol.ts` — только типы, константы, валидаторы, `fitField()`, `sanitizeName()`, `mergeHostSettings()`. Никаких DOM/PeerJS — импортируется тестами в Node.
2. `net/NetworkManager.ts` — **вся** работа с PeerJS. Наружу отдаёт колбэки:
   ```ts
   type NetworkEvents = {
     onStatus(s: NetStatus): void;
     onGuestJoin(name: string): void;
     onGuestLeave(reason: string): void;
     onHostLeave(reason: string): void;
     onClientMessage(msg: NetClientMessage): void;
     onHostMessage(msg: NetHostMessage): void;
     onError(message: string): void;
   };
   ```
   API: `host(code, name)`, `join(code, name)`, `sendToHost(msg)`, `sendToGuest(msg)`, `closeGuest()`, `destroy()`.
3. `net/NetSession.ts` — клей: таймеры снапшотов/FX, троттлинг ввода, ключевые кадры сцены, версия протокола. Движок о PeerJS не знает вообще.

**Порядок teardown (идемпотентный, вызывается и при «Выйти из сети», и в `useEffect` cleanup, и при `beforeunload`):**
```
stopped = true
clearInterval(snapshotTimer); clearInterval(fxTimer); clearInterval(pingTimer); clearTimeout(reconnectTimer)
engine.setNetSinks(null)
conn?.off(...)  // все обработчики
try { conn?.close() } catch {}
conn = null
peer?.off(...)
try { peer?.destroy() } catch {}   // destroy сам закрывает коннекты
peer = null
role = 'idle'; code = null; guestName = null
```
- Никаких «висящих» `setTimeout` после destroy: все таймеры хранятся в одном объекте и чистятся одной функцией.
- `PeerJS` может кинуть `unavailable-id`/`peer-unavailable` асинхронно после закрытия — все колбэки проверяют `if (this.stopped) return`.
- React-эффект: сессия создаётся **после** движка и уничтожается **до** `engine.destroy()`. На случай async-импорта `peerjs` — счётчик поколений (`generation++`), чтобы поздний `new Peer()` не воскрес после размонтирования (актуально для StrictMode в dev).
- `RocketCanvas` не хранит `Peer` в состоянии React, только `useRef`, чтобы ререндеры не влияли на сеть.

---

### Капкан 3. FX/звук: только от хоста, гость не симулирует

**Решение:** два канала событий.

- **Пространственные FX** движок эмитит явно (у хоста):
  - `explode(x,y,power,wood,metal)` → `{kind:'boom', x,y,power,wood,metal}`;
  - `spawnRocket()` (наземный пуск) → `{kind:'launch', x,y}`;
  - `cutEngine(r)` → `{kind:'sputter', x,y}`.
- **«Плоские» звуки** — через tap в `RocketAudio`:
  ```ts
  type AudioEvent =
    | { type:'blip'; freq:number }
    | { type:'lock' } | { type:'steam' } | { type:'ciws' } | { type:'waveAlarm' };
  setTap(fn: ((e: AudioEvent) => void) | null): void
  ```
  Tap вызывается **в самом начале** методов, до проверки `muted`, иначе mute хоста заглушит гостя. `boom/whoosh/sputter` в tap **не входят** — они уже покрыты пространственными событиями, иначе будет двойной звук.
- Хост копит FX в массив и отправляет раз в 50 мс батчем, максимум 24 события (лишние `blip` отбрасываются). Гость в `applyNetFx`:
  - `boom` → `spawnExplosionFx()` (вынесенная из `explode` визуальная часть) + `audio.boom(power)`;
  - `launch` → `puff` + `audio.whoosh()`;
  - `sputter` → `puff` + `audio.sputter()`;
  - `sfx` → соответствующий метод `audio`.
- Мьют гостя применяется локально (`audio.setMuted` из его настроек) — хост на это не влияет.
- Частицы гостя не синхронизируются: он рождает их из FX и из собственного `updateGuest` (шлейфы ракет, дым обломков). Это косметика, лимит `MAX_PARTICLES` не меняется.
- Порядок гарантирован (data channel reliable+ordered), потерь нет; seq у снапшотов — только для диагностики/устаревших пакетов.

---

### Капкан 4. ID комнаты: префикс, коллизии, `unavailable-id`

**Решение:**

- PeerJS-ID хоста: `rocket-lab-v1-<code>`.
- `<code>`: 5 символов из алфавита `abcdefghjkmnpqrstuvwxyz23456789` (без `0/o/1/i/l`), ~33.5 млн комбинаций; ввод нормализуется `toLowerCase()`, пробелы/дефисы вырезаются.
- UI показывает код как есть, кнопка «Копировать ссылку» формирует
  `${location.origin}${location.pathname}?room=<code>` (учитывает `base` Vite/Pages).
- На старте `?room=` **подставляется** в поле «Присоединиться», но автоподключения нет (нужен жест пользователя для audio unlock и чтобы не подключаться случайно).
- `peer.on('error')`:
  - `unavailable-id` → до 3 попыток сгенерировать новый код, сообщение «Код занят, пробуем другой»;
  - `peer-unavailable` → «Комната не найдена. Проверьте код.»;
  - `network/server-error/socket-error/socket-closed` → «Нет связи с сигнальным сервером»;
  - `webrtc/negotiation-failed` → «Не удалось установить P2P-канал (NAT/файрвол)»;
  - `browser-incompatible` → «Браузер не поддерживает WebRTC»;
  - `navigator.onLine === false` — предпроверка без создания Peer.
- Один гость: при втором подключении хост отвечает `bye` и закрывает соединение; в UI — «Комната занята».
- В `metadata` соединения и в `hello/welcome` передаётся `NET_PROTOCOL_VERSION`; при несовпадении — понятная ошибка и закрытие (защита от старого кэша Pages).
- Имя: `sanitizeName` (trim, 20 символов, без control-char), по умолчанию `Пилот-XX`.

---

### Капкан 5. Синхронизация настроек и режима хост → гость

**Решение:**

- `NetSettings` — явный `Pick<Settings, …>` **без** локальных предпочтений:
  - синхронизируются: `mode` (только `chase|build`), `speed, agility, maxRockets, scale, trail, turbulence, power, glow, launchDelay, respawnDelay, auto, fuelOn, fuel, drag, wreckLife, collisions, theme`, все поля истребителя (`fighterEnabled, fighterSpeed, fighterTurn, fighterScale, salvoSize, salvoDelay, ignitionDelay, ejectImpulse, ejectDrop, reloadTime, autoPatrol, showLock`), `guide/reticle` **не** синхронизируются;
  - остаются локальными: `muted`, `tool`, `wallVertical`, `guide`, `reticle`, `showFuel`.
- При входе гость получает `welcome.settings`, применяет через `setSettings(mergeHostSettings(host, local))`, где локальные поля берутся из `local`. Ответ `settingsAck` не нужен: `welcome` — единственный источник.
- Любое изменение `NetSettings` хостом → сообщение `settings` + **полный ключевой кадр сцены** (смена режима/темы/истребителя может пересобрать сцену).
- Гость не может менять режим: в `RocketCanvas` переключатель режима заблокирован, в движке `setMode`/`applyMode` игнорируются при `role === 'guest'`. Настройки в панели у гостя либо скрыты, либо `disabled` с подписью «Управляет хост».
- Пауза: хост `P` → `paused` в снапшоте; у гостя чип «ПАУЗА ХОСТА», свой `P` заблокирован.
- Счёт chase: `hits` становится парой `[p1, p2]`; в HUD гость видит «Вы / Хост». Соло — прежний `hits`.
- Сброс сцены у гостя невозможен (кнопки `clear/scatter/restart` заблокированы и в React, и в движке).
- Тема синхронизируется, чтобы цвета взрывов/фона совпадали; если хотите оставить гостю свою тему — это одно поле, легко исключить (вопрос ниже).

---

## 4. Протокол (TypeScript, эскиз типов — не финальный код)

`frontend/src/rocket/net/protocol.ts`:

```ts
export type NetRole = 'solo' | 'host' | 'guest';
export type PlayerId = 'p1' | 'p2';

export const NET_PROTOCOL_VERSION = 1;
export const NET_ROOM_PREFIX = 'rocket-lab-v1-';
export const NET_ROOM_CODE_LEN = 5;
export const NET_SNAPSHOT_HZ = 20;
export const NET_EXPLOSION_SAFE_LIMIT = 64;

export type NetSettings = Pick<Settings,
  | 'mode' | 'speed' | 'agility' | 'maxRockets' | 'scale' | 'trail' | 'turbulence'
  | 'power' | 'glow' | 'launchDelay' | 'respawnDelay' | 'auto' | 'fuelOn' | 'fuel'
  | 'drag' | 'wreckLife' | 'collisions' | 'theme'
  | 'fighterEnabled' | 'fighterSpeed' | 'fighterTurn' | 'fighterScale'
  | 'salvoSize' | 'salvoDelay' | 'ignitionDelay' | 'ejectImpulse' | 'ejectDrop'
  | 'reloadTime' | 'autoPatrol' | 'showLock'
>;

export interface NetRocketState {
  id: number; x: number; y: number; a: number; s: number;
  f: number;          // powered ? fuel : 0 (finite clamp)
  p: 0 | 1;           // powered
  i: 0 | 1;           // igniting
  d: number;          // drift
  w: PlayerId;        // owner
  h: 0 | 1;           // is fighter rocket
}

export interface NetFighterState {
  x: number; y: number; a: number; b: number; s: number;
  lockedId: number | null;
  hp: { side: 'left' | 'right' | 'center'; loaded: 0 | 1; reloading: number }[];
}

export interface NetSnapshot {
  v: number; seq: number; t: number;
  sceneSeq: number;
  paused: boolean;
  cursor: [number, number, 0 | 1];        // x, y, inside
  rockets: NetRocketState[];
  fighter: NetFighterState | null;
  hp: [id: number, hp: number][];          // дельты с прошлого снапшота
  hits: [number, number];
}

export type NetClientCommand =
  | { action: 'cursor'; x: number; y: number; inside: boolean }
  | { action: 'down'; x: number; y: number; button: 0 | 2; tool: PlaceTool; vertical: boolean }
  | { action: 'launch' }
  | { action: 'salvo' }
  | { action: 'lock'; id: number | null }
  | { action: 'reload' }
  | { action: 'ping'; t: number };

export type NetFx =
  | { kind: 'boom'; x: number; y: number; power: number; wood: number; metal: boolean }
  | { kind: 'launch'; x: number; y: number }
  | { kind: 'sputter'; x: number; y: number }
  | { kind: 'sfx'; sfx: 'blip'; freq: number }
  | { kind: 'sfx'; sfx: 'lock' | 'steam' | 'ciws' | 'waveAlarm' };

export type NetClientMessage =
  | { type: 'hello'; v: number; name: string }
  | { type: 'cmd'; cmd: NetClientCommand }
  | { type: 'resync' }
  | { type: 'pong'; t: number };

export type NetHostMessage =
  | { type: 'welcome'; v: number; name: string; settings: NetSettings; snapshot: NetSnapshot }
  | { type: 'state'; snapshot: NetSnapshot }
  | { type: 'scene'; seq: number; from: number; total: number; objects: NetSceneObject[] }
  | { type: 'fx'; events: NetFx[] }
  | { type: 'settings'; settings: NetSettings }
  | { type: 'ping'; t: number }
  | { type: 'bye'; reason: string };
```

Валидация на хосте (гость — недоверенная сторона): проверка формы сообщения, `Number.isFinite`, кламп координат, лимит 120 команд/с, `button ∈ {0,2}`, `tool` из белого списка, `id` — целое, `name` — после `sanitizeName`, игнор неизвестных `type`, лимит размера `objects` в ключевом кадре (чанки по 200).

---

## 5. Пошаговый план реализации

### Шаг 0. Зависимости и скрипты

- `cd frontend && npm i peerjs@^1.5.5` (в `dependencies`, не dev).
- В `frontend/package.json` добавить `"verify:net": "node scripts/verify-net.mjs"`.
- Ничего в `vite.config.ts` менять не планируем: PeerJS 1.5.5 — браузерный ESM, Vite его соберёт. **Контингенция:** если при запуске появится `global is not defined`, добавить `define: { global: 'globalThis' }` (только тогда, отдельным маленьким коммитом).
- `peerjs` грузится **динамически** внутри `NetworkManager`, поэтому начальный бандл не растёт; чанк попадёт в precache PWA (glob `js`).

### Шаг 1. `net/protocol.ts` (новый)

- Типы выше, константы, `createRoomCode()`, `normalizeRoomCode()`, `isRoomCode()`, `sanitizeName()`, `fitField(cssW,cssH,fieldW,fieldH)`, `fieldToScreen/screenToField`, `pickNetSettings()`, `mergeHostSettings(host, local)`, `clampCommand()`.
- Без импортов рантайма из DOM. `crypto.getRandomValues` с fallback на `Math.random` (Node-тесты).

### Шаг 2. `rocket/audio.ts`

- Добавить `export type AudioEvent` и `setTap(fn)`.
- В начало `blip`, `lock`, `steam`, `ciws`, `waveAlarm` вставить `this.tap?.({...})` **до** проверки `muted`.
- `boom/whoosh/sputter` не трогаем (их шлём из движка с координатами).

### Шаг 3. `rocket/engine.ts` — движок (самый большой шаг)

**3.1. Поля и терпимость к тестам**

После `cursor` (`engine.ts:284`):
```ts
private netRole: NetRole = 'solo';
private localPlayer: PlayerId = 'p1';
private netSinks: NetSinks | null = null;
private remoteCursor = { x: 0, y: 0, inside: false, known: false };
private netHits: Record<PlayerId, number> = { p1: 0, p2: 0 };
private sceneSeq = 0;
private netHpDirty = new Map<number, number>();
private netField: { w: number; h: number } | null = null;
private view = { scale: 1, x: 0, y: 0, cssW: 0, cssH: 0 };
private autoOwner: PlayerId = 'p1';
```
Плюс приватные помощники `isGuest()`, `isHost()`, `isNet()`, `role()` — все читают `this.netRole === 'guest'` (при `undefined` из `Object.create` → `false`), а массивы/объекты берутся через `??`/`??=`. Это критично: существующие `verify-*.mjs` не знают о новых полях.

**3.2. Публичный сетевой API**
```ts
setNetRole(role: NetRole, local?: PlayerId): void
setNetSinks(sinks: NetSinks | null): void
setNetField(w: number, h: number): void
clearNetField(): void
createSnapshot(): NetSnapshot
createSceneKeyframe(): NetSceneKeyframe
applyNetSnapshot(s: NetSnapshot): void
applyNetScene(f: NetSceneKeyframe): void
applyNetFx(events: NetFx[]): void
applyNetCommand(cmd: NetClientCommand): void
getNetRole(): NetRole
getLocalPlayer(): PlayerId
```
`NetSinks`:
```ts
interface NetSinks {
  onCursor(x: number, y: number, inside: boolean): void;
  onCommand(cmd: NetClientCommand): void;
  onFx(events: NetFx[]): void;
}
```
`setNetRole`:
- guest: `localPlayer='p2'`, `remoteCursor` = курсор хоста (придёт снапшотом), `netHits={0,0}`, `paused=false`, `netField` уже задан;
- host: `localPlayer='p1'`, сброс `netHits`, `sceneSeq++`, полный ключевой кадр отдаст `NetSession`;
- solo: `localPlayer='p1'`, `clearNetField()`, `netSinks=null`.

**3.3. Ввод**
- `screenToWorld` — формула letterbox из капкана 1.
- `pointerMove`: обновляет локальный курсор; если guest → `netSinks?.onCursor(fieldX, fieldY, true)` (троттлинг в `NetSession`, 30 Гц).
- `pointerLeave`: guest → `onCursor(..., false)`; локально `firing=false`.
- `pointerDown`: guest → `onCursor`, затем `onCommand({action:'down', x, y, button, tool, vertical})` и `return` — **никакой локальной симуляции**.
- Рефакторинг: тело `pointerDown` (ветки range/defense/chase/build) → `private handlePointerAt(x, y, button, owner, tool, vertical)`.
  - host P1: `handlePointerAt(x,y,button,'p1', s.tool, s.wallVertical)`;
  - host для гостя: `handlePointerAt(x,y,button,'p2', cmd.tool, cmd.vertical)`;
  - `placeAt` получает `(x,y,tool,vertical)`; `audio.blip` остаётся, tap сам отправит звук гостю.
- `launch()`: guest → `onCommand({action:'launch'})`; host → `launchFor(this.localPlayer)`.
  Внутри `launchFor(player)` те же проверки лимитов/пустой сцены, но `spawnRocket(player, aimX, aimY)`, где `aim` = курсор **владельца** (`cursorFor(player)`).
- `fireSalvo()`: guest → `{action:'salvo'}`; host → `fireSalvoFor(player)`; `fireSalvoFor` использует `cursorFor(player)` вместо `this.cursor`, `f.lockedId` общий.
- `lockTarget`, `reloadAllHardpoints`: guest → команды; host применяет.
- Мутирующие кнопки (`scatter`, `clearObjects`, `undoClear`, `applyMode`) при guest — `return` + тост «Управляет хост».

**3.4. Версия сцены**
- `private bumpScene() { this.sceneSeq++; }`
- Вызовы: `addObject`, `removeAt`, `clearObjects`, `undoClear`, `scatter`, `applyMode`, `setSettings` при смене `fighterEnabled`/`theme`, удаление объекта в `damage`, `seedScene` (через `addObject`).
- `damage`: `this.netHpDirty.set(o.id, o.hp)`; при `hp<=0` — `bumpScene()`.
- `createSceneKeyframe()` возвращает `{v, seq, objects: objects.map(...)}` (id/kind/x/y/w/h/hp/maxHp) — без `born/flash`; гость ставит `flash=0`, `born=this.time`.
- `applyNetScene`: заменяет `objects` (или дополняет чанками), ставит `nextId = max(id)+1`, сбрасывает `netHpDirty`, `sceneSeq = seq`.
- `createSnapshot()`:
  - `seq++`, `t=this.time`, `sceneSeq`, `paused`, `hits:[...]`, `cursor` локального игрока;
  - `rockets: this.rockets.map(...)` (все поля из `NetRocketState`, `fuel` клампится, `Infinity → -1` или отдельный флаг; для гостя `Infinity` в JSON станет `null` — **нельзя**, используем `f: Number.isFinite(r.fuel) ? r.fuel : -1`);
  - `fighter` (x,y,angle,bank,speed,lockedId, hardpoints);
  - `hp` — дренаж `netHpDirty`.
- `applyNetSnapshot` (guest):
  - обновляет `remoteCursor` (курсор хоста);
  - обновляет `hits`, `paused` (для чипа), `netHits`;
  - обновляет/создаёт ракеты по `id`; отсутствующие в снапшоте — удаляет (кроме локальных частиц);
  - `hp`-дельты: находит объект, ставит `hp`, `flash=1` при уменьшении; если объект не найден — игнор (ключевой кадр ещё в пути);
  - `fighter` — в `this.netFighterTarget` для интерполяции;
  - `sceneSeq` сохраняет; если он больше применённого и ключевой кадр не пришёл за 1 с → `resync` (через sink `onCommand`? отдельный sink `onResync()` или `onCommand({action:'resync'})`; протокол уже содержит `resync` — добавим sink `onResync`).

**3.5. Chase 1×1**
- `cursorFor(player)`: p1 → `this.cursor`, p2 → `this.remoteCursor`.
- В `update` (≈`engine.ts:3788`): `const aim = this.netRole === 'solo' ? this.cursor : this.cursorFor(r.owner === 'p1' ? 'p2' : 'p1')`.
- Проверка «догнал» (≈`engine.ts:3855`): расстояние до **целевого** курсора (курсора противника владельца). При попадании: `this.netHits[r.owner] += 1` в сетевом режиме, иначе `hitsChase += 1`.
- `spawnRocket` в chase: точка спавна не ближе 200 px к **обоим** курсорам (`ok = dist(p1)>200 && dist(p2)>200`).
- `auto`-спавн: владелец чередуется (`autoOwner`), чтобы у обоих были ракеты.
- `drawGuides` (≈`engine.ts:4182`): для сетевого chase рисовать линию от ракеты к курсору её цели, а не к локальному.
- `drawReticle` (≈`engine.ts:4353`): параметризовать `(t, cursor, color, label)`; локальный — текущий вид, удалённый — тонкий пунктир с подписью имени.
- HUD: добавить `p1Hits/p2Hits` в `HudState` (`engine.ts:60`), заполнять в общем эмиттере; в соло — `[hits,0]`.

**3.6. Гость: обновление и рендер**
- `update(dt)` (`engine.ts:3648`): в начале
  ```ts
  if (this.netRole === 'guest') { this.time += dt; this.updateGuest(dt); return; }
  ```
  `updateGuest`:
  - интерполяция ракет: `x += (target.x - x) * min(1, dt*18)`, угол — `normAngle` с короткой дугой, `px/py` = предыдущая сглаженная позиция;
  - интерполяция истребителя к `netFighterTarget`;
  - `shake` затухает, `booms/particles/popups` живут локально;
  - шлейфы: для powered ракет — свои частицы (как у хоста), для обломков — редкий `puff`, чтобы гость не выглядел «мёртвым»;
  - HUD-эмиттер вызывается с локальным троттлингом 0.15 с (вынести общий блок `engine.ts:3928-4005` в `emitHud()` и вызывать из обоих путей — поведение соло сохранить 1:1).
- `render()` (`engine.ts:5480`): view-transform, ретикулы обоих, `drawGhost` только для локального игрока, истребитель — из синхронизированного состояния, `drawReticle` для обоих.
- `resize()` (`engine.ts:3182`): в сетевом режиме `width/height = netField`, `view` по формуле; объекты не клампить (поле не изменилось), `buildBackground()` — в размерах поля.

**3.7. FX и звук**
- В конструкторе: `this.audio.setTap((e) => this.handleAudioTap(e))`.
- `handleAudioTap`: если host → `netSinks?.onFx([{kind:'sfx', ...}])`; если guest/solo → no-op.
- `explode`: после `audio.boom` → `netSinks?.onFx([{kind:'boom', x, y, power, wood, metal}])` (только host).
- `spawnRocket`: после `audio.whoosh` → `onFx([{kind:'launch', x, y}])`.
- `cutEngine`: после `audio.sputter` → `onFx([{kind:'sputter', x, y}])`.
- `applyNetFx`: boom → визуал + `audio.boom`; launch → `puff` + `audio.whoosh`; sputter → `puff` + `audio.sputter`; sfx → метод audio. Гость `audio.setMuted` из своих настроек.
- `destroy()` (`engine.ts:690`): `this.netSinks = null; this.audio.setTap(null); this.netRole='solo';` (до/после существующей очистки — не важно, главное до `audio.close()` если он есть).

**3.8. Настройки**
- `setSettings(next)` (`engine.ts:314`): если guest — принять только локальные поля (`muted/tool/wallVertical/guide/reticle/showFuel`) и сохранить хостовые `NetSettings`; если host — сравнить `pickNetSettings(prev) !== pickNetSettings(next)` и `bumpScene()` при смене сцены/истребителя/темы; `NetSession` отправит `settings`.
- `setMode`/`applyMode`: guest → игнор.
- `setPaused`: guest → игнор.

### Шаг 4. `net/NetworkManager.ts` (новый)

- Динамический `const { Peer } = await import('peerjs')`; типы `import type { DataConnection, Peer as PeerInstance } from 'peerjs'` (стираются при сборке).
- `host(code, name)`:
  - `new Peer(NET_ROOM_PREFIX + code, { debug: 0 })`;
  - `open` → `onStatus({phase:'waiting', code})`;
  - `connection(conn)` → если уже есть гость или `role!=='host'` → `conn.close()`; иначе `conn.on('open')` → `onGuestJoin(conn.metadata?.name ?? 'Гость')`, `onStatus({phase:'connected'})`; `conn.on('data')` → валидация → `onClientMessage`; `conn.on('close')` → `onGuestLeave`;
  - `error` → маппинг (см. капкан 4); `unavailable-id` → колбэк `onRetryCode()` (NetSession пересоздаёт Peer с новым кодом).
- `join(code, name)`:
  - `new Peer(undefined, { debug: 0 })`; `open` → `conn = peer.connect(NET_ROOM_PREFIX+code, { reliable: true, metadata: { v: NET_PROTOCOL_VERSION, name } })`;
  - `conn.on('open')` → отправить `hello`; `data` → `onHostMessage`; `close/error` → `onHostLeave`.
- `sendToGuest/sendToHost` — проверка `conn?.open`, `try/catch`, при ошибке `onError` и teardown (не оставлять «полуживое» соединение).
- `destroy()` — идемпотентный teardown из капкана 2; `closeGuest()` — только `conn.close()`, Peer остаётся хостить.
- Никакой игровой логики и импортов движка.

### Шаг 5. `net/NetSession.ts` (новый)

Конструктор: `(engine, events)`; внутри `NetworkManager` + таймеры.

- `startHost(name, requestedCode?)`:
  - `code = requestedCode ?? createRoomCode()`; `network.host(code, name)`;
  - на `open`: `engine.setNetField(1600,900); engine.setNetRole('host','p1'); engine.setNetSinks(sinks);` запустить `snapshotTimer` (50 мс), `fxTimer` (50 мс), `pingTimer` (2 с).
- `startGuest(code, name)`:
  - `engine.setNetField(1600,900); engine.setNetRole('guest','p2'); engine.setNetSinks(sinks);`
  - на `welcome`: `engine.setSettings(mergeHostSettings(msg.settings, localSettings))`, `applyNetSnapshot`, запомнить `sceneSeq`, запросить `resync` если нужно; запустить `pingTimer`.
- Входящие:
  - host: `hello` (проверка версии, имени, «один гость») → `welcome` (settings + snapshot + scene_seq), затем **сразу** ключевой кадр сцены чанками по 200 (`scene`), `onStatus(connected)`; `cmd` → `engine.applyNetCommand`; `resync` → `settings` + `scene`; `pong` → RTT.
  - guest: `state` → `applyNetSnapshot`; `scene` → буфер по `seq`/`from`, по завершении `applyNetScene`; `fx` → `applyNetFx`; `settings` → merge; `ping` → `pong`; `bye` → `onHostLeave`.
- Исходящие (host): каждые 50 мс `state`; при изменении `sceneSeq` — новый ключевой кадр (сразу, вне 50 мс); FX-батч каждые 50 мс (≤24); `settings` при изменении `pickNetSettings`.
- Исходящие (guest): `cursor` ≤30 Гц, `down/launch/salvo/lock/reload` — сразу, но не чаще 120/с (лишние отбрасываются), `resync` не чаще 1 раза в 2 с.
- `stop(reason)`: сначала `engine.setNetSinks(null)`, затем `network.destroy()`, таймеры, `engine.setNetRole('solo','p1')`, `engine.clearNetField()`, `onStatus({phase:'idle'})`. Для гостя — тост «Хост отключился», игра остаётся играбельной в соло (сцена/ракеты остаются как есть).
- Поколение (`generation`): все async-колбэки после `stop` игнорируются.

### Шаг 6. `net/NetPanel.tsx` + `net/NetPanel.css` (новые)

Компонент в стиле существующих карточек (`rc-card`, `rc-card--dock`):

- **Соло:** имя (input, 20 симв.), две кнопки «Создать комнату» / «Присоединиться», input кода (5 симв., авто-uppercase), подсказка «Нужен интернет. Одиночная игра работает без сети».
- **Хост, ожидание:** крупный код, «Копировать ссылку» (`navigator.clipboard.writeText`, fallback на `window.prompt`), «Отменить».
- **Хост, подключён:** код, имя гостя, RTT, «Отключить гостя», «Выйти из сети».
- **Гость:** «Комната <code> · хост <name>», RTT, «Выйти».
- **Ошибки:** баннер с текстом из `NetworkManager`, кнопка «Повторить»/«Сменить код».
- Deep link: `useEffect` читает `new URLSearchParams(location.search).get('room')` и подставляет в input (не автоподключает).
- Состояние: `NetUiState { phase, role, code, guestName, hostName, rttMs, error, hostPaused }` — обновляется только по статусным колбэкам (снапшоты в React не идут).

### Шаг 7. `rocket/RocketCanvas.tsx`

- `netRef = useRef<NetSession | null>(null)`, `settingsRef` (уже есть/добавить синхронно с `settings`), `netUi` state, `generationRef`.
- В основном эффекте (после `new RocketEngine(...)`): создать `NetSession` (или лениво при первом действии — решим в реализации; предлагаю **статический импорт NetSession**, PeerJS всё равно ленивый).
- Cleanup: `net.stop()`, `netRef.current = null`, затем `engine.destroy()`.
- Обработчики панели: `onCreate`, `onJoin`, `onCopy`, `onLeave`, `onKick`.
- Блокировки:
  - guest: переключатель режима, `scatter/clear/restart`, настройки (disabled с подписью «Хост»), `P`;
  - host в сети: режим только `chase|build` (range/defense → тост «В сети доступны Охота и Постройка»);
  - при выходе из сети: если хост уходил из сети в `build/chase` — ничего не пересобираем; если гость — сцена остаётся, `setNetRole('solo')` и `clearNetField()` пересчитывает вьюпорт по текущему окну (объекты клампятся в `resize`).
- HUD: при `netUi.role !== 'solo'` показывать счёт «Вы N · Хост M» и чип соединения (● зелёный/жёлтый/красный + RTT).
- `beforeunload` (host) → `netRef.current?.stop('unload')` (не блокирует закрытие).
- Клавиатура: `P/Space/…` — существующие обработчики; guest-команды уходят через движок, дополнительных клавиш не добавляем.

### Шаг 8. `rocket/RocketCanvas.css`

Новые классы: `.rc-net-chip`, `.rc-net-code`, `.rc-net-error`, `.rc-net-row`, `.rc-net-hint`, `.rc-reticle--remote`, `.rc-hud-score--net`, адаптив для узкой панели (код не переносится, кнопки в столбик).

### Шаг 9. `frontend/scripts/verify-net.mjs` (новый)

По образцу `verify-modes.mjs` (Vite `createServer` + `ssrLoadModule('/src/rocket/net/protocol.ts')`), без PeerJS:

1. Код комнаты: длина 5, только разрешённый алфавит, `normalizeRoomCode` приводит регистр/пробелы, 10 000 генераций без коллизий в выборке.
2. `fitField` для 1920×1080, 1024×768, 800×1200: `scale>0`, letterbox симметричен, `screenToField(fieldToScreen(p)) ≈ p` с точностью 1e-6, клик в полосе → координата клампится.
3. `mergeHostSettings`: хостовые поля применяются, `muted/tool/wallVertical/guide/reticle/showFuel` остаются локальными.
4. `sanitizeName`: обрезка, control-chars, пустое имя → дефолт.
5. `clampCommand`: NaN/Infinity/огромные координаты → кламп; неверный `button`/`tool` → отбрасывание.
6. Размер снапшота: собрать вручную 28 ракет + 1 истребитель, `JSON.stringify(snapshot).length < 24_000` (с запасом под 50 мс и медленный канал); ключевой кадр 200 объектов < 32 КБ.
7. `applyNetSnapshot` на «движке из `Object.create`» не обязателен, но полезен smoke: создать движок как в `verify-modes`, вызвать `setNetRole('guest')`, `applyNetSnapshot` с пустым набором — не должно быть исключений (проверка терпимости к `undefined`-полям).

### Шаг 10. Проверки и ручная матрица

Автоматически (из `frontend`):
```powershell
npx tsc -b
npm run build
npx eslint .
npm run verify:net
npm run verify:modes
npm run verify:retarget
npm run verify:defense
```
Ожидание: 0 ошибок TS/ESLint, зелёные существующие и новый скрипт, сборка создаёт отдельный peerjs-чанк.

Ручная матрица (два окна/устройства, HTTPS Pages или `localhost`):
1. Хост создаёт комнату → код, «Копировать ссылку» → второй браузер открывает ссылку, вводит код, имя → подключается.
2. Chase: оба ставят курсор, ракеты летят каждый в чужой курсор; попадания считаются раздельно; счёт совпадает у обоих.
3. Build: гость ставит цель/стену, ПКМ удаляет, пуск ракеты, захват цели истребителем, `Space`-залп — хост видит то же, гость видит объекты/взрывы/HP.
4. Смена настроек хостом (тема, скорость, истребитель) → гость применяет; смена режима → сцена пересобирается у обоих.
5. Пауза хостом → у гостя чип «ПАУЗА ХОСТА», ввод не ломает сцену.
6. «Выйти из сети» у гостя → хост в ожидании, гость в соло, повторный вход работает.
7. «Выйти из сети» у хоста → гость в соло с тостом, сцена не падает.
8. Закрытие вкладки хоста → гость получает `onHostLeave` (WebRTC close), переходит в соло.
9. Два гостя → второй получает «Комната занята».
10. Неверный код → «Комната не найдена»; код занят → авто-регенерация.
11. Оффлайн (DevTools → Offline) → «Создать/Присоединиться» даёт понятную ошибку, соло работает.
12. Сборка Pages: открыть `https://…/?room=abcde` → код подставлен, автоподключения нет.

---

## 6. Производительность и лимиты

- 20 Гц × ~1.5 КБ снапшот ≈ 30 КБ/с на гостя — безопасно для WebRTC data channel.
- В снапшоте **нет** частиц/обломков/тостов/`popups` — только ракеты, истребитель, HP-дельты, курсоры, счёт.
- Ключевой кадр сцены — только при входе/`resync`/изменении `sceneSeq`, чанками по 200; при 500 объектах это 3 сообщения, не чаще изменений.
- Никаких новых массивов в кадре: `createSnapshot` вызывается 20 раз/с (не 60); интерполяция гостя — O(ракет) ≤ 28.
- `MAX_PARTICLES/MAX_ROCKETS_HARD/MAX_WRECKS/booms` не повышаются; `applyNetFx` уважает текущие лимиты (`booms ≤ 64`, `particles < MAX_PARTICLES`).
- React не получает снапшоты — только статус/RTT (≤1 Гц), поэтому ререндеры панели не влияют на Canvas.
- PeerJS грузится лениво; при соло сетевые модули не создают таймеров.

---

## 7. Отказоустойчивость и откат

- Любая ошибка сети → `stop()` → соло-режим; движок не в «полусевом» состоянии (`netRole='solo'`, `netField=null`, `netSinks=null`, `view` пересчитан).
- Хост не может хостить `range/defense` (кнопки/команды блокируются) — эти режимы остаются офлайн.
- Версия протокола в `metadata` и `hello/welcome`: старый кэш Pages не сможет «наполовину» подключиться.
- Никаких изменений в `deploy.yml`, `vite.config.ts` (кроме contingency `global`), `index.html`.
- Git: по правилам проекта — **без пуша каждого изменения**; финальный коммит/пуш только по вашей отдельной команде.

---

## 8. Чек-лист самоаудита (после реализации)

- [ ] `npx tsc -b` — 0 ошибок.
- [ ] `npm run build` — успешно, peerjs вынесен в отдельный чанк, PWA precache включает его.
- [ ] `npx eslint .` — 0 ошибок (новые файлы соответствуют `eslint.config.js`, без `any`-заглушек).
- [ ] `npm run verify:net`, `verify:modes`, `verify:retarget`, `verify:defense` — все PASS.
- [ ] Соло-режимы `chase/build/range/defense` не изменились (визуально и по HUD); `verify-modes` не правился.
- [ ] В соло нет созданных `Peer`/таймеров; `destroy()` чистит всё.
- [ ] Утечки: после «Выйти из сети» 10 раз подряд в DevTools нет растущих `Peer`/`DataConnection`/таймеров; `peer.destroy()` вызван.
- [ ] StrictMode (dev): двойной mount не оставляет второго Peer и не подключает дважды.
- [ ] Гость не может изменить сцену/режим/настройки хоста; команды клампятся и лимитируются.
- [ ] Снапшот ≤ ~2 КБ при 28 ракетах; ключевой кадр чанкуется; JSON не содержит `Infinity/NaN` (проверка `Number.isFinite`).
- [ ] FPS хоста и гостя не просел относительно соло (замер по HUD `fps` до/после).
- [ ] Мобильный/узкий экран: letterbox, панель сети не перекрывает HUD, код копируется.
- [ ] `?room=` подставляет код, но не подключается автоматически.
- [ ] Ошибки сети показываются человеческим текстом, а не `[object Object]`.

---

## 9. Компромиссы и ограничения (честно)

| Вопрос | Выбор | Почему / альтернатива |
|---|---|---|
| Синхронизация | Хост-авторитет, 20 Гц, интерполяция | Детерминизма нет из-за `Math.random`/`dt`; lockstep невозможен без переписывания симуляции |
| Транспорт | WebRTC data channel (PeerJS cloud signaling) | GitHub Pages без бэкенда; альтернатива — свой сигналинг (сервер/Cloudflare Worker) |
| NAT | STUN по умолчанию | Симметричный NAT/строгий файрвол может потребовать TURN (платно/свой сервер); без TURN часть пар не соединится |
| Игроки | 1 хост + 1 гость | Больше гостей = mesh/relay и другой протокол; не входит в скоуп |
| Режимы | Только `chase` и `build` | `range/defense` завязаны на локальные таймеры волн и не имеют 2P-механик |
| Ввод гостя | Команды, без локального предсказания | Задержка постановки объекта ~50-100 мс; предсказание усложняет откат и не критично |
| Звук | Хост — источник, гость — приёмник | Иначе двойные взрывы и рассинхрон; tap до `muted` |
| Тема | Синхронизируется хостом | Одинаковые цвета FX; можно оставить локальной (1 поле) |
| Сохранение имени | В состоянии сессии | localStorage — отдельная задача, чтобы не расширять скоуп |
| Хост перезагрузил страницу | Комната исчезает, гость → соло | Восстановление состояния хоста потребовало бы снапшота в localStorage/сигналинга |

---

## 10. Что нужно подтвердить перед реализацией

1. **Скоуп режимов:** только `chase` + `build` в сети (range/defense остаются офлайн) — подтверждаете?
2. **Состав:** ровно 2 игрока (1 хост + 1 гость), без зрителей — подтверждаете?
3. **Сигналинг:** публичное облако PeerJS (`0.peerjs.com`) допустимо как внешняя зависимость? Или нужен свой сигналинг/TURN сразу?
4. **Права гостя:** гость **не** меняет режим/настройки/сцену (только играет) — согласны?
5. **Счёт chase:** раздельные попадания «Вы / Хост» — или общий счётчик, как сейчас?
6. **Тема:** синхронизировать гостю тему хоста — или оставить гостю локальную?
7. **Код комнаты:** 5 случайных символов + возможность ввести свой (4–10) — или только случайный?
8. **Имя:** редактируемое в панели, без сохранения между сессиями — ок?

Если план подходит — **переключите режим на Act mode**, и я реализую шаги 0–9, затем прогоню `npx tsc -b`, `npm run build`, ESLint и все `verify:*`, после чего отчитаюсь по чек-листу. Если по пунктам 10 есть правки — напишите их, скорректирую план до начала кода.