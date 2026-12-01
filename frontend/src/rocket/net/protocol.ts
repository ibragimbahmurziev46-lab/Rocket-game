/*
 * Сетевой протокол Rocket Lab (PeerJS/WebRTC).
 *
 * Хост авторитетен: он считает физику, сцену, счёт и рассылает 20 Гц снимки.
 * Гость присылает только команды (курсор/клик/пуск/захват), интерполирует
 * снимки и локально дорисовывает эффекты, полученные событиями onFx.
 *
 * Файл намеренно не зависит от DOM и PeerJS: его импортирует и движок,
 * и node-проверка scripts/verify-net.mjs.
 */
import { DEFAULTS, type Mode, type ObjKind, type PlaceTool, type Settings } from '../config';

export const NET_PROTOCOL_VERSION = 1;
export const NET_ROOM_PREFIX = 'rocket-lab-v1-';
export const NET_ROOM_CODE_LEN = 5;
export const NET_ROOM_CODE_MIN = 4;
export const NET_ROOM_CODE_MAX = 10;
export const NET_SNAPSHOT_HZ = 20;
export const NET_SNAPSHOT_MS = 1000 / NET_SNAPSHOT_HZ;
export const NET_FIELD_W = 1600;
export const NET_FIELD_H = 900;
export const NET_MAX_NAME = 20;
export const NET_MAX_OBJECTS = 1200;
export const NET_SCENE_CHUNK = 200;
export const NET_MAX_FX_PER_MESSAGE = 48;
export const NET_MAX_COMMANDS_PER_SEC = 240;
export const NET_CURSOR_MIN_MS = 32;

export type NetMode = Extract<Mode, 'chase' | 'build'>;
export type NetRole = 'solo' | 'host' | 'guest';
export type NetPhase =
  | 'idle'
  | 'opening'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'error';

export interface NetStatus {
  role: NetRole;
  phase: NetPhase;
  code: string | null;
  rttMs: number | null;
  hostName: string | null;
  guestName: string | null;
  error: string | null;
  hostPaused: boolean;
}

export const NET_IDLE_STATUS: NetStatus = {
  role: 'solo',
  phase: 'idle',
  code: null,
  rttMs: null,
  hostName: null,
  guestName: null,
  error: null,
  hostPaused: false,
};

const THEME_KEYS = ['neon', 'magma', 'plasma', 'emerald'] as const;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(value, min, max, fallback));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/* ---------- комната и имена ---------- */

export function createRoomCode(length = NET_ROOM_CODE_LEN): string {
  const len = Math.max(NET_ROOM_CODE_MIN, Math.min(NET_ROOM_CODE_MAX, Math.floor(length) || NET_ROOM_CODE_LEN));
  let code = '';
  for (let i = 0; i < len; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, NET_ROOM_CODE_MAX);
}

export function isRoomCode(raw: unknown): boolean {
  const code = normalizeRoomCode(raw);
  return code.length >= NET_ROOM_CODE_MIN && code.length <= NET_ROOM_CODE_MAX;
}

export function toPeerId(code: string): string {
  return NET_ROOM_PREFIX + normalizeRoomCode(code);
}

export function peerIdToCode(peerId: unknown): string | null {
  if (typeof peerId !== 'string' || !peerId.startsWith(NET_ROOM_PREFIX)) return null;
  const code = normalizeRoomCode(peerId.slice(NET_ROOM_PREFIX.length));
  return isRoomCode(code) ? code : null;
}
/* ---------- настройки, которые диктует хост ---------- */

export type NetSettings = Omit<Pick<Settings,
  | 'mode' | 'speed' | 'agility' | 'maxRockets' | 'scale' | 'trail' | 'turbulence'
  | 'power' | 'glow' | 'launchDelay' | 'respawnDelay' | 'auto' | 'fuelOn' | 'fuel'
  | 'drag' | 'wreckLife' | 'collisions' | 'theme' | 'tool' | 'wallVertical'
  | 'fighterEnabled' | 'fighterSpeed' | 'fighterTurn' | 'fighterScale'
  | 'salvoSize' | 'salvoDelay' | 'ignitionDelay' | 'ejectImpulse' | 'ejectDrop'
  | 'reloadTime' | 'autoPatrol' | 'showLock'
>, 'mode'> & { mode: NetMode };

export function pickNetSettings(s: Settings): NetSettings {
  return {
    mode: s.mode === 'build' ? 'build' : 'chase',
    speed: s.speed,
    agility: s.agility,
    maxRockets: s.maxRockets,
    scale: s.scale,
    trail: s.trail,
    turbulence: s.turbulence,
    power: s.power,
    glow: s.glow,
    launchDelay: s.launchDelay,
    respawnDelay: s.respawnDelay,
    auto: s.auto,
    fuelOn: s.fuelOn,
    fuel: s.fuel,
    drag: s.drag,
    wreckLife: s.wreckLife,
    collisions: s.collisions,
    theme: s.theme,
    tool: s.tool,
    wallVertical: s.wallVertical,
    fighterEnabled: s.fighterEnabled,
    fighterSpeed: s.fighterSpeed,
    fighterTurn: s.fighterTurn,
    fighterScale: s.fighterScale,
    salvoSize: s.salvoSize,
    salvoDelay: s.salvoDelay,
    ignitionDelay: s.ignitionDelay,
    ejectImpulse: s.ejectImpulse,
    ejectDrop: s.ejectDrop,
    reloadTime: s.reloadTime,
    autoPatrol: s.autoPatrol,
    showLock: s.showLock,
  };
}

/*
 * Гость применяет «сетевые» поля хоста, но сохраняет свои локальные
 * предпочтения: звук, направляющую, прицел и индикатор топлива.
 * Инструмент постройки и ориентация стены остаются локальными: гость сам
 * выбирает, что строить, и отправляет выбор в команде клика.
 */
export function mergeHostSettings(host: NetSettings, local: Settings): Settings {
  return {
    ...local,
    ...host,
    mode: host.mode,
    muted: local.muted,
    guide: local.guide,
    reticle: local.reticle,
    showFuel: local.showFuel,
    // Инструмент постройки и ориентация стены у каждого игрока свои:
    // гость выбирает их локально, а хост получает их в команде клика.
    tool: local.tool,
    wallVertical: local.wallVertical,
  };
}

export function sanitizeNetSettings(raw: unknown, fallback: Settings): NetSettings {
  const src = isRecord(raw) ? raw : {};
  const n = (key: keyof Settings, min: number, max: number): number =>
    clampNumber(src[key], min, max, fallback[key] as number);
  const b = (key: keyof Settings): boolean =>
    bool(src[key], fallback[key] as boolean);
  const theme = THEME_KEYS.includes(src.theme as (typeof THEME_KEYS)[number])
    ? (src.theme as NetSettings['theme'])
    : fallback.theme;
  return {
    mode: src.mode === 'build' ? 'build' : 'chase',
    speed: n('speed', 30, 900),
    agility: n('agility', 30, 900),
    maxRockets: n('maxRockets', 1, 12),
    scale: n('scale', 0.3, 3),
    trail: n('trail', 20, 600),
    turbulence: n('turbulence', 0, 200),
    power: n('power', 0.2, 4),
    glow: n('glow', 0, 100),
    launchDelay: n('launchDelay', 0, 8),
    respawnDelay: n('respawnDelay', 0, 8),
    auto: b('auto'),
    fuelOn: b('fuelOn'),
    fuel: n('fuel', 0.2, 60),
    drag: n('drag', 0, 2),
    wreckLife: n('wreckLife', 0.5, 60),
    collisions: b('collisions'),
    theme,
    tool: src.tool === 'wall' || src.tool === 'erase' ? src.tool : 'target',
    wallVertical: b('wallVertical'),
    fighterEnabled: b('fighterEnabled'),
    fighterSpeed: n('fighterSpeed', 30, 600),
    fighterTurn: n('fighterTurn', 10, 400),
    fighterScale: n('fighterScale', 0.3, 3),
    salvoSize: n('salvoSize', 1, 12),
    salvoDelay: n('salvoDelay', 0, 2),
    ignitionDelay: n('ignitionDelay', 0, 3),
    ejectImpulse: n('ejectImpulse', 0, 600),
    ejectDrop: n('ejectDrop', 0, 900),
    reloadTime: n('reloadTime', 0, 20),
    autoPatrol: b('autoPatrol'),
    showLock: b('showLock'),
  };
}


export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Пилот';
  const name = raw
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NET_MAX_NAME);
  return name || 'Пилот';
}

/* ---------- состояние, снимки, сцена ---------- */

/* [id, x, y, angle, speed, powered, fuel, maxFuel, life, drift, owner, hardpoint, igniting] */
export type NetRocketState = [
  number, number, number, number, number, 0 | 1,
  number, number, number, number, 1 | 2, 0 | 1, 0 | 1,
];

export type NetFighterState = {
  x: number;
  y: number;
  a: number;
  b: number;
  s: number;
  locked: number | null;
  /* [side, loaded, reload] */
  hp: [0 | 1 | 2, 0 | 1, number][];
};

export interface NetSnapshot {
  t: number;
  mode: NetMode;
  paused: boolean;
  scene: number;
  hits: [number, number];
  cursor: [number, number, 0 | 1];
  rockets: NetRocketState[];
  fighter: NetFighterState | null;
  hp: [number, number][];
}

export interface NetSceneObject {
  id: number;
  k: ObjKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  mhp: number;
}

export interface NetSceneKeyframe {
  v: number;
  seq: number;
  objects: NetSceneObject[];
}

export type NetFx =
  | { k: 'boom'; x: number; y: number; p: number; w?: number; m?: 0 | 1 }
  | { k: 'whoosh'; x: number; y: number }
  | { k: 'sputter'; x: number; y: number }
  | { k: 'blip'; f: number }
  | { k: 'lock' }
  | { k: 'wave' }
  | { k: 'ciws' }
  | { k: 'steam' };

export type NetClientCommand = {
  action: 'down' | 'launch' | 'salvo' | 'lock' | 'reload';
  x?: number;
  y?: number;
  button?: number;
  tool?: PlaceTool;
  vertical?: boolean;
  id?: number | null;
};

export type NetClientMessage =
  | { type: 'hello'; v: number; name: string }
  | { type: 'cursor'; x: number; y: number; i: 0 | 1 }
  | { type: 'cmd'; cmd: NetClientCommand }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number }
  | { type: 'resync'; scene: number };

export type NetHostMessage =
  | { type: 'welcome'; v: number; name: string; settings: NetSettings; snapshot: NetSnapshot }
  | { type: 'scene'; v: number; seq: number; from: number; total: number; objects: NetSceneObject[] }
  | { type: 'state'; snapshot: NetSnapshot }
  | { type: 'fx'; events: NetFx[] }
  | { type: 'settings'; settings: NetSettings }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number }
  | { type: 'bye'; reason: string };

/* Колбэки движка наружу: движок не знает про PeerJS. */
export interface NetSinks {
  onCursor?(x: number, y: number, inside: boolean): void;
  onCommand?(cmd: NetClientCommand): void;
  onSettings?(settings: NetSettings): void;
  onFx?(events: NetFx[]): void;
}

/* ---------- геометрия поля ---------- */

export interface NetView {
  scale: number;
  x: number;
  y: number;
  cssW: number;
  cssH: number;
}

/* Письмо бокса 16:9 в произвольный контейнер без обрезки поля. */
export function fitField(cssW: number, cssH: number, fieldW = NET_FIELD_W, fieldH = NET_FIELD_H): NetView {
  const w = Math.max(1, Number.isFinite(cssW) ? cssW : 1);
  const h = Math.max(1, Number.isFinite(cssH) ? cssH : 1);
  const fw = Math.max(1, Number.isFinite(fieldW) ? fieldW : NET_FIELD_W);
  const fh = Math.max(1, Number.isFinite(fieldH) ? fieldH : NET_FIELD_H);
  const scale = Math.min(w / fw, h / fh);
  return { scale, x: (w - fw * scale) / 2, y: (h - fh * scale) / 2, cssW: w, cssH: h };
}

/* ---------- валидация сообщений ---------- */

const MAX_ROCKETS_NET = 64;
const MAX_HP_PAIRS = NET_MAX_OBJECTS;
const MAX_HP_PAIR = 1200;

export function parseNetMessage(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function sanitizeSnapshot(raw: unknown): NetSnapshot | null {
  if (!isRecord(raw)) return null;
  const mode: NetMode = raw.mode === 'build' ? 'build' : 'chase';
  const cursorRaw = Array.isArray(raw.cursor) ? raw.cursor : [];
  const hitsRaw = Array.isArray(raw.hits) ? raw.hits : [];
  const rocketsRaw = Array.isArray(raw.rockets) ? raw.rockets.slice(0, MAX_ROCKETS_NET) : [];
  const rockets: NetRocketState[] = [];
  for (const item of rocketsRaw) {
    if (!Array.isArray(item) || item.length < 13) continue;
    const id = clampInt(item[0], 0, 1e9, -1);
    if (id < 0) continue;
    rockets.push([
      id,
      clampNumber(item[1], -4000, 4000, 0),
      clampNumber(item[2], -4000, 4000, 0),
      clampNumber(item[3], -1000, 1000, 0),
      clampNumber(item[4], 0, 5000, 0),
      item[5] ? 1 : 0,
      clampNumber(item[6], -1, 100000, -1),
      clampNumber(item[7], -1, 100000, -1),
      clampNumber(item[8], 0, 1e6, 0),
      clampNumber(item[9], 0, 1e6, 0),
      item[10] === 2 ? 2 : 1,
      item[11] ? 1 : 0,
      item[12] ? 1 : 0,
    ]);
  }

  let fighter: NetFighterState | null = null;
  if (isRecord(raw.fighter)) {
    const f = raw.fighter;
    const hpRaw = Array.isArray(f.hp) ? f.hp.slice(0, 12) : [];
    const hp: NetFighterState['hp'] = [];
    for (const h of hpRaw) {
      if (!Array.isArray(h)) continue;
      const side = h[0] === 0 || h[0] === 1 || h[0] === 2 ? h[0] : 2;
      hp.push([side, h[1] ? 1 : 0, clampNumber(h[2], 0, 60, 0)]);
    }
    fighter = {
      x: clampNumber(f.x, -4000, 4000, NET_FIELD_W / 2),
      y: clampNumber(f.y, -4000, 4000, NET_FIELD_H / 2),
      a: clampNumber(f.a, -1000, 1000, 0),
      b: clampNumber(f.b, -3, 3, 0),
      s: clampNumber(f.s, 0, 5000, 0),
      locked: typeof f.locked === 'number' && Number.isFinite(f.locked) ? Math.round(f.locked) : null,
      hp,
    };
  }

  const hpRaw = Array.isArray(raw.hp) ? raw.hp.slice(0, MAX_HP_PAIRS) : [];
  const hp: [number, number][] = [];
  for (const pair of hpRaw) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const id = clampInt(pair[0], 0, 1e9, -1);
    if (id < 0) continue;
    hp.push([id, clampInt(pair[1], 0, MAX_HP_PAIR, 0)]);
  }

  return {
    t: clampNumber(raw.t, 0, Number.MAX_SAFE_INTEGER, 0),
    mode,
    paused: raw.paused === true,
    scene: clampInt(raw.scene, 0, 1e9, 0),
    hits: [
      clampInt(hitsRaw[0], 0, 1e6, 0),
      clampInt(hitsRaw[1], 0, 1e6, 0),
    ],
    cursor: [
      clampNumber(cursorRaw[0], 0, NET_FIELD_W, NET_FIELD_W / 2),
      clampNumber(cursorRaw[1], 0, NET_FIELD_H, NET_FIELD_H / 2),
      cursorRaw[2] ? 1 : 0,
    ],
    rockets,
    fighter,
    hp,
  };
}

export function sanitizeSceneObject(raw: unknown): NetSceneObject | null {
  if (!isRecord(raw)) return null;
  const id = clampInt(raw.id, 0, 1e9, -1);
  if (id < 0) return null;
  const kind: ObjKind = raw.k === 'wall' ? 'wall' : 'target';
  return {
    id,
    k: kind,
    x: clampNumber(raw.x, -4000, 4000, 0),
    y: clampNumber(raw.y, -4000, 4000, 0),
    w: clampNumber(raw.w, 1, 2000, 40),
    h: clampNumber(raw.h, 1, 2000, 40),
    hp: clampInt(raw.hp, 0, MAX_HP_PAIR, 1),
    mhp: clampInt(raw.mhp, 1, MAX_HP_PAIR, 1),
  };
}

export function sanitizeClientCommand(raw: unknown): NetClientCommand | null {
  if (!isRecord(raw)) return null;
  const action = raw.action;
  if (action !== 'down' && action !== 'launch' && action !== 'salvo'
    && action !== 'lock' && action !== 'reload') return null;
  const cmd: NetClientCommand = {
    action,
    x: clampNumber(raw.x, 0, NET_FIELD_W, NET_FIELD_W / 2),
    y: clampNumber(raw.y, 0, NET_FIELD_H, NET_FIELD_H / 2),
    button: raw.button === 2 ? 2 : 0,
  };
  if (raw.tool === 'target' || raw.tool === 'wall' || raw.tool === 'erase') cmd.tool = raw.tool;
  if (typeof raw.vertical === 'boolean') cmd.vertical = raw.vertical;
  if (raw.id === null) cmd.id = null;
  else if (typeof raw.id === 'number' && Number.isFinite(raw.id)) cmd.id = Math.round(raw.id);
  return cmd;
}

export function sanitizeClientMessage(raw: unknown): NetClientMessage | null {
  const data = parseNetMessage(raw);
  if (!isRecord(data)) return null;
  switch (data.type) {
    case 'hello':
      return {
        type: 'hello',
        v: clampInt(data.v, 0, 2, 0),
        name: sanitizeName(data.name),
      };
    case 'cursor':
      return {
        type: 'cursor',
        x: clampNumber(data.x, 0, NET_FIELD_W, NET_FIELD_W / 2),
        y: clampNumber(data.y, 0, NET_FIELD_H, NET_FIELD_H / 2),
        i: data.i ? 1 : 0,
      };
    case 'cmd': {
      const cmd = sanitizeClientCommand(data.cmd);
      return cmd ? { type: 'cmd', cmd } : null;
    }
    case 'ping':
    case 'pong':
      return { type: data.type, t: clampNumber(data.t, 0, Number.MAX_SAFE_INTEGER, 0) };
    case 'resync':
      return { type: 'resync', scene: clampInt(data.scene, 0, 1e9, 0) };
    default:
      return null;
  }
}

export function sanitizeHostMessage(raw: unknown): NetHostMessage | null {
  const data = parseNetMessage(raw);
  if (!isRecord(data)) return null;
  switch (data.type) {
    case 'welcome': {
      const snapshot = sanitizeSnapshot(data.snapshot);
      if (!snapshot) return null;
      return {
        type: 'welcome',
        v: clampInt(data.v, 0, 2, 0),
        name: sanitizeName(data.name),
        settings: sanitizeNetSettings(data.settings, DEFAULTS),
        snapshot,
      };
    }
    case 'scene': {
      const objectsRaw = Array.isArray(data.objects) ? data.objects.slice(0, NET_SCENE_CHUNK) : [];
      const objects: NetSceneObject[] = [];
      for (const item of objectsRaw) {
        const obj = sanitizeSceneObject(item);
        if (obj) objects.push(obj);
      }
      return {
        type: 'scene',
        v: clampInt(data.v, 0, 2, 0),
        seq: clampInt(data.seq, 0, 1e9, 0),
        from: clampInt(data.from, 0, Math.ceil(NET_MAX_OBJECTS / NET_SCENE_CHUNK), 0),
        total: clampInt(data.total, 1, Math.ceil(NET_MAX_OBJECTS / NET_SCENE_CHUNK), 1),
        objects,
      };
    }
    case 'state': {
      const snapshot = sanitizeSnapshot(data.snapshot);
      return snapshot ? { type: 'state', snapshot } : null;
    }
    case 'fx':
      return { type: 'fx', events: sanitizeFxEvents(data.events) };
    case 'settings':
      return { type: 'settings', settings: sanitizeNetSettings(data.settings, DEFAULTS) };
    case 'ping':
    case 'pong':
      return { type: data.type, t: clampNumber(data.t, 0, Number.MAX_SAFE_INTEGER, 0) };
    case 'bye':
      return { type: 'bye', reason: sanitizeName(data.reason) };
    default:
      return null;
  }
}

export function sanitizeFxEvents(raw: unknown): NetFx[] {
  const list = Array.isArray(raw) ? raw.slice(0, NET_MAX_FX_PER_MESSAGE) : [];
  const events: NetFx[] = [];
  for (const item of list) {
    if (!isRecord(item)) continue;
    switch (item.k) {
      case 'boom':
        events.push({
          k: 'boom',
          x: clampNumber(item.x, -4000, 4000, 0),
          y: clampNumber(item.y, -4000, 4000, 0),
          p: clampNumber(item.p, 0.1, 4, 1),
          w: clampNumber(item.w, 0, 200, 0),
          m: item.m ? 1 : 0,
        });
        break;
      case 'whoosh':
      case 'sputter':
        events.push({
          k: item.k,
          x: clampNumber(item.x, -4000, 4000, 0),
          y: clampNumber(item.y, -4000, 4000, 0),
        });
        break;
      case 'blip':
        events.push({ k: 'blip', f: clampNumber(item.f, 20, 12000, 520) });
        break;
      case 'lock':
      case 'wave':
      case 'ciws':
      case 'steam':
        events.push({ k: item.k });
        break;
      default:
        break;
    }
  }
  return events;
}

