/*
 * Сетевой сценарий поверх NetworkManager:
 *  - хост: авторитетная симуляция, 20 Гц снимки, keyframe всей сцены по seq,
 *    мгновенная рассылка FX и настроек;
 *  - гость: только команды, применение снимков, ресинк keyframe;
 *  - выход с любой стороны всегда возвращает локальный одиночный режим.
 *
 * Сессия держит поколение (generation): после stop() все «поздние» колбэки
 * PeerJS игнорируются, а интервалы очищаются. Это защищает от гонок при
 * быстром создать/выйти/войти.
 */
import type { Settings } from '../config';
import type { RocketEngine } from '../engine';
import { NetworkManager } from './NetworkManager';
import {
  NET_CURSOR_MIN_MS, NET_IDLE_STATUS, NET_MAX_COMMANDS_PER_SEC,
  NET_MAX_FX_PER_MESSAGE, NET_PROTOCOL_VERSION, NET_SCENE_CHUNK,
  NET_SNAPSHOT_MS, createRoomCode, isRoomCode,
  normalizeRoomCode, pickNetSettings, sanitizeName, sanitizeNetSettings,
  type NetClientCommand, type NetClientMessage, type NetFx, type NetHostMessage,
  type NetRole, type NetSceneObject, type NetSettings, type NetStatus,
} from './protocol';

interface NetSessionOptions {
  engine: RocketEngine;
  getSettings: () => Settings;
  onStatus: (status: NetStatus) => void;
  onToast: (text: string) => void;
  /* Гость: применить настройки хоста к React-панели. */
  onApplySettings: (settings: Settings) => void;
}

const PING_MS = 2000;
const SETTINGS_THROTTLE_MS = 100;
const RESYNC_MIN_MS = 900;
const WATCHDOG_MS = 3500;

export class NetSession {
  private status: NetStatus = { ...NET_IDLE_STATUS };
  private network: NetworkManager | null = null;
  private role: NetRole = 'solo';
  private name = 'Пилот';
  private code: string | null = null;
  private generation = 0;
  private stopped = true;

  private hostLoop: ReturnType<typeof setInterval> | null = null;
  private guestWatch: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private settingsTimer: ReturnType<typeof setTimeout> | null = null;

  private fxQueue: NetFx[] = [];
  private sendFails = 0;
  private lastSceneSent = -1;
  private lastSettingsJson = '';
  private pendingSettings: NetSettings | null = null;
  private lastSettingsSentAt = 0;

  private guestName: string | null = null;
  private hostName: string | null = null;
  private hostPaused = false;
  private retries = 0;

  private lastGuestCursorAt = 0;
  private guestCmdWindowAt = 0;
  private guestCmdCount = 0;

  private lastCursorSentAt = 0;
  private lastResyncAt = 0;
  private lastSnapshotAt = 0;
  private lastToastAt = 0;

  private sceneChunks: NetSceneObject[][] = [];
  private sceneSeq = -1;
  private sceneTotal = 0;

  constructor(private readonly opts: NetSessionOptions) {}

  get current(): NetStatus {
    return this.status;
  }

  /* ---------- запуск и остановка ---------- */

  startHost(name: string, roomCode?: string): void {
    this.resetSession();
    const code = isRoomCode(roomCode) ? normalizeRoomCode(roomCode) : createRoomCode();
    this.role = 'host';
    this.code = code;
    this.name = sanitizeName(name);
    this.stopped = false;
    this.status = {
      role: 'host',
      phase: 'opening',
      code,
      rttMs: null,
      hostName: this.name,
      guestName: null,
      error: null,
      hostPaused: false,
    };
    this.opts.onStatus(this.status);
    this.prepareHostEngine();
    this.openTransport('host', code);
  }

  startGuest(name: string, roomCode: string): void {
    this.resetSession();
    const code = normalizeRoomCode(roomCode);
    if (!isRoomCode(code)) {
      this.status = {
        ...NET_IDLE_STATUS,
        phase: 'error',
        error: 'Код комнаты: от 4 до 10 латинских букв или цифр',
      };
      this.opts.onStatus(this.status);
      return;
    }
    this.role = 'guest';
    this.code = code;
    this.name = sanitizeName(name);
    this.stopped = false;
    this.status = {
      role: 'guest',
      phase: 'opening',
      code,
      rttMs: null,
      hostName: null,
      guestName: this.name,
      error: null,
      hostPaused: false,
    };
    this.opts.onStatus(this.status);
    this.prepareGuestEngine();
    this.openTransport('guest', code);
  }

  stop(reason?: string): void {
    if (this.stopped && this.role === 'solo') {
      if (reason) this.emit({ ...NET_IDLE_STATUS, error: reason });
      return;
    }
    const wasGuest = this.role === 'guest';
    this.generation++;
    this.stopped = true;
    this.clearTimers();
    const net = this.network;
    this.network = null;
    net?.destroy(false);
    this.role = 'solo';
    this.code = null;
    this.guestName = null;
    this.hostName = null;
    this.hostPaused = false;
    this.fxQueue = [];
    this.sceneChunks = [];
    this.sceneSeq = -1;
    this.sceneTotal = 0;
    this.lastSceneSent = -1;
    this.lastSettingsJson = '';
    this.pendingSettings = null;
    this.retries = 0;
    this.opts.engine.leaveNet(wasGuest);
    this.status = { ...NET_IDLE_STATUS, error: reason ?? null };
    this.opts.onStatus(this.status);
    if (reason) this.toast(reason, true);
  }

  destroy(): void {
    this.generation++;
    this.stopped = true;
    this.clearTimers();
    const net = this.network;
    this.network = null;
    net?.destroy(false);
    this.role = 'solo';
    this.opts.engine.leaveNet(false);
  }

  private resetSession(): void {
    this.stop();
    this.status = { ...NET_IDLE_STATUS };
    this.lastToastAt = 0;
    this.lastSnapshotAt = 0;
    this.lastResyncAt = 0;
    this.lastCursorSentAt = 0;
    this.lastGuestCursorAt = 0;
  }

  private clearTimers(): void {
    if (this.hostLoop) clearInterval(this.hostLoop);
    if (this.guestWatch) clearInterval(this.guestWatch);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.hostLoop = null;
    this.guestWatch = null;
    this.pingTimer = null;
    this.settingsTimer = null;
  }


  private openTransport(role: 'host' | 'guest', code: string): void {
    const gen = this.generation;
    const network = new NetworkManager({
      onStatus: (phase) => {
        if (gen !== this.generation) return;
        this.emit({ phase });
        if (phase === 'waiting') this.toast(`Комната ${this.code}: ждём второго игрока`);
      },
      onGuestJoin: (guestName) => {
        if (gen !== this.generation || role !== 'host') return;
        this.guestJoined(guestName);
      },
      onGuestLeave: (reason) => {
        if (gen !== this.generation || role !== 'host') return;
        this.guestLeft(reason);
      },
      onHostLeave: (reason) => {
        if (gen !== this.generation || role !== 'guest') return;
        this.stop(reason);
      },
      onClientMessage: (msg) => {
        if (gen !== this.generation || role !== 'host') return;
        this.handleClientMessage(msg);
      },
      onHostMessage: (msg) => {
        if (gen !== this.generation || role !== 'guest') return;
        this.handleHostMessage(msg);
      },
      onError: (message) => {
        if (gen !== this.generation) return;
        // Если канал уже открыт, ошибка сигнального сервера не рвёт игру:
        // показываем текст, но не переводим статус в «ошибка».
        this.emit(this.network?.isConnected
          ? { error: message }
          : { phase: 'error', error: message });
        this.toast(message);
      },
      onCodeTaken: () => {
        if (gen !== this.generation || role !== 'host') return;
        this.retryCode();
      },
    });
    this.network = network;
    if (role === 'host') void network.host(code, this.name);
    else void network.join(code, this.name);
  }

  private prepareHostEngine(): void {
    const engine = this.opts.engine;
    engine.setNetRole('host');
    engine.resetNetState();
    engine.setNetSinks({
      onFx: (events) => this.queueFx(events),
      onSettings: (settings) => this.queueSettings(settings),
    });
  }

  private prepareGuestEngine(): void {
    const engine = this.opts.engine;
    engine.setNetRole('guest');
    engine.resetNetState();
    engine.setNetSinks({
      onCursor: (x, y, inside) => this.sendCursor(x, y, inside),
      onCommand: (cmd) => this.sendCommand(cmd),
    });
  }

  /* ---------- хост ---------- */

  private guestJoined(guestName: string): void {
    this.guestName = sanitizeName(guestName);
    this.retries = 0;
    this.emit({ phase: 'connected', guestName: this.guestName, error: null });
    const settings = pickNetSettings(this.opts.getSettings());
    this.lastSettingsJson = JSON.stringify(settings);
    this.network?.sendToGuest({
      type: 'welcome',
      v: NET_PROTOCOL_VERSION,
      name: this.name,
      settings,
      snapshot: this.opts.engine.createSnapshot(),
    });
    this.lastSceneSent = -1;
    this.pushScene(true);
    this.startHostLoop();
    this.startPingLoop();
    this.toast(`Гость ${this.guestName} подключился`);
  }

  private guestLeft(reason: string): void {
    this.guestName = null;
    this.hostPaused = false;
    this.sendFails = 0;
    this.fxQueue = [];
    if (this.hostLoop) clearInterval(this.hostLoop);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.hostLoop = null;
    this.pingTimer = null;
    if (this.stopped || this.role !== 'host') return;
    this.emit({ phase: 'waiting', guestName: null, rttMs: null, hostPaused: false });
    this.toast(reason, true);
  }

  private startHostLoop(): void {
    if (this.hostLoop) clearInterval(this.hostLoop);
    this.hostLoop = setInterval(() => this.hostTick(), NET_SNAPSHOT_MS);
  }

  private hostTick(): void {
    if (this.stopped || this.role !== 'host') return;
    const network = this.network;
    if (!network?.isConnected) return;

    const snapshot = this.opts.engine.createSnapshot();
    if (snapshot.paused !== this.hostPaused) {
      this.hostPaused = snapshot.paused;
      this.emit({ hostPaused: snapshot.paused });
    }
    this.flushFx();
    if (network.sendToGuest({ type: 'state', snapshot })) this.sendFails = 0;
    else this.sendFails++;
    this.pushScene(false);
    if (this.sendFails > 200) this.guestLeft('Связь с гостем потеряна');
  }


  private queueFx(events: NetFx[]): void {
    if (this.stopped || this.role !== 'host' || !events.length) return;
    this.fxQueue.push(...events);
    if (this.fxQueue.length > NET_MAX_FX_PER_MESSAGE * 2) {
      this.fxQueue.splice(0, this.fxQueue.length - NET_MAX_FX_PER_MESSAGE * 2);
    }
  }

  private flushFx(): void {
    if (!this.fxQueue.length || !this.network?.isConnected) return;
    const events = this.fxQueue.splice(0, NET_MAX_FX_PER_MESSAGE);
    this.network.sendToGuest({ type: 'fx', events });
  }

  private queueSettings(settings: NetSettings): void {
    if (this.stopped || this.role !== 'host' || !this.network?.isConnected) return;
    const json = JSON.stringify(settings);
    if (json === this.lastSettingsJson) return;
    this.pendingSettings = settings;
    const now = Date.now();
    const wait = SETTINGS_THROTTLE_MS - (now - this.lastSettingsSentAt);
    if (wait <= 0) this.flushSettings();
    else if (!this.settingsTimer) {
      this.settingsTimer = setTimeout(() => {
        this.settingsTimer = null;
        this.flushSettings();
      }, wait);
    }
  }

  private flushSettings(): void {
    const settings = this.pendingSettings;
    this.pendingSettings = null;
    if (!settings || !this.network?.isConnected) return;
    this.lastSettingsJson = JSON.stringify(settings);
    this.lastSettingsSentAt = Date.now();
    this.network.sendToGuest({ type: 'settings', settings });
  }

  /* Полный keyframe сцены с разбивкой на чанки. */
  private pushScene(force: boolean): void {
    if (this.stopped || this.role !== 'host' || !this.network?.isConnected) return;
    const seq = this.opts.engine.getSceneSeq();
    if (!force && seq === this.lastSceneSent) return;
    this.lastSceneSent = seq;
    const objects = this.opts.engine.createSceneKeyframe().objects;
    const total = Math.max(1, Math.ceil(objects.length / NET_SCENE_CHUNK));
    for (let ci = 0; ci < total; ci++) {
      this.network.sendToGuest({
        type: 'scene',
        v: NET_PROTOCOL_VERSION,
        seq,
        from: ci,
        total,
        objects: objects.slice(ci * NET_SCENE_CHUNK, (ci + 1) * NET_SCENE_CHUNK),
      });
    }
  }

  private retryCode(): void {
    if (this.stopped || this.role !== 'host' || !this.network) return;
    this.retries++;
    if (this.retries > 4) {
      this.emit({ phase: 'error', error: 'Не удалось занять код комнаты. Попробуйте другой' });
      return;
    }
    const code = createRoomCode();
    this.code = code;
    this.emit({ phase: 'opening', code, error: 'Код занят — генерирую новый' });
    void this.network.host(code, this.name);
  }


  /* ---------- гость ---------- */

  private handleHostMessage(msg: NetHostMessage): void {
    switch (msg.type) {
      case 'welcome': {
        if (msg.v !== NET_PROTOCOL_VERSION) {
          this.stop('Версии игры не совпадают: обновите страницу');
          return;
        }
        this.hostName = msg.name;
        this.lastSnapshotAt = Date.now();
        this.applyHostSettings(msg.settings, msg.name);
        this.opts.engine.applyNetSnapshot(msg.snapshot);
        this.emit({ phase: 'connected', hostName: this.hostName ?? msg.name, error: null });
        this.startGuestWatch();
        this.startPingLoop();
        this.toast(`Подключено к хосту ${msg.name}`);
        break;
      }
      case 'state': {
        this.lastSnapshotAt = Date.now();
        const needScene = this.opts.engine.applyNetSnapshot(msg.snapshot);
        if (msg.snapshot.paused !== this.hostPaused) {
          this.hostPaused = msg.snapshot.paused;
          this.emit({ hostPaused: msg.snapshot.paused });
        }
        if (needScene) this.requestResync();
        break;
      }
      case 'scene':
        this.applySceneChunk(msg);
        break;
      case 'fx':
        this.opts.engine.applyNetFx(msg.events);
        break;
      case 'settings':
        this.applyHostSettings(msg.settings, null);
        break;
      case 'ping':
        this.network?.sendToHost({ type: 'pong', t: msg.t });
        break;
      case 'pong':
        this.rttFrom(msg.t);
        break;
      case 'bye':
        this.stop(msg.reason || 'Хост закрыл комнату');
        break;
      default:
        break;
    }
  }

  private applyHostSettings(settings: NetSettings, hostName: string | null): void {
    const sanitized = sanitizeNetSettings(settings, this.opts.getSettings());
    const applied = this.opts.engine.applyNetSettings(sanitized);
    this.opts.onApplySettings(applied);
    if (hostName) this.hostName = hostName;
  }

  private applySceneChunk(msg: Extract<NetHostMessage, { type: 'scene' }>): void {
    if (msg.v !== NET_PROTOCOL_VERSION) return;
    if (msg.seq < this.opts.engine.getSceneSeq()) return;
    if (msg.seq !== this.sceneSeq) {
      this.sceneSeq = msg.seq;
      this.sceneTotal = msg.total;
      this.sceneChunks = [];
    }
    if (msg.total !== this.sceneTotal) {
      this.sceneTotal = msg.total;
      this.sceneChunks = [];
    }
    this.sceneChunks[msg.from] = msg.objects;
    for (let i = 0; i < this.sceneTotal; i++) {
      if (!this.sceneChunks[i]) return;
    }
    const objects: NetSceneObject[] = [];
    for (let i = 0; i < this.sceneTotal; i++) objects.push(...(this.sceneChunks[i] ?? []));
    this.opts.engine.applyNetScene({ v: msg.v, seq: msg.seq, objects });
    this.sceneChunks = [];
    this.sceneSeq = -1;
    this.sceneTotal = 0;
  }

  private startGuestWatch(): void {
    if (this.guestWatch) clearInterval(this.guestWatch);
    this.guestWatch = setInterval(() => {
      if (this.stopped || this.role !== 'guest') return;
      if (Date.now() - this.lastSnapshotAt < WATCHDOG_MS) return;
      this.lastSnapshotAt = Date.now();
      this.toast('Нет данных от хоста — проверяем связь');
      this.requestResync();
    }, 1000);
  }

  private requestResync(): void {
    const now = Date.now();
    if (this.stopped || this.role !== 'guest' || now - this.lastResyncAt < RESYNC_MIN_MS) return;
    this.lastResyncAt = now;
    this.network?.sendToHost({ type: 'resync', scene: this.opts.engine.getSceneSeq() });
  }

  private sendCursor(x: number, y: number, inside: boolean): void {
    if (this.stopped || this.role !== 'guest') return;
    const now = Date.now();
    if (now - this.lastCursorSentAt < NET_CURSOR_MIN_MS) return;
    this.lastCursorSentAt = now;
    this.network?.sendToHost({ type: 'cursor', x, y, i: inside ? 1 : 0 });
  }

  private sendCommand(cmd: NetClientCommand): void {
    if (this.stopped || this.role !== 'guest') return;
    const now = Date.now();
    if (now - this.guestCmdWindowAt >= 1000) {
      this.guestCmdWindowAt = now;
      this.guestCmdCount = 0;
    }
    if (this.guestCmdCount >= NET_MAX_COMMANDS_PER_SEC) return;
    this.guestCmdCount++;
    this.network?.sendToHost({ type: 'cmd', cmd });
  }


  /* ---------- хост: приём команд гостя ---------- */

  private handleClientMessage(msg: NetClientMessage): void {
    switch (msg.type) {
      case 'hello':
        this.guestName = sanitizeName(msg.name);
        this.emit({ guestName: this.guestName });
        break;
      case 'cursor': {
        const now = Date.now();
        if (now - this.lastGuestCursorAt < NET_CURSOR_MIN_MS) return;
        this.lastGuestCursorAt = now;
        this.opts.engine.applyNetCursor(msg.x, msg.y, msg.i === 1);
        break;
      }
      case 'cmd': {
        const now = Date.now();
        if (now - this.guestCmdWindowAt >= 1000) {
          this.guestCmdWindowAt = now;
          this.guestCmdCount = 0;
        }
        if (this.guestCmdCount >= NET_MAX_COMMANDS_PER_SEC) return;
        this.guestCmdCount++;
        this.opts.engine.applyNetCommand(msg.cmd);
        break;
      }
      case 'ping':
        this.network?.sendToGuest({ type: 'pong', t: msg.t });
        break;
      case 'pong':
        this.rttFrom(msg.t);
        break;
      case 'resync':
        this.pushScene(true);
        break;
      default:
        break;
    }
  }

  /* ---------- общее ---------- */

  private startPingLoop(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.ping(), PING_MS);
    this.ping();
  }

  private ping(): void {
    if (this.stopped) return;
    const network = this.network;
    if (!network?.isConnected) return;
    const t = Date.now();
    if (this.role === 'host') network.sendToGuest({ type: 'ping', t });
    else if (this.role === 'guest') network.sendToHost({ type: 'ping', t });
  }

  private rttFrom(t: number): void {
    const rtt = Date.now() - t;
    if (!Number.isFinite(rtt) || rtt < 0 || rtt > 5000) return;
    this.emit({ rttMs: Math.round(rtt) });
  }

  private emit(partial: Partial<NetStatus>): void {
    if (this.stopped) return;
    this.status = { ...this.status, ...partial };
    this.opts.onStatus(this.status);
  }

  private toast(text: string, force = false): void {
    const now = Date.now();
    if (!force && now - this.lastToastAt < 1500) return;
    this.lastToastAt = now;
    this.opts.onToast(text);
  }
}

