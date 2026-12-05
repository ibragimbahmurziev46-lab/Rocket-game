/* Режим «Рейд на дредноут»: модули корпуса, фазы, ракеты игрока и выстрелы босса. */

export type BossModuleId = 'shield-l' | 'shield-r' | 'turret-l' | 'turret-r' | 'core';
export type BossModuleKind = 'shield' | 'turret' | 'core';
/* Фаза боя: купол — башни — открытый реактор — каскад — обломки. */
export type BossPhase = 'shield' | 'turret' | 'core' | 'dying' | 'dead';

/* Модуль дредноута: генератор щита, зенитная башня или реактор. */
export interface BossModule {
  id: BossModuleId;
  kind: BossModuleKind;
  label: string;
  /* Смещение на корпусе в локальных единицах модели (до масштаба). */
  ox: number;
  oy: number;
  /* Радиус попадания в локальных единицах. */
  radius: number;
  hp: number;
  maxHp: number;
  /* Вспышка попадания 0..1, затухает в симуляции. */
  flash: number;
  /* Угол ствола башни в мировых радианах (для прочих модулей — 0). */
  aim: number;
  /* Модуль уничтожен и больше не работает. */
  offline: boolean;
}

/* Ракета игрока: самонаводится на выбранный модуль корпуса. */
export interface BossMissile {
  id: number;
  x: number; y: number;
  px: number; py: number;
  vx: number; vy: number;
  angle: number;
  speed: number;
  targetId: BossModuleId | null;
  aimX: number; aimY: number;
  life: number;
  trailAcc: number;
}

/* Выстрел дредноута: зенитный «флак» по ракетам или тяжёлый «ланцет» по платформе. */
export type BossShotKind = 'flak' | 'lance';

export interface BossShot {
  id: number;
  kind: BossShotKind;
  x: number; y: number;
  px: number; py: number;
  vx: number; vy: number;
  angle: number;
  speed: number;
  life: number;
  damage: number;
  radius: number;
  /* Ракета, по которой наводится флак (null — свободный полёт). */
  targetMissileId: number | null;
  trailAcc: number;
}

/* Компактное состояние модулей для HUD (React не любит мутабельные объекты). */
export interface BossModuleReadout {
  id: BossModuleId;
  label: string;
  /* Прочность долей 0..1. */
  hp: number;
  offline: boolean;
}

/* Полное состояние рейда: босс, его оружие и платформа игрока. */
export interface BossState {
  x: number; y: number;
  sc: number;
  /* Наклон корпуса на патруле, радианы. */
  angle: number;
  /* Вспышка корпуса 0..1. */
  flash: number;
  level: number;
  phase: BossPhase;
  phaseT: number;
  over: boolean;
  victory: boolean;
  banner: string;
  bannerSub: string;
  bannerT: number;
  modules: BossModule[];
  missiles: BossMissile[];
  shots: BossShot[];
  /* Угол пусковой платформы на курсор. */
  aim: number;
  reload: number;
  reloadMax: number;
  /* Очередь залпа: сколько ракет ещё не вышло из ячеек. */
  salvoQueue: number;
  salvoTimer: number;
  /* Платформа игрока. */
  baseHp: number;
  baseHpMax: number;
  baseFlash: number;
  baseRecoil: number;
  /* Открытие крышки реактора 0..1. */
  coreOpen: number;
  /* Волна на куполе щита: сила и точка попадания в мировых координатах. */
  shieldHit: number;
  shieldHitX: number;
  shieldHitY: number;
  /* Таймеры башен и «ланцетов». */
  turretCd: number;
  lanceCd: number;
  /* Прогресс каскадной детонации, с. */
  cascade: number;
  score: number;
  kills: number;
  shotsFired: number;
}

/* Точка крепления на корпусе: мировые координаты модуля считаются от неё. */
export interface BossAnchor {
  x: number;
  y: number;
  sc: number;
  angle: number;
}
