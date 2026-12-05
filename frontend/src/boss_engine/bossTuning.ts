/* Настройка режима «Рейд на дредноут»: габариты, прочность модулей и оружие. */

/* Корпус дредноута: длинная бронированная плита, ставится по центру верхней трети. */
export const BOSS_HULL_HALF = 300;
export const BOSS_HULL_BEAM = 92;
/* Купол щита: эллипс вокруг всего корпуса. */
export const BOSS_SHIELD_RX = 332;
export const BOSS_SHIELD_RY = 142;

/* Прочность модулей на первом уровне. */
export const BOSS_SHIELD_HP = 34;
export const BOSS_TURRET_HP = 26;
export const BOSS_CORE_HP = 60;
/* Каждый следующий дредноут крепче и злее. */
export const BOSS_LEVEL_HP_MULT = 1.35;
export const BOSS_LEVEL_FIRE_MULT = 0.92;
/* Щит отдаёт генератору только часть прошедшего урона. */
export const BOSS_SHIELD_ABSORB = 0.8;

/* Ракета игрока: разгон, наведение, урон по модулю. */
export const BOSS_MISSILE_SPEED = 430;
export const BOSS_MISSILE_START_SPEED = 210;
export const BOSS_MISSILE_TURN = 210;
export const BOSS_MISSILE_DAMAGE = 4;
export const BOSS_MISSILE_LIFE = 5;
export const BOSS_MISSILE_SCALE = 0.5;
export const BOSS_SALVO_GAP = 0.08;
export const BOSS_RELOAD_MIN = 0.4;
export const BOSS_RELOAD_MAX = 3;

/* Зенитные башни дредноута. */
export const BOSS_TURRET_RANGE = 560;
export const BOSS_TURRET_INTERVAL = 1.35;
export const BOSS_TURRET_TURN = 210;
export const BOSS_TURRET_SPREAD = 0.05;
export const BOSS_FLAK_SPEED = 520;
export const BOSS_FLAK_RADIUS = 9;
export const BOSS_FLAK_LIFE = 1.5;

/* Тяжёлый «ланцет» по платформе игрока. */
export const BOSS_LANCE_INTERVAL = 4.6;
export const BOSS_LANCE_SPEED = 250;
export const BOSS_LANCE_DAMAGE = 12;
export const BOSS_LANCE_RADIUS = 17;
export const BOSS_LANCE_LIFE = 7;

/* Береговая пусковая платформа. */
export const BOSS_BASE_HP = 120;
export const BOSS_BASE_HP_MIN = 40;
export const BOSS_BASE_HP_MAX = 400;

/* Каскадная детонация реактора, с. */
export const BOSS_CASCADE_TIME = 3.2;
/* Очки за модуль и за уничтоженный дредноут (умножаются на уровень). */
export const BOSS_MODULE_SCORE = 250;
export const BOSS_KILL_SCORE = 5000;

/* Предохранители режима. */
export const MAX_BOSS_MISSILES_HARD = 24;
export const MAX_BOSS_SHOTS_HARD = 48;
