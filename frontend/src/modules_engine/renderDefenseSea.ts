/* Дневная морская сцена обороны: светлое небо, солнце, облака и бирюзовая вода. */

import { clamp, TAU } from './math';

/* Экранный фон рисуется до сцены и не зависит от масштаба кораблей. */
export function drawDefenseSea(
  ctx: CanvasRenderingContext2D,
  time: number,
  width: number,
  height: number,
  waterY: number,
): void {
  const water = clamp(waterY, 70, Math.max(70, height - 120));
  const sunX = width * 0.78;
  const sunY = Math.max(32, water * 0.2);
  const sunR = Math.max(24, Math.min(width, height) * 0.044);

  ctx.save();

  // Небо: от лазурного сверху к тёплой дымке у горизонта.
  const sky = ctx.createLinearGradient(0, 0, 0, water);
  sky.addColorStop(0, '#63b9e2');
  sky.addColorStop(0.55, '#a6dcf2');
  sky.addColorStop(1, '#e9f8ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, water);

  // Солнце: мягкое ядро и широкий ореол.
  const haloR = sunR * 5.4;
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, haloR);
  halo.addColorStop(0, 'rgba(255,252,225,0.95)');
  halo.addColorStop(0.22, 'rgba(255,241,180,0.42)');
  halo.addColorStop(1, 'rgba(255,241,180,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - haloR, sunY - haloR, haloR * 2, haloR * 2);
  ctx.fillStyle = '#fffdf0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, TAU);
  ctx.fill();

  // Лёгкие облака: несколько слоёв, дрейфующих с разной скоростью.
  const clouds = [
    { x: 0.12, y: 0.18, s: 1.05, a: 0.34, v: 4 },
    { x: 0.42, y: 0.32, s: 0.8, a: 0.27, v: 7 },
    { x: 0.68, y: 0.13, s: 1.25, a: 0.3, v: 3 },
    { x: 0.9, y: 0.38, s: 0.9, a: 0.24, v: 6 },
  ];
  for (const cloud of clouds) {
    const span = width + 320;
    const cx = ((cloud.x * width + time * cloud.v) % span) - 160;
    const cy = water * cloud.y;
    const base = sunR * cloud.s * 1.35;
    ctx.fillStyle = `rgba(255,255,255,${cloud.a})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, base * 1.5, base * 0.42, 0, 0, TAU);
    ctx.ellipse(cx + base * 0.8, cy - base * 0.18, base * 0.9, base * 0.36, 0, 0, TAU);
    ctx.ellipse(cx - base * 0.85, cy + base * 0.08, base * 0.8, base * 0.28, 0, 0, TAU);
    ctx.fill();
  }

  // Дымка на горизонте.
  const haze = ctx.createLinearGradient(0, water - 38, 0, water + 8);
  haze.addColorStop(0, 'rgba(244,252,255,0)');
  haze.addColorStop(0.7, 'rgba(244,252,255,0.55)');
  haze.addColorStop(1, 'rgba(230,250,255,0.1)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, water - 38, width, 46);

  // Море: светлая бирюза у горизонта, глубокий синий внизу.
  const sea = ctx.createLinearGradient(0, water, 0, height);
  sea.addColorStop(0, '#7fe4e6');
  sea.addColorStop(0.12, '#3ec6d8');
  sea.addColorStop(0.45, '#1789b4');
  sea.addColorStop(1, '#09456f');
  ctx.fillStyle = sea;
  ctx.fillRect(0, water, width, height - water);

  ctx.strokeStyle = 'rgba(244,255,255,0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, water);
  ctx.lineTo(width, water);
  ctx.stroke();

  // Солнечная дорожка: блики, которые «дышат» на волнах.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glitterW = sunR * 4.6;
  for (let i = 0; i < 26; i++) {
    const k = i / 25;
    const y = water + 3 + Math.pow(k, 1.7) * (height - water) * 0.46;
    const w = glitterW * (0.22 + k * 0.9) * (0.55 + 0.45 * Math.sin(time * 1.3 + i * 1.7));
    const a = 0.05 + 0.16 * (1 - k);
    ctx.strokeStyle = `rgba(255,244,190,${a})`;
    ctx.lineWidth = 1 + k * 2.2;
    ctx.beginPath();
    ctx.moveTo(sunX - w * 0.5, y);
    ctx.lineTo(sunX + w * 0.5, y);
    ctx.stroke();
  }
  ctx.restore();

  // Волны: перспективные ряды, ближе к камере — крупнее.
  for (let i = 0; i < 20; i++) {
    const k = i / 19;
    const y = water + 2 + Math.pow(k, 1.45) * (height - water) * 0.94;
    const amp = 1.2 + k * 5.5;
    const step = 26 + k * 22;
    const speed = 0.55 + k * 0.5;
    ctx.beginPath();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(198,255,255,0.16)' : 'rgba(2,52,86,0.2)';
    ctx.lineWidth = 0.9 + k * 1.4;
    for (let x = -step; x <= width + step; x += step) {
      const yy = y
        + Math.sin(x * 0.017 * (1 - k * 0.45) + time * speed + i * 0.9) * amp
        + Math.sin(x * 0.005 - time * 0.4 + i) * amp * 0.45;
      if (x === -step) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Барашки на гребнях.
  for (let i = 0; i < 14; i++) {
    const k = i / 13;
    const x = ((i * 197 + time * (6 + k * 10)) % (width + 180)) - 90;
    const y = water + 20 + k * (height - water - 32);
    const w = 10 + k * 26;
    ctx.strokeStyle = `rgba(235,255,255,${0.1 + k * 0.1})`;
    ctx.lineWidth = 1 + k * 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y, w, 1.4 + k * 2.2, -0.12, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
  }

  ctx.restore();
}
