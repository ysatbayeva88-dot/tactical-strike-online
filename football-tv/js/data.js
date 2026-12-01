// Придуманные клубы и игроки, настройки, сохранение в localStorage.
export const HAIR = ['short', 'buzz', 'curly', 'dreads', 'bald', 'ponytail', 'mohawk', 'afro', 'long'];
export const HAIR_NAMES = { short: 'Короткая', buzz: 'Ёжик', curly: 'Кудри', dreads: 'Дреды', bald: 'Лысый', ponytail: 'Хвост', mohawk: 'Ирокез', afro: 'Афро', long: 'Длинные' };
export const SKIN = ['#f6d3b8', '#eac39f', '#d9a57c', '#b97f55', '#8d5a3a', '#5e3b26', '#3f281b'];
export const HAIRC = ['#141010', '#3a2416', '#6b4325', '#a8763e', '#e0bf72', '#b44a24', '#d9d4cc', '#2d6be0'];
export const BOOTS = ['#111111', '#f2f2f2', '#ff3b30', '#00e38c', '#2f7bff', '#ffd400', '#ff6bd6', '#ff8a00'];
export const BUILD = ['slim', 'normal', 'strong'];
export const BUILD_NAMES = { slim: 'Худощавое', normal: 'Обычное', strong: 'Мощное' };
export const BEARD = ['none', 'stubble', 'goatee', 'full'];
export const BEARD_NAMES = { none: 'Нет', stubble: 'Щетина', goatee: 'Эспаньолка', full: 'Борода' };
export const KIT_COLORS = ['#e8eef7', '#11141c', '#d81e2c', '#1d4fd8', '#0a8f4f', '#ffd400', '#ff7a00', '#7a2bd9', '#00b8d9', '#8a1538', '#0e2a5c', '#f06aa8'];
export const POS = ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'CM', 'CM', 'RM', 'ST', 'ST'];
export const POS_RU = { GK: 'ВРТ', LB: 'ЛЗ', CB: 'ЦЗ', RB: 'ПЗ', LM: 'ЛП', CM: 'ЦП', RM: 'ПП', ST: 'НАП' };

const CLUB_BASE = [
  { id: 'nwolves', name: 'Норд Вулвз', short: 'NRW', kit: ['#1d4fd8', '#e8eef7'], away: ['#e8eef7', '#1d4fd8'], rating: 82, crest: 'W' },
  { id: 'harbor', name: 'Харбор Сити', short: 'HBC', kit: ['#d81e2c', '#11141c'], away: ['#11141c', '#d81e2c'], rating: 84, crest: 'H' },
  { id: 'solano', name: 'Атлетико Солано', short: 'ATS', kit: ['#ffd400', '#0e2a5c'], away: ['#0e2a5c', '#ffd400'], rating: 80, crest: 'S' },
  { id: 'steel', name: 'Стилпорт Атлетик', short: 'STP', kit: ['#11141c', '#ff7a00'], away: ['#ff7a00', '#11141c'], rating: 79, crest: 'P' },
  { id: 'lunar', name: 'Лунар Бэй', short: 'LBY', kit: ['#00b8d9', '#e8eef7'], away: ['#7a2bd9', '#e8eef7'], rating: 81, crest: 'L' },
  { id: 'redvalley', name: 'Ред Вэлли Юнайтед', short: 'RVU', kit: ['#8a1538', '#ffd400'], away: ['#e8eef7', '#8a1538'], rating: 83, crest: 'R' },
  { id: 'kestrel', name: 'Динамо Кестрел', short: 'DKS', kit: ['#0a8f4f', '#e8eef7'], away: ['#e8eef7', '#0a8f4f'], rating: 78, crest: 'K' },
  { id: 'royals', name: 'Риверсайд Роялс', short: 'RVR', kit: ['#7a2bd9', '#ffd400'], away: ['#ffd400', '#7a2bd9'], rating: 80, crest: 'R' },
];

const FIRST = ['Алекс', 'Марко', 'Тео', 'Лука', 'Рафа', 'Ноа', 'Эмиль', 'Иван', 'Дани', 'Каио', 'Ян', 'Отто', 'Самир', 'Жоау', 'Кенджи', 'Тимур', 'Арно', 'Ласло', 'Эдин', 'Феликс', 'Илья', 'Уго', 'Матео', 'Нико'];
const SYL1 = ['Кар', 'Вел', 'Мон', 'Брак', 'Тор', 'Сал', 'Ден', 'Фер', 'Ло', 'Гар', 'Ри', 'Ма', 'Ок', 'Зар', 'Пе', 'Ву', 'Ха', 'Кос', 'Бель', 'Дра', 'Ан', 'Сто', 'Ни', 'Ле'];
const SYL2 = ['ов', 'енко', 'ини', 'ез', 'сон', 'тер', 'ка', 'ман', 'еро', 'ич', 'ан', 'ски', 'дорф', 'аль', 'ини', 'ер', 'ос', 'ейра', 'ару', 'ин'];
const SYLM = ['', '', 'ри', 'ла', 'ди', 'то', 'не', 'ко'];

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function hashStr(t) { let h = 2166136261; for (const ch of t) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

function genPlayer(r, i) {
  const pos = POS[i];
  const skinIdx = Math.floor(Math.pow(r(), 0.9) * SKIN.length);
  const hair = pick(r, HAIR);
  const nums = [1, 3, 4, 5, 2, 11, 8, 6, 7, 9, 10];
  const sur = pick(r, SYL1) + pick(r, SYLM) + pick(r, SYL2);
  return {
    name: sur,
    first: pick(r, FIRST),
    number: nums[i],
    pos,
    hair,
    skin: SKIN[skinIdx],
    hairColor: skinIdx > 3 ? pick(r, HAIRC.slice(0, 2)) : pick(r, HAIRC.slice(0, 7)),
    height: +(0.93 + r() * 0.14 + (pos === 'GK' || pos === 'CB' ? 0.04 : 0)).toFixed(2),
    build: pos === 'CB' || pos === 'ST' ? pick(r, ['normal', 'strong']) : pick(r, BUILD),
    boots: pick(r, BOOTS),
    beard: r() < 0.45 ? pick(r, BEARD) : 'none',
    speed: Math.round(65 + r() * 30), shot: Math.round(55 + r() * 40), passing: Math.round(60 + r() * 35),
  };
}

export function defaultClub(base) {
  const r = rng(hashStr(base.id));
  const players = [];
  for (let i = 0; i < 11; i++) players.push(genPlayer(r, i));
  // убираем повторы фамилий
  const seen = new Set();
  players.forEach(p => { while (seen.has(p.name)) p.name += 'и'; seen.add(p.name); });
  return { ...base, kit: [...base.kit], away: [...base.away], players };
}

const KEY = 'fctv27-clubs-v1', SKEY = 'fctv27-settings-v1';

export function loadClubs() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  return CLUB_BASE.map(b => {
    const d = defaultClub(b), s = saved[b.id];
    if (s && Array.isArray(s.players) && s.players.length === 11) {
      d.players = s.players.map((p, i) => ({ ...d.players[i], ...p, pos: POS[i] }));
      if (s.kit) d.kit = s.kit;
      if (s.away) d.away = s.away;
    }
    return d;
  });
}
export function saveClubs(clubs) {
  const out = {};
  for (const c of clubs) out[c.id] = { players: c.players, kit: c.kit, away: c.away };
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
}
export function resetClub(clubs, idx) {
  clubs[idx] = defaultClub(CLUB_BASE[idx]);
  saveClubs(clubs);
}

export const DEFAULT_SETTINGS = { control: 'easy', half: 3, offside: true, difficulty: 1, quality: 'auto', camera: 'tv', volume: 80, fps: false, autoSwitch: true };
export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) {}
  return { ...DEFAULT_SETTINGS, ...s };
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }
