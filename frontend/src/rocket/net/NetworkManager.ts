/*
 * Тонкая обёртка над PeerJS: только транспорт и его жизненный цикл.
 * Никакой игровой логики здесь нет — ею занимается NetSession.
 *
 * PeerJS подключается динамическим import(), чтобы одиночная игра не тянула
 * WebRTC-код в основной бандл, а node-проверки не грузили браузерный модуль.
 */
import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import {
  NET_PROTOCOL_VERSION, isRecord, normalizeRoomCode, sanitizeClientMessage,
  sanitizeHostMessage, sanitizeName, toPeerId,
  type NetClientMessage, type NetHostMessage, type NetPhase, type NetRole,
} from './protocol';

export interface NetworkCallbacks {
  onStatus(phase: NetPhase): void;
  onGuestJoin(guestName: string): void;
  onGuestLeave(reason: string): void;
  onHostLeave(reason: string): void;
  onClientMessage(msg: NetClientMessage): void;
  onHostMessage(msg: NetHostMessage): void;
  onError(message: string): void;
  onCodeTaken(): void;
}

function detach(target: unknown) {
  const t = target as { removeAllListeners?: () => void };
  try { t.removeAllListeners?.(); } catch { /* noop */ }
}

function closeQuietly(conn: DataConnection | null) {
  if (!conn) return;
  detach(conn);
  try { conn.close(); } catch { /* noop */ }
}

function errorType(err: unknown): string {
  return isRecord(err) && typeof err.type === 'string' ? err.type : 'unknown';
}

function describePeerError(type: string, role: NetRole): string {
  switch (type) {
    case 'browser-incompatible':
      return 'Браузер не поддерживает WebRTC: сетевой режим недоступен';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Сигнальный сервер недоступен. Проверьте интернет и повторите';
    case 'peer-unavailable':
      return role === 'guest'
        ? 'Комната не найдена: проверьте код или попросите хоста создать её заново'
        : 'Гость не найден';
    case 'unavailable-id':
      return 'Код комнаты уже занят: сгенерируйте другой';
    case 'invalid-id':
    case 'invalid-key':
      return 'Некорректный код комнаты';
    case 'ssl-unavailable':
      return 'Для сетевого режима нужен HTTPS (GitHub Pages подходит)';
    case 'disconnected':
      return 'Связь с сигнальным сервером потеряна';
    default:
      return 'Сетевая ошибка. Попробуйте ещё раз';
  }
}

export class NetworkManager {
  private peer: PeerType | null = null;
  private conn: DataConnection | null = null;
  private role: NetRole = 'solo';
  private code: string | null = null;
  private name = 'Пилот';
  private alive = false;
  private generation = 0;
  private fails = 0;

  constructor(private readonly cb: NetworkCallbacks) {}

  get isConnected(): boolean {
    return this.alive && !!this.conn && this.conn.open;
  }

  get currentCode(): string | null {
    return this.code;
  }

  private async createPeer(id: string | undefined, options: PeerOptions): Promise<PeerType> {
    const mod = await import('peerjs');
    return id ? new mod.Peer(id, options) : new mod.Peer(options);
  }

  private teardown() {
    this.alive = false;
    this.generation++;
    this.fails = 0;
    const conn = this.conn;
    this.conn = null;
    closeQuietly(conn);
    const peer = this.peer;
    this.peer = null;
    if (peer) {
      detach(peer);
      try { peer.destroy(); } catch { /* noop */ }
    }
    this.role = 'solo';
    this.code = null;
  }

  /* Полная остановка: повторный вызов безопасен. */
  destroy(notify = false) {
    this.teardown();
    if (notify) this.cb.onStatus('idle');
  }

  async host(code: string, name: string): Promise<void> {
    this.teardown();
    const gen = this.generation;
    this.alive = true;
    this.role = 'host';
    this.code = normalizeRoomCode(code);
    this.name = sanitizeName(name);
    this.cb.onStatus('opening');
    try {
      const peer = await this.createPeer(toPeerId(this.code), { debug: 0 });
      if (!this.alive || gen !== this.generation) {
        detach(peer);
        try { peer.destroy(); } catch { /* noop */ }
        return;
      }
      this.peer = peer;
      peer.on('open', () => {
        if (this.alive && this.peer === peer) this.cb.onStatus('waiting');
      });
      peer.on('connection', (conn) => this.accept(conn));
      peer.on('disconnected', () => {
        if (!this.alive || this.peer !== peer) return;
        try { peer.reconnect(); } catch { /* noop */ }
      });
      peer.on('error', (err) => this.handlePeerError(err, gen));
    } catch {
      if (!this.alive || gen !== this.generation) return;
      this.cb.onError('Не удалось запустить сеть: проверьте интернет');
      this.cb.onStatus('error');
    }
  }


  async join(code: string, name: string): Promise<void> {
    this.teardown();
    const gen = this.generation;
    this.alive = true;
    this.role = 'guest';
    this.code = normalizeRoomCode(code);
    this.name = sanitizeName(name);
    this.cb.onStatus('opening');
    try {
      const peer = await this.createPeer(undefined, { debug: 0 });
      if (!this.alive || gen !== this.generation) {
        detach(peer);
        try { peer.destroy(); } catch { /* noop */ }
        return;
      }
      this.peer = peer;
      peer.on('open', () => {
        if (!this.alive || this.peer !== peer) return;
        const conn = peer.connect(toPeerId(code), {
          reliable: true,
          serialization: 'json',
          metadata: { v: NET_PROTOCOL_VERSION, name: this.name },
        });
        this.conn = conn;
        this.cb.onStatus('connecting');
        conn.on('open', () => {
          if (!this.alive || this.conn !== conn) return;
          this.fails = 0;
          this.cb.onStatus('connected');
          this.sendToHost({ type: 'hello', v: NET_PROTOCOL_VERSION, name: this.name });
        });
        conn.on('data', (data) => {
          if (!this.alive || this.conn !== conn) return;
          const msg = sanitizeHostMessage(data);
          if (msg) this.cb.onHostMessage(msg);
          else this.cb.onError('Хост прислал некорректные данные');
        });
        conn.on('close', () => {
          if (!this.alive || this.conn !== conn) return;
          this.conn = null;
          this.cb.onHostLeave('Хост закрыл комнату');
        });
        conn.on('error', () => {
          if (!this.alive || this.conn !== conn) return;
          this.conn = null;
          this.cb.onHostLeave('Соединение с хостом потеряно');
        });
      });
      peer.on('disconnected', () => {
        if (!this.alive || this.peer !== peer) return;
        try { peer.reconnect(); } catch { /* noop */ }
      });
      peer.on('error', (err) => this.handlePeerError(err, gen));
    } catch {
      if (!this.alive || gen !== this.generation) return;
      this.cb.onError('Не удалось подключиться: проверьте интернет');
      this.cb.onStatus('error');
    }
  }

  private accept(conn: DataConnection) {
    if (!this.alive || this.role !== 'host') {
      closeQuietly(conn);
      return;
    }
    if (this.conn && this.conn !== conn) {
      if (this.conn.open) {
        this.reject(conn, 'В комнате уже есть второй игрок');
        return;
      }
      closeQuietly(this.conn);
      this.conn = null;
    }
    const meta = isRecord(conn.metadata) ? conn.metadata : {};
    if (meta.v !== undefined && Number(meta.v) !== NET_PROTOCOL_VERSION) {
      this.reject(conn, 'Версии игры не совпадают: обновите страницу');
      return;
    }
    const guestName = sanitizeName(meta.name);
    this.conn = conn;

    const joined = () => {
      if (!this.alive || this.conn !== conn) return;
      this.fails = 0;
      this.cb.onStatus('connected');
      this.cb.onGuestJoin(guestName);
    };
    if (conn.open) joined();
    else conn.on('open', joined);

    conn.on('data', (data) => {
      if (!this.alive || this.conn !== conn) return;
      const msg = sanitizeClientMessage(data);
      if (msg) this.cb.onClientMessage(msg);
      else this.cb.onError('Гость прислал некорректные данные');
    });
    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.conn = null;
      if (this.alive) this.cb.onGuestLeave('Гость отключился');
    });
    conn.on('error', () => {
      if (this.conn !== conn) return;
      this.conn = null;
      if (this.alive) this.cb.onGuestLeave('Соединение с гостем потеряно');
    });
  }

  private reject(conn: DataConnection, reason: string) {
    const send = () => {
      try { conn.send({ type: 'bye', reason } satisfies NetHostMessage); } catch { /* noop */ }
      setTimeout(() => closeQuietly(conn), 120);
    };
    if (conn.open) send();
    else conn.on('open', send);
  }

  sendToGuest(msg: NetHostMessage): boolean {
    const conn = this.conn;
    if (!conn || !this.alive) return false;
    try {
      conn.send(msg);
      this.fails = 0;
      return true;
    } catch {
      this.fails++;
      return false;
    }
  }

  sendToHost(msg: NetClientMessage): boolean {
    const conn = this.conn;
    if (!conn || !this.alive) return false;
    try {
      conn.send(msg);
      this.fails = 0;
      return true;
    } catch {
      this.fails++;
      return false;
    }
  }

  /* Транспорт умер, хотя соединение ещё не закрылось: рвём его явно. */
  private linkLost(reason: string) {
    const wasGuest = this.role === 'guest';
    closeQuietly(this.conn);
    this.conn = null;
    if (!this.alive) return;
    if (wasGuest) this.cb.onHostLeave(reason);
    else this.cb.onGuestLeave(reason);
  }

  private handlePeerError(err: unknown, gen: number) {
    if (!this.alive || gen !== this.generation) return;
    const type = errorType(err);
    if (this.role === 'host' && type === 'unavailable-id') {
      this.cb.onCodeTaken();
      return;
    }
    const message = describePeerError(type, this.role);
    if (type === 'peer-unavailable') {
      this.linkLost(message);
      this.cb.onStatus('error');
      return;
    }
    this.cb.onError(message);
    // Ошибка сигнального сервера не должна ломать уже открытый канал:
    // игру продолжаем, а текст покажет NetSession.
    if (!this.isConnected) this.cb.onStatus('error');
  }
}
