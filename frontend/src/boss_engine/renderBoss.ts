/* Процедурная отрисовка дредноута, его купола, платформы игрока и выстрелов.
   Никаких offscreen-канвасов в кадре: только пути, градиенты и режим lighter. */

import { TAU, clamp } from '../modules_engine/math';
import type { Theme } from '../rocket/config';
import {
  BOSS_HULL_BEAM, BOSS_HULL_HALF, BOSS_SHIELD_RX, BOSS_SHIELD_RY,
} from './bossTuning';
import type { BossModule, BossPhase, BossShot } from './bossTypes';
import { BOSS_PHASE_LABEL } from './bossSystems';

/* Всё, что нужно рендеру корпуса. */
export interface BossRenderInput {
  time: number;
  cx: number; cy: number;
  sc: number;
  angle: number;
  level: number;
  phase: BossPhase;
  flash: number;
  coreOpen: number;
  shieldStrength: number;
  shieldHit: number;
  shieldHitX: number;
  shieldHitY: number;
  /* Прогресс каскадной детонации 0..1. */
  dying: number;
  modules: BossModule[];
}

/* 'rgba()' из hex-цвета палитры: палитры проекта всегда в формате #rrggbb. */
function rgba(hex: string, alpha: number) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

/* Контур корпуса: длинная бронированная плита со скосами на носу и корме. */
function hullPath(ctx: CanvasRenderingContext2D) {
  const H = BOSS_HULL_HALF;
  const B = BOSS_HULL_BEAM;
  ctx.beginPath();
  ctx.moveTo(-H, -B * 0.18);
  ctx.lineTo(-H * 0.9, -B * 0.72);
  ctx.lineTo(-H * 0.52, -B);
  ctx.lineTo(H * 0.52, -B);
  ctx.lineTo(H * 0.9, -B * 0.72);
  ctx.lineTo(H, -B * 0.16);
  ctx.lineTo(H * 0.86, B * 0.82);
  ctx.lineTo(H * 0.34, B);
  ctx.lineTo(-H * 0.34, B);
  ctx.lineTo(-H * 0.86, B * 0.82);
  ctx.closePath();
}

/* Сопла в корме: два факела на режиме lighter. */
function drawEngines(ctx: CanvasRenderingContext2D, theme: Theme, t: number, dying: number) {
  const H = BOSS_HULL_HALF;
  const B = BOSS_HULL_BEAM;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const oy of [-B * 0.5, B * 0.5]) {
    const flick = 0.72 + Math.sin(t * 26 + oy) * 0.16;
    const len = 62 * flick * (1 + dying * 0.8);
    const grad = ctx.createLinearGradient(-H, oy, -H - len, oy);
    grad.addColorStop(0, rgba(theme.flame[0], 0.85));
    grad.addColorStop(0.35, rgba(theme.flame[1], 0.5));
    grad.addColorStop(1, rgba(theme.flame[2], 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-H, oy - 13);
    ctx.lineTo(-H - len, oy);
    ctx.lineTo(-H, oy + 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(theme.flame[0], 0.7);
    ctx.beginPath();
    ctx.ellipse(-H + 2, oy, 6, 10, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* Генератор щита: капсула с энергетическим сердечником и рёбрами охлаждения. */
function drawShieldPod(ctx: CanvasRenderingContext2D, theme: Theme, m: BossModule, t: number) {
  const live = !m.offline;
  const pulse = 0.6 + Math.sin(t * 3.4 + m.ox * 0.01) * 0.25;
  ctx.save();
  ctx.translate(m.ox, m.oy);
  /* Рёбра охлаждения */
  ctx.strokeStyle = rgba(theme.accent, live ? 0.5 : 0.16);
  ctx.lineWidth = 3;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, s * 12);
    ctx.lineTo(0, s * (m.radius + 16));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, s * (m.radius + 8));
    ctx.lineTo(12, s * (m.radius + 8));
    ctx.stroke();
  }
  /* Корпус капсулы */
  const body = ctx.createLinearGradient(0, -m.radius, 0, m.radius);
  body.addColorStop(0, rgba(theme.star, 0.2));
  body.addColorStop(0.5, rgba(theme.bgBottom, 0.95));
  body.addColorStop(1, rgba(theme.bgTop, 0.95));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, m.radius * 0.92, m.radius, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(theme.accent, live ? 0.85 : 0.3);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  /* Сердечник */
  ctx.globalCompositeOperation = 'lighter';
  const coreGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, m.radius * 1.15);
  const energy = live ? theme.accent2 : theme.hot;
  coreGrad.addColorStop(0, rgba(theme.star, live ? 0.95 : 0.25));
  coreGrad.addColorStop(0.45, rgba(energy, live ? pulse : pulse * 0.3));
  coreGrad.addColorStop(1, rgba(energy, 0));
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, m.radius * 1.1, m.radius * 1.15, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* Зенитная башня: погон, стволы по мировому углу aim и вспышка выстрела. */
function drawTurret(ctx: CanvasRenderingContext2D, theme: Theme, m: BossModule, bodyAngle: number) {
  const live = !m.offline;
  ctx.save();
  ctx.translate(m.ox, m.oy);
  /* Погон */
  ctx.fillStyle = rgba(theme.bgTop, 0.95);
  ctx.strokeStyle = rgba(theme.accent, live ? 0.8 : 0.28);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, m.radius, m.radius * 0.82, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, m.radius * 0.62, m.radius * 0.5, 0, 0, TAU);
  ctx.strokeStyle = rgba(theme.accent, live ? 0.4 : 0.15);
  ctx.stroke();
  /* Ствол: мировой угол -> локальный */
  ctx.rotate(m.aim - bodyAngle);
  const barrel = m.radius * 1.5;
  ctx.fillStyle = live ? rgba(theme.star, 0.55) : 'rgba(120, 130, 145, 0.45)';
  for (const off of [-5, 5]) ctx.fillRect(0, off - 2.2, barrel, 4.4);
  ctx.fillStyle = rgba(theme.bgBottom, 0.98);
  ctx.strokeStyle = rgba(theme.accent, live ? 0.85 : 0.3);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(m.radius * 0.16, 0, m.radius * 0.5, m.radius * 0.44, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  if (m.flash > 0 && live) {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(barrel, 0, 1, barrel, 0, 26);
    g.addColorStop(0, rgba(theme.flame[0], 0.95 * m.flash));
    g.addColorStop(1, rgba(theme.flame[2], 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(barrel, 0, 26, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* Реактор: бронекольцо, колодец, расходящиеся створки крышки и трещины от урона. */
function drawReactor(
  ctx: CanvasRenderingContext2D, theme: Theme, m: BossModule, t: number, open: number, dying: number,
) {
  const hot = !m.offline || dying > 0;
  const severity = clamp(1 - m.hp / Math.max(1, m.maxHp), 0, 1);
  const pulse = 0.55 + Math.sin(t * (4 + severity * 8)) * 0.22 + severity * 0.25;
  ctx.save();
  ctx.translate(m.ox, m.oy);
  /* Бронекольцо */
  ctx.fillStyle = rgba(theme.bgTop, 0.98);
  ctx.beginPath();
  ctx.arc(0, 0, m.radius + 12, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(theme.accent, 0.6);
  ctx.lineWidth = 3;
  ctx.stroke();
  /* Колодец реактора */
  const inner = m.radius * (0.62 + open * 0.3);
  const well = ctx.createRadialGradient(0, 0, 2, 0, 0, inner + 8);
  well.addColorStop(0, rgba(theme.flame[0], hot ? 0.9 : 0.2));
  well.addColorStop(0.5, rgba(theme.hot, (0.5 + pulse * 0.4) * (hot ? 1 : 0.3)));
  well.addColorStop(1, rgba(theme.bgBottom, 0.98));
  ctx.fillStyle = well;
  ctx.beginPath();
  ctx.arc(0, 0, inner + 8, 0, TAU);
  ctx.fill();
  /* Створки крышки расходятся при open */
  ctx.strokeStyle = rgba(theme.accent, 0.9);
  ctx.lineWidth = 5;
  const spread = open * 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, m.radius - 1, -0.2 - spread, 0.2 + spread);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, m.radius - 1, Math.PI + 0.2, Math.PI * 1.8 - spread);
  ctx.stroke();
  /* Трещины по мере урона */
  if (severity > 0.25) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(theme.hot, 0.3 + severity * 0.5);
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.3;
      const len = m.radius * (0.5 + ((i * 37) % 10) / 14) * severity;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * m.radius * 0.35, Math.sin(a) * m.radius * 0.35);
      ctx.lineTo(Math.cos(a + 0.22) * len, Math.sin(a + 0.22) * len);
      ctx.lineTo(Math.cos(a + 0.1) * (len + 12), Math.sin(a + 0.1) * (len + 12));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/* Купол щита: аддитивный эллипс, две оболочки и меридианы «гексагональной» сетки. */
function drawShieldDome(
  ctx: CanvasRenderingContext2D, theme: Theme, t: number, strength: number, hit: number,
) {
  const pulse = 0.86 + Math.sin(t * 2.6) * 0.14 + hit * 0.35;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const fill = ctx.createRadialGradient(0, 0, BOSS_SHIELD_RY * 0.15, 0, 0, BOSS_SHIELD_RX);
  fill.addColorStop(0, rgba(theme.accent, 0.03 * strength));
  fill.addColorStop(0.72, rgba(theme.accent, 0.1 * strength * pulse));
  fill.addColorStop(1, rgba(theme.accent2, 0.26 * strength * pulse));
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(0, 0, BOSS_SHIELD_RX, BOSS_SHIELD_RY, 0, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = rgba(theme.accent, (0.2 + hit * 0.4) * strength);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, BOSS_SHIELD_RX, BOSS_SHIELD_RY, 0, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = rgba(theme.star, 0.1 * strength);
  ctx.lineWidth = 1.2;
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, BOSS_SHIELD_RX * (i / 3.2), BOSS_SHIELD_RY * (i / 3.2), 0, 0, TAU);
    ctx.stroke();
  }
  /* Меридианы: короткие дуги от полюса к полюсу. */
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    ctx.beginPath();
    ctx.ellipse(0, 0, BOSS_SHIELD_RX, BOSS_SHIELD_RY, 0, a, a + 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

/* Корпус дредноута с модулями и куполом. Ожидает ctx в мировых координатах. */
export function drawBoss(ctx: CanvasRenderingContext2D, theme: Theme, st: BossRenderInput) {
  const H = BOSS_HULL_HALF;
  const B = BOSS_HULL_BEAM;
  const t = st.time;
  const dead = st.phase === 'dead';
  const shield = st.phase === 'shield' ? clamp(st.shieldStrength, 0, 1) : 0;
  const marks = clamp(Math.round(st.level) || 1, 1, 6);

  ctx.save();
  ctx.translate(st.cx, st.cy);
  ctx.rotate(st.angle);
  ctx.scale(st.sc, st.sc);

  drawEngines(ctx, theme, t, st.dying);

  /* Тень корпуса: отрывает дредноут от фона */
  ctx.fillStyle = 'rgba(2, 6, 18, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, B * 0.72, H * 1.02, B * 1.1, 0, 0, TAU);
  ctx.fill();

  /* Бронеплита */
  hullPath(ctx);
  const hull = ctx.createLinearGradient(0, -B, 0, B);
  hull.addColorStop(0, rgba(theme.accent, 0.3));
  hull.addColorStop(0.2, rgba(theme.bgTop, 0.98));
  hull.addColorStop(0.6, rgba(theme.bgBottom, 0.99));
  hull.addColorStop(1, rgba(theme.accent, 0.14));
  ctx.fillStyle = hull;
  ctx.fill();
  ctx.strokeStyle = rgba(theme.accent, dead ? 0.3 : 0.75);
  ctx.lineWidth = 2.6;
  ctx.stroke();

  /* Плиты, палуба и шевроны уровня внутри контура */
  ctx.save();
  hullPath(ctx);
  ctx.clip();
  ctx.strokeStyle = rgba(theme.star, 0.12);
  ctx.lineWidth = 1.4;
  for (let x = -H * 0.82; x <= H * 0.82; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, -B);
    ctx.lineTo(x, B);
    ctx.stroke();
  }
  for (const y of [-B * 0.62, -B * 0.22, B * 0.22, B * 0.62]) {
    ctx.beginPath();
    ctx.moveTo(-H, y);
    ctx.lineTo(H, y);
    ctx.stroke();
  }
  const deck = ctx.createLinearGradient(-H, 0, H, 0);
  deck.addColorStop(0, rgba(theme.accent2, 0.02));
  deck.addColorStop(0.5, rgba(theme.accent2, 0.13));
  deck.addColorStop(1, rgba(theme.accent2, 0.02));
  ctx.fillStyle = deck;
  ctx.fillRect(-H, -B * 0.22, H * 2, B * 0.44);
  ctx.strokeStyle = rgba(theme.warn, 0.45);
  ctx.lineWidth = 3;
  for (let i = 0; i < marks; i++) {
    const x = -H * 0.74 + i * 13;
    ctx.beginPath();
    ctx.moveTo(x, -10);
    ctx.lineTo(x + 8, 0);
    ctx.lineTo(x, 10);
    ctx.stroke();
  }
  ctx.restore();

  /* Ходовые огни по бортам */
  const blink = 0.5 + Math.sin(t * 3.1) * 0.5;
  ctx.fillStyle = rgba(theme.ok, dead ? 0.15 : 0.5 + blink * 0.4);
  for (const px of [-H * 0.62, -H * 0.22, H * 0.22, H * 0.62]) {
    ctx.beginPath();
    ctx.arc(px, B * 0.86, 3, 0, TAU);
    ctx.fill();
  }

  /* Модули */
  for (const m of st.modules) {
    if (m.kind === 'shield') drawShieldPod(ctx, theme, m, t);
    else if (m.kind === 'turret') drawTurret(ctx, theme, m, st.angle);
    else drawReactor(ctx, theme, m, t, st.coreOpen, st.dying);
  }

  /* Общий блик попадания по корпусу */
  if (st.flash > 0.01 && !dead) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, H * 0.9);
    glow.addColorStop(0, rgba(theme.star, 0.3 * st.flash));
    glow.addColorStop(1, rgba(theme.hot, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, 0, H, B * 1.2, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (shield > 0) drawShieldDome(ctx, theme, t, shield, st.shieldHit);

  ctx.restore();

  /* Волна по куполу — в мировых координатах, поверх наклона корпуса */
  if (st.shieldHit > 0.01 && shield > 0) {
    const k = clamp(st.shieldHit, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      ctx.strokeStyle = rgba(theme.star, 0.5 * k * (1 - i * 0.45));
      ctx.lineWidth = 2.4 - i;
      ctx.beginPath();
      ctx.arc(st.shieldHitX, st.shieldHitY, (1 - k) * 46 + 14 + i * 20, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* Всё для береговой пусковой платформы игрока. */
export interface BossBaseRenderInput {
  time: number;
  x: number; y: number;
  sc: number;
  hp: number; hpMax: number;
  /* Готовность к пуску 0..1. */
  reloadPct: number;
  flash: number;
  /* Мировой угол на курсор. */
  aim: number;
  /* Отдача платформы 0..1 после пуска. */
  recoil: number;
}

/* Пусковая платформа: бронеколпак, поворотная направляющая и кольцо перезарядки. */
export function drawBossBase(
  ctx: CanvasRenderingContext2D, theme: Theme, st: BossBaseRenderInput,
) {
  const sc = Number.isFinite(st.sc) && st.sc > 0 ? st.sc : 1;
  const t = st.time;
  const ripple = clamp(st.reloadPct, 0, 1);
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.scale(sc, sc);

  /* Тень и бетонная площадка */
  ctx.fillStyle = 'rgba(2, 6, 18, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 96, 26, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba(theme.bgTop, 0.96);
  ctx.strokeStyle = rgba(theme.accent, 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-92, 6);
  ctx.lineTo(-66, -20);
  ctx.lineTo(66, -20);
  ctx.lineTo(92, 6);
  ctx.lineTo(74, 22);
  ctx.lineTo(-74, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  /* Бронеколпак */
  const dome = ctx.createLinearGradient(0, -34, 0, 12);
  dome.addColorStop(0, rgba(theme.star, 0.22));
  dome.addColorStop(0.45, rgba(theme.bgBottom, 0.98));
  dome.addColorStop(1, rgba(theme.bgTop, 0.98));
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.ellipse(0, -2, 46, 32, 0, Math.PI, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(theme.accent, 0.65);
  ctx.stroke();

  /* Поворотная направляющая по углу на курсор */
  const kick = st.recoil * 7 + Math.sin(t * 2.2) * 0.6;
  ctx.save();
  ctx.translate(0, -6 - kick);
  ctx.rotate(st.aim + Math.PI / 2);
  ctx.fillStyle = rgba(theme.bgTop, 0.98);
  ctx.strokeStyle = rgba(theme.accent, 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-16, -46, 32, 58, 8);
  ctx.fill();
  ctx.stroke();
  /* Ячейки ракет */
  ctx.fillStyle = rgba(theme.star, 0.18);
  for (const ox of [-8, 8]) {
    for (const oy of [-36, -24, -12, 0]) {
      ctx.beginPath();
      ctx.arc(ox, oy, 4.4, 0, TAU);
      ctx.fill();
    }
  }
  /* Срез направляющей */
  ctx.fillStyle = rgba(theme.accent, 0.35);
  ctx.fillRect(-17, -48, 34, 4);
  ctx.restore();

  /* Кольцо перезарядки */
  ctx.strokeStyle = rgba(theme.accent, 0.25);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 10, 34, 0, TAU);
  ctx.stroke();
  if (ripple < 0.999) {
    ctx.strokeStyle = rgba(theme.warn, 0.85);
    ctx.beginPath();
    ctx.arc(0, 10, 34, -Math.PI / 2, -Math.PI / 2 + TAU * ripple);
    ctx.stroke();
  }

  /* Вспышка попадания «ланцета» */
  if (st.flash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 120);
    g.addColorStop(0, rgba(theme.flame[0], 0.7 * st.flash));
    g.addColorStop(1, rgba(theme.hot, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* Красная подсветка при низкой прочности */
  if (st.hpMax > 0 && st.hp / st.hpMax < 0.4) {
    ctx.strokeStyle = rgba(theme.hot, 0.5 + Math.sin(t * 6) * 0.25);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, -2, 46, 32, 0, Math.PI, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/* Выстрелы дредноута: зенитные трассеры и тяжёлые плазменные «ланцеты». */
export function drawBossShots(
  ctx: CanvasRenderingContext2D, theme: Theme, shots: BossShot[], time: number,
) {
  if (shots.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of shots) {
    if (s.kind === 'flak') {
      const trail = ctx.createLinearGradient(s.px, s.py, s.x, s.y);
      trail.addColorStop(0, rgba(theme.warn, 0));
      trail.addColorStop(1, rgba(theme.star, 0.9));
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(s.px, s.py);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      ctx.fillStyle = rgba(theme.flame[0], 0.95);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(2, s.radius * 0.4), 0, TAU);
      ctx.fill();
    } else {
      const pulse = 0.85 + Math.sin(time * 22 + s.id) * 0.15;
      const g = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.radius * 2.4 * pulse);
      g.addColorStop(0, rgba(theme.flame[0], 0.95));
      g.addColorStop(0.35, rgba(theme.hot, 0.7));
      g.addColorStop(1, rgba(theme.hot, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 2.4 * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(theme.hot, 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.px, s.py);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* Полоса прочности дредноута и «пипсы» модулей в верхней части кадра. */
export interface BossStatusRenderInput {
  time: number;
  width: number;
  /* Общая прочность корпуса 0..1. */
  hpPct: number;
  /* Остаток купола 0..1. */
  shieldPct: number;
  phase: BossPhase;
  level: number;
  modules: BossModule[];
}

export function drawBossStatus(
  ctx: CanvasRenderingContext2D, theme: Theme, st: BossStatusRenderInput,
) {
  const width = Number.isFinite(st.width) ? st.width : 1280;
  const barW = Math.min(430, Math.max(200, width * 0.34));
  const x = width / 2 - barW / 2;
  const y = 30;
  const h = 9;
  const accent = st.phase === 'shield' ? theme.accent
    : st.phase === 'turret' ? theme.warn
      : st.phase === 'dying' ? theme.hot
        : st.phase === 'dead' ? theme.ok : theme.hot;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = rgba(theme.star, 0.85);
  ctx.fillText(`ДРЕДНОУТ · УРОВЕНЬ ${Math.max(1, Math.round(st.level))}`, width / 2, y - 8);
  ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = rgba(accent, 0.9);
  ctx.fillText(BOSS_PHASE_LABEL[st.phase] ?? '', width / 2, y + h + 14);

  /* Полоса корпуса */
  ctx.fillStyle = 'rgba(2, 6, 18, 0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, barW, h, 4);
  ctx.fill();
  const grad = ctx.createLinearGradient(x, y, x + barW, y);
  grad.addColorStop(0, rgba(theme.hot, 0.85));
  grad.addColorStop(1, rgba(accent, 0.95));
  ctx.fillStyle = grad;
  const fill = clamp(st.hpPct, 0, 1) * barW;
  if (fill > 0.5) {
    ctx.beginPath();
    ctx.roundRect(x, y, fill, h, 4);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(theme.accent, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, barW, h, 4);
  ctx.stroke();

  /* Пипсы модулей: генераторы, башни, реактор */
  const pipR = 3.6;
  const pulse = 0.9 + Math.sin(st.time * 3.6) * 0.1;
  const total = st.modules.length;
  const gap = 12;
  const startX = width / 2 - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    const m = st.modules[i];
    const pct = m.maxHp > 0 ? clamp(m.hp / m.maxHp, 0, 1) : 0;
    ctx.beginPath();
    ctx.arc(startX + i * gap, y + h + 26, pipR, 0, TAU);
    ctx.fillStyle = m.offline ? 'rgba(90, 100, 120, 0.5)' : rgba(theme.accent, (0.35 + pct * 0.6) * pulse);
    ctx.fill();
    if (m.kind === 'core') {
      ctx.strokeStyle = rgba(theme.hot, 0.8);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  /* Купол: тонкая скоба под пипсами */
  if (st.phase === 'shield' && st.shieldPct > 0) {
    const sw = 86 * clamp(st.shieldPct, 0, 1);
    ctx.strokeStyle = rgba(theme.accent, 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - sw, y + h + 38);
    ctx.lineTo(width / 2 + sw, y + h + 38);
    ctx.stroke();
  }
  ctx.restore();
}

/* Баннер события рейда: заголовок и подсказка под ним. */
export interface BossBannerRenderInput {
  width: number;
  alpha: number;
  title: string;
  sub: string;
}

export function drawBossBanner(
  ctx: CanvasRenderingContext2D, theme: Theme, st: BossBannerRenderInput,
) {
  const a = clamp(st.alpha, 0, 1);
  if (a <= 0.01) return;
  const width = Number.isFinite(st.width) ? st.width : 1280;
  const y = 118;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = rgba(theme.star, 0.95 * a);
  ctx.shadowColor = rgba(theme.accent, 0.55 * a);
  ctx.shadowBlur = 18;
  ctx.fillText(st.title, width / 2, y);
  ctx.shadowBlur = 0;
  ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = rgba(theme.accent, 0.85 * a);
  ctx.fillText(st.sub, width / 2, y + 22);
  const lineW = Math.min(320, width * 0.42);
  ctx.strokeStyle = rgba(theme.accent, 0.5 * a);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(width / 2 - lineW, y + 34);
  ctx.lineTo(width / 2 + lineW, y + 34);
  ctx.stroke();
  ctx.restore();
}
