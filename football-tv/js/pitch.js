// Размеры поля (метры). Ось X — вдоль поля, Z — поперёк, Y — вверх.
export const HL = 52.5, HW = 34;           // половина длины и ширины
export const GW = 3.66, GH = 2.44, GD = 2.0; // полуширина ворот, высота, глубина
export const PEN_X = HL - 16.5, PEN_W = 20.16, BOX_X = HL - 5.5, BOX_W = 9.16;
export const POST_R = 0.06, BALL_R = 0.11;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
