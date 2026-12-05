import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULTS, MODE_LABEL, RANGE_SALVO_MAX, THEMES, isOfflineOnlyMode, rand,
  type Mode, type PlaceTool, type RangePath, type Settings, type ThemeKey,
} from './config';
import { RocketEngine, type HudState, type ToastRequest } from './engine';
import { CASSETTE_SALVO_ROCKETS } from '../modules_engine/defenseTuning';
import {
  BOSS_BASE_HP_MAX, BOSS_BASE_HP_MIN, BOSS_RELOAD_MAX, BOSS_RELOAD_MIN,
} from '../boss_engine/bossTuning';
import { BOSS_PHASE_LABEL } from '../boss_engine/bossSystems';
import './RocketCanvas.css';

type SegmentOption<T extends string> = {
  value: T;
  label: string;
  title?: string;
};

const MODE_OPTIONS: SegmentOption<Mode>[] = [
  { value: 'chase', label: '🎯 Погоня', title: 'Режим погони' },
  { value: 'build', label: '🧱 Полигон', title: 'Полигон: цели и постройки' },
  { value: 'range', label: '🛡️ Тир', title: 'Тир ПВО' },
  { value: 'defense', label: '⚓ Защита', title: 'Оборона крейсера: отбивайте волны дронов' },
  { value: 'boss', label: '☠ Дредноут', title: 'Рейд на дредноут: щит → башни → реактор (только офлайн)' },
];

/* Быстрые пресеты залпа платформы: от одиночной пары до полного пакета. */
const BOSS_SALVO_PRESETS: SegmentOption<string>[] = [
  { value: '1', label: '1', title: 'Один пуск' },
  { value: '2', label: '2', title: 'Пара' },
  { value: '4', label: '4', title: 'Половина пакета' },
  { value: '6', label: '6', title: 'Полный веер: 6 ракет' },
];

const RANGE_PATH_OPTIONS: SegmentOption<RangePath>[] = [
  { value: 'all', label: 'Все' },
  { value: 'horizontal', label: 'Прямые' },
  { value: 'wave', label: 'Волны' },
  { value: 'circle', label: 'Круги' },
];

/* Быстрые пресеты размера залпа ЗУР: от пары до полного пакета из 10. */
const RANGE_SALVO_PRESETS: SegmentOption<string>[] = [
  { value: '1', label: '1', title: 'Одиночный пуск' },
  { value: '3', label: '3', title: 'Тройной пуск' },
  { value: '6', label: '6', title: 'Половина пакета' },
  { value: '10', label: '10', title: 'Полный залп: 10 ракет' },
];

const THEME_OPTIONS: SegmentOption<ThemeKey>[] = (Object.keys(THEMES) as ThemeKey[]).map((key) => ({
  value: key,
  label: THEMES[key].label,
}));

function formatValue(value: number, step: number) {
  const decimals = Math.min(3, (String(step).split('.')[1] || '').length);
  let text = value.toFixed(decimals);
  if (text.includes('.')) text = text.replace(/\.?0+$/, '');
  return text;
}

function Slider(props: {
  label: string; value: number; min: number; max: number;
  step?: number; unit?: string; onChange: (v: number) => void;
}) {
  const { label, value, min, max, step = 1, unit = '', onChange } = props;
  const pct = ((value - min) / (max - min)) * 100;
  const shown = `${formatValue(value, step)}${unit}`;
  return (
    <label className="rc-ctl">
      <span className="rc-ctl-head">
        <span>{label}</span>
        <b className="rc-value">{shown}</b>
      </span>
      <input
        type="range"
        min={min} max={max} step={step} value={value}
        style={{ '--pct': `${pct}%` } as React.CSSProperties}
        aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Toggle(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.value}
      className={`rc-toggle ${props.value ? 'on' : ''}`}
      onClick={() => props.onChange(!props.value)}
    >
      <span className="rc-toggle-track"><span className="rc-toggle-knob" /></span>
      <span>{props.label}</span>
    </button>
  );
}

function Segmented<T extends string>(props: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (v: T) => void;
  columns?: 2 | 3 | 4;
  ariaLabel: string;
}) {
  const { value, options, onChange, columns = 3, ariaLabel } = props;
  return (
    <div className={`rc-seg rc-seg--${columns}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title ?? option.label}
          className={value === option.value ? 'on' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PanelCard(props: {
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`rc-card ${props.className ?? ''}`}>
      <div className="rc-card-head">
        <span className="rc-card-title">{props.title}</span>
        {props.aside}
      </div>
      <div className="rc-card-body">{props.children}</div>
    </section>
  );
}

export const RocketCanvas: React.FC<{ networkSession?: boolean }> = ({ networkSession = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RocketEngine | null>(null);

  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [hud, setHud] = useState<HudState>({
    targets: 0, flying: 0, wrecks: 0, hits: 0, collisions: 0, fps: 60, speed: 0, fuel: -1, fuelPct: 1,
    fighterLoaded: 0, fighterTotal: 0,
    score: 0, accuracy: 0, shells: 0, missiles: 0, reloadPct: 1,
    defenseHp: 0, defenseHpMax: 1, defenseWave: 0, defenseKills: 0, defenseEnemies: 0,
    defenseCd1: 0, defenseCd2: 0, defenseOverheated: false,
    defenseHeatA: 0, defenseHeatB: 0, defenseOverheatedA: false, defenseOverheatedB: false,
    cassetteAmmo: 0, cassetteMax: 10,
    defenseModules: [], defenseModulesOffline: [], defenseModuleLabels: [],
    defenseOver: false, defenseVictory: false, defenseRoute: 0, defenseLocked: false,
    defenseSalvoQueue: 0,
    defenseEscorts: [], defenseEscortsMax: [], defenseEscortLabels: [], defenseEscortsAlive: [],
    defenseEngineStall: 0,
    bossHp: 0, bossHpMax: 1, bossPhase: 'shield',
    bossModules: [], bossModuleLabels: [], bossModulesOffline: [],
    bossOver: false, bossVictory: false, bossLevel: 1,
    bossBaseHp: 0, bossBaseHpMax: 1, bossReloadPct: 1,
    bossIncoming: 0, bossShieldPct: 0,
  });
  const [toast, setToast] = useState<ToastRequest | null>(null);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    if (!canvas.getContext('2d')) { setFailed(true); return; }
    const engine = new RocketEngine(canvas, container, setHud, (t) => setToast(t));
    engine.setSettings(settingsRef.current);
    engineRef.current = engine;
    return () => { engine.destroy(); engineRef.current = null; };
  }, []);

  useEffect(() => { engineRef.current?.setSettings(settings); }, [settings]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.actionLabel ? 6000 : 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const patch = useCallback((p: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...p }));
  }, []);

  const togglePause = useCallback(() => {
    setPaused((wasPaused) => {
      const next = !wasPaused;
      engineRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const switchMode = useCallback((mode: Mode) => {
    if (settingsRef.current.mode === mode) return;
    if (engineRef.current && !engineRef.current.canEnterMode(mode)) {
      setToast({ text: 'Дредноут доступен только в офлайн-рейде: сетевая сессия активна' });
      return;
    }
    setSettings((s) => ({ ...s, mode }));
    setToast({ text: `Режим: ${MODE_LABEL[mode]}` });
  }, []);

  /* Сетевой сеанс извне: движок закрывает офлайн-режимы, UI уводит из них. */
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setNetworkSession(networkSession);
    if (networkSession && isOfflineOnlyMode(settingsRef.current.mode)) {
      setSettings((s) => ({ ...s, mode: 'chase' }));
      setToast({ text: 'Дредноут доступен только в офлайне: включена «Погоня»' });
    }
  }, [networkSession]);

  const selectTool = useCallback((tool: PlaceTool) => {
    setSettings((s) => ({ ...s, tool, mode: 'build' }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      // H работает и когда фокус остался на кнопке «HUD» после клика.
      if (k === 'h' && !e.repeat) {
        setHudVisible((v) => !v);
        return;
      }
      if (target?.closest?.('button, [role="button"], summary, a, [contenteditable="true"]')) return;
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (k === 'p') {
        togglePause();
        return;
      }
      if (paused) return;
      const mode = settingsRef.current.mode;
      if (k === '1') {
        if (mode === 'range') patch({ rangeWeapon: 'flak' });
        else if (mode === 'defense') engineRef.current?.fireDefenseCassette();
        else if (mode === 'boss') engineRef.current?.launchBossMissile();
        else selectTool('target');
      } else if (k === '2') {
        if (mode === 'range') patch({ rangeWeapon: 'missile' });
        else if (mode === 'defense') engineRef.current?.fireDefenseHeavy();
        else if (mode === 'boss') engineRef.current?.launchBossSalvo();
        else selectTool('wall');
      } else if (k === '3') {
        if (mode === 'build') selectTool('erase');
        else if (mode !== 'defense' && mode !== 'boss') switchMode('range');
      } else if (k === 'x') {
        const order: Mode[] = ['chase', 'build', 'range', 'defense', 'boss'];
        switchMode(order[(order.indexOf(mode) + 1) % order.length]);
      } else if (k === 'q' && mode === 'range') {
        patch({ rangeWeapon: settingsRef.current.rangeWeapon === 'flak' ? 'missile' : 'flak' });
      } else if (k === 'q' && mode === 'defense') {
        engineRef.current?.fireDefenseCassette();
      } else if (k === 'e' && mode === 'defense') {
        engineRef.current?.fireDefenseHeavy();
      } else if (k === 'c') engineRef.current?.clearObjects();
      else if (k === 'v') engineRef.current?.clearWrecks();
      else if (e.code === 'Space') {
        engineRef.current?.unlockAudio();
        if (mode === 'range') {
          engineRef.current?.launchRangeSalvo();
        } else if (mode === 'defense') {
          engineRef.current?.fireDefenseCassette();
        } else if (mode === 'build' && settingsRef.current.fighterEnabled) {
          engineRef.current?.fireSalvo();
        } else {
          engineRef.current?.launch();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [patch, selectTool, switchMode, togglePause, paused]);


  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onMove = (e: React.PointerEvent) => {
    const p = local(e);
    if (p) engineRef.current?.pointerMove(p.x, p.y);
  };

  const onDown = (e: React.PointerEvent) => {
    if (paused) return;
    const p = local(e);
    if (!p) return;
    engineRef.current?.unlockAudio();
    engineRef.current?.pointerDown(p.x, p.y, e.button);
  };

  const onUp = () => {
    engineRef.current?.pointerUp();
  };

  const onContext = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const stop = (e: React.PointerEvent) => {
    e.stopPropagation();
    engineRef.current?.pointerLeave();
  };

  const randomize = () => {
    const keys = Object.keys(THEMES) as ThemeKey[];
    patch({
      speed: Math.round(rand(120, 420)),
      agility: Math.round(rand(120, 620)),
      maxRockets: Math.round(rand(1, 4)),
      scale: Math.round(rand(0.7, 1.6) * 20) / 20,
      trail: Math.round(rand(100, 360)),
      turbulence: Math.round(rand(0, 90)),
      power: Math.round(rand(0.7, 2.2) * 10) / 10,
      glow: Math.round(rand(25, 100)),
      fuel: Math.round(rand(3, 12) * 2) / 2,
      drag: Math.round(rand(0, 1) * 20) / 20,
      theme: keys[Math.floor(Math.random() * keys.length)],
    });
    setToast({ text: 'Пресет применён' });
  };

  const resetAll = () => {
    engineRef.current?.setPaused(false);
    setPaused(false);
    setSettings({ ...DEFAULTS, mode: settingsRef.current.mode });
    setToast({ text: 'Настройки сброшены' });
  };

  const toggleMute = () => {
    const next = !settings.muted;
    patch({ muted: next });
    if (!next) engineRef.current?.unlockAudio();
  };

  const theme = THEMES[settings.theme];
  const isChase = settings.mode === 'chase';
  const isRange = settings.mode === 'range';
  const isDefense = settings.mode === 'defense';
  const isBoss = settings.mode === 'boss';
  const isFighter = settings.mode === 'build' && settings.fighterEnabled;
  const cssVars = {
    '--accent': theme.accent,
    '--accent2': theme.accent2,
    '--hot': theme.hot,
    '--warn': theme.warn,
    '--ok': theme.ok,
    '--bg': theme.bgBottom,
    '--bg-top': theme.bgTop,
  } as React.CSSProperties;

  const fuelPct = Math.round(hud.fuelPct * 100);
  const fuelClass = hud.fuelPct < 0.25 ? 'low' : hud.fuelPct < 0.55 ? 'mid' : '';

  const firePrimary = () => {
    if (paused) return;
    engineRef.current?.unlockAudio();
    if (isRange) engineRef.current?.fireRangePrimary();
    else if (isDefense) engineRef.current?.fireDefenseCassette();
    else if (isBoss) engineRef.current?.launchBossSalvo();
    else if (isFighter) engineRef.current?.fireSalvo();
    else engineRef.current?.launch();
  };

  const clearLabel = isBoss
    ? '↺ Новый рейд'
    : isDefense ? '↺ Заново' : isRange ? '↺ Рестарт' : isChase ? '🧹 Обломки' : '🧹 Очистка';
  const clearTitle = isBoss
    ? 'Новый рейд: первый уровень, полный корпус дредноута'
    : isDefense
    ? 'Начать оборону заново: полный корпус, первая волна'
    : isRange
    ? 'Сбросить счёт и заново расставить цели'
    : isChase ? 'Убрать обломки' : 'Очистить сцену';

  const clearAction = () => {
    if (isBoss) engineRef.current?.restartBoss();
    else if (isDefense) engineRef.current?.restartDefense();
    else engineRef.current?.clearScene();
  };

  const defenseHpPct = Math.max(0, Math.min(1, hud.defenseHp / Math.max(1, hud.defenseHpMax)));
  const routePct = Math.max(0, Math.min(1, hud.defenseRoute));
  const heatAPct = Math.max(0, Math.min(1, hud.defenseHeatA / 100));
  const heatBPct = Math.max(0, Math.min(1, hud.defenseHeatB / 100));
  const cassettePct = hud.cassetteMax > 0
    ? Math.max(0, Math.min(1, hud.cassetteAmmo / hud.cassetteMax))
    : 0;
  const cd1Max = Math.max(1, settings.defenseReload1);
  const cd2Max = Math.max(0.8, settings.defenseReload2);
  const cd1Pct = Math.max(0, Math.min(1, 1 - hud.defenseCd1 / cd1Max));
  const cd2Pct = Math.max(0, Math.min(1, 1 - hud.defenseCd2 / cd2Max));
  const engineStall = Math.max(0, hud.defenseEngineStall ?? 0);
  const engineStalling = engineStall > 0;

  const bossHpPct = Math.max(0, Math.min(1, hud.bossHp / Math.max(1, hud.bossHpMax)));
  const bossShieldPct = Math.max(0, Math.min(1, hud.bossShieldPct));
  const bossBasePct = Math.max(0, Math.min(1, hud.bossBaseHp / Math.max(1, hud.bossBaseHpMax)));
  const bossReloadPct = Math.max(0, Math.min(1, hud.bossReloadPct));
  const bossOnline = hud.bossModuleLabels
    .reduce((sum, _, i) => sum + (hud.bossModulesOffline[i] ? 0 : 1), 0);
  const bossPhaseLabel = BOSS_PHASE_LABEL[hud.bossPhase] ?? 'ЩИТ';

  const stats = isBoss
    ? [
        { value: `${Math.round(bossHpPct * 100)}%`, label: 'корпус' },
        { value: `${Math.round(bossShieldPct * 100)}%`, label: 'щит' },
        { value: String(hud.score), label: 'очков' },
      ]
    : isDefense
    ? [
        { value: `${Math.round(defenseHpPct * 100)}%`, label: 'корпус' },
        { value: `${Math.round(routePct * 100)}%`, label: 'маршрут' },
        { value: String(hud.defenseKills), label: 'сбито' },
      ]
    : isRange
    ? [
        { value: String(hud.score), label: 'очков' },
        { value: String(hud.hits), label: 'поражено' },
        { value: `${hud.accuracy.toFixed(1)}%`, label: 'точность' },
      ]
    : isFighter
    ? [
        { value: `${hud.fighterLoaded}/${hud.fighterTotal}`, label: 'на пилонах' },
        { value: String(hud.flying), label: 'в воздухе' },
        { value: String(hud.hits), label: 'попаданий' },
      ]
    : [
        { value: String(isChase ? hud.hits : hud.targets), label: isChase ? 'перехватов' : 'целей' },
        { value: String(hud.flying), label: 'в полёте' },
        { value: String(isChase ? hud.wrecks : hud.hits), label: isChase ? 'обломков' : 'попаданий' },
      ];


  return (
    <div
      ref={containerRef}
      className={`rc-root rc-root--${settings.mode}${hudVisible ? '' : ' rc-root--hud-off'}`}
      style={cssVars}
      onPointerMove={onMove}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => engineRef.current?.pointerLeave()}
      onContextMenu={onContext}
    >
      <canvas ref={canvasRef} className="rc-canvas" />

      {failed && (
        <div className="rc-fallback">
          Браузер не поддерживает Canvas 2D — сцена не может быть отрисована.
        </div>
      )}

      {!hudVisible && (
        <button
          type="button"
          className="rc-hud-restore"
          onClick={() => setHudVisible(true)}
          onPointerDown={stop}
          onPointerMove={stop}
          title="Показать HUD (H)"
        >
          HUD <kbd>H</kbd>
        </button>
      )}

      <header className="rc-top" onPointerMove={stop} onPointerDown={stop}>
        <div className="rc-brand">
          <span className="rc-logo">🚀</span>
          <h1>ROCKET LAB</h1>
        </div>

        <div className="rc-top-right">
          <span className="rc-fps">{hud.fps} FPS</span>
          {paused && <span className="rc-chip rc-chip--pause">ПАУЗА</span>}
          <button
            type="button"
            className="rc-hud-btn"
            onClick={() => setHudVisible(false)}
            title="Скрыть HUD (H)"
          >
            HUD <kbd>H</kbd>
          </button>
          <span className={`rc-chip ${!isChase && !isRange && !isDefense && !isBoss && hud.targets === 0 ? 'rc-chip--empty' : ''}`}>
            {isBoss
              ? hud.bossOver
                ? hud.bossVictory ? 'ДРЕДНОУТ УНИЧТОЖЕН' : 'ПЛАТФОРМА ПОТЕРЯНА'
                : `УР. ${hud.bossLevel} · ${bossPhaseLabel} · КОРПУС ${Math.round(bossHpPct * 100)}%`
              : isDefense
              ? hud.defenseOver
                ? hud.defenseVictory ? 'КОНВОЙ ПРОШЁЛ' : 'КРЕЙСЕР ПОТЕРЯН'
                : engineStalling
                ? `ДВИГАТЕЛЬ · РЕМОНТ ${engineStall.toFixed(1)} с`
                : `ВОЛНА ${hud.defenseWave} · МАРШРУТ ${Math.round(routePct * 100)}% · КОРПУС ${Math.round(defenseHpPct * 100)}%`
              : isRange
              ? `ОЧКИ: ${hud.score}`
              : isChase
              ? `ПЕРЕХВАТОВ: ${hud.hits}`
              : hud.targets === 0 ? 'НЕТ ЦЕЛЕЙ' : `ЦЕЛЕЙ: ${hud.targets}`}
          </span>
        </div>
      </header>

      <aside className="rc-panel" onPointerMove={stop} onPointerDown={stop}>
        <PanelCard
          title="Пульт"
          className="rc-card--dock"
          aside={<span className="rc-tag">{MODE_LABEL[settings.mode]}</span>}
        >
          <Segmented
            value={settings.mode}
            options={MODE_OPTIONS}
            onChange={switchMode}
            columns={2}
            ariaLabel="Режим сцены"
          />

          <div className="rc-stats">
            {stats.map((stat) => (
              <div className="rc-stat" key={stat.label}>
                <b>{stat.value}</b>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>

          <div className="rc-substat">
            {isBoss ? (
              <>
                <span>Модули: <b>{bossOnline}/{hud.bossModuleLabels.length || 5}</b></span>
                <span>В воздухе: <b>{hud.bossIncoming}</b></span>
              </>
            ) : isDefense ? (
              <>
                <span>Врагов: <b>{hud.defenseEnemies}</b></span>
                <span className={engineStalling ? 'rc-warn-text' : ''}>
                  {engineStalling
                    ? `Двигатель: ремонт ${engineStall.toFixed(1)} с`
                    : hud.defenseOverheated ? 'ПЕРЕГРЕВ' : hud.defenseLocked ? 'ЗАХВАТ' : 'ГОТОВ'}
                </span>
              </>
            ) : isRange ? (
              <>
                <span>Снаряды: <b>{hud.shells}</b></span>
                <span>ЗУР: <b>{hud.missiles}</b></span>
              </>
            ) : (
              <>
                <span>Столкновения: <b>{hud.collisions}</b></span>
                {!isChase && <span>Цели: <b>{hud.targets}</b></span>}
                {isChase && <span>Скорость: <b>{hud.speed}</b></span>}
              </>
            )}
          </div>

          {isRange && (
            <div className="rc-fuel">
              <div className="rc-fuel-head">
                <span>Перезарядка ЗУР</span>
                <b>{Math.round(hud.reloadPct * 100)}%</b>
              </div>
              <div className="rc-fuel-bar">
                <div
                  className={`rc-fuel-fill ${hud.reloadPct < 0.35 ? 'low' : hud.reloadPct < 0.75 ? 'mid' : ''}`}
                  style={{ width: `${Math.round(hud.reloadPct * 100)}%` }}
                />
              </div>
            </div>
          )}

          {isDefense && (
            <>
              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Корпус</span>
                  <b>{Math.round(hud.defenseHp)} / {Math.round(hud.defenseHpMax)}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${defenseHpPct < 0.3 ? 'low' : defenseHpPct < 0.6 ? 'mid' : ''}`}
                    style={{ width: `${Math.round(defenseHpPct * 100)}%` }}
                  />
                </div>
              </div>

              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Маршрут конвоя</span>
                  <b>{Math.round(routePct * 100)}%{hud.defenseVictory ? ' · ВЫШЕЛ' : ''}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className="rc-fuel-fill"
                    style={{ width: `${Math.round(routePct * 100)}%` }}
                  />
                </div>
              </div>

              <div className="rc-defense-ciws">
                {([
                  { key: 'A', pct: heatAPct, over: hud.defenseOverheatedA },
                  { key: 'B', pct: heatBPct, over: hud.defenseOverheatedB },
                ]).map((c) => (
                  <div className="rc-fuel" key={c.key}>
                    <div className="rc-fuel-head">
                      <span>CIWS-{c.key}</span>
                      <b>{c.over ? 'ПЕРЕГРЕВ' : `${Math.round(c.pct * 100)}%`}</b>
                    </div>
                    <div className="rc-fuel-bar">
                      <div
                        className={`rc-fuel-fill ${c.over || c.pct > 0.85 ? 'low' : c.pct > 0.55 ? 'mid' : ''}`}
                        style={{ width: `${Math.round(c.pct * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Магазин кассеты</span>
                  <b>{hud.cassetteAmmo} / {hud.cassetteMax}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${cassettePct < 0.3 ? 'low' : cassettePct < 0.6 ? 'mid' : ''}`}
                    style={{ width: `${Math.round(cassettePct * 100)}%` }}
                  />
                </div>
              </div>

              {hud.defenseEscortLabels.length > 0 && (
                <div className="rc-defense-modules">
                  {hud.defenseEscortLabels.map((label, i) => {
                    const alive = hud.defenseEscortsAlive[i] ?? true;
                    const pct = Math.max(0, Math.min(1, hud.defenseEscorts[i] ?? 0));
                    const maxHp = Math.max(1, Math.round(hud.defenseEscortsMax[i] ?? 0));
                    return (
                      <div className={`rc-defense-module ${alive ? '' : 'offline'}`} key={`${label}-${i}`}>
                        <span>{label}</span>
                        <div className="rc-fuel-bar">
                          <div
                            className={`rc-fuel-fill ${!alive || pct < 0.34 ? 'low' : pct < 0.7 ? 'mid' : ''}`}
                            style={{ width: `${Math.round(pct * 100)}%` }}
                          />
                        </div>
                        <b>{alive ? `${Math.ceil(pct * maxHp)}/${maxHp}` : 'ЗАТОНУЛ'}</b>
                      </div>
                    );
                  })}
                </div>
              )}

              {hud.defenseModuleLabels.length > 0 && (
                <div className="rc-defense-modules">
                  {hud.defenseModuleLabels.map((label, i) => {
                    const offline = hud.defenseModulesOffline[i] ?? false;
                    const pct = Math.max(0, Math.min(1, hud.defenseModules[i] ?? 1));
                    return (
                      <div className={`rc-defense-module ${offline ? 'offline' : ''}`} key={`${label}-${i}`}>
                        <span>{label}</span>
                        <div className="rc-fuel-bar">
                          <div
                            className={`rc-fuel-fill ${offline || pct < 0.34 ? 'low' : pct < 0.7 ? 'mid' : ''}`}
                            style={{ width: `${Math.round(pct * 100)}%` }}
                          />
                        </div>
                        <b>{offline ? 'ОТКАЗ' : `${Math.round(pct * 100)}%`}</b>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rc-defense-cds">
                <div className="rc-defense-cd">
                  <span>Q кассета</span>
                  <div className="rc-fuel-bar">
                    <div
                      className={`rc-fuel-fill ${cd1Pct < 1 ? 'mid' : ''}`}
                      style={{ width: `${Math.round(cd1Pct * 100)}%` }}
                    />
                  </div>
                  <b>{cd1Pct >= 1 ? 'ГОТОВ' : `${hud.defenseCd1.toFixed(1)} с`}</b>
                </div>
                <div className="rc-defense-cd">
                  <span>E тяжёлая</span>
                  <div className="rc-fuel-bar">
                    <div
                      className={`rc-fuel-fill ${cd2Pct < 1 ? 'mid' : ''}`}
                      style={{ width: `${Math.round(cd2Pct * 100)}%` }}
                    />
                  </div>
                  <b>{hud.defenseSalvoQueue > 0 ? `В СЕРИИ: ${hud.defenseSalvoQueue}` : cd2Pct >= 1 ? 'ГОТОВ' : `${hud.defenseCd2.toFixed(1)} с`}</b>
                </div>
              </div>
            </>
          )}

          {isBoss && (
            <>
              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Корпус дредноута</span>
                  <b>{Math.round(hud.bossHp)} / {Math.round(hud.bossHpMax)}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${bossHpPct < 0.3 ? 'low' : bossHpPct < 0.6 ? 'mid' : ''}`}
                    style={{ width: `${Math.round(bossHpPct * 100)}%` }}
                  />
                </div>
              </div>

              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Купол щита</span>
                  <b>{bossShieldPct > 0 ? `${Math.round(bossShieldPct * 100)}%` : 'ПАЛ'}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${bossShieldPct < 0.34 ? 'low' : 'mid'}`}
                    style={{ width: `${Math.round(bossShieldPct * 100)}%` }}
                  />
                </div>
              </div>

              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Платформа</span>
                  <b>{Math.round(hud.bossBaseHp)} / {Math.round(hud.bossBaseHpMax)}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${bossBasePct < 0.3 ? 'low' : bossBasePct < 0.6 ? 'mid' : ''}`}
                    style={{ width: `${Math.round(bossBasePct * 100)}%` }}
                  />
                </div>
              </div>

              <div className="rc-fuel">
                <div className="rc-fuel-head">
                  <span>Перезарядка платформы</span>
                  <b>{bossReloadPct >= 1 ? 'ГОТОВ' : `${Math.round(bossReloadPct * 100)}%`}</b>
                </div>
                <div className="rc-fuel-bar">
                  <div
                    className={`rc-fuel-fill ${bossReloadPct < 0.35 ? 'low' : bossReloadPct < 0.75 ? 'mid' : ''}`}
                    style={{ width: `${Math.round(bossReloadPct * 100)}%` }}
                  />
                </div>
              </div>

              {hud.bossModuleLabels.length > 0 && (
                <div className="rc-defense-modules">
                  {hud.bossModuleLabels.map((label, i) => {
                    const offline = hud.bossModulesOffline[i] ?? false;
                    const pct = Math.max(0, Math.min(1, hud.bossModules[i] ?? 1));
                    return (
                      <div className={`rc-defense-module ${offline ? 'offline' : ''}`} key={`${label}-${i}`}>
                        <span>{label}</span>
                        <div className="rc-fuel-bar">
                          <div
                            className={`rc-fuel-fill ${offline || pct < 0.34 ? 'low' : pct < 0.7 ? 'mid' : ''}`}
                            style={{ width: `${Math.round(pct * 100)}%` }}
                          />
                        </div>
                        <b>{offline ? 'ОТКАЗ' : `${Math.round(pct * 100)}%`}</b>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {isChase && settings.fuelOn && (
            <div className="rc-fuel">
              <div className="rc-fuel-head">
                <span>Топливо</span>
                <b>{hud.fuel < 0 ? '∞' : `${hud.fuel.toFixed(1)} с`}</b>
              </div>
              <div className="rc-fuel-bar">
                <div className={`rc-fuel-fill ${fuelClass}`} style={{ width: `${fuelPct}%` }} />
              </div>
            </div>
          )}

          <div className="rc-actions-row">
            <button
              className={`rc-btn-ghost ${paused ? 'on' : ''}`}
              onClick={togglePause}
              title="Пауза / продолжить (P)"
            >
              {paused ? '▶ Продолжить' : '⏸ Пауза'}
            </button>
            <button className="rc-btn-ghost" onClick={resetAll} title="Сбросить настройки режима">
              ↺ Сброс
            </button>
            <button className="rc-btn-ghost" onClick={clearAction} title={clearTitle}>
              {clearLabel}
            </button>
          </div>
        </PanelCard>


        {isBoss && (
          <>
            <PanelCard
              title="Огневая платформа"
              aside={<span className="rc-tag">{`УР. ${hud.bossLevel}`}</span>}
            >
              <button className="rc-btn-primary rc-btn--fire" onClick={firePrimary}>
                {`🚀 ЗАЛП ${settings.bossSalvo}× ПО ДРЕДНОУТУ · ПКМ`}
              </button>
              <button
                className="rc-btn-ghost rc-btn--wide"
                onClick={() => engineRef.current?.launchBossMissile()}
              >
                🎯 ОДИНОЧНЫЙ ПУСК · ЛКМ
              </button>
              <div className="rc-substat">
                <span>{hud.bossOver ? 'Рейд окончен' : `Фаза: ${bossPhaseLabel}`}</span>
                <span>{bossReloadPct >= 1 ? 'Ячейки готовы' : `Перезарядка ${Math.round(bossReloadPct * 100)}%`}</span>
              </div>
              <div className="rc-help">
                Клик по модулю назначает цель: ракета сама доворачивает на генератор, башню
                или реактор. Зенитки дредноута сбивают ракеты на подлёте, а «ланцеты»
                бьют по вашей платформе — держите её прочность выше нуля.
              </div>
            </PanelCard>

            <PanelCard title="Рейд на дредноут">
              <Slider label="Сложность" value={settings.bossDifficulty} min={1} max={5} step={1}
                onChange={(v) => patch({ bossDifficulty: v })} />
              <div className="rc-substat">
                <span>Темп башен и «ланцетов»</span>
                <span>{`уровень ${hud.bossLevel}`}</span>
              </div>
              <Slider label="Ракет в залпе" value={settings.bossSalvo} min={1} max={6} step={1}
                unit=" ракет" onChange={(v) => patch({ bossSalvo: v })} />
              <Segmented
                value={String(settings.bossSalvo)}
                options={BOSS_SALVO_PRESETS}
                onChange={(v) => patch({ bossSalvo: Number(v) })}
                columns={4}
                ariaLabel="Пресеты залпа платформы"
              />
              <Slider label="Перезарядка платформы" value={settings.bossReload}
                min={BOSS_RELOAD_MIN} max={BOSS_RELOAD_MAX} step={0.05} unit=" с"
                onChange={(v) => patch({ bossReload: v })} />
              <Slider label="Прочность платформы" value={settings.bossBaseHp}
                min={BOSS_BASE_HP_MIN} max={BOSS_BASE_HP_MAX} step={10} unit=" HP"
                onChange={(v) => patch({ bossBaseHp: v })} />
              <div className="rc-actions-row two">
                <button className="rc-btn-ghost" onClick={() => engineRef.current?.restartBoss()}>
                  ↺ Новый рейд
                </button>
                <button className="rc-btn-ghost" onClick={() => engineRef.current?.nextBossLevel()}>
                  ⏭ Уровень +1
                </button>
              </div>
            </PanelCard>
          </>
        )}

        {isChase && (
          <>
            <PanelCard title="Ракеты и наведение">
              <Slider label="Скорость" value={settings.speed} min={60} max={600} step={10} unit=" px/с"
                onChange={(v) => patch({ speed: v })} />
              <Slider label="Поворот" value={settings.agility} min={60} max={720} step={10} unit="°/с"
                onChange={(v) => patch({ agility: v })} />
              <Slider label="Макс. ракет" value={settings.maxRockets} min={1} max={6}
                onChange={(v) => patch({ maxRockets: v })} />
              <Toggle label="Столкновения ракет" value={settings.collisions}
                onChange={(v) => patch({ collisions: v })} />
              <Toggle label="Авто-перезапуск" value={settings.auto}
                onChange={(v) => patch({ auto: v })} />
              <Toggle label="Направляющая к цели" value={settings.guide}
                onChange={(v) => patch({ guide: v })} />
              <button className="rc-btn-primary" onClick={firePrimary}>🚀 Пуск</button>
            </PanelCard>

            <PanelCard title="Топливо">
              <Toggle label="Лимит топлива" value={settings.fuelOn}
                onChange={(v) => patch({ fuelOn: v })} />
              {settings.fuelOn && (
                <Slider label="Запас" value={settings.fuel} min={1} max={20} step={0.5} unit=" с"
                  onChange={(v) => patch({ fuel: v })} />
              )}
              <Slider label="Затухание" value={settings.drag} min={0} max={1} step={0.05}
                onChange={(v) => patch({ drag: v })} />
              <Slider label="Жизнь обломка" value={settings.wreckLife} min={3} max={30} step={1} unit=" с"
                onChange={(v) => patch({ wreckLife: v })} />
              {settings.auto && (
                <Slider label="Пауза пуска" value={settings.respawnDelay} min={0.2} max={4} step={0.1} unit=" с"
                  onChange={(v) => patch({ respawnDelay: v })} />
              )}
              {settings.fuelOn && (
                <Toggle label="Топливо над ракетой" value={settings.showFuel}
                  onChange={(v) => patch({ showFuel: v })} />
              )}
              <Toggle label="Прицел" value={settings.reticle}
                onChange={(v) => patch({ reticle: v })} />
            </PanelCard>
          </>
        )}

        {isDefense && (
          <>
            <PanelCard title="Вооружение крейсера">
              <button className="rc-btn-primary rc-btn--fire" onClick={firePrimary}>
                {`🚀 КАССЕТА · БУСТЕР + ${CASSETTE_SALVO_ROCKETS} БЧ · Q`}
              </button>
              <button
                className="rc-btn-ghost rc-btn--wide"
                onClick={() => engineRef.current?.fireDefenseHeavy()}
              >
                {hud.defenseLocked
                  ? `🎯 ТЯЖЁЛАЯ ${settings.defenseHeavySalvo}× ПО ЗАХВАТУ · E`
                  : `🎯 ТЯЖЁЛАЯ ${settings.defenseHeavySalvo}× · E`}
              </button>
              <div className="rc-substat">
                <span>Клик по врагу — захват и пуск</span>
                <span>{hud.defenseLocked ? 'Цель захвачена' : 'Нет захвата'}</span>
              </div>
              <div className="rc-help">
                Зенитки эскадры — две на флагмане и по одной на трёх эскортах —
                бьют автоматически, но перегреваются. Одна кассета — это бустер,
                который раскрывается в семь самонаводящихся суббоеголовок.
                Тяжёлая ракета идёт серией и добивает крупные цели.
              </div>
            </PanelCard>

            <PanelCard title="Оборона">
              <Slider label="Сложность" value={settings.defenseDifficulty} min={1} max={5} step={1}
                onChange={(v) => patch({ defenseDifficulty: v })} />
              <div className="rc-substat">
                <span>Волны идут отрядами</span>
                <span>3–5 дронов + 1–2 ракетницы</span>
              </div>
              <Slider label="Прочность корпуса" value={settings.defenseMaxHp} min={50} max={400} step={10}
                unit=" HP" onChange={(v) => patch({ defenseMaxHp: v })} />
              <Slider label="Охлаждение зенитки" value={settings.defenseCooling} min={8} max={60} step={1}
                unit=" %/с" onChange={(v) => patch({ defenseCooling: v })} />
              <Slider label="Тяжёлых в серии" value={settings.defenseHeavySalvo} min={1} max={4} step={1}
                unit=" ракет"
                onChange={(v) => patch({ defenseHeavySalvo: v })} />
              <Slider label="Скорострельность ЗУ" value={settings.defenseCiwsRate} min={0.5} max={2.5}
                step={0.1} unit=" ×" onChange={(v) => patch({ defenseCiwsRate: v })} />
              <Slider label="Перезарядка кассеты" value={settings.defenseReload1} min={3} max={20} step={0.5}
                unit=" с" onChange={(v) => patch({ defenseReload1: v })} />
              <Slider label="Перезарядка тяжёлой" value={settings.defenseReload2} min={2} max={12} step={0.5}
                unit=" с" onChange={(v) => patch({ defenseReload2: v })} />
              <button className="rc-btn-primary" onClick={() => engineRef.current?.restartDefense()}>
                ↺ Начать оборону заново
              </button>
            </PanelCard>
          </>
        )}

        {settings.mode === 'build' && (
          <>
            <PanelCard title="Полигон">
              <Segmented
                value={isFighter ? 'fighter' : 'auto'}
                options={[
                  { value: 'auto', label: 'Авто-пуск' },
                  { value: 'fighter', label: '✈ Истребитель' },
                ]}
                onChange={(v) => patch({ fighterEnabled: v === 'fighter' })}
                columns={2}
                ariaLabel="Режим полигона"
              />
            </PanelCard>

            {isFighter && (
              <PanelCard title="Истребитель">
                <button className="rc-btn-primary rc-btn--fire" onClick={firePrimary}>
                  🔥 ОГОНЬ
                </button>
                <div className="rc-actions-row two">
                  <button className="rc-btn-ghost" onClick={() => engineRef.current?.lockTarget(null)}>
                    Сбросить цель
                  </button>
                  <button className="rc-btn-ghost" onClick={() => engineRef.current?.reloadAllHardpoints()}>
                    Перезарядить
                  </button>
                </div>
                <Slider label="Скорость" value={settings.fighterSpeed} min={60} max={400} step={10} unit=" px/с"
                  onChange={(v) => patch({ fighterSpeed: v })} />
                <Slider label="Поворот" value={settings.fighterTurn} min={30} max={240} step={10} unit="°/с"
                  onChange={(v) => patch({ fighterTurn: v })} />
                <Slider label="Размер" value={settings.fighterScale} min={0.6} max={1.6} step={0.05} unit="×"
                  onChange={(v) => patch({ fighterScale: v })} />
                <Toggle label="Патрулирование" value={settings.autoPatrol}
                  onChange={(v) => patch({ autoPatrol: v })} />
                <Toggle label="Рамка захвата" value={settings.showLock}
                  onChange={(v) => patch({ showLock: v })} />
              </PanelCard>
            )}


            <PanelCard title="Ракеты и наведение">
              <Slider label="Скорость" value={settings.speed} min={60} max={600} step={10} unit=" px/с"
                onChange={(v) => patch({ speed: v })} />
              <Slider label="Поворот" value={settings.agility} min={60} max={720} step={10} unit="°/с"
                onChange={(v) => patch({ agility: v })} />
              {!isFighter && (
                <Slider label="Макс. ракет" value={settings.maxRockets} min={1} max={6}
                  onChange={(v) => patch({ maxRockets: v })} />
              )}
              <Toggle label="Столкновения ракет" value={settings.collisions}
                onChange={(v) => patch({ collisions: v })} />
              <Toggle label="Направляющая к цели" value={settings.guide}
                onChange={(v) => patch({ guide: v })} />
              {!isFighter && (
                <>
                  <Toggle label="Авто-пуск по целям" value={settings.auto}
                    onChange={(v) => patch({ auto: v })} />
                  <button className="rc-btn-primary" onClick={firePrimary}>🚀 Пуск</button>
                </>
              )}
            </PanelCard>

            {isFighter && (
              <PanelCard title="Залп и пуск">
                <Slider label="Ракет в залпе" value={settings.salvoSize} min={1} max={6} step={1}
                  onChange={(v) => patch({ salvoSize: v })} />
                <Slider label="Интервал залпа" value={settings.salvoDelay} min={0.05} max={0.4} step={0.05} unit=" с"
                  onChange={(v) => patch({ salvoDelay: v })} />
                <Slider label="Зажигание" value={settings.ignitionDelay} min={0.1} max={1} step={0.05} unit=" с"
                  onChange={(v) => patch({ ignitionDelay: v })} />
                <Slider label="Импульс сброса" value={settings.ejectImpulse} min={20} max={200} step={10} unit=" px/с"
                  onChange={(v) => patch({ ejectImpulse: v })} />
                <Slider label="Просадка" value={settings.ejectDrop} min={0} max={300} step={10} unit=" px/с²"
                  onChange={(v) => patch({ ejectDrop: v })} />
                <Slider label="Перезарядка" value={settings.reloadTime} min={0.5} max={6} step={0.5} unit=" с"
                  onChange={(v) => patch({ reloadTime: v })} />
              </PanelCard>
            )}

            <PanelCard title="Сцена">
              <Segmented
                value={settings.tool}
                options={[
                  { value: 'target', label: '🎯 Мишень' },
                  { value: 'wall', label: '🧱 Стена' },
                  { value: 'erase', label: '🧽 Ластик' },
                ]}
                onChange={selectTool}
                columns={3}
                ariaLabel="Инструмент сцены"
              />
              <Toggle label="Стена вертикально" value={settings.wallVertical}
                onChange={(v) => patch({ wallVertical: v })} />
              {!isFighter && settings.auto && (
                <Slider label="Пауза пуска" value={settings.launchDelay} min={0.2} max={3} step={0.1} unit=" с"
                  onChange={(v) => patch({ launchDelay: v })} />
              )}
              <button className="rc-btn-ghost" onClick={() => engineRef.current?.scatter()}>
                🎲 Расставить объекты
              </button>
            </PanelCard>
          </>
        )}


        {isRange && (
          <>
            <PanelCard title="Вооружение">
              <Segmented
                value={settings.rangeWeapon}
                options={[
                  { value: 'flak', label: '💥 Зенитка' },
                  { value: 'missile', label: '🚀 Ракетница' },
                ]}
                onChange={(v) => patch({ rangeWeapon: v })}
                columns={2}
                ariaLabel="Оружие тира"
              />
              <button className="rc-btn-primary rc-btn--fire" onClick={firePrimary}>
                {settings.rangeWeapon === 'flak' ? '💥 ОГОНЬ' : '🚀 ЗАЛП ЗУР'}
              </button>
              {settings.rangeWeapon === 'flak' ? (
                <Slider label="Скорострельность" value={settings.rangeRate} min={1} max={14} step={0.5} unit=" выстр/с"
                  onChange={(v) => patch({ rangeRate: v })} />
              ) : (
                <>
                  <Slider label="Ракет в залпе" value={settings.rangeSalvo} min={1} max={RANGE_SALVO_MAX} step={1}
                    onChange={(v) => patch({ rangeSalvo: v })} />
                  <Segmented
                    value={String(settings.rangeSalvo)}
                    options={RANGE_SALVO_PRESETS}
                    onChange={(v) => patch({ rangeSalvo: Number(v) })}
                    columns={4}
                    ariaLabel="Пресеты залпа ЗУР"
                  />
                  <Slider label="Перезарядка" value={settings.rangeReload} min={0.5} max={6} step={0.1} unit=" с"
                    onChange={(v) => patch({ rangeReload: v })} />
                </>
              )}
              <Slider label="Поворот башни" value={settings.rangeTurn} min={40} max={360} step={10} unit="°/с"
                onChange={(v) => patch({ rangeTurn: v })} />
            </PanelCard>

            <PanelCard title="Цели">
              <Slider label="Целей" value={settings.rangeTargetCount} min={2} max={10} step={1}
                onChange={(v) => patch({ rangeTargetCount: v })} />
              <Slider label="Скорость целей" value={settings.rangeTargetSpeed} min={20} max={220} step={10} unit=" px/с"
                onChange={(v) => patch({ rangeTargetSpeed: v })} />
              <Segmented
                value={settings.rangePath}
                options={RANGE_PATH_OPTIONS}
                onChange={(v) => patch({ rangePath: v })}
                columns={4}
                ariaLabel="Траектории целей"
              />
            </PanelCard>
          </>
        )}

        <details className="rc-card rc-fold">
          <summary className="rc-fold-summary">
            <span>Визуал и физика</span>
            <span className="rc-fold-meta">FX · ЗВУК</span>
          </summary>
          <div className="rc-card-body">
            <Slider label="Размер ракет" value={settings.scale} min={0.6} max={1.8} step={0.05} unit="×"
              onChange={(v) => patch({ scale: v })} />
            <Slider label="Шлейф" value={settings.trail} min={60} max={400} step={10}
              onChange={(v) => patch({ trail: v })} />
            <Slider label="Турбулентность" value={settings.turbulence} min={0} max={100}
              onChange={(v) => patch({ turbulence: v })} />
            <Slider label="Взрыв" value={settings.power} min={0.5} max={2.5} step={0.1} unit="×"
              onChange={(v) => patch({ power: v })} />
            <Slider label="Свечение" value={settings.glow} min={0} max={100}
              onChange={(v) => patch({ glow: v })} />
            <Segmented
              value={settings.theme}
              options={THEME_OPTIONS}
              onChange={(v) => patch({ theme: v })}
              columns={4}
              ariaLabel="Палитра сцены"
            />
            <Toggle label="Звук" value={!settings.muted} onChange={() => toggleMute()} />
            <div className="rc-actions-row two">
              <button className="rc-btn-ghost" onClick={randomize}>🎲 Пресет</button>
              <button className="rc-btn-ghost" onClick={() => engineRef.current?.exportPng()}>🖼 PNG</button>
            </div>
          </div>
        </details>
      </aside>


      <div className="rc-hint">
        {isBoss ? (
          <>
            <b>ЛКМ</b> одиночный пуск · <b>ПКМ</b> залп веером · <kbd>Space</kbd> залп · <kbd>1</kbd>/<kbd>2</kbd> пуск · <kbd>P</kbd> пауза
          </>
        ) : isDefense ? (
          <>
            <b>ЛКМ</b> захват · <kbd>Q</kbd> кассета · <kbd>E</kbd> серия тяжёлых · <kbd>Space</kbd> пуск · <kbd>P</kbd> пауза
          </>
        ) : isRange ? (
          <>
            <b>ЛКМ</b> огонь · <b>Space</b> залп · <kbd>Q</kbd> оружие · <kbd>P</kbd> пауза
          </>
        ) : isFighter ? (
          <>
            <b>ЛКМ</b> цель / постройка · <b>ПКМ</b> удалить · <b>Space</b> залп · <kbd>P</kbd> пауза
          </>
        ) : isChase ? (
          <>
            <b>Курсор</b> наведение · <kbd>Space</kbd> пуск · <kbd>V</kbd> обломки · <kbd>P</kbd> пауза
          </>
        ) : (
          <>
            <b>ЛКМ</b> поставить · <b>ПКМ</b> убрать · <kbd>1</kbd>–<kbd>3</kbd> инструмент · <kbd>P</kbd> пауза
          </>
        )}
        <span className="rc-hint-tail"> · <kbd>H</kbd> HUD</span>
      </div>

      {isBoss && hud.bossOver && (
        <div
          className="rc-defense-restart rc-boss-restart"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <span>
            {hud.bossVictory
              ? `Дредноут уровня ${hud.bossLevel} уничтожен · очков ${hud.score} · платформа ${Math.round(bossBasePct * 100)}%`
              : `Платформа уничтожена · уровень ${hud.bossLevel} · модулей сбито ${hud.bossModuleLabels.length - bossOnline}/${hud.bossModuleLabels.length || 5}`}
          </span>
          <button
            className="rc-btn-primary"
            onClick={() => (hud.bossVictory
              ? engineRef.current?.nextBossLevel()
              : engineRef.current?.restartBoss())}
          >
            {hud.bossVictory ? '⏭ Следующий уровень' : '↺ Новый рейд'}
          </button>
        </div>
      )}

      {isDefense && hud.defenseOver && (
        <div
          className="rc-defense-restart"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <span>
            {hud.defenseVictory
              ? `Конвой вышел из зоны обстрела · маршрут ${Math.round(routePct * 100)}% · сбито ${hud.defenseKills}`
              : `Крейсер потерян · волна ${hud.defenseWave} · сбито ${hud.defenseKills}`}
          </span>
          <button className="rc-btn-primary" onClick={() => engineRef.current?.restartDefense()}>
            {hud.defenseVictory ? '↺ Следующий конвой' : '↺ Заново'}
          </button>
        </div>
      )}


      {paused && (
        <div className="rc-paused">
          <div
            className="rc-paused-card"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <span className="rc-paused-icon">⏸</span>
            <b>ПАУЗА</b>
            <button className="rc-btn-primary" onClick={togglePause}>Продолжить</button>
          </div>
        </div>
      )}

      {toast && (
        <div className="rc-toast" role="status">
          <span className="rc-toast-text">{toast.text}</span>
          {toast.actionLabel && toast.action && (
            <button className="rc-toast-action" onClick={() => toast.action?.()}>
              {toast.actionLabel}
            </button>
          )}
          <button className="rc-toast-close" onClick={() => setToast(null)} aria-label="Закрыть">✕</button>
        </div>
      )}
    </div>
  );
};

export default RocketCanvas;
