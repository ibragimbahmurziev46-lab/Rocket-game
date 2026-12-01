/* Типы корабельных систем обороны: две независимые ЗУ CIWS и модули корпуса. */

export type CruiserModuleId = 'launcher1' | 'launcher2' | 'ciws1' | 'ciws2' | 'bridge';

/* Одна зенитная установка со своим нагревом, наводкой и перезарядкой. */
export interface CiwsState {
  id: number;
  /* Смещение от центра корпуса в локальных единицах (до масштаба). */
  ox: number;
  oy: number;
  angle: number;
  heat: number;
  overheated: boolean;
  cd: number;
  recoil: number;
  flash: number;
  /* Текущая цель и задержка наводки после её смены. */
  targetId: number | null;
  acquire: number;
}

/* Модуль крейсера: пусковая, зенитка или мостик. */
export interface CruiserModule {
  id: CruiserModuleId;
  label: string;
  ox: number;
  oy: number;
  radius: number;
  hp: number;
  maxHp: number;
  /* > 0 — модуль выведен из строя и не работает. */
  offline: number;
}

/* Компактное состояние модулей для HUD (React не любит мутабельные объекты). */
export interface ModuleReadout {
  id: CruiserModuleId;
  label: string;
  hp: number;
  offline: boolean;
}

/* Корабль охранения эскадры: малый крейсер только с зенитным вооружением. */
export interface DefenseEscort {
  id: number;
  label: string;
  /* Смещение строевого места от флагмана в локальных единицах его корпуса. */
  ox: number;
  oy: number;
  /* Мировые координаты: пересчитываются вслед за флагманом каждый кадр. */
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  flash: number;
  /* 0 — в строю, 1 — затонул: анимация погружения и дым. */
  sink: number;
  alive: boolean;
  seed: number;
  /* У охранения одна зенитка: ракетных установок на борту нет. */
  ciws: CiwsState[];
}

/* Точки маршрута крейсера в мировых координатах. */
export interface DefenseRoute {
  startX: number;
  endX: number;
  /* y — линия старта (флагман в начале пути), startY/endY задают диагональ. */
  y: number;
  startY: number;
  endY: number;
  /* Курс конвоя: отрицательный угол подъёма вправо-вверх. */
  angle: number;
  length: number;
  /* Номер пикета (1..3) для индикации на карте. */
  checkpoints: number[];
}

