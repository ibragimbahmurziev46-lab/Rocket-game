/* Отрисовка корабельных систем обороны: корпус, две CIWS, модули и кассетный прицел. */

import type { DefenseEnemy, Theme } from '../rocket/config';
import type { CiwsState, CruiserModule } from './defenseTypes';
import {
  CASSETTE_SALVO_ROCKETS, CASSETTE_SALVO_SPREAD, CASSETTE_SIZE, CIWS_HEAT_CRITICAL,
  ESCORT_CIWS_SCALE, ESCORT_HULL_BEAM, ESCORT_HULL_HALF,
} from './defenseTuning';
import { clamp, TAU } from './math';

export interface CruiserRenderState {
  time: number;
  cx: number;
  cy: number;
  sc: number;
  /* Курс конвоя: корпус разворачивается вдоль диагонального маршрута. */
  angle: number;
  flash: number;
  ciws: CiwsState[];
  modules: CruiserModule[];
  launchers: [number, number];
  cassetteAmmo: number;
  heavyCd: number;
  cassetteCd: number;
  /* Остаток ремонта двигателя: пока > 0, сопла заглушены. */
  engineStall: number;
}

/* Корпус и палуба: силуэт, надстройка, ходовая часть. */
function drawHull(ctx: CanvasRenderingContext2D, t: Theme, time: number, stalled = false) {
  const flicker = 0.65 + 0.35 * Math.sin(time * 26);

  // Кильватерный след: белая пена хорошо читается на дневной воде.
  ctx.save();
  ctx.globalAlpha = stalled ? 0.22 : 0.5;
  const wake = ctx.createLinearGradient(-148, 0, -328, 0);
  wake.addColorStop(0, 'rgba(244,255,255,0.62)');
  wake.addColorStop(0.5, 'rgba(220,250,255,0.24)');
  wake.addColorStop(1, 'rgba(220,250,255,0)');
  ctx.fillStyle = wake;
  ctx.beginPath();
  ctx.moveTo(-148, -12);
  ctx.lineTo(-328, -44);
  ctx.lineTo(-328, 44);
  ctx.lineTo(-148, 12);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(245,255,255,0.55)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const wy = 14 + i * 6;
    ctx.beginPath();
    ctx.moveTo(-150 - i * 16, wy);
    ctx.lineTo(140 + i * 8, wy);
    ctx.stroke();
  }
  ctx.globalAlpha = stalled ? 0.12 : 0.28;
  ctx.fillStyle = 'rgba(225,250,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(0, 21, 170, 11, 0, 0, TAU);
  ctx.fill();

  // Носовые усы: крейсер режет воду даже на малом ходу.
  if (!stalled) {
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.1;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(112, side * (14 + i * 4));
        ctx.quadraticCurveTo(138 + i * 10, side * (26 + i * 6), 166 + i * 14, side * (36 + i * 8));
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Корпус.
  const hull = ctx.createLinearGradient(0, -30, 0, 30);
  hull.addColorStop(0, '#5b6b7d');
  hull.addColorStop(0.45, '#38485a');
  hull.addColorStop(1, '#1e2833');
  ctx.fillStyle = hull;
  ctx.strokeStyle = `${t.accent}cc`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-150, 0);
  ctx.lineTo(-138, -15);
  ctx.lineTo(-52, -24);
  ctx.lineTo(38, -26);
  ctx.lineTo(118, -16);
  ctx.lineTo(152, 0);
  ctx.lineTo(118, 16);
  ctx.lineTo(38, 26);
  ctx.lineTo(-52, 24);
  ctx.lineTo(-138, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Панели обшивки.
  ctx.strokeStyle = `${t.star}22`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const yy = -12 + i * 12;
    ctx.beginPath();
    ctx.moveTo(-128, yy);
    ctx.lineTo(130, yy * 0.9);
    ctx.stroke();
  }

  // Надстройка.
  ctx.fillStyle = '#2b3947';
  ctx.strokeStyle = `${t.accent}55`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-40, -18);
  ctx.lineTo(34, -20);
  ctx.lineTo(62, -8);
  ctx.lineTo(62, 8);
  ctx.lineTo(34, 20);
  ctx.lineTo(-40, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#46596c';
  ctx.fillRect(-22, -13, 54, 26);
  ctx.strokeRect(-22, -13, 54, 26);
  ctx.fillStyle = t.accent;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(-16, -9, 8, 18);
  ctx.fillRect(4, -4, 26, 8);
  ctx.globalAlpha = 1;

  // Осевая линия и носовой номер.
  ctx.strokeStyle = `${t.star}33`;
  ctx.beginPath();
  ctx.moveTo(-132, 0);
  ctx.lineTo(138, 0);
  ctx.stroke();
  ctx.fillStyle = `${t.star}66`;
  ctx.font = 'bold 7px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('КР-12', -74, 16);

  // Сопла в корме.
  if (!stalled) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const jet = ctx.createLinearGradient(-150, 0, -186 - flicker * 12, 0);
    jet.addColorStop(0, `${t.flame[1]}dd`);
    jet.addColorStop(0.5, `${t.flame[2]}88`);
    jet.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = jet;
    ctx.beginPath();
    ctx.moveTo(-150, -9);
    ctx.lineTo(-186 - flicker * 12, 0);
    ctx.lineTo(-150, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/* Искры и дым повреждённого модуля — процедурно, без частиц. */
function drawModuleDamage(
  ctx: CanvasRenderingContext2D, t: Theme, time: number,
  x: number, y: number, severity: number, seed: number,
) {
  if (severity <= 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const k = (time * 2.6 + i * 0.37 + seed) % 1;
    const a = -Math.PI / 2 + Math.sin(time * 9 + i + seed) * 0.7;
    const len = 5 + k * 11;
    ctx.globalAlpha = (1 - k) * 0.8 * severity;
    ctx.strokeStyle = i % 2 === 0 ? t.flame[1] : t.warn;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y - 2);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.22 * severity;
  ctx.fillStyle = '#cfd8e3';
  for (let i = 0; i < 3; i++) {
    const k = (time * 0.55 + i * 0.33 + seed) % 1;
    ctx.beginPath();
    ctx.arc(x + Math.sin(time * 1.6 + i + seed) * 5, y - 6 - k * 20, 2.6 + k * 4.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* Мини-индикатор прочности модуля. */
function drawModuleBar(
  ctx: CanvasRenderingContext2D, t: Theme,
  x: number, y: number, pct: number, offline: boolean,
) {
  const w = 22;
  ctx.save();
  ctx.fillStyle = 'rgba(3, 8, 14, 0.78)';
  ctx.fillRect(x - w / 2, y, w, 3);
  ctx.fillStyle = offline ? t.hot : pct > 0.5 ? t.ok : pct > 0.22 ? t.warn : t.hot;
  ctx.fillRect(x - w / 2 + 0.5, y + 0.5, (w - 1) * clamp(pct, 0, 1), 2);
  ctx.restore();
}

function drawLauncher(
  ctx: CanvasRenderingContext2D, t: Theme, time: number,
  module: CruiserModule, angle: number, ready: boolean, index: number,
) {
  const offline = module.offline > 0;
  const hpPct = module.hp / Math.max(1, module.maxHp);

  ctx.save();
  ctx.translate(module.ox, module.oy);

  // Тумба.
  ctx.fillStyle = offline ? '#1a1116' : '#20303d';
  ctx.strokeStyle = offline ? `${t.hot}aa` : `${t.accent}aa`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle = offline ? '#2c2530' : '#4d6273';
  ctx.fillRect(2, -6, 20, 12);
  ctx.strokeRect(2, -6, 20, 12);
  ctx.fillStyle = '#0e161e';
  ctx.fillRect(15, -4, 7, 3.4);
  ctx.fillRect(15, 0.8, 7, 3.4);
  if (!offline) {
    ctx.fillStyle = ready ? `${t.ok}dd` : `${t.warn}99`;
    ctx.fillRect(4, -4.6, 3.2, 9.2);
  }
  ctx.restore();

  // Индикатор готовности / блокировки.
  ctx.beginPath();
  ctx.arc(0, -10, 2.2, 0, TAU);
  ctx.fillStyle = offline ? t.hot : ready ? t.ok : t.warn;
  ctx.globalAlpha = offline ? 0.6 + 0.4 * Math.sin(time * 12) : 0.9;
  ctx.fill();
  ctx.globalAlpha = 1;

  if (offline) {
    ctx.strokeStyle = `${t.hot}bb`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(8, 8);
    ctx.moveTo(8, -8);
    ctx.lineTo(-8, 8);
    ctx.stroke();
    drawModuleDamage(ctx, t, time, 0, -2, 1, index * 2.3);
  } else if (hpPct < 0.66) {
    drawModuleDamage(ctx, t, time, 0, -2, 1 - hpPct, index * 2.3);
  }

  if (hpPct < 0.999 || offline) drawModuleBar(ctx, t, 0, 14, hpPct, offline);
  ctx.restore();
}

function drawCiws(
  ctx: CanvasRenderingContext2D, t: Theme,
  module: Pick<CruiserModule, 'offline' | 'ox'>, ciws: CiwsState, time: number,
) {
  const offline = module.offline > 0;
  const heat = clamp(ciws.heat / CIWS_HEAT_CRITICAL, 0, 1);
  const back = ciws.recoil * 5;

  ctx.save();
  ctx.translate(ciws.ox, ciws.oy);

  // Основание.
  ctx.fillStyle = offline ? '#191218' : '#1b2733';
  ctx.strokeStyle = offline ? `${t.hot}aa` : `${t.accent}bb`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.rotate(ciws.angle);
  const barrel = ctx.createLinearGradient(0, 0, 24, 0);
  barrel.addColorStop(0, offline ? '#4a4048' : '#8fa2b4');
  barrel.addColorStop(1, offline ? '#3a3138' : heat > 0.6 ? t.hot : '#55697b');
  ctx.strokeStyle = barrel;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-back, -2.6);
  ctx.lineTo(22 - back, -1.8);
  ctx.moveTo(-back, 2.6);
  ctx.lineTo(22 - back, 1.8);
  ctx.stroke();

  // Раскалённые стволы.
  if (!offline && heat > 0.55) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (heat - 0.55) * 1.4;
    ctx.strokeStyle = t.hot;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(22, 0);
    ctx.stroke();
    ctx.restore();
  }

  if (ciws.flash > 0.02 && !offline) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(24, 0, 0, 24, 0, 18);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, `${t.flame[1]}cc`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.globalAlpha = clamp(ciws.flash, 0, 1);
    ctx.beginPath();
    ctx.arc(24, 0, 18, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Кольцо нагрева вокруг установки.
  ctx.strokeStyle = ciws.overheated ? t.hot : t.warn;
  ctx.globalAlpha = ciws.overheated ? 0.95 : 0.3 + heat * 0.4;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, -Math.PI / 2, -Math.PI / 2 + TAU * heat);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (offline) {
    ctx.strokeStyle = `${t.hot}cc`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-7, -7);
    ctx.lineTo(7, 7);
    ctx.moveTo(7, -7);
    ctx.lineTo(-7, 7);
    ctx.stroke();
    drawModuleDamage(ctx, t, time, 0, -2, 1, module.ox);
  }
  ctx.restore();
}

/* Магазин кассеты: 10 ячеек у кассетной пусковой. */
function drawCassetteRack(ctx: CanvasRenderingContext2D, t: Theme, ammo: number) {
  ctx.save();
  ctx.translate(-124, -2);
  ctx.fillStyle = 'rgba(6, 12, 20, 0.8)';
  ctx.strokeStyle = `${t.accent}66`;
  ctx.lineWidth = 0.8;
  ctx.fillRect(-2, -4, 34, 9);
  ctx.strokeRect(-2, -4, 34, 9);
  for (let i = 0; i < CASSETTE_SIZE; i++) {
    const col = i % 5;
    const row = i < 5 ? 0 : 1;
    ctx.fillStyle = i < ammo ? t.ok : 'rgba(120, 140, 160, 0.22)';
    ctx.fillRect(col * 6.4, -2.6 + row * 3.6, 4.4, 2.4);
  }
  ctx.restore();
}

export function drawDefenseCruiserUnits(
  ctx: CanvasRenderingContext2D,
  t: Theme,
  st: CruiserRenderState,
) {
  const { cx, cy, sc, time } = st;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(st.angle);
  ctx.scale(sc, sc);

  drawHull(ctx, t, time, st.engineStall > 0);
  drawCassetteRack(ctx, t, st.cassetteAmmo);

  for (const m of st.modules) {
    if (m.id === 'launcher1' || m.id === 'launcher2') {
      const idx = m.id === 'launcher1' ? 0 : 1;
      const ready = idx === 0 ? st.cassetteCd <= 0 : st.heavyCd <= 0;
      drawLauncher(ctx, t, time, m, st.launchers[idx], ready, idx + 1);
    } else if (m.id === 'bridge') {
      const offline = m.offline > 0;
      ctx.save();
      ctx.fillStyle = offline ? '#241a1e' : '#3a4a5b';
      ctx.strokeStyle = offline ? `${t.hot}aa` : `${t.accent}88`;
      ctx.lineWidth = 1;
      ctx.fillRect(m.ox - 15, m.oy - 6, 30, 12);
      ctx.strokeRect(m.ox - 15, m.oy - 6, 30, 12);
      ctx.fillStyle = offline ? `${t.hot}66` : `${t.star}cc`;
      for (let i = 0; i < 4; i++) ctx.fillRect(m.ox - 11 + i * 6, m.oy - 3, 3, 2.2);
      if (offline) drawModuleDamage(ctx, t, time, m.ox, m.oy, 1, 5.1);
      ctx.restore();
    }
  }

  for (let i = 0; i < st.ciws.length; i++) {
    const module = st.modules.find((m) => m.id === (i === 0 ? 'ciws1' : 'ciws2'));
    if (!module) continue;
    drawCiws(ctx, t, module, st.ciws[i], time);
  }

  if (st.flash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(st.flash, 0, 1) * 0.55;
    ctx.fillStyle = t.hot;
    ctx.beginPath();
    ctx.ellipse(0, 0, 152, 28, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Табличка ремонта двигателя над кормой.
  if (st.engineStall > 0) {
    const pulse = 0.7 + 0.3 * Math.sin(time * 6);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(6, 10, 18, 0.82)';
    ctx.strokeStyle = `${t.warn}cc`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-196, -62, 92, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = t.warn;
    ctx.font = 'bold 8px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`РЕМОНТ ДВИГ. ${st.engineStall.toFixed(1)}с`, -150, -51);
    ctx.restore();
  }

  ctx.restore();
}


/* --- Корабль охранения эскадры: малый крейсер с одной зениткой. --- */

export interface EscortRenderState {
  time: number;
  x: number;
  y: number;
  /* Итоговый масштаб корпуса: масштаб сцены × габарит эскорта. */
  sc: number;
  /* Курс конвоя: эскорт разворачивается вместе с флагманом. */
  angle: number;
  hp: number;
  hpMax: number;
  flash: number;
  /* 0 — в строю, 1 — затонул. */
  sink: number;
  alive: boolean;
  label: string;
  seed: number;
  ciws: CiwsState[];
}

export function drawDefenseEscortUnit(
  ctx: CanvasRenderingContext2D, t: Theme, st: EscortRenderState,
) {
  const { x, y, sc, time } = st;
  const sink = clamp(st.sink, 0, 1);
  const alpha = st.alive ? 1 : Math.max(0, 1 - sink * 0.85);
  const drop = sink * 26;
  const tilt = sink * 0.2;

  // Кильватерный след в локальных единицах корпуса.
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.translate(x, y + drop);
  ctx.rotate(st.angle + tilt);
  ctx.scale(sc, sc);
  const wake = ctx.createLinearGradient(-130, 0, -300, 0);
  wake.addColorStop(0, 'rgba(244,255,255,0.55)');
  wake.addColorStop(1, 'rgba(220,250,255,0)');
  ctx.fillStyle = wake;
  ctx.beginPath();
  ctx.moveTo(-126, -10);
  ctx.lineTo(-300, -32);
  ctx.lineTo(-300, 32);
  ctx.lineTo(-126, 10);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha * 0.3;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    const wy = 10 + i * 6;
    ctx.beginPath();
    ctx.moveTo(-126 - i * 14, wy);
    ctx.lineTo(110, wy);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y + drop);
  ctx.rotate(st.angle + tilt);
  ctx.scale(sc, sc);

  // Корпус малого крейсера.
  const hull = ctx.createLinearGradient(0, -ESCORT_HULL_BEAM, 0, ESCORT_HULL_BEAM);
  hull.addColorStop(0, '#566676');
  hull.addColorStop(0.45, '#33424f');
  hull.addColorStop(1, '#1c2630');
  ctx.fillStyle = hull;
  ctx.strokeStyle = `${t.accent}cc`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-ESCORT_HULL_HALF, 0);
  ctx.lineTo(-126, -13);
  ctx.lineTo(-44, -22);
  ctx.lineTo(44, -24);
  ctx.lineTo(112, -15);
  ctx.lineTo(ESCORT_HULL_HALF, 0);
  ctx.lineTo(112, 15);
  ctx.lineTo(44, 24);
  ctx.lineTo(-44, 22);
  ctx.lineTo(-126, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Надстройка и ходовой мостик.
  ctx.fillStyle = '#2a3743';
  ctx.strokeStyle = `${t.accent}55`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-34, -17);
  ctx.lineTo(26, -18);
  ctx.lineTo(50, -8);
  ctx.lineTo(50, 8);
  ctx.lineTo(26, 18);
  ctx.lineTo(-34, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = t.accent;
  ctx.globalAlpha = alpha * 0.7;
  ctx.fillRect(-10, -3, 22, 6);
  ctx.globalAlpha = alpha;

  // Мачта с антенной.
  ctx.strokeStyle = `${t.star}88`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4, -14);
  ctx.lineTo(-4, -30);
  ctx.moveTo(-12, -26);
  ctx.lineTo(4, -26);
  ctx.stroke();

  // Бортовой номер на носу.
  ctx.fillStyle = `${t.star}77`;
  ctx.font = 'bold 9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ЭС', 88, 5);

  // Маршевые сопла: эскорт держит строй на том же ходу.
  if (st.alive) {
    const flicker = 0.6 + 0.4 * Math.sin(time * 24 + st.seed);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const jet = ctx.createLinearGradient(-ESCORT_HULL_HALF, 0, -178 - flicker * 10, 0);
    jet.addColorStop(0, `${t.flame[1]}cc`);
    jet.addColorStop(0.55, `${t.flame[2]}77`);
    jet.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = jet;
    ctx.beginPath();
    ctx.moveTo(-ESCORT_HULL_HALF, -7);
    ctx.lineTo(-178 - flicker * 10, 0);
    ctx.lineTo(-ESCORT_HULL_HALF, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  for (const ciws of st.ciws) {
    ctx.save();
    ctx.scale(ESCORT_CIWS_SCALE, ESCORT_CIWS_SCALE);
    drawCiws(ctx, t, { offline: st.alive ? 0 : 1, ox: 0 }, ciws, time);
    ctx.restore();
  }

  if (st.flash > 0.01 && st.alive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(st.flash, 0, 1) * 0.5;
    ctx.fillStyle = t.hot;
    ctx.beginPath();
    ctx.ellipse(0, 0, ESCORT_HULL_HALF, ESCORT_HULL_BEAM, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Подпись и полоса прочности — в мировых пикселях, чтобы текст читался.
  const hpPct = clamp(st.hp / Math.max(1, st.hpMax), 0, 1);
  const barW = 58;
  const barH = 4;
  const top = y + drop - ESCORT_HULL_BEAM * sc - 20;
  ctx.save();
  ctx.globalAlpha = st.alive ? 0.95 : Math.max(0.25, 1 - sink * 0.7);
  ctx.fillStyle = 'rgba(4, 16, 26, 0.72)';
  ctx.fillRect(x - barW / 2, top, barW, barH);
  ctx.fillStyle = !st.alive ? t.hot : hpPct > 0.5 ? t.ok : hpPct > 0.25 ? t.warn : t.hot;
  ctx.fillRect(x - barW / 2, top, barW * hpPct, barH);
  ctx.strokeStyle = `${t.accent}66`;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - barW / 2, top, barW, barH);
  ctx.fillStyle = st.alive ? `${t.star}cc` : t.hot;
  ctx.font = 'bold 9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    st.alive ? `${st.label} · ${Math.ceil(st.hp)}` : `${st.label} · ПОТЕРЯН`,
    x, top - 5,
  );
  ctx.restore();
}


/* --- Вражеский корабль охранения: корпус, надстройка, башни и мачта с РЛС. --- */

export function drawDefenseWarship(
  ctx: CanvasRenderingContext2D, t: Theme, e: DefenseEnemy, time: number, aim: number,
) {
  const length = e.length ?? 154;
  const half = length * 0.5;
  const beam = Math.max(15, e.r * 0.62);
  const flicker = 0.6 + 0.4 * Math.sin(time * 9 + e.seed);
  const speedK = clamp(Math.hypot(e.vx, e.vy) / 110, 0, 1);

  // Длинный кильватерный след: тяжёлый корабль тянет за собой широкую пену.
  ctx.save();
  const wake = ctx.createLinearGradient(-half, 0, -half - 170, 0);
  wake.addColorStop(0, 'rgba(248,255,255,0.68)');
  wake.addColorStop(0.45, 'rgba(214,250,255,0.26)');
  wake.addColorStop(1, 'rgba(214,250,255,0)');
  ctx.fillStyle = wake;
  ctx.beginPath();
  ctx.moveTo(-half + 6, -beam * 0.62);
  ctx.lineTo(-half - 170, -beam * 2.5);
  ctx.lineTo(-half - 170, beam * 2.5);
  ctx.lineTo(-half + 6, beam * 0.62);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(240,255,255,0.62)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const k = (time * 0.5 + i * 0.26 + e.seed) % 1;
    ctx.globalAlpha = (1 - k) * 0.55;
    ctx.beginPath();
    ctx.ellipse(-half - 16 - k * 120, 0, 12 + k * 26, 3 + k * 8, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Носовые буруны: два пенных уса вдоль борта.
  ctx.strokeStyle = `rgba(255,255,255,${0.42 + speedK * 0.28})`;
  ctx.lineWidth = 1.2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(half * (0.78 - i * 0.12), side * beam * (0.42 + i * 0.22));
      ctx.quadraticCurveTo(
        half * (1.02 + i * 0.16), side * beam * (1.05 + i * 0.65),
        half * (0.6 - i * 0.1), side * beam * (1.95 + i * 0.85),
      );
      ctx.stroke();
    }
  }
  ctx.restore();

  // Корпус: длинный, с завалом бортов и высоким полубаком.
  const hull = ctx.createLinearGradient(0, -beam, 0, beam);
  hull.addColorStop(0, '#6a5560');
  hull.addColorStop(0.45, '#3b3038');
  hull.addColorStop(1, '#171219');
  ctx.fillStyle = hull;
  ctx.strokeStyle = `${t.hot}dd`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half * 0.62, -beam * 0.74);
  ctx.lineTo(-half * 0.5, -beam);
  ctx.lineTo(-half, -beam * 0.62);
  ctx.lineTo(-half, beam * 0.62);
  ctx.lineTo(-half * 0.5, beam);
  ctx.lineTo(half * 0.62, beam * 0.74);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Палуба и шпангоуты: светлые линии читаются на тёмном корпусе.
  ctx.strokeStyle = 'rgba(226,240,250,0.24)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-half * 0.86, 0);
  ctx.lineTo(half * 0.82, 0);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const px = -half * 0.7 + i * half * 0.32;
    ctx.beginPath();
    ctx.moveTo(px, -beam * 0.7);
    ctx.lineTo(px, beam * 0.7);
    ctx.stroke();
  }

  // Красная ватерлиния и полоса на борту.
  ctx.strokeStyle = `${t.warn}bb`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-half * 0.18, -beam * 0.62);
  ctx.lineTo(half * 0.46, -beam * 0.38);
  ctx.stroke();

  // Надстройка, мостик и ходовой номер.
  ctx.fillStyle = '#241d2a';
  ctx.strokeStyle = `${t.hot}88`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-half * 0.28, -beam * 0.62);
  ctx.lineTo(half * 0.04, -beam * 0.62);
  ctx.lineTo(half * 0.14, -beam * 0.24);
  ctx.lineTo(half * 0.14, beam * 0.24);
  ctx.lineTo(half * 0.04, beam * 0.62);
  ctx.lineTo(-half * 0.28, beam * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Остекление мостика и палубный блок.
  ctx.fillStyle = 'rgba(178,236,255,0.92)';
  for (let i = 0; i < 4; i++) ctx.fillRect(-half * 0.22 + i * 8, -beam * 0.26, 5, 3.4);
  ctx.fillStyle = '#1a1520';
  ctx.fillRect(-half * 0.24, beam * 0.18, half * 0.34, beam * 0.3);
  ctx.strokeStyle = `${t.warn}66`;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-half * 0.24, beam * 0.18, half * 0.34, beam * 0.3);
  ctx.fillStyle = `${t.star}aa`;
  ctx.font = 'bold 7px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ВР-07', half * 0.28, -beam * 0.44);

  // Дымовая труба с копотью.
  ctx.fillStyle = '#2d2534';
  ctx.strokeStyle = `${t.hot}66`;
  ctx.beginPath();
  ctx.roundRect(-half * 0.14, -beam * 0.36, half * 0.16, beam * 0.72, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(8,6,10,0.55)';
  ctx.fillRect(-half * 0.13, -beam * 0.28, half * 0.14, beam * 0.22);

  // Пусковые шахты за надстройкой.
  ctx.fillStyle = '#151019';
  for (let i = 0; i < 4; i++) {
    const px = -half * 0.44 + (i % 2) * 10;
    const py = -beam * 0.28 + Math.floor(i / 2) * 9;
    ctx.fillRect(px, py, 7, 5);
  }
  ctx.strokeStyle = `${t.warn}66`;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-half * 0.44, -beam * 0.28, 17, 14);

  // Мачта с вращающейся антенной РЛС.
  ctx.strokeStyle = `${t.star}99`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-half * 0.06, -beam * 0.6);
  ctx.lineTo(-half * 0.06, -beam * 1.28);
  ctx.stroke();
  const radar = time * 1.6 + e.seed;
  ctx.save();
  ctx.translate(-half * 0.06, -beam * 1.28);
  ctx.strokeStyle = `${t.warn}cc`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(radar) * 3, -Math.sin(radar) * 3);
  ctx.lineTo(Math.cos(radar) * 11, Math.sin(radar) * 11);
  ctx.stroke();
  ctx.fillStyle = t.hot;
  ctx.shadowColor = t.hot;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(0, 0, 1.6 + flicker, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Артиллерия главного калибра: носовая и кормовая башни.
  const drawTurret = (ox: number) => {
    ctx.save();
    ctx.translate(ox, 0);
    ctx.rotate(aim - e.angle);
    const base = beam * 0.46;
    ctx.fillStyle = '#3a2f3d';
    ctx.strokeStyle = `${t.warn}aa`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, base, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a2230';
    ctx.beginPath();
    ctx.arc(0, 0, base * 0.62, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#a99bab';
    ctx.lineWidth = 2.2;
    const barrel = beam * 1.12;
    ctx.beginPath();
    ctx.moveTo(base * 0.4, -2.4);
    ctx.lineTo(barrel, -3);
    ctx.moveTo(base * 0.4, 2.4);
    ctx.lineTo(barrel, 3);
    ctx.stroke();

    const muzzle = clamp(e.muzzle ?? 0, 0, 1);
    if (muzzle > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flash = ctx.createRadialGradient(barrel + 2, 0, 0, barrel + 2, 0, 13);
      flash.addColorStop(0, '#ffffff');
      flash.addColorStop(0.42, `${t.flame[1]}dd`);
      flash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flash;
      ctx.globalAlpha = muzzle;
      ctx.beginPath();
      ctx.arc(barrel + 2, 0, 13, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };
  drawTurret(half * 0.44);
  drawTurret(-half * 0.46);

  // Корабельный CIWS: малый автомат на надстройке, бьёт по ракетам игрока.
  ctx.save();
  ctx.translate(half * 0.14, -beam * 0.48);
  ctx.fillStyle = '#2b2433';
  ctx.strokeStyle = `${t.warn}aa`;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, 5.4, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.rotate((e.ciwsAngle ?? e.angle) - e.angle);
  ctx.strokeStyle = '#c8bccd';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(2, -1.6);
  ctx.lineTo(14, -1.2);
  ctx.moveTo(2, 1.6);
  ctx.lineTo(14, 1.2);
  ctx.stroke();
  const ciwsFlash = clamp(e.ciwsFlash ?? 0, 0, 1);
  if (ciwsFlash > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(16, 0, 0, 16, 0, 11);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, `${t.flame[1]}cc`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.globalAlpha = ciwsFlash;
    ctx.beginPath();
    ctx.arc(16, 0, 11, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Ходовой огонь на носу.
  ctx.fillStyle = t.hot;
  ctx.shadowColor = t.hot;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(half * 0.9, 0, 1.8 + flicker, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Подпалины от попаданий.
  const damage = 1 - clamp(e.hp / Math.max(1, e.maxHp), 0, 1);
  if (damage > 0.12) {
    ctx.save();
    ctx.globalAlpha = clamp(damage * 0.85, 0, 0.7);
    ctx.fillStyle = '#0b0910';
    for (let i = 0; i < 4; i++) {
      const px = -half * 0.42 + i * half * 0.28;
      const py = Math.sin(e.seed + i * 2.1) * beam * 0.45;
      ctx.beginPath();
      ctx.ellipse(px, py, 7 + damage * 14 + (i % 2) * 3, 3 + damage * 4.5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* Маршрут конвоя: диагональ, пунктир, пикеты и отметка прогресса. */
export function drawDefenseRoute(
  ctx: CanvasRenderingContext2D, t: Theme, time: number,
  startX: number, startY: number, endX: number, endY: number, progress: number,
) {
  const dx = endX - startX;
  const dy = endY - startY;
  const len = Math.hypot(dx, dy);
  if (!(len > 1)) return;
  const angle = Math.atan2(dy, dx);
  // Линию ведём параллельно курсу, чуть ниже корпусов.
  const offX = -Math.sin(angle) * 74;
  const offY = Math.cos(angle) * 74;
  const sx = startX + offX;
  const sy = startY + offY;
  const ex = endX + offX;
  const ey = endY + offY;
  const k = clamp(progress, 0, 1);

  ctx.save();
  // Тёмная подложка держит маршрут читаемым на светлой воде.
  ctx.strokeStyle = 'rgba(4, 38, 60, 0.28)';
  ctx.lineWidth = 3.4;
  ctx.setLineDash([12, 14]);
  ctx.lineDashOffset = -time * 22;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  // Светлая нить поверх подложки: маршрут читается и на бирюзовой воде.
  ctx.strokeStyle = `${t.accent}bb`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const cp of [0.25, 0.5, 0.75]) {
    const px = sx + (ex - sx) * cp;
    const py = sy + (ey - sy) * cp;
    const passed = k >= cp;
    ctx.strokeStyle = passed ? `${t.ok}bb` : `${t.star}55`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = passed ? `${t.ok}55` : `${t.star}22`;
    ctx.fill();
  }

  const px = sx + (ex - sx) * k;
  const py = sy + (ey - sy) * k;
  ctx.fillStyle = t.accent;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, TAU);
  ctx.fill();

  // Стрелки вдоль курса: диагональ читается как направление движения конвоя.
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = `${t.accent}aa`;
  ctx.lineWidth = 1.4;
  for (let i = 1; i <= 3; i++) {
    const ax = sx + (ex - sx) * (i / 4);
    const ay = sy + (ey - sy) * (i / 4);
    ctx.beginPath();
    ctx.moveTo(ax - Math.cos(angle - 0.5) * 7, ay - Math.sin(angle - 0.5) * 7);
    ctx.lineTo(ax, ay);
    ctx.lineTo(ax - Math.cos(angle + 0.5) * 7, ay - Math.sin(angle + 0.5) * 7);
    ctx.stroke();
  }
  ctx.restore();
}


export function drawCassettePreview(
  ctx: CanvasRenderingContext2D, t: Theme, time: number, x: number, y: number,
  ammo: number,
) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
  const r = CASSETTE_SALVO_SPREAD;

  ctx.save();
  const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
  g.addColorStop(0, `${t.warn}1f`);
  g.addColorStop(0.7, `${t.warn}0d`);
  g.addColorStop(1, `${t.warn}00`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();

  // Тёмная обводка кольца: прицел не теряется на белой пене и бликах.
  ctx.strokeStyle = 'rgba(4, 24, 38, 0.5)';
  ctx.lineWidth = 4;
  ctx.setLineDash([7, 8]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = t.warn;
  ctx.globalAlpha = 0.55 + pulse * 0.4;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 8]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Перекрестье с тёмной подложкой.
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(4, 24, 38, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 12, y);
  ctx.lineTo(x + 12, y);
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x, y + 12);
  ctx.stroke();
  ctx.strokeStyle = t.warn;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 12, y);
  ctx.lineTo(x + 12, y);
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x, y + 12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 4 + pulse * 1.6, 0, TAU);
  ctx.stroke();

  // Подпись на тёмной плашке: читается на любой воде.
  // Одна кассета — бустер и семь суббоеголовок.
  const label = `КАССЕТА · БУСТЕР + ${CASSETTE_SALVO_ROCKETS} БЧ · ${ammo}/${CASSETTE_SIZE}`;
  ctx.font = 'bold 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  const plate = ctx.measureText(label).width + 16;
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(4, 20, 32, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x - plate / 2, y - r - 26, plate, 17, 6);
  ctx.fill();
  ctx.strokeStyle = `${t.warn}aa`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = t.warn;
  ctx.fillText(label, x, y - r - 13);
  ctx.restore();
}

/* Захваченная цель: вращающаяся рамка сопровождения. */
export function drawDefenseLock(
  ctx: CanvasRenderingContext2D, t: Theme, time: number,
  x: number, y: number, r: number,
) {
  const pad = r + 9;
  const corner = Math.min(12, pad * 0.7);

  // Рамка в два прохода: тёмная подложка + яркий контур с подсветкой.
  const bracket = (color: string, width: number, blur: number, alpha: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = t.warn;
    ctx.shadowBlur = blur;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(-pad + corner, -pad);
      ctx.lineTo(-pad, -pad);
      ctx.lineTo(-pad, -pad + corner);
      ctx.stroke();
      ctx.restore();
    }
  };

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 0.6);
  bracket('rgba(4, 20, 32, 0.55)', 4.4, 0, 1);
  bracket(t.warn, 2, 10, 0.95);
  ctx.restore();

  // Подпись на тёмной плашке вместо голого текста по воде.
  ctx.save();
  ctx.font = 'bold 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  const plate = ctx.measureText('ЗАХВАТ').width + 14;
  ctx.fillStyle = 'rgba(4, 20, 32, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x - plate / 2, y + pad + 2, plate, 16, 5);
  ctx.fill();
  ctx.strokeStyle = `${t.warn}aa`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = t.warn;
  ctx.fillText('ЗАХВАТ', x, y + pad + 14);
  ctx.restore();
}

