/* Общая математика модулей движка: используется механикой ПВО и отрисовкой. */

export const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

export const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

export const rand = (min: number, max: number) => min + Math.random() * (max - min);

export const TAU = Math.PI * 2;

/* Приводим угол к диапазону (-PI, PI]. */
export function normAngle(a: number) {
  let x = a;
  while (x <= -Math.PI) x += TAU;
  while (x > Math.PI) x -= TAU;
  return x;
}

/* Кратчайшая разница углов: положительная — поворот против часовой. */
export const angleDelta = (from: number, to: number) => normAngle(to - from);

/* Плавно доводим угол до цели с ограничением скорости поворота, рад/с. */
export function turnToward(from: number, to: number, maxStep: number) {
  return normAngle(from + clamp(angleDelta(from, to), -maxStep, maxStep));
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);

/* Точка на отрезке, ближайшая к заданной: для попаданий по модулям корабля. */
export function closestPointOnSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-6) return { x: ax, y: ay, t: 0 };
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return { x: ax + dx * t, y: ay + dy * t, t };
}
