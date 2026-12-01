/* Отрисовка мишеней полигона: катер, дрон-разведчик и щитовой генератор. */

import type { RangeTarget, Theme } from '../rocket/config';
import { clamp, TAU } from './math';

function drawHp(ctx: CanvasRenderingContext2D, t: Theme, target: RangeTarget) {
  if (target.maxHp <= 1 || target.hp >= target.maxHp) return;
  const bw = Math.max(30, target.r * 1.8);
  const by = -target.r - 16;
  ctx.fillStyle = 'rgba(3, 8, 14, 0.66)';
  ctx.fillRect(-bw / 2, by, bw, 4);
  ctx.fillStyle = t.ok;
  ctx.fillRect(-bw / 2 + 0.5, by + 0.5, (bw - 1) * clamp(target.hp / target.maxHp, 0, 1), 3);
}

function drawBoat(ctx: CanvasRenderingContext2D, t: Theme, time: number, target: RangeTarget) {
  const r = target.r;

  ctx.save();
  ctx.scale(target.dir, 1);

  // Бурун и волны за кормой.
  ctx.strokeStyle = `${t.accent}88`;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const wy = 6 + i * 6;
    const shift = Math.sin(time * 3 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(-r - 8 - i * 9, wy + shift);
    ctx.lineTo(-r - 18 - i * 14, wy + shift);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Корпус с обводами.
  ctx.fillStyle = '#2b3440';
  ctx.strokeStyle = t.debris;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-r * 1.15, -4);
  ctx.lineTo(r * 1.05, -7);
  ctx.lineTo(r * 1.25, 2);
  ctx.lineTo(r * 0.72, 8);
  ctx.lineTo(-r * 0.95, 8);
  ctx.lineTo(-r * 1.28, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ватерлиния.
  ctx.strokeStyle = `${t.hot}88`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.1, 3);
  ctx.lineTo(r * 1.12, 1);
  ctx.stroke();

  // Рубка и палубный щиток.
  ctx.fillStyle = '#3d4b5c';
  ctx.strokeStyle = `${t.accent}aa`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.34, -6);
  ctx.lineTo(-r * 0.1, -17);
  ctx.lineTo(r * 0.36, -17);
  ctx.lineTo(r * 0.42, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Иллюминаторы.
  ctx.fillStyle = `${t.star}dd`;
  for (let i = 0; i < 3; i++) ctx.fillRect(-r * 0.06 + i * 7, -13, 3.4, 3);

  // Мачта с вращающимся радаром.
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(r * 0.14, -17);
  ctx.lineTo(r * 0.14, -30);
  ctx.stroke();
  const spin = Math.sin(time * 3 + target.seed);
  ctx.strokeStyle = `${t.star}cc`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r * 0.14 - 6 * spin, -29);
  ctx.lineTo(r * 0.14 + 6 * spin, -29);
  ctx.stroke();
  ctx.fillStyle = t.warn;
  ctx.beginPath();
  ctx.arc(r * 0.14, -31, 2.2, 0, TAU);
  ctx.fill();

  // Носовая пушка.
  ctx.save();
  ctx.translate(r * 0.85, -5);
  ctx.rotate(-0.5 + Math.sin(time * 0.7 + target.seed) * 0.1);
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(-4, -2.4, 15, 4.8);
  ctx.strokeStyle = `${t.accent}aa`;
  ctx.lineWidth = 1;
  ctx.strokeRect(-4, -2.4, 15, 4.8);
  ctx.restore();

  ctx.restore();
}

function drawDrone(ctx: CanvasRenderingContext2D, t: Theme, time: number, target: RangeTarget) {
  const ring = target.r * 0.8;

  // Корпус дрона.
  ctx.fillStyle = '#26303d';
  ctx.strokeStyle = `${t.accent2}cc`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, target.r * 0.62, target.r * 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Лучевые балки и винты.
  for (let i = 0; i < 4; i++) {
    const a = target.angle * 0.4 + i * (Math.PI / 2) + Math.PI / 4;
    const bx = Math.cos(a) * target.r * 0.85;
    const by = Math.sin(a) * target.r * 0.85;
    ctx.strokeStyle = `${t.star}77`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * target.r * 0.35, Math.sin(a) * target.r * 0.28);
    ctx.lineTo(bx, by);
    ctx.stroke();

    ctx.save();
    ctx.translate(bx, by);
    ctx.strokeStyle = `${t.accent2}aa`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, target.r * 0.24, target.r * 0.1, 0, 0, TAU);
    ctx.stroke();
    const blur = 0.55 + 0.45 * Math.abs(Math.sin(time * 22 + i));
    ctx.globalAlpha = 0.35 * blur;
    ctx.strokeStyle = t.star;
    ctx.beginPath();
    ctx.ellipse(0, 0, target.r * 0.3, target.r * 0.12, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Сенсорный блок.
  ctx.fillStyle = target.flash > 0.05 ? '#ffffff' : t.hot;
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 6 + target.seed);
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Кольцо обзора.
  ctx.strokeStyle = `${t.accent}66`;
  ctx.setLineDash([4, 7]);
  ctx.lineDashOffset = time * 24;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, ring, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawShield(ctx: CanvasRenderingContext2D, t: Theme, time: number, target: RangeTarget) {
  const pulse = 1 + Math.sin(time * 4 + target.seed) * 0.05;
  const rr = target.r * pulse;

  const grd = ctx.createRadialGradient(0, 0, rr * 0.2, 0, 0, rr * 1.5);
  grd.addColorStop(0, `${t.accent}55`);
  grd.addColorStop(1, `${t.accent}00`);
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(0, 0, rr * 1.5, 0, TAU);
  ctx.fill();

  // Купол из сегментов.
  ctx.strokeStyle = `${t.accent}dd`;
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i++) {
    const a0 = target.angle + i * (TAU / 3);
    ctx.beginPath();
    ctx.arc(0, 0, rr, a0, a0 + 1.45);
    ctx.stroke();
  }
  ctx.strokeStyle = `${t.accent2}88`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, rr * 0.72, -target.angle, -target.angle + Math.PI * 1.5);
  ctx.stroke();

  // Генератор в центре: ромб с ядром.
  ctx.save();
  ctx.rotate(-target.angle * 1.6);
  ctx.fillStyle = target.flash > 0.05 ? '#ffffff' : t.hot;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(7, 0);
  ctx.lineTo(0, 7);
  ctx.lineTo(-7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Стойки генератора.
  ctx.strokeStyle = `${t.star}55`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * (Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * rr * 0.28, Math.sin(a) * rr * 0.28);
    ctx.lineTo(Math.cos(a) * rr * 0.55, Math.sin(a) * rr * 0.55);
    ctx.stroke();
  }

  // Стрелки поля.
  ctx.strokeStyle = `${t.accent2}77`;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const a = -time * 1.1 + i * (TAU / 3);
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.9, a, a + 0.35);
    ctx.stroke();
  }
}

/* Общая точка входа: рисует все мишени полигона и их полоски прочности. */
export function drawRangeUnits(
  ctx: CanvasRenderingContext2D, t: Theme, time: number, targets: RangeTarget[],
) {
  for (const target of targets) {
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) continue;
    ctx.save();
    ctx.translate(target.x, target.y);

    if (target.kind === 'boat') drawBoat(ctx, t, time, target);
    else if (target.kind === 'drone') drawDrone(ctx, t, time, target);
    else drawShield(ctx, t, time, target);

    if (target.flash > 0.02) {
      ctx.globalAlpha = clamp(target.flash, 0, 1) * 0.55;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, target.r * 0.95, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawHp(ctx, t, target);
    ctx.restore();
  }
}

