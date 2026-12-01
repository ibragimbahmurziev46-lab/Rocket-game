/* Настройка обороны крейсера: две ЗУ CIWS, кассета на 10 пусков и модули корпуса. */

import type { CruiserModuleId } from './defenseTypes';

/* --- Зенитные установки --- */
export const CIWS_COUNT = 2;
/* Дальность +40 % к прежним 360 px: эскадра прикрывает больше моря. */
export const CIWS_RANGE = 504;
/* Базовый темп: 12 выстрелов в секунду при множителе 1×. */
export const CIWS_FIRE_INTERVAL = 1 / 12;
/* Границы регулятора скорострельности в панели. */
export const CIWS_RATE_MIN = 0.5;
export const CIWS_RATE_MAX = 2.5;
export const CIWS_BULLET_SPEED = 1250;
/* Нагрев за выстрел снижен пропорционально темпу — баланс перегрева сохранён. */
export const CIWS_HEAT_PER_SHOT = 1.55;
export const CIWS_DAMAGE = 0.55;
export const CIWS_HEAT_CRITICAL = 100;
export const CIWS_HOT_WARN = 82;
export const CIWS_TURN_RATE = 4.2;
/* Максимальный угол рассогласования, при котором установка открывает огонь. */
export const CIWS_FIRE_CONE = 0.09;
/* Задержка наводки при смене цели: установка не стреляет мгновенно. */
export const CIWS_ACQUIRE_MIN = 0.4;
export const CIWS_ACQUIRE_MAX = 0.7;
/* Штраф к оценке «чужого» типа цели: носители для зенитки по ракетам. */
export const CIWS_CARRIER_PENALTY = 90;
/* Штраф к оценке ракет для зенитки, которая охотится за носителями. */
export const CIWS_MISSILE_PENALTY = 200;
/* Корабли охранения: приоритет выше ракетниц и дронов, но ниже летящих ракет. */
export const CIWS_WARSHIP_BONUS = 22;

/* --- Конвой: маршрут крейсера --- */
/* Доля ширины карты, которую крейсер проходит за один конвой. */
export const ROUTE_START_FRACTION = 0.1;
export const ROUTE_END_FRACTION = 0.92;
/* Скорость хода в мировых пикселях в секунду (не зависит от разрешения). */
export const ROUTE_SPEED_WORLD = 13;
/* Диагональ маршрута: конвой поднимается к горизонту, уходя вправо-вверх. */
export const ROUTE_DIAGONAL_RISE = 0.16;
export const ROUTE_DIAGONAL_MIN = 54;
export const ROUTE_DIAGONAL_MAX = 190;

/* --- Вражеские корабли охранения --- */
export const WARSHIP_HP_BASE = 96;
/* Дистанция, на которой корабль охранения держится вдоль курса конвоя. */
export const WARSHIP_STANDOFF = 360;
/* Амплитуда медленного сближения/отхода: корабль «дышит» вдоль курса. */
export const WARSHIP_STANDOFF_SWAY = 62;
/* Максимальный ход и мягкость разгона: без рывков и резких разворотов. */
export const WARSHIP_SPEED = 96;
export const WARSHIP_ACCEL = 1.9;
/* Вертикальный дрейф внутри своей полосы — курс не идеально прямой. */
export const WARSHIP_DRIFT = 9;
/* Корабль тяжёлый: поворачивает заметно медленнее катера. */
export const WARSHIP_TURN_RATE = 0.95;
/* Артиллерия главного калибра: дальше катерной, но слабее ракет. */
export const WARSHIP_FIRE_RANGE = 860;
export const WARSHIP_BURST = 3;
export const WARSHIP_DAMAGE_BASE = 1.05;
export const WARSHIP_DAMAGE_DIFF = 0.16;
export const WARSHIP_DAMAGE_WAVE = 0.03;

/* --- Двигатель крейсера: заклинивание после повреждения --- */
export const ENGINE_STALL_MIN = 4;
export const ENGINE_STALL_MAX = 5;
/* Пауза между возможными заклиниваниями, чтобы ремонт не превращался в цикл. */
export const ENGINE_STALL_COOLDOWN = 14;
/* Заклинивание возможно только после потери части корпуса. */
export const ENGINE_STALL_HP_FRACTION = 0.62;
export const ENGINE_STALL_CHANCE = 0.3;


/* --- Кассетный модуль --- */
/* Магазин на десять кассет: одна кассета — один бустер с семью суббоеголовками. */
export const CASSETTE_SIZE = 10;
/* Суббоеголовок в кассете. */
export const CASSETTE_SALVO_ROCKETS = 7;
/* Пауза между пусками суббоеголовок после раскрытия бустера, с. */
export const CASSETTE_ROCKET_GAP = 0.055;
/* Полуразброс веера суббоеголовок, рад: каждая уходит на свою цель. */
export const CASSETTE_FAN_SPREAD = 0.34;
/* Радиус накрытия кассеты для прицела, px. */
export const CASSETTE_SALVO_SPREAD = 168;
/* Боевые характеристики суббоеголовки. */
export const CASSETTE_ROCKET_SPEED = 300;
export const CASSETTE_ROCKET_TURN = 8.2;
export const CASSETTE_ROCKET_DAMAGE = 6.5;
export const CASSETTE_ROCKET_BLAST = 46;
/* Множитель перезарядки кассеты из настроек, когда магазин пуст. */
export const CASSETTE_RELOAD_MULT = 2.4;

/* --- Бустер кассеты: высотный участок перед раскрытием --- */
/* Секунды набора высоты: бустер уходит вверх по дуге, затем раскрывается. */
export const CASSETTE_BOOSTER_LOFT = 1.5;
/* Стартовый и максимальный ход бустера, px/с. */
export const CASSETTE_BOOSTER_SPEED_START = 240;
export const CASSETTE_BOOSTER_SPEED_MAX = 640;
/* Бустер тяжёлый: доворачивает плавно, поэтому дуга читается. */
export const CASSETTE_BOOSTER_TURN = 1.15;
/* Начальный угол подъёма относительно линии на цель, рад. */
export const CASSETTE_LOFT_ANGLE = 0.52;
/* Масштаб отрисовки бустера (крупнее суббоеголовки). */
export const CASSETTE_BOOSTER_SCALE = 0.42;

/* --- Корпус флагмана и корабли охранения эскадры --- */
/* Флагман крупнее прочих кораблей эскадры: +25 % к масштабу корпуса. */
export const CRUISER_HULL_SCALE = 1.25;
/* Три малых крейсера охранения: половина габаритов флагмана. */
export const ESCORT_COUNT = 3;
export const ESCORT_HP = 200;
export const ESCORT_SCALE = 0.5;
/* Габариты корпуса эскорта в его локальных единицах (до масштаба). */
export const ESCORT_HULL_HALF = 138;
export const ESCORT_HULL_BEAM = 24;
/* Строй: один впереди по курсу и два на флангах, на разных водных эшелонах. */
export const ESCORT_LAYOUT: readonly { ox: number; oy: number; label: string }[] = [
  { ox: 236, oy: -30, label: 'Эскорт-1' },
  { ox: -150, oy: -86, label: 'Эскорт-2' },
  { ox: -210, oy: 62, label: 'Эскорт-3' },
];
/* Корабль охранения несёт зенитку в уменьшенном корпусе, но ствол
   рисуем крупнее масштаба эскорта, иначе установка теряется на воде. */
export const ESCORT_CIWS_SCALE = 1.4;
/* Доля вражеских ракет, которые целятся в корабли охранения. */
export const ESCORT_MISSILE_BIAS = 0.3;
/* Скорость погружения тонущего эскорта, доля в секунду. */
export const ESCORT_SINK_SPEED = 0.4;

/* --- Тяжёлая (точная) ракета --- */
export const HEAVY_TURN_RATE = 6.6;
export const HEAVY_SPEED_START = 380;
export const HEAVY_SPEED_MAX = 780;
export const HEAVY_DAMAGE = 30;
export const HEAVY_BLAST = 70;
/* Сколько секунд ракетница врага молчит после точного попадания. */
export const LAUNCHER_SILENCE_TIME = 9;

/* --- Серия тяжёлых ракет (селектор 1–4 в панели) --- */
export const HEAVY_SALVO_MAX = 4;
/* Пауза между пусками внутри серии: ракеты идут очередью, не роем. */
export const HEAVY_SALVO_GAP = 0.42;

/* --- Корабельный CIWS врага: перехват ракет игрока --- */
/* Дальность перехвата: корабль прикрывает только себя, не весь конвой. */
export const WARSHIP_CIWS_RANGE = 330;
/* Интервал между очередями одного корабельного автомата, с. */
export const WARSHIP_CIWS_INTERVAL = 1.05;
export const WARSHIP_CIWS_BULLET_SPEED = 880;
export const WARSHIP_CIWS_TURN = 1.9;
/* Угол рассогласования, при котором автомат открывает огонь. */
export const WARSHIP_CIWS_CONE = 0.15;
export const WARSHIP_CIWS_LIFETIME = 0.46;
/* Полосы боевого курса вражеских кораблей: параллельны диагонали конвоя. */
export const WARSHIP_LANE_FAR = 252;
export const WARSHIP_LANE_NEAR = 158;

/* --- Модули корпуса --- */
export const MODULE_HP = 30;
export const MODULE_REPAIR_TIME = 8;
export const MODULE_OFFLINE_TIME = 6.5;

export interface ModuleSpec {
  id: CruiserModuleId;
  label: string;
  ox: number;
  oy: number;
  radius: number;
}

/* Раскладка модулей в локальных координатах корпуса (масштаб учитывается при вызове). */
export const MODULE_LAYOUT: readonly ModuleSpec[] = [
  { id: 'launcher1', label: 'Кассетная пусковая', ox: -94, oy: -9, radius: 17 },
  { id: 'launcher2', label: 'Тяжёлая пусковая', ox: 94, oy: -9, radius: 17 },
  { id: 'ciws1', label: 'CIWS-1', ox: -46, oy: -23, radius: 14 },
  { id: 'ciws2', label: 'CIWS-2', ox: 66, oy: -21, radius: 14 },
  { id: 'bridge', label: 'Мостик', ox: 4, oy: -10, radius: 22 },
];

/* Позиции стволов CIWS на корпусе — используются и логикой, и отрисовкой. */
export const CIWS_MOUNTS: readonly { id: 'ciws1' | 'ciws2'; ox: number; oy: number }[] = [
  { id: 'ciws1', ox: -46, oy: -23 },
  { id: 'ciws2', ox: 66, oy: -21 },
];

/* Сколько ракетниц может целиться в модули крейсера. */
export const ENEMY_LAUNCHER_RANGE = 760;
/* Вероятность выбора пусковой установки целью вражеской ракеты. */
export const LAUNCHER_TARGET_BIAS = 0.62;
