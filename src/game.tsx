import React, { useCallback, useEffect, useRef, useState } from "react";

// 🗺️ 🏰 HRADOVÝ REŽIM (výchozí): louka je široká stezka lesem 8000 × 2000 -
// netvoři vyrážejí zcela zleva ze spáleného západu, hrdina startuje před hradbou.
// 🌾 KLASICKÝ REŽIM (v1.24): původní čtvercová louka 6000 × 6000 bez hradu,
// věží a peněz - rozměry mapy se přepínají podle režimu, který vybereš v menu
let ARENA_W = 8000;
let ARENA_H = 2000;
// 🏰 hrad zakrývá celou pravou stranu mapy - zeď stojí u zadní východní hranice,
// hlavní brána hledí na západ, odkud valí nepřátelé
let CASTLE_FRONT = ARENA_W - 340;
// 🔥 spáleniště leží na západním konci mapy - zelený les začíná až za polovinou
let BURN_X = Math.round(ARENA_W * 0.5);
// 🌳 v1.20: louka = jediné místo, kudy chodí hrdina; nad i pod ní je hustý les (bariéra)
let MEADOW_TOP = 330;
let MEADOW_BOT = ARENA_H - 330;
// 🔄 v1.24: přepnutí rozměrů mapy podle režimu - 🏰 hrad (8000×2000) nebo 🌾 klasika (6000×6000)
function setArenaMode(classic: boolean): void {
  if (classic) {
    ARENA_W = 6000;
    ARENA_H = 6000;
    CASTLE_FRONT = ARENA_W; // bez hradby - "hradba" je jen východní okraj mapy
    BURN_X = ARENA_W; // spáleniště se v klasice nekreslí
    MEADOW_TOP = 40;
    MEADOW_BOT = ARENA_H - 40; // hrdina chodí po celé louce, žádný les-bariéra
  } else {
    ARENA_W = 8000;
    ARENA_H = 2000;
    CASTLE_FRONT = ARENA_W - 340;
    BURN_X = Math.round(ARENA_W * 0.5);
    MEADOW_TOP = 330;
    MEADOW_BOT = ARENA_H - 330;
  }
}

// 🏷️ verze hry - ukazuje se v menu (řádek pod titulkem) a v konzoli
const GAME_VERSION = "1.30.0";
const GAME_BUILD = "13. 12. 2026";

// dynamické rozměry herního okna (plná obrazovka)
let VW = 960;
let VH = 620;
let DPR = 1;
let DPR_CAP = 2; // strop DPR z rozlišení obrazovky - adaptivní scaler pod něj může klesnout (až na 0.55)
let MM_Y = 58; // aktuální spodek HUD lišty + odsazení (měří se z DOM, ať minimapa nikdy nesedí pod ní)
let vigCache: { g: CanvasGradient; w: number; h: number } | null = null; // filmová vinjeta (v1.19)
let mmFC = 0;
const JOY_R = 46;

const HERO = {
  speed: 235,
  hp: 100,
  magnet: 130,
  dashCd: 1.6,
  dashSpeed: 780,
  dashDur: 0.22,
};

// --- zbraně ---
// kind: 0=šíp 1=točená hvězdice 2=nůž 3=brok 4=kulka 5=ohnivá koule 6=ledová koule 7=blesk 8=plamen 9=pistole
// 10=šuriken 11=meč (melee) 12=turetka (deploy) 14=plazmová koule 15=laser 16=dřevěné třísky
type WeaponDef = {
  id: string;
  emoji: string;
  name: string;
  rate: number;
  dmg: number;
  speed: number;
  range: number;
  count: number;
  per: number;
  spread: number;
  inacc: number;
  pierceBase: number;
  knock: number;
  kind: number;
  life: number;
  chain?: number;
  expl?: boolean;
  frost?: boolean;
  magic?: boolean;
  melee?: boolean;
  deploy?: boolean;
};

const WEAPONS: Record<string, WeaponDef> = {
  bow: { id: "bow", emoji: "🏹", name: "Luk", rate: 1.4, dmg: 8, speed: 640, range: 620, count: 1, per: 1, spread: 0.13, inacc: 0.05, pierceBase: 0, knock: 1, kind: 0, life: 1.0 },
  darts: { id: "darts", emoji: "🎯", name: "Vrhač šipek", rate: 2.6, dmg: 5, speed: 760, range: 520, count: 1, per: 1, spread: 0.22, inacc: 0.09, pierceBase: 0, knock: 0.7, kind: 1, life: 0.85 },
  knives: { id: "knives", emoji: "🔪", name: "Vrhací nože", rate: 1.8, dmg: 13, speed: 520, range: 460, count: 1, per: 1, spread: 0.16, inacc: 0.06, pierceBase: 1, knock: 1.7, kind: 2, life: 1.0 },
  shotgun: { id: "shotgun", emoji: "🔫", name: "Brokovnice", rate: 0.8, dmg: 6, speed: 520, range: 330, count: 6, per: 2, spread: 0.09, inacc: 0.14, pierceBase: 0, knock: 2.2, kind: 3, life: 0.62 },
  mg: { id: "mg", emoji: "⚙️", name: "Kulomet", rate: 9, dmg: 4.5, speed: 720, range: 560, count: 1, per: 2, spread: 0.14, inacc: 0.17, pierceBase: 0, knock: 0.5, kind: 4, life: 0.8 },
  pistol: { id: "pistol", emoji: "🎖️", name: "Pistole", rate: 2.6, dmg: 11, speed: 700, range: 500, count: 1, per: 1, spread: 0.05, inacc: 0.04, pierceBase: 0, knock: 0.9, kind: 9, life: 0.75 },
  fireball: { id: "fireball", emoji: "🔥", name: "Ohnivá koule", rate: 0.9, dmg: 16, speed: 420, range: 520, count: 1, per: 1, spread: 0.12, inacc: 0.04, pierceBase: 0, knock: 1.2, kind: 5, life: 1.4, expl: true, magic: true },
  frost: { id: "frost", emoji: "❄️", name: "Mrazivá koule", rate: 1.6, dmg: 7, speed: 480, range: 480, count: 1, per: 1, spread: 0.14, inacc: 0.05, pierceBase: 1, knock: 0.6, kind: 6, life: 1.0, frost: true, magic: true },
  lightning: { id: "lightning", emoji: "⚡", name: "Řetězový blesk", rate: 0.7, dmg: 16, speed: 900, range: 560, count: 1, per: 1, spread: 0.05, inacc: 0.02, pierceBase: 99, knock: 0.4, kind: 7, life: 0.9, chain: 4, magic: true },
  flamethrower: { id: "flamethrower", emoji: "🎇", name: "Plamenomet", rate: 10, dmg: 2.6, speed: 300, range: 180, count: 2, per: 1, spread: 0.16, inacc: 0.05, pierceBase: 0, knock: 0.2, kind: 8, life: 0.55, magic: true },
  shuriken: { id: "shuriken", emoji: "✴️", name: "Šuriken", rate: 2.4, dmg: 6, speed: 620, range: 460, count: 1, per: 1, spread: 0.12, inacc: 0.05, pierceBase: 1, knock: 0.7, kind: 10, life: 0.8 },
  sword: { id: "sword", emoji: "⚔️", name: "Meč", rate: 3.2, dmg: 25, speed: 0, range: 88, count: 1, per: 1, spread: 0, inacc: 0, pierceBase: 99, knock: 2.6, kind: 11, life: 1, melee: true },
  splinters: { id: "splinters", emoji: "🌲", name: "Dřevěné třísky", rate: 1.2, dmg: 5.5, speed: 620, range: 460, count: 8, per: 0.5, spread: 0.085, inacc: 0.03, pierceBase: 1, knock: 1.2, kind: 16, life: 0.85, magic: true },
  turret: { id: "turret", emoji: "🛡️", name: "Turetka", rate: 0.14, dmg: 0, speed: 0, range: 0, count: 1, per: 1, spread: 0, inacc: 0, pierceBase: 0, knock: 0, kind: 12, life: 1, deploy: true },
};

// --- typy nepřátel 0-19: sliz, netopýr, mumie, štvanec, brut, šaman, duch, kamenáč, rozpulc, ---
// --- elita (jen ve vlnách), dynamiter, miner, vosa, jezevec, kostlivec, sopkaš, ledovec, ---
// --- květomil (léčitel), rozpuk (dělí se), dravec (číhá v trávě) ---
const ENEMY_DEFS = [
  { hue: 120, r: 19, hp: 16, speed: 70, dmg: 9, big: false, lunge: false, ranged: false },  // 0 sliz
  { hue: 280, r: 13, hp: 9, speed: 130, dmg: 7, big: false, lunge: false, ranged: false },   // 1 netopýr
  { hue: 40, r: 16, hp: 26, speed: 62, dmg: 11, big: false, lunge: false, ranged: false },    // 2 mumie
  { hue: 25, r: 15, hp: 14, speed: 58, dmg: 10, big: false, lunge: true, ranged: false },      // 3 štvanec
  { hue: 0, r: 26, hp: 48, speed: 55, dmg: 18, big: true, lunge: false, ranged: false },       // 4 brut
  { hue: 195, r: 17, hp: 20, speed: 48, dmg: 9, big: false, lunge: false, ranged: true },      // 5 šaman
  { hue: 175, r: 14, hp: 11, speed: 152, dmg: 12, big: false, lunge: false, ranged: false },   // 6 duch
  { hue: 15, r: 33, hp: 95, speed: 38, dmg: 24, big: true, lunge: false, ranged: false },      // 7 kamenáč
  { hue: 300, r: 19, hp: 34, speed: 62, dmg: 12, big: false, lunge: false, ranged: false },    // 8 rozpulc
  { hue: 265, r: 26, hp: 150, speed: 85, dmg: 28, big: true, lunge: false, ranged: true },      // 9 elita
  { hue: 20, r: 16, hp: 28, speed: 74, dmg: 12, big: false, lunge: false, ranged: true },      // 10 dynamiter
  { hue: 45, r: 18, hp: 60, speed: 64, dmg: 13, big: false, lunge: false, ranged: true },     // 11 miner (krumpáč-bumerang)
  { hue: 55, r: 14, hp: 10, speed: 150, dmg: 8, big: false, lunge: false, ranged: false },   // 12 vosa - kličkuje, při kontaktu otráví
  { hue: 30, r: 20, hp: 44, speed: 70, dmg: 16, big: false, lunge: false, ranged: false },    // 13 jezevec - zahrabe se a vyletí výbuchem
  { hue: 0, r: 17, hp: 24, speed: 62, dmg: 12, big: false, lunge: false, ranged: false },     // 14 kostlivec - jednou povstane z kostí
  { hue: 18, r: 15, hp: 18, speed: 105, dmg: 10, big: false, lunge: false, ranged: false },   // 15 sopkaš - hořící stopa za zády
  { hue: 195, r: 16, hp: 22, speed: 66, dmg: 9, big: false, lunge: false, ranged: true },     // 16 ledovec - mrazivé koule zpomalí hrdinu
  { hue: 145, r: 17, hp: 30, speed: 60, dmg: 8, big: false, lunge: false, ranged: false },    // 17 květomil - léčí okolní nepřátele, musíš ho priorizovat
  { hue: 300, r: 26, hp: 60, speed: 52, dmg: 14, big: true, lunge: false, ranged: false },    // 18 rozpuk - po smrti se rozpadne na 3 menší kopie
  { hue: 100, r: 17, hp: 26, speed: 0, dmg: 16, big: false, lunge: true, ranged: false },     // 19 dravec - schovaný v trávě, skočí telegrafovaný výpad
  { hue: 120, r: 14, hp: 30, speed: 215, dmg: 1, big: false, lunge: false, ranged: false },   // 20 pokladní skřítek - pádí s mincema, chyť ho dřív!
];

// 🧪 katalog běžných nepřátel pro sandbox
const SBX_ENEMIES = [
  { k: 0, name: "Sliz", emoji: "🟢" },
  { k: 1, name: "Netopýr", emoji: "🦇" },
  { k: 2, name: "Mumie", emoji: "🧟" },
  { k: 3, name: "Štvanec", emoji: "🐺" },
  { k: 4, name: "Brut", emoji: "👹" },
  { k: 5, name: "Šaman", emoji: "🧙" },
  { k: 6, name: "Duch", emoji: "👻" },
  { k: 7, name: "Kamenáč", emoji: "🗿" },
  { k: 8, name: "Rozpulc", emoji: "😈" },
  { k: 9, name: "Elita", emoji: "🌟" },
  { k: 10, name: "Dynamiter", emoji: "💣" },
  { k: 11, name: "Miner", emoji: "⛏️" },
  { k: 12, name: "Vosa", emoji: "🐝" },
  { k: 13, name: "Jezevec", emoji: "🦡" },
  { k: 14, name: "Kostlivec", emoji: "☠️" },
  { k: 15, name: "Sopkaš", emoji: "🔥" },
  { k: 16, name: "Ledovec", emoji: "❄️" },
  { k: 17, name: "Květomil", emoji: "🌷" },
  { k: 18, name: "Rozpuk", emoji: "🫧" },
  { k: 19, name: "Dravec", emoji: "🐍" },
];

// --- druhy bossů: střídají se, každý má jiný styl útoku ---
const BOSS_TYPES = [
  { name: "Král brutů", hue: 350, kind: 4, r: 40, speed: 46, dmg: 26, hpMul: 1 }, // telegrafované zóny
  { name: "Arcišaman", hue: 285, kind: 5, r: 36, speed: 42, dmg: 22, hpMul: 0.95 }, // zóny + koule do tří stran
  { name: "Královská mumie", hue: 40, kind: 2, r: 42, speed: 54, dmg: 30, hpMul: 1 }, // prudké výpady (dash)
  { name: "Král duchů", hue: 175, kind: 6, r: 36, speed: 62, dmg: 24, hpMul: 0.85 }, // rychlé malé zóny + vlnivý let
  { name: "Kanónový obr", hue: 15, kind: 7, r: 54, speed: 34, dmg: 34, hpMul: 1.7 }, // obří zóny, chodí pomalu
  { name: "Rozpulčák", hue: 300, kind: 8, r: 38, speed: 50, dmg: 26, hpMul: 1.1 }, // zóny + plodí rozpulce
  { name: "Král slizů", hue: 120, kind: 0, r: 38, speed: 44, dmg: 28, hpMul: 1.3 }, // zóny + plodí slizy
  { name: "Král rozpuků", hue: 300, kind: 18, r: 44, speed: 46, dmg: 30, hpMul: 1.25 }, // po smrti se rozpadne na prince
  { name: "Ledový král", hue: 195, kind: 16, r: 40, speed: 52, dmg: 26, hpMul: 1.15 }, // mrazivé koule + zóny
  { name: "Král květomilů", hue: 145, kind: 17, r: 38, speed: 56, dmg: 24, hpMul: 0.9 }, // se léčí - zabij ho rychle!
];

// --- varianty mini-bossů: každá má jinou specializaci ---
const MINI_TYPES = [
  { name: "Alfa štvanec", hue: 22, kind: 3, speed: 66, r: 27 }, // dasher s výpady
  { name: "Šaman modliteb", hue: 285, kind: 5, speed: 50, r: 27 }, // střelec kouli
  { name: "Duch pomsty", hue: 175, kind: 6, speed: 76, r: 24 }, // rychlý vlnivý let
  { name: "Rozpulčí děd", hue: 300, kind: 8, speed: 56, r: 31 }, // po smrti se rozpadne
  { name: "Kamenný strážce", hue: 15, kind: 7, speed: 44, r: 35 }, // tank s krunýřem
];

type Vec = { x: number; y: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; r: number; hue: number };
// 💥 rázová vlna - expandující dvojitý prstenec se vnitřní září (cool efekt pro ultimáta, bomby, bosse)
type Shock = { x: number; y: number; maxR: number; t: number; dur: number; hue: number; w: number; fill: number };
type FloatText = { x: number; y: number; text: string; life: number; maxLife: number; hue: number; size: number };
type Orb = { x: number; y: number; vx: number; vy: number; r: number; xp: number; hue: number; pk: number };
type Star = { x: number; y: number; r: number };
type Enemy = {
  id: number;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  hue: number;
  big: boolean;
  flash: number;
  kbx: number;
  kby: number;
  dead: boolean;
  kind: number;
  slow: number;
  lungeCd: number;
  lungeT: number;
  shootCd: number;
  boss: boolean;
  minib: boolean;
  final: boolean;
  phase: number;
  immT?: number;
  subT?: number;
  revived?: boolean;
  noSplit?: boolean;
  elite?: string;
  eliteT?: number;
  dmgAcc?: number;
  dmgAccT?: number;
  dmgAccCrit?: boolean;
  fa?: number;        // 🏰 směr pochodu - podle něj se orientuje silueta
  castleCd?: number;  // 🏰 kadence úderů do hradby
};
type Arrow = { x: number; y: number; vx: number; vy: number; dmg: number; pierce: number; crit: boolean; life: number; hits: number[]; kind: number; knock: number; chain: number; expl: boolean; frost: boolean; lvl: number; src?: string };
type Bolt = { x: number; y: number; vx: number; vy: number; life: number; dmg: number; home?: number; boom?: number; oid?: number; slow?: boolean };
// ⚙️ turetka inženýra - položená na zem, střílí sama na nepřátele
type Turret = { x: number; y: number; cd: number; windCd: number; t: number; aim: number; id: number; hp: number; maxHp: number; type: string };
type Slash = { x: number; y: number; a: number; r: number; t: number; dur: number };
// ☄️ létající vrstva: meteor mága, bombardér a bomby vojákova náletku
type Meteor = { sx: number; sy: number; x: number; y: number; tx: number; ty: number; t: number; dur: number; dmg: number };
type Plane = { x: number; y: number; vx: number; t: number; dur: number };
type Bomb = { sx: number; sy: number; x: number; y: number; tx: number; ty: number; t: number; dur: number };
type Crate = { x: number; y: number; t: number };
type Telegraph = { x: number; y: number; r: number; t: number; dur: number; dmg: number; dyn?: boolean; friendly?: boolean };
type Arena = { x: number; y: number; r: number; active: boolean };
type Castle = { x: number; y: number; r: number; hp: number; maxHp: number; walls: number; bows: number; keep: boolean; regen: number; flash: number; hitT: number; cd: number };
type Tower = { x: number; y: number; r: number; tier: number; hp: number; maxHp: number; cd: number; flash: number; hitT: number; rise: number; aim: number; kind: string };
// 🗼 strážní věže: rozpadliny podél cesty na hrad - postavíš je za peníze přímo v runu
const TOWER_BUILD_COST = 3; // 🪙 z rozpadliny na plnohodnotnou věž 1. úrovně
const TOWER_UP_COST: Record<number, number> = { 1: 5, 2: 8 }; // 🪙 upgrade na T2 / T3 (index = cílová úroveň - 1)
const SNIPER_COST = 15; // 🪙 T3 → 🎯 odstřelovačka: nezničitelná, daleký dosah, obří průrazná rána
const TOWER_MAX_TIER = 4;
function towerMaxHp(tier: number): number {
  return 380 + tier * 170;
}

// 🎨 v1.27 GFX: stébla vlnící se trávy + stíny přelétajících mraků (lazy, kreslí se jen výřez v dohledu)
let GRASS_TUFTS: { x: number; y: number; h: number }[] = [];
let CLOUD_SHADES: { x: number; y: number; r: number; v: number }[] = [];
let cloudCv: HTMLCanvasElement | null = null;

type TreeDeco = { x: number; y: number; r: number; k: number; rn: number; cv?: HTMLCanvasElement; pad?: number };

type WSlot = { id: string; cd: number; lvl: number; ev?: boolean };

// --- classy hrdiny ---
type HeroClass = {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  weapon: string;
  hp: number;
  speedMul: number;
  fireMul: number;
  dmgMul: number;
  armor: number;
  color: string;
  magic: boolean;
  ls?: number;
};

const CLASSES: HeroClass[] = [
  {
    id: "archer",
    emoji: "🏹",
    name: "Lučištník",
    desc: "⚔️ Fyzické zbraně, vyšší kadence",
    weapon: "bow",
    hp: 100,
    speedMul: 0,
    fireMul: 0.15,
    dmgMul: 0,
    armor: 0,
    color: "#7dd3fc",
    magic: false,
  },
  {
    id: "soldier",
    emoji: "🎖️",
    name: "Voják",
    desc: "⚔️ Pistole od startu, +10 % kadence, zbroj",
    weapon: "pistol",
    hp: 105,
    speedMul: 0.05,
    fireMul: 0.1,
    dmgMul: 0,
    armor: 0.05,
    color: "#a3e635",
    magic: false,
  },
  {
    id: "ninja",
    emoji: "🥷",
    name: "Ninja",
    desc: "⚔️ Šurikeny od startu, +25 % rychlost pohybu",
    weapon: "shuriken",
    hp: 85,
    speedMul: 0.25,
    fireMul: 0.15,
    dmgMul: 0,
    armor: 0,
    color: "#fb7185",
    magic: false,
  },
  {
    id: "knight",
    emoji: "🛡️",
    name: "Rytíř",
    desc: "⚔️ Meč na blízko, rychlý, velká zbroj",
    weapon: "sword",
    hp: 130,
    speedMul: 0.2,
    fireMul: 0,
    dmgMul: 0,
    armor: 0.3,
    color: "#a5b4fc",
    magic: false,
  },
  {
    id: "mage",
    emoji: "🔮",
    name: "Mág",
    desc: "🪄 Blesk od startu, +15 % rychlosti",
    weapon: "lightning",
    hp: 80,
    speedMul: 0.15,
    fireMul: 0,
    dmgMul: 0,
    armor: 0,
    color: "#c4b5fd",
    magic: true,
  },
  {
    id: "engineer",
    emoji: "⚙️",
    name: "Inženýr",
    desc: "🛡️ Pokládá turetky (max 3), žádné zbraně - bojují za něj. Karty odemykají nové druhy, normální upgrady zlepšují turetky",
    weapon: "turret",
    hp: 95,
    speedMul: 0,
    fireMul: 0.25,
    dmgMul: 0,
    armor: 0.05,
    color: "#fbbf24",
    magic: false,
  },
];

// 🔓 classy se odemykají za semínka - všechny jsou teď zadarmo, ať si každou vyzkoušíš hned
const CLS_FREE = ["archer", "soldier", "ninja", "knight", "mage", "engineer"];
const CLS_UNLOCK_COST = 600;
function clsUnlocked(meta: Meta, id: string): boolean {
  return CLS_FREE.includes(id) || !!meta.unlock?.[id];
}

type Stats = {
  dmgMul: number;
  fireMul: number;
  multishot: number;
  pierce: number;
  crit: number;
  speedMul: number;
  magnetMul: number;
  armor: number;
  lifesteal: number;
  home: number;
  regen: number;
  critMul: number;
  dashMul: number;
  ultCdMul: number;
};

// --- rarity upgradů ---
// 0=common 1=rare 2=super rare 3=epic 4=mythic 5=legendary 6=ultra legendary
const RARITY_INFO: { label: string; color: string }[] = [
  { label: "COMMON", color: "#94a3b8" },
  { label: "RARE", color: "#38bdf8" },
  { label: "SUPER RARE", color: "#a78bfa" },
  { label: "EPIC", color: "#e879f9" },
  { label: "MYTHIC", color: "#fb7185" },
  { label: "LEGENDÁRNÍ", color: "#fbbf24" },
  { label: "ULTRA LEGENDÁRNÍ", color: "#f0abfc" },
];
const RARITY_WEIGHTS = [100, 55, 30, 14, 6, 2.5, 1];

// ⚙️ druhy turetek - každý druh má vlastní způsob střelby (odemykají se kartami)
// rate = násobek základní kadence, dmg = násobek základní ráže
const TURRET_TYPES: Record<string, { emoji: string; rng: number; rate: number; dmg: number; sp: number; life: number; kind: number; knock: number; pierce?: number; chain?: number; expl?: boolean; shots?: number; spread?: number; barrel: string }> = {
  standard: { emoji: "🔫", rng: 380, rate: 1, dmg: 1, sp: 640, life: 1, kind: 9, knock: 0.8, barrel: "#d6d3d1" },
  tesla: { emoji: "⚡", rng: 430, rate: 0.55, dmg: 1.15, sp: 900, life: 0.7, kind: 7, knock: 0.4, chain: 2, barrel: "#facc15" },
  sniper: { emoji: "🎯", rng: 680, rate: 0.16, dmg: 4.6, sp: 950, life: 1.1, kind: 1, knock: 2.6, pierce: 2, barrel: "#94a3b8" },
  mortar: { emoji: "💣", rng: 540, rate: 0.2, dmg: 2.4, sp: 400, life: 1.6, kind: 5, knock: 1.4, expl: true, barrel: "#78716c" },
  scatter: { emoji: "🔱", rng: 250, rate: 1.4, dmg: 0.5, sp: 560, life: 0.5, kind: 3, knock: 1.6, shots: 3, spread: 0.2, barrel: "#b45309" },
  laser: { emoji: "☄️", rng: 560, rate: 0.9, dmg: 0.85, sp: 950, life: 0.6, kind: 15, knock: 0.2, pierce: 9, barrel: "#ef4444" },
  plasma: { emoji: "💥", rng: 500, rate: 0.35, dmg: 3.6, sp: 470, life: 1.4, kind: 14, knock: 1.8, expl: true, barrel: "#e879f9" },
};

// 🧮 výdrž turetek inženýra: 200 základ + 100 za KAŽDÝ odebraný upgrade turetek
// (nový druh, plameny/vítr/mráz, kadence, ráže - vše se počítá)
function turretHp(g: Game): number {
  let n = g.tKinds.length - 1; // počet odemčených druhů nad standard
  if (g.tcfg.flame) n += 1;
  if (g.tcfg.wind) n += 1;
  if (g.tcfg.frost) n += 1;
  // opakovatelné upgrady kadence/ráže: každé z nich násobí hodnotu 1,6× od základu
  // počet kroků = kolikkrát se od základu 1,6 násobilo (řešeno pomocí logaritmu)
  const steps = (cur: number, base: number): number => Math.max(0, Math.round(Math.log(cur / base) / Math.log(1.6)));
  n += steps(g.tcfg.fire, 2.2);
  n += steps(g.tcfg.dmg, 6);
  return 200 + n * 100;
}

type Upgrade = {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  rarity: number;
  magic?: boolean;
  avail?: (g: Game) => boolean;
  apply: (g: Game) => void;
};

// 👥 v1.28: hrdina jako samostatný typ - v multiplayeru má každý hráč svého hrdinu
type HeroUnit = {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  invuln: number;
  dashCd: number;
  dashT: number;
  stillT: number;
  dashDir: Vec;
  angle: number;
  slowT: number;
  poisT: number;
  invis: number;
  shieldT: number;
  mvx: number;
  mvy: number;
};
// 👥 vstup hosta: směr pohybu + dash/ulta/akce tlačítek (vykoná je hostitel)
type MpInput = { mx: number; my: number; dash: boolean; ult: boolean; act: string };
// 👥 jeden hráč v místnosti - hrdina, statistiky, zbraně i levely jsou jeho vlastní
type PlayerRec = {
  id: string;
  name: string;
  cls: string;
  local: boolean;
  ready: boolean;
  hero: HeroUnit;
  stats: Stats;
  weapons: WSlot[];
  xp: number;
  level: number;
  need: number;
  pending: number;
  ultCd: number;
  revive: boolean;
  tKinds: string[];
  allWeapons: boolean;
  weaponBonus: number;
  alive: boolean;
  respawnT: number;
  input: MpInput;
  cards: Upgrade[] | null;
  cratePending: boolean;
  kills: number;
  seedBonus: number;
};
type Game = {
  hero: HeroUnit;
  weapons: WSlot[];
  cls: string;
  sandbox: boolean;
  enemies: Enemy[];
  arrows: Arrow[];
  eBolts: Bolt[];
  slashes: Slash[];
  meteors: Meteor[];
  planes: Plane[];
  bombs: Bomb[];
  crates: Crate[];
  telegraphs: Telegraph[];
  arena: Arena;
  castle: Castle; // 🏰 hrad na východě mapy (tower-defense cíl nepřátel)
  towers: Tower[]; // 🗼 strážní věže podél cesty - staví se za peníze přímo v runu
  coins: number; // 🪙 peníze: 1 za každé druhé zabití - platí se jimi za stavbu a opravu věží
  classic: boolean; // 🌾 v1.24: klasický režim bez hradu - původní čtvercová louka 6000 × 6000
  trees: TreeDeco[];
  orbs: Orb[];
  particles: Particle[];
  shocks: Shock[];
  texts: FloatText[];
  stars: Star[];
  stats: Stats;
  kills: number;
  nightKills: number;
  spawnT: number;
  nextId: number;
  time: number;
  gtime: number;
  xp: number;
  xpMul: number;
  level: number;
  need: number;
  pending: number;
  magT: number;
  revive: boolean;
  pactTaken: string[];
  turrets: Turret[];
  nextTid: number;
  tKinds: string[];
  tcfg: { fire: number; dmg: number; flame: boolean; wind: boolean; frost: boolean };
  crateOpen: boolean;
  bossKills: number;
  crownsEarned: number; // 👑 koruny připsané během runu (čekají na zápis do mety)
  weaponBonus: number; // 🎒 extra sloty zbraní ze stromu dovedností (základ = 1 zbraň)
  allWeapons: boolean; // 🔓 speciál stromu: zrušené třídní omezení zbraní (fyz vs. magie)
  seedBonus?: number;   // 👑 Koruna louky - násobitel výdělku semínek
  nextBoss: number;
  bossWarned: boolean;
  minibKills: number;
  nextMini: number;
  bossT: number;
  growT: number;
  waveT: number;
  running: boolean;
  paused: boolean;
  userPaused: boolean;
  night: boolean;
  over: boolean;
  shake: number;
  // 🆕 nové systémy: hit-stop, combo, ultimáta, počasí, rázové vlny, hudba, obtížnost
  hitStop: number;
  // 🏆 zlatý záblesk obrazovky po položení bosse (1 → 0)
  goldFlash: number;
  // 👹 červený děsivý záblesk při spawnu bosse (1 → 0)
  dreadFlash: number;
  combo: number;
  comboT: number;
  comboBest: number;
  ultCd: number;
  overT: number;
  bossIntroT: number;
  bossIntroName: string;
  weather: string;
  weatherT: number;
  windA: number;
  windT: number;
  diff: number;
  daily: boolean;
  enemySpdMul: number;
  bossHpMul: number;
  crateBonus: number;
  dmgSrc: Record<string, number>;
  opts: { snd: boolean; shk: boolean; nums: boolean };
  lastBoomSfx?: number;
  // ✨ v1.27: pasti, eventy, typy věží, evoluce, statistiky trofejí
  traps: { x: number; y: number; t: number }[];
  towerCdMul: number;
  coinLuck: number;
  bloodMoon: boolean;
  bloodT: number;
  eventT: number;
  heartT: number;
  tut: boolean;
  trapsPlaced: number;
  repairs: number;
  goblinsKilled: number;
  bloodMoons: number;
  coinsEarned: number;
  evolvedN: number;
  towers4: number;
  towerKindsArr: string[];
  mp: boolean; // 👥 v1.28: běží multiplayer (hostitel simuluje i hrdiny spoluhráčů)
  mpRole: string; // "off" | "host" | "guest"
  players: PlayerRec[]; // 👥 všichni hráči v runu (players[0] = místní hráč)
};

type Joy = { id: number | null; active: boolean; ax: number; ay: number; x: number; y: number };

function hsla(h: number, s: number, l: number, a: number): string {
  // 🚀 memoizace - hsla řetězce se skládají tisíckrát za frame, cache je vrátí z paměti
  const key = `${h}|${s}|${l}|${a}`;
  let v = HSLA_CACHE[key];
  if (v === undefined) {
    v = `hsla(${h}, ${s}%, ${l}%, ${a})`;
    HSLA_CACHE[key] = v;
  }
  return v;
}
const HSLA_CACHE: Record<string, string> = {};

// --- sprite cache pro orby ---

const ORB_SPRITE_R = 12;
let orbSprites: Map<number, HTMLCanvasElement> | null = null;

function getOrbSprite(hue: number): HTMLCanvasElement {
  if (!orbSprites) orbSprites = new Map();
  // 🌈 krok 15° - jemnější přechody žlutá→červená u XP orbů (dřív hrubé 30°)
  const bucket = (((Math.round(hue / 15) * 15) % 360) + 360) % 360;
  let c = orbSprites.get(bucket);
  if (!c) {
    const hr = ORB_SPRITE_R * 2.6;
    const size = Math.ceil(hr * 2);
    c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const sctx = c.getContext("2d");
    if (sctx) {
      const halo = sctx.createRadialGradient(hr, hr, 0, hr, hr, hr);
      halo.addColorStop(0, hsla(bucket, 95, 74, 1));
      halo.addColorStop(0.28, hsla(bucket, 95, 62, 0.42));
      halo.addColorStop(1, hsla(bucket, 95, 60, 0));
      sctx.fillStyle = halo;
      sctx.fillRect(0, 0, size, size);
      sctx.fillStyle = hsla(bucket, 100, 84, 1);
      sctx.beginPath();
      sctx.arc(hr, hr, ORB_SPRITE_R, 0, Math.PI * 2);
      sctx.fill();
    }
    orbSprites.set(bucket, c);
  }
  return c;
}

let fxCache: { ctx?: CanvasRenderingContext2D; n1?: CanvasGradient; n2?: CanvasGradient; vg?: CanvasGradient; lg?: CanvasGradient; gl?: CanvasGradient; w?: number; h?: number } = {};
// 🎨 cache gradientů, které se nemění mezi snímky (pozadí podle výšky, světlo hrdiny)
let bgCache: { g: CanvasGradient; h: number } | null = null;
let hlgCache: CanvasGradient | null = null;
// 🚀 vinětace předrenderovaná do offscreen plátna - každý snímek pak jen blit místo drahého gradient fillu
let vigCv: { cv: HTMLCanvasElement | null; w: number; h: number } = { cv: null, w: 0, h: 0 };

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

// 🧙‍♂️ úsečka (x1,y1)-(x2,y2) vs kruh (cx,cy,r) - swept kolize projektilů proti tunelování:
// při větším dt projektil nesmí nepřátela přeskočit jen proto, že testujeme koncový bod
function segHit(x1: number, y1: number, x2: number, y2: number, cx: number, cy: number, r: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = x1 + dx * t - cx;
  const qy = y1 + dy * t - cy;
  return qx * qx + qy * qy < r * r;
}

// 🕸️ PROSTOROVÁ MŘÍŽKA nepřátel - přestavuje se každý snímek; kolize pak běží jen mezi
// sousedními buňkami místo O(n²) přes všechny příšery (klíčové pro plynulost v endgame)
const GRID_CELL = 160;
const GRID_N = Math.ceil(ARENA_W / GRID_CELL) + 1; // počet buněk na osu (šířka pokryje i výšku)
const GRID_STRIDE = GRID_N + 1;
const GRID: Map<number, Enemy[]> = new Map();
function gridKey(x: number, y: number): number {
  const cx = Math.min(GRID_N - 1, Math.max(0, Math.floor(x / GRID_CELL)));
  const cy = Math.min(GRID_N - 1, Math.max(0, Math.floor(y / GRID_CELL)));
  return cx * GRID_STRIDE + cy;
}
function buildGrid(g: Game): void {
  GRID.clear();
  for (const e of g.enemies) {
    if (e.dead) continue;
    const k = gridKey(e.x, e.y);
    const arr = GRID.get(k);
    if (arr) arr.push(e);
    else GRID.set(k, [e]);
  }
}
// projde všechny nepřátele v okruhu r kolem (x, y) - včetně sousedních buněk
function gridEach(x: number, y: number, r: number, cb: (e: Enemy) => void): void {
  const c = GRID_CELL;
  const x0 = Math.max(0, Math.floor((x - r) / c));
  const x1 = Math.min(GRID_N - 1, Math.floor((x + r) / c));
  const y0 = Math.max(0, Math.floor((y - r) / c));
  const y1 = Math.min(GRID_N - 1, Math.floor((y + r) / c));
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const arr = GRID.get(cx * GRID_STRIDE + cy);
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) cb(arr[i]);
    }
  }
}

function xpNeed(level: number): number {
  return Math.round(24 * Math.pow(1.24, level - 1));
}

// ♻️ bazén částic - burst recykluje objekty, aby GC nedusilo hru při explozích
const PART_POOL: Particle[] = [];

// ♻️ bazén projektilů - každá salva si recykluje šípy, místo aby rodila stovky objektů za vteřinu
const ARROW_POOL: Arrow[] = [];

function arrowNew(): Arrow {
  const a = ARROW_POOL.pop() || { x: 0, y: 0, vx: 0, vy: 0, dmg: 0, pierce: 0, crit: false, life: 0, hits: [], kind: 0, knock: 0, chain: 0, expl: false, frost: false, lvl: 1 };
  a.hits.length = 0;
  return a;
}

function burst(g: Game, x: number, y: number, n: number, hue: number, speed = 130): void {
  if (g.particles.length > 140) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    const life = 0.35 + Math.random() * 0.55;
    const p = PART_POOL.pop() || { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, r: 0, hue: 0 };
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v;
    p.life = life;
    p.maxLife = life;
    p.r = 1.5 + Math.random() * 2.5;
    p.hue = hue;
    g.particles.push(p);
  }
}

// 💥 spuštění rázové vlny - dvojitý prstenec + vnitřní záře, max 24 najednou (perf)
function shock(g: Game, x: number, y: number, maxR: number, hue: number, dur = 0.45, w = 6, fill = 0.16): void {
  if (g.shocks.length > 24) return;
  g.shocks.push({ x, y, maxR, t: 0, dur, hue, w, fill });
}

function addText(g: Game, x: number, y: number, text: string, hue: number, size = 15): void {
  if (g.texts.length > 24) return;
  g.texts.push({ x, y, text, life: 0.9, maxLife: 0.9, hue, size });
}

// ⚙️ poškození turetky - nepřátelé je ničí dotykem, zóny je rozstřílí
function damageTurret(g: Game, tu: Turret, dmg: number): void {
  tu.hp -= dmg;
  if (tu.hp <= 0) {
    const idx = g.turrets.indexOf(tu);
    if (idx >= 0) g.turrets.splice(idx, 1);
    burst(g, tu.x, tu.y, 14, 20, 160);
    addText(g, tu.x, tu.y - 18, "💥 Turetka zničena!", 0, 13);
    g.shake = Math.max(g.shake, 3);
  }
}

// 🔊 ZVUKOVÝ ENGINE - vše syntetizované přes Web Audio API, žádné soubory, tlačítko mute v pauze
let AC: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let ambBuf: AudioBuffer | null = null;
let masterOut: GainNode | null = null;
// 🎚 hlasitost master kanálu (0–1) - posuvník v pauze, ukládá se do mety
let masterVol = 1;
function setMasterVol(v01: number): void {
  masterVol = Math.max(0, Math.min(1, v01));
  if (masterOut) masterOut.gain.value = 0.9 * masterVol;
}
// 🚦 každý častý zvuk má vlastní branku, ať se překrývání neslepí v kakofonii
const sfxGateOf: Record<string, number> = {};

// 🎚 společný master kanál s kompresorem - exploze a salvy nepřefleknou výstup
function audioOut(): GainNode {
  if (!masterOut) {
    masterOut = AC!.createGain();
    masterOut.gain.value = 0.9 * masterVol;
    const comp = AC!.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    masterOut.connect(comp);
    comp.connect(AC!.destination);
  }
  return masterOut;
}

function playSfx(g: Game, name: string): void {
  if (!g.opts.snd) return;
  try {
    if (typeof AudioContext === "undefined") return;
    if (!AC) AC = new AudioContext();
    if (AC.state === "suspended") void AC.resume();
    // frekventované zvuky se tlumí per název (výstřely, zásahy, exploze, kombo...)
    const gateMs: Record<string, number> = { shoot: 70, hit: 70, crit: 90, swing: 110, freeze: 130, boom: 190, combo: 140, elite: 260, orb: 60, hurt: 90, whistle: 110, plane: 500, meteor: 250, meteor_hit: 220, castle: 220, tower: 240, snipe: 240, coin: 90, heart: 900, goblin: 400, moon: 500 };
    const gm = gateMs[name];
    const nw = performance.now();
    if (gm !== undefined) {
      if (nw - (sfxGateOf[name] ?? 0) < gm) return;
      sfxGateOf[name] = nw;
    }
    const t0 = AC.currentTime;
    const tone = (type: OscillatorType, f0: number, f1: number, dur: number, delay = 0, peak = 0.12) => {
      const o = AC!.createOscillator();
      const gg = AC!.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0 + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + delay + dur);
      gg.gain.setValueAtTime(0.0001, t0 + delay);
      gg.gain.linearRampToValueAtTime(peak, t0 + delay + 0.008);
      gg.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + dur);
      o.connect(gg);
      gg.connect(audioOut());
      o.start(t0 + delay);
      o.stop(t0 + delay + dur + 0.02);
    };
    const noise = (dur: number, peak = 0.1, f = 800) => {
      if (!noiseBuf) {
        noiseBuf = AC.createBuffer(1, 4410, 44100);
        const dch = noiseBuf.getChannelData(0);
        for (let i = 0; i < dch.length; i++) dch[i] = Math.random() * 2 - 1;
      }
      const src = AC.createBufferSource();
      src.buffer = noiseBuf;
      const flt = AC.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(f, t0);
      const gg = AC.createGain();
      gg.gain.setValueAtTime(peak, t0);
      gg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(gg);
      gg.connect(audioOut());
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    };
    switch (name) {
      case "shoot": tone("triangle", 660, 220, 0.07, 0, 0.05); break;
      case "coin": tone("sine", 988, 988, 0.07, 0, 0.09); tone("sine", 1319, 1319, 0.12, 0.07, 0.09); break;
      case "heart": tone("sine", 62, 40, 0.1, 0, 0.17); tone("sine", 55, 38, 0.09, 0.15, 0.13); break;
      case "goblin": tone("triangle", 620, 900, 0.09, 0, 0.09); tone("triangle", 900, 640, 0.09, 0.1, 0.08); tone("triangle", 700, 980, 0.09, 0.2, 0.08); break;
      case "moon": tone("sawtooth", 220, 55, 0.7, 0, 0.14); tone("sine", 110, 45, 0.8, 0.1, 0.12); break;
      case "swing": noise(0.11, 0.06, 1900); tone("sine", 230, 90, 0.09, 0, 0.035); break;
      case "magnet": tone("square", 180, 420, 0.1, 0, 0.055); tone("square", 300, 520, 0.09, 0.08, 0.045); break;
      case "fanfare": tone("triangle", 392, 392, 0.14, 0, 0.11); tone("triangle", 523, 523, 0.14, 0.12, 0.11); tone("triangle", 659, 659, 0.14, 0.24, 0.12); tone("sine", 784, 784, 0.34, 0.36, 0.13); break;
      case "hit": tone("square", 300, 130, 0.05, 0, 0.04); break;
      case "kill": tone("sine", 520, 90, 0.12, 0, 0.09); break;
      case "crit": tone("sine", 880, 220, 0.12, 0, 0.1); tone("sine", 1320, 330, 0.1, 0.02, 0.07); break;
      case "hurt": tone("sawtooth", 180, 60, 0.22, 0, 0.13); noise(0.12, 0.06, 500); break;
      case "levelup": tone("sine", 523, 523, 0.1, 0, 0.1); tone("sine", 659, 659, 0.1, 0.09, 0.1); tone("sine", 784, 784, 0.16, 0.18, 0.11); break;
      case "boss": tone("sawtooth", 110, 55, 0.6, 0, 0.16); tone("sawtooth", 165, 82, 0.6, 0.05, 0.1); break;
      case "night": tone("sine", 392, 392, 0.25, 0, 0.1); tone("sine", 311, 311, 0.3, 0.22, 0.09); break;
      case "day": tone("sine", 311, 311, 0.2, 0, 0.09); tone("sine", 392, 392, 0.28, 0.18, 0.1); break;
      case "ding": tone("sine", 1046, 1046, 0.09, 0, 0.09); tone("sine", 1568, 1568, 0.12, 0.07, 0.07); break;
      case "ult": tone("sawtooth", 130, 520, 0.3, 0, 0.12); noise(0.25, 0.08, 900); break;
      case "boom": noise(0.4, 0.16, 420); tone("sine", 120, 40, 0.35, 0, 0.12); break;
      case "meteor": noise(0.75, 0.1, 320); tone("sawtooth", 430, 55, 0.75, 0, 0.05); break;
      case "meteor_hit": noise(0.55, 0.2, 280); tone("sine", 95, 26, 0.55, 0, 0.2); tone("sine", 55, 20, 0.75, 0.05, 0.14); break;
      case "plane": tone("square", 96, 96, 1.5, 0, 0.05); tone("square", 192, 192, 1.5, 0, 0.028); noise(1.5, 0.035, 260); break;
      case "whistle": tone("sine", 2100, 620, 0.5, 0, 0.035); break;
      case "turret": tone("square", 330, 330, 0.06, 0, 0.05); tone("square", 494, 494, 0.08, 0.06, 0.05); break;
    case "castle": tone("square", 110, 70, 0.12, 0, 0.06); tone("triangle", 70, 44, 0.1, 0.04, 0.05); break;
    case "tower": tone("square", 230, 95, 0.08, 0, 0.05); tone("triangle", 155, 75, 0.09, 0.03, 0.04); break;
      case "snipe": noise(0.1, 0.08, 3000); tone("square", 1600, 180, 0.09, 0, 0.06); tone("sine", 130, 40, 0.16, 0.02, 0.08); break;
      case "weather": tone("sine", 233, 466, 0.4, 0, 0.08); break;
      case "dash": noise(0.14, 0.07, 1400); tone("sine", 300, 700, 0.1, 0, 0.05); break;
      case "orb": tone("sine", 740, 988, 0.07, 0, 0.045); break;
      case "crate": tone("triangle", 392, 392, 0.12, 0, 0.1); tone("triangle", 523, 523, 0.12, 0.1, 0.1); tone("triangle", 659, 659, 0.18, 0.2, 0.11); break;
      case "elite": tone("sawtooth", 90, 60, 0.4, 0, 0.12); tone("sawtooth", 135, 90, 0.4, 0.05, 0.08); break;
      case "combo": {
        // 🔥 čím delší řetěz, tím výš kmitočet - combo "zpívá"
        const cb = 659 * (1 + Math.min(0.6, g.combo * 0.012));
        tone("sine", cb, cb, 0.07, 0, 0.08);
        tone("sine", cb * 1.34, cb * 1.34, 0.1, 0.06, 0.08);
        break;
      }
      case "freeze": tone("sine", 1200, 400, 0.18, 0, 0.07); break;
      case "glass": tone("square", 1800, 600, 0.12, 0, 0.08); noise(0.16, 0.06, 2600); break;
      case "click": tone("square", 700, 500, 0.04, 0, 0.05); break;
      case "buy": tone("sine", 784, 784, 0.08, 0, 0.08); tone("sine", 1175, 1175, 0.14, 0.07, 0.08); break;
      // 🚀 riser - nájezd před tím, než vypadne boss track (sweep nahoru + šum)
      case "riser": noise(0.75, 0.1, 3200); tone("sawtooth", 90, 720, 0.75, 0, 0.09); tone("sine", 55, 110, 0.75, 0, 0.07); break;
      // 🔥 fever fanfára - combo 15+ rozjíždí hype režim
      case "fever": tone("sine", 523, 523, 0.09, 0, 0.1); tone("sine", 659, 659, 0.09, 0.07, 0.1); tone("sine", 784, 784, 0.09, 0.14, 0.11); tone("sine", 1046, 1046, 0.32, 0.21, 0.13); break;
      // ⚡ každá classa má k ultimátu vlastní dabing
      case "ult_archer": tone("sine", 1200, 300, 0.18, 0.02, 0.06); break;
      case "ult_soldier": tone("sine", 90, 30, 0.4, 0, 0.14); break;
      case "ult_ninja": noise(0.2, 0.09, 2000); break;
      case "ult_knight": tone("square", 520, 180, 0.12, 0, 0.08); tone("square", 660, 220, 0.1, 0.07, 0.06); break;
      case "ult_mage": tone("sine", 70, 28, 0.5, 0, 0.15); break;
      case "ult_engineer": tone("square", 240, 240, 0.08, 0, 0.07); tone("square", 360, 360, 0.08, 0.09, 0.07); break;
    }
  } catch {
    // audio nedostupné - hraje se potichu
  }
}

// 🎵 HUDBA NA POZADÍ - jukebox: podle dění na louce se přepíná track,
// u bosse zahraje tvrdé boss téma, při kombu 15+ se přidá fever arpeggio vrstva
// a hi-haty v šestnáctinách - čím větší peklo, tím větší banger
let musNext = 0;
let musStep = 0;
let musSong: Song | null = null;
// 📣 toast s názvem skladby + ⏱ čas posledního kopáku (kvůli beat pulsu ve vizuálu)
let musToast = "";
let musToastAt = -1e9;
let musKickAt = -1e9;
let musThumpAt = -1e9;
let musStepDur = 0.3;
let musFever = false;
// 💀 příznak děsivého stingu při pádu pod kritické HP
let musDangerSting = false;

// jedna skladba jukeboxu - pattern (0 = pauza), výchozí délka 16 kroků
interface Song {
  name: string;
  step: number;
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  bass: number[];
  lead: number[];
  arp: number[]; // 🎸 arpeggio vrstva - u rave vždy, jinde při fever kombu
  chords: number[]; // 🎹 pomalé polštářkové kvinty, střídají se po osmi krocích
  kick: number[]; // 🥁 kroky s kopákem
  snare: number[]; // kroky se snárou
  hat: number[]; // kroky s hi-hatem
  arpAlways: boolean;
  fanfare?: number[]; // 🎺 fanfárové brass stabs - power akordy v bitevním rytmu
  strings?: boolean; // 🎻 smyčcový orchestrální pad držící harmonii
  len?: number; // 🧭 délka patternu v krocích (výchozí 16)
}

// 🌅 „Jitro na louce" - klidné pastoralní téma na začátek (C dur pentatonika)
const SONG_CALM: Song = {
  name: "Jitro na louce",
  step: 0.33,
  bassWave: "triangle",
  leadWave: "sine",
  bass: [130.81, 0, 0, 196.0, 220.0, 0, 0, 164.81, 174.61, 0, 0, 130.81, 196.0, 0, 0, 246.94],
  lead: [0, 523.25, 659.25, 0, 783.99, 0, 659.25, 0, 523.25, 0, 440.0, 0, 587.33, 0, 659.25, 0],
  arp: [],
  chords: [261.63, 220.0],
  kick: [0, 8],
  snare: [],
  hat: [],
  arpAlways: false,
};
// 🌼 „Kvítková polka" -veselá oom-pah polka, až se louka rozezní (C dur)
const SONG_POLKA: Song = {
  name: "Kvítková polka",
  step: 0.21,
  bassWave: "triangle",
  leadWave: "square",
  bass: [130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0, 174.61, 0, 196.0, 0, 130.81, 0, 196.0, 0],
  lead: [523.25, 0, 587.33, 659.25, 0, 783.99, 659.25, 0, 523.25, 0, 587.33, 0, 659.25, 783.99, 0, 880],
  arp: [1046.5, 0, 783.99, 0, 1046.5, 0, 783.99, 0, 1046.5, 0, 783.99, 0, 880, 0, 783.99, 0],
  chords: [261.63, 220.0, 174.61, 196.0],
  kick: [0, 8],
  snare: [4, 12],
  hat: [2, 6, 10, 14],
  arpAlways: false,
};
// 🐝 „Bzučivý funk" - synkopovaný groove, když se na louce hemží (e moll)
const SONG_FUNK: Song = {
  name: "Bzučivý funk",
  step: 0.22,
  bassWave: "sawtooth",
  leadWave: "triangle",
  bass: [164.81, 0, 164.81, 196.0, 0, 164.81, 0, 220.0, 196.0, 0, 164.81, 0, 146.83, 0, 164.81, 0],
  lead: [0, 0, 659.25, 0, 0, 587.33, 0, 659.25, 0, 0, 783.99, 659.25, 0, 587.33, 0, 523.25],
  arp: [987.77, 0, 987.77, 783.99, 0, 987.77, 0, 1174.66, 987.77, 0, 987.77, 783.99, 0, 659.25, 0, 783.99],
  chords: [164.81, 146.83],
  kick: [0, 3, 8, 11],
  snare: [4, 12],
  hat: [2, 6, 7, 10, 14, 15],
  arpAlways: false,
};
// ⚡ „Rozpukový rave" - four-on-the-floor EDM prásknutí na pozdní vlny (a moll)
const SONG_RAVE: Song = {
  name: "Rozpukový rave",
  step: 0.175,
  bassWave: "sawtooth",
  leadWave: "sawtooth",
  bass: [110.0, 0, 110.0, 110.0, 0, 110.0, 0, 130.81, 110.0, 0, 110.0, 110.0, 0, 98.77, 0, 103.83],
  lead: [440, 0, 523.25, 0, 440, 0, 392, 0, 440, 0, 523.25, 587.33, 0, 523.25, 0, 440],
  arp: [880, 1046.5, 1318.51, 1046.5, 880, 1046.5, 1318.51, 1046.5, 783.99, 987.77, 1318.51, 987.77, 659.25, 987.77, 1318.51, 1567.98],
  chords: [220.0, 164.81],
  kick: [0, 4, 8, 12],
  snare: [4, 12],
  hat: [2, 6, 10, 14],
  arpAlways: true,
};
// 💀 „Mumie v rytmu" - tvrdé mollové boss téma s plnou sadou bubnů (c moll)
const SONG_BOSS: Song = {
  name: "Mumie v rytmu",
  step: 0.214,
  bassWave: "sawtooth",
  leadWave: "square",
  bass: [130.81, 130.81, 0, 130.81, 155.56, 0, 130.81, 0, 103.83, 103.83, 0, 103.83, 116.54, 0, 130.81, 0],
  lead: [523.25, 0, 622.25, 0, 523.25, 466.16, 0, 554.37, 523.25, 0, 622.25, 0, 698.46, 622.25, 0, 493.88],
  arp: [1244.51, 0, 1244.51, 0, 1244.51, 0, 1244.51, 0, 1244.51, 0, 1244.51, 0, 1396.91, 0, 1244.51, 0],
  chords: [155.56, 116.54],
  kick: [0, 4, 8, 12],
  snare: [4, 12],
  hat: [2, 6, 10, 14],
  arpAlways: false,
};
// ⚔️ „Bitva o louku" - epické bitevní téma v d moll (Minas Tirith vibes): gallopovací osminový bas
// (dum-dum-DUM jako jízda rohatéků), brass fanfáry, smyčcový pad, timpani a crash - žádný chill
const SONG_EPIC: Song = {
  name: "⚔️ Bitva o louku",
  step: 0.15,
  bassWave: "sawtooth",
  leadWave: "sawtooth",
  bass: [146.83, 0, 146.83, 146.83, 146.83, 0, 146.83, 146.83, 174.61, 0, 174.61, 174.61, 130.81, 0, 130.81, 196.0],
  lead: [587.33, 0, 0, 698.46, 0, 0, 880.0, 0, 932.33, 0, 0, 880.0, 0, 783.99, 698.46, 0],
  arp: [587.33, 880.0, 1174.66, 1396.91, 587.33, 880.0, 1174.66, 1396.91, 698.46, 932.33, 1396.91, 1760.0, 523.25, 783.99, 1046.5, 1318.51],
  chords: [293.66, 233.08, 349.23, 261.63],
  kick: [0, 4, 8, 12],
  snare: [4, 12],
  hat: [2, 6, 10, 14],
  arpAlways: true,
  fanfare: [3, 7, 11, 15],
  strings: true,
};
// 👑 „Koruna záhrobí" - finální boss: nejrychlejší a nejtemnější banger (16tinové hi-haty)
const SONG_FINAL: Song = {
  name: "Koruna záhrobí",
  step: 0.165,
  bassWave: "sawtooth",
  leadWave: "sawtooth",
  bass: [110.0, 110.0, 0, 110.0, 123.47, 0, 110.0, 0, 103.83, 103.83, 0, 103.83, 116.54, 0, 123.47, 0],
  lead: [466.16, 0, 554.37, 587.33, 0, 554.37, 466.16, 0, 466.16, 622.25, 587.33, 554.37, 0, 415.3, 440, 466.16],
  arp: [932.33, 1108.73, 1244.51, 1108.73, 932.33, 1108.73, 1244.51, 1108.73, 932.33, 1108.73, 1244.51, 1108.73, 830.61, 1108.73, 1244.51, 1318.51],
  chords: [116.54, 110.0],
  kick: [0, 4, 8, 12],
  snare: [4, 12],
  hat: [1, 3, 5, 7, 9, 11, 13, 15],
  arpAlways: true,
};

// ✂️ rejstřík živých hudebních hlasů - při přepnutí tracku se tvrdě střihnou, nic nedoznívá do nové skladby
let musLive: (OscillatorNode | AudioBufferSourceNode)[] = [];
function musTrackVoice(node: OscillatorNode | AudioBufferSourceNode): void {
  musLive.push(node);
  node.onended = () => {
    const i = musLive.indexOf(node);
    if (i >= 0) musLive.splice(i, 1);
  };
}
function cutMusic(): void {
  for (const n of musLive) {
    try {
      n.stop();
    } catch {
      // už dozněl - nevadí
    }
  }
  musLive.length = 0;
}
function musicNote(type: OscillatorType, f: number, t: number, dur: number, peak: number, vib = 0): void {
  const o = AC!.createOscillator();
  musTrackVoice(o);
  const gg = AC!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  // 🎵 jemné vibrato s náběhem - oom-pah lead zní jako živá tuba, ne jako varhany
  if (vib > 0) {
    const vl = AC!.createOscillator();
    const vg = AC!.createGain();
    vl.frequency.value = 5.5;
    vg.gain.setValueAtTime(0.0001, t);
    vg.gain.linearRampToValueAtTime(f * vib, t + Math.min(0.18, dur * 0.5));
    vl.connect(vg);
    vg.connect(o.frequency);
    vl.start(t);
    vl.stop(t + dur + 0.02);
    musTrackVoice(vl);
  }
  gg.gain.setValueAtTime(0.0001, t);
  gg.gain.linearRampToValueAtTime(peak, t + 0.01);
  gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gg);
  gg.connect(audioOut());
  o.start(t);
  o.stop(t + dur + 0.02);
}

function musicDrum(t: number, dur: number, peak: number, f: number): void {
  if (!noiseBuf) {
    noiseBuf = AC!.createBuffer(1, 4410, 44100);
    const dch = noiseBuf.getChannelData(0);
    for (let i = 0; i < dch.length; i++) dch[i] = Math.random() * 2 - 1;
  }
  const src = AC!.createBufferSource();
  musTrackVoice(src);
  src.buffer = noiseBuf;
  const flt = AC!.createBiquadFilter();
  flt.type = "lowpass";
  flt.frequency.setValueAtTime(f, t);
  const gg = AC!.createGain();
  gg.gain.setValueAtTime(peak, t);
  gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt);
  flt.connect(gg);
  gg.connect(audioOut());
  src.start(t);
  src.stop(t + dur + 0.02);
}

// 💓 tlukot srdce - hluboký buch (sine propad frekvence), sílí s klesajícím HP
function musicThump(t: number, peak: number): void {
  const o = AC!.createOscillator();
  musTrackVoice(o);
  const gg = AC!.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(88, t);
  o.frequency.exponentialRampToValueAtTime(27, t + 0.13);
  gg.gain.setValueAtTime(peak, t);
  gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
  o.connect(gg);
  gg.connect(audioOut());
  o.start(t);
  o.stop(t + 0.2);
}

// 🌦️ AMBIENT POČASÍ - tichá šumová smyčka deště/bouře, vítr se pravidelně rozvíjí a ztiší
let ambSrc: AudioBufferSourceNode | null = null;
let ambGain: GainNode | null = null;
let ambKind = "";
let ambLfo: OscillatorNode | null = null;

function ambTick(g: Game): void {
  const want = g.opts.snd && g.running && !g.over && !g.paused && !g.userPaused && g.weather !== "" && typeof AudioContext !== "undefined" ? g.weather : "";
  if (want === ambKind) return;
  ambKind = want;
  if (ambSrc) {
    try {
      ambSrc.stop();
    } catch {
      // už zastavený
    }
    ambSrc = null;
    ambGain = null;
    // zastavíme i kmitočet houpání větru - jinak by oscilátor únikem běžel dál
    if (ambLfo) {
      try {
        ambLfo.stop();
      } catch {
        // už zastavený
      }
      ambLfo = null;
    }
  }
  if (!want || !AC) return;
  if (!ambBuf) {
    ambBuf = AC.createBuffer(1, 44100, 44100);
    const d = ambBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ambSrc = AC.createBufferSource();
  ambSrc.buffer = ambBuf;
  ambSrc.loop = true;
  const flt = AC.createBiquadFilter();
  flt.type = want === "wind" ? "bandpass" : "lowpass";
  flt.frequency.value = want === "rain" ? 900 : want === "storm" ? 650 : 480;
  ambGain = AC.createGain();
  ambGain.gain.value = want === "storm" ? 0.03 : want === "rain" ? 0.02 : 0.014;
  if (want === "wind") {
    // pomalé houpání síly větru
    const lfo = AC.createOscillator();
    const lg = AC.createGain();
    lfo.frequency.value = 0.28;
    lg.gain.value = 0.008;
    lfo.connect(lg);
    lg.connect(ambGain.gain);
    lfo.start();
    ambLfo = lfo;
  }
  ambSrc.connect(flt);
  flt.connect(ambGain);
  ambGain.connect(audioOut());
  ambSrc.start();
}

// 🎚 normálně hraje bitevní téma, jen boss si vezme svá vlastní témata
function pickSong(g: Game): Song {
  let finalBoss = false;
  let boss = false;
  for (const e of g.enemies) {
    if (!e.dead && e.boss) {
      boss = true;
      finalBoss = e.final;
      break;
    }
  }
  if (boss) return finalBoss ? SONG_FINAL : SONG_BOSS;
  return SONG_EPIC;
}

// volá se každý snímek - noty se plánují ~0,35 s dopředu, takže hudba nezapráská
function musicTick(g: Game): void {
  // 🎵 hudba hraje i v menu (dokud běží zvuk a nejsi po smrti) - výchozí track je bitevní
  if (!g.opts.snd || g.over || typeof AudioContext === "undefined") {
    return;
  }
  try {
    if (!AC) AC = new AudioContext();
    if (AC.state === "suspended") {
      void AC.resume();
      return;
    }
    // ⏸ v pauze a level-upu hudba zmlkne - po návratu pokračuje tam, kde skončila
    if (g.paused || g.userPaused) {
      musNext = Math.max(musNext, AC.currentTime + 0.05);
      return;
    }
    const want = pickSong(g);
    // 🔥 fever - při kombu 15+ se přidá arp vrstva a hi-haty v šestnáctinách
    musFever = g.combo >= 15;
    if (want !== musSong) {
      const prev = musSong;
      musSong = want;
      musStep = 0;
      musNext = Math.max(musNext, AC.currentTime + 0.05);
      // 📣 přepnutý track se ohlásí toastem nahoře, u bosse se ozve i riser
      musToast = want.name;
      musToastAt = performance.now();
      // ✂️ a rozvržené noty starého tracku se tvrdě střihnou - žádné překrývání dvou melodií
      cutMusic();
      if ((want === SONG_BOSS || want === SONG_FINAL) && prev !== SONG_BOSS && prev !== SONG_FINAL) playSfx(g, "riser");
    }
    const song = musSong as Song;
    const epic = song === SONG_EPIC;
    let bossPhase = 1;
    if (song === SONG_BOSS || song === SONG_FINAL) {
      for (const e of g.enemies) {
        if (!e.dead && e.boss) {
          bossPhase = e.phase;
          break;
        }
      }
    }
    // 🌋 BITEVNÍ INTENZITA 0-3: čím víc nepřátel na louce, tím víc válečných vrstev hudby
    // (10+ brass staby, 20+ marš + zdvojený lead, 40+ plná vřava a zrychlení) - boss řve vždy naplno
    const bossOn = song === SONG_BOSS || song === SONG_FINAL;
    const fury = bossOn ? 3 : g.enemies.length >= 40 ? 3 : g.enemies.length >= 20 ? 2 : g.enemies.length >= 10 ? 1 : 0;
    // finální fáze bosse (3+) ještě zrychlí tempo - hra se zní jako smršť; dav 40+ přidá spěch
    const stepDur = song === SONG_BOSS && bossPhase >= 3 ? song.step * 0.88 : song.step * (fury >= 3 && !bossOn ? 0.94 : 1);
    musStepDur = stepDur;
    // 💀 DANGER - čím blíž smrti (pod 45 % HP), tím větší děs: 0 = v pohodě, 1 = skoro mrtvý
    // 👹 a když je na mapě boss, běží děs na 45 % i při plném HP - „teď už to máš spočítaný"
    const bossDread = song === SONG_BOSS || song === SONG_FINAL ? 0.45 : 0;
    // 👥 v multiplayeru děs roste s nejdůvodějším hrdinou v týmu
    let dangerHp = g.hero.hp / (g.hero.maxHp * 0.45);
    for (const pl of g.players) {
      if (pl.ready && pl.alive) dangerHp = Math.min(dangerHp, pl.hero.hp / (pl.hero.maxHp * 0.45));
    }
    const danger = Math.max(bossDread, Math.max(0, Math.min(1, 1 - dangerHp)));
    // 🎻 při velkém strachu se celá hudba mírně rozladí (detune) - podvědomá úzkost
    const detune = danger > 0.45 ? 0.978 : 1;
    // 👹 davová tlačenice - když je louka plná nepřátel, přidávají se hi-haty v 16tinách
    const horde = g.enemies.length > 40;
    // 💓 přechod do kritického stavu zahouká děsivý sting (jen jednou, dokud nezvedneš HP)
    if (danger >= 0.55 && !musDangerSting) {
      musDangerSting = true;
      playSfx(g, "boss");
    } else if (danger < 0.3) {
      musDangerSting = false;
    }
    const now = AC.currentTime;
    if (musNext < now) musNext = now + 0.05;
    while (musNext < now + 0.35) {
      // 🧭 délka patternu - výchozí 16 kroků, ale delší skladby (sloka + refrén) mají vlastní len
      const s = musStep % (song.len ?? 16);
      const t = musNext;
      const b = song.bass[s];
      if (b) musicNote(song.bassWave, (b / 2) * detune, t, stepDur * 0.95, epic ? 0.062 : 0.05);
      const l = song.lead[s];
      if (l) {
        musicNote(song.leadWave, l * detune, t, stepDur * 0.9, epic ? 0.042 : 0.028);
        // 🌋 od davu 20+ melodie zdvojí oktávu a při 40+ přibude rozladěný sborový hlas - fortissimo
        if (fury >= 2) musicNote(song.leadWave, l * 2 * detune, t, stepDur * 0.9, 0.013);
        if (fury >= 3) musicNote(song.leadWave, l * 1.008 * detune, t, stepDur * 0.9, 0.014);
      }
      // 🎺 EPICKÁ VRSTVA: brass fanfáry (power akord root+kvinta+oktáva), timpani pod kopákem, crash na takt
      if (epic) {
        if (song.fanfare && song.fanfare.includes(s)) {
          const f0 = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
          musicNote("sawtooth", f0, t, stepDur * 1.6, 0.036);
          musicNote("sawtooth", f0 * 1.5, t, stepDur * 1.6, 0.03);
          musicNote("sawtooth", f0 * 2, t, stepDur * 1.6, 0.026);
        }
        // 🥁 timpani - válečný buben zahouká s každým kopákem
        if (song.kick.includes(s)) musicThump(t, 0.075);
        // 🥁 orchestrální crash na začátku každého taktu
        if (s === 0) musicDrum(t, 0.6, 0.02, 7000);
      }
      // 🎹 pomalé polštářové kvinty - dávají trackům tělo
      const ch = song.chords[(musStep >> 3) % song.chords.length];
      if (ch && s % 8 === 0) {
        musicNote("sine", ch * detune, t, stepDur * 7.5, 0.016);
        musicNote("sine", ch * 1.5 * detune, t, stepDur * 7.5, 0.012);
        // 🎻 smyčcový pad - orchestr drží harmonii jako v bitevní scéně
        if (song.strings) {
          musicNote("sawtooth", ch * detune, t, stepDur * 7.6, 0.019);
          musicNote("sawtooth", ch * 1.19 * detune, t, stepDur * 7.6, 0.015);
          musicNote("sawtooth", ch * 2 * detune, t, stepDur * 7.6, 0.013);
        }
      }
      // 🎺 BITEVNÍ STABY - od davu 10+ zahouká brass power akord (root+kvinta+oktáva) každý takt
      if (fury >= 1) {
        const st = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
        if (s % 4 === 0) {
          musicNote("sawtooth", st, t, stepDur * 0.9, 0.02);
          musicNote("sawtooth", st * 1.5, t, stepDur * 0.9, 0.016);
          musicNote("sawtooth", st * 2, t, stepDur * 0.9, 0.012);
        }
        // 🥁 VOJENSKÝ MARŠ - od davu 20+ bije bojový buben v osminách, jízda se řítí do útoku
        if (fury >= 2 && s % 2 === 0 && !song.kick.includes(s)) musicDrum(t, 0.02, 0.05, 1800);
      }
      // 👹 BOSS ULTRA - válečné tomy, orchestrální crash a brass war staby navíc, boss = pořádná vřava
      if (bossOn) {
        if (s % 4 === 2) musicThump(t, 0.05);
        if (s % 4 === 3) musicThump(t, 0.035);
        if (s === 8) musicDrum(t, 0.018, 0.5, 7000);
        if (s % 8 === 4) {
          const wch = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
          musicNote("sawtooth", wch, t, stepDur * 1.2, 0.026);
          musicNote("sawtooth", wch * 1.5, t, stepDur * 1.2, 0.02);
          musicNote("sawtooth", wch * 2, t, stepDur * 1.2, 0.016);
        }
      }
      // 🎸 arp vrstva - u rave a finálního bosse vždy, u bosse ve fázi 3 taky, jinde jen ve fever kombu
      const ar = song.arp[s];
      if (ar && (song.arpAlways || bossPhase >= 3 || (musFever && song !== SONG_CALM))) musicNote("square", ar * detune, t, stepDur * 0.55, 0.014);
      // 💀 DREAD DRONE - na začátku každého taktu táhlý rozladěný akord (malá sekunda buší sama se sebou)
      if (s === 0 && (danger > 0.2 || song === SONG_BOSS || song === SONG_FINAL)) {
        const df = song === SONG_BOSS || song === SONG_FINAL ? 55 : 82.41; // A1 u bossů, E2 jinak
        const dg = song === SONG_BOSS || song === SONG_FINAL ? 0.028 : 0.018 + 0.05 * danger;
        musicNote("sawtooth", df, t, stepDur * 16, dg * 0.5);
        musicNote("sawtooth", df * 1.0594, t, stepDur * 16, dg * 0.5); // rozladěný sourozenec
      }
      if (song.kick.includes(s)) {
        musicDrum(t, 0.09, 0.05, 300);
        // ⏱ kdy kopák zadudec - kvůli beat pulsu ve vizuálu
        musKickAt = performance.now() + (t - now) * 1000;
      }
      if (song.snare.includes(s)) musicDrum(t, 0.12, 0.038, 1800);
      if (song.hat.includes(s) || (((musFever || horde || bossPhase >= 3) && song !== SONG_CALM && s % 2 === 1))) musicDrum(t, 0.04, 0.016, 6000);
      // 💓 SRDCE - lub-dub s každým půltaktem, sílí a zrychluje se s klesajícím HP
      if (danger > 0.05) {
        if (s % 8 === 0) {
          musicThump(t, 0.045 + 0.12 * danger);
          // ⏱ kdy srdce bouchnulo - kvůli pulzu rudé vinětace ve vizuálu
          musThumpAt = performance.now() + (t - now) * 1000;
        }
        if (s % 8 === 3) musicThump(t, 0.025 + 0.07 * danger);
      }
      musNext += stepDur;
      musStep += 1;
    }
  } catch {
    // audio nedostupné - hraje se potichu
  }
}

// 🔢 sčítaná čísla poškození - rychlé rány na jednoho nepřítele se spojí do jednoho součtu
function dmgText(g: Game, e: Enemy, dmg: number, crit: boolean, src?: string): void {
  if (src) g.dmgSrc[src] = (g.dmgSrc[src] || 0) + dmg;
  // ✨ crit rány vyhodí zlaté jiskry - čísla ne, jiskry vždy
  if (crit && Math.random() < 0.4) burst(g, e.x + (Math.random() - 0.5) * 16, e.y + (Math.random() - 0.5) * 16, 4, 45, 95);
  if (!g.opts.nums) return;
  e.dmgAcc = (e.dmgAcc ?? 0) + dmg;
  e.dmgAccCrit = (e.dmgAccCrit ?? false) || crit;
  e.dmgAccT = 0.16;
}

// pk: 0 = XP koule, 1 = ❤️ srdíčko (heal), 2 = 💣 bomba (AoE), 3 = 🧲 magnet (vysaje koule)

// 🎨 XP orby ve třech barevných řadách (v1.13): 🟡 žlutá < 64 XP < 🔴 červená (64× žlutá)
// < 🔵 modrá (256× červená = 16 384 XP). V rámci barvy koule roste až na 3× základní velikost
// (6 → 18) a na hranici se mění na další barvu, kde růst začne od znovu; modrá už nemá
// kam povyšovat, takže roste dál bez limitu - ať pobere všechna XP, která do ní spadnou
const ORB_RED_XP = 64;
const ORB_BLUE_XP = ORB_RED_XP * 256;

// ☀️ tvar XP orbu podle nahromaděných XP - vrátí poloměr + barevný odstín
function orbStyle(xp: number): { r: number; hue: number } {
  if (xp < ORB_RED_XP) return { r: 6 + 12 * (Math.min(xp, ORB_RED_XP) / ORB_RED_XP), hue: 55 };
  if (xp < ORB_BLUE_XP) {
    // červená roste po třetí odmocnině postupu k modré - ať je růst vidět i u malých červených
    const fr = Math.cbrt(Math.min(1, (xp - ORB_RED_XP) / (ORB_BLUE_XP - ORB_RED_XP)));
    return { r: 6 + 12 * fr, hue: 0 };
  }
  // modrá navazuje na maximální červenou a roste bez stropu
  return { r: 18 * Math.cbrt(xp / ORB_BLUE_XP), hue: 215 };
}

function spawnOrb(g: Game, x: number, y: number, xp: number, pk = 0): void {
  const st = pk > 0 ? { r: 9, hue: pk === 1 ? 350 : pk === 2 ? 25 : 210 } : orbStyle(xp);
  g.orbs.push({
    x,
    y,
    vx: 0,
    vy: 0,
    r: st.r,
    xp,
    hue: st.hue,
    pk,
  });
}

function spawnEnemy(g: Game, forceKind = -1, px?: number, py?: number, noPack = false): void {
  const t = g.time;
  // výběr typu podle času s váhami - odemykají se dřív, od začátku je živo
  const opts: number[] = [0];
  const w: number[] = [10];
  if (t > 12) { opts.push(1); w.push(8); }
  if (t > 25) { opts.push(2); w.push(5); }
  if (t > 40) { opts.push(3); w.push(5); }
  if (t > 60) { opts.push(4); w.push(3); }
  if (t > 45) { opts.push(5); w.push(4.5); }
  if (t > 100) { opts.push(10); w.push(3); }
  if (t > 90) { opts.push(11); w.push(3); }
  if (t > 50) { opts.push(12); w.push(2); }
  if (t > 100) { opts.push(14); w.push(2); }
  if (t > 130) { opts.push(13); w.push(3); }
  if (t > 160) { opts.push(15); w.push(2); }
  if (t > 170) { opts.push(16); w.push(2); }
  if (t > 70) { opts.push(8); w.push(2.5); }
  if (t > 100) { opts.push(6); w.push(2.5); }
  if (t > 130) { opts.push(7); w.push(2); }
  if (t > 140) { opts.push(17); w.push(2.5); }
  if (t > 110) { opts.push(18); w.push(2.5); }
  if (t > 70) { opts.push(19); w.push(3); }
  let total = 0;
  for (const x of w) total += x;
  let r = Math.random() * total;
  let kind = opts[0];
  for (let i = 0; i < opts.length; i++) {
    r -= w[i];
    if (r <= 0) {
      kind = opts[i];
      break;
    }
  }
  // sandbox: vynucený druh se rodí na dohled od hrdiny
  if (forceKind >= 0) kind = forceKind;
  const d = ENEMY_DEFS[kind];
  // endgame křivka: po 5. minutách HP roste výrazně rychleji (obtížnost ji násobí)
  // 💪 v1.21: nepřátelé mají o 25 % míň HP než v1.20 (4,5× místo 6×) a 3× dmg
  const df = DIFFS[g.diff] || DIFFS[1];
  const hpMul = (1 + t / 120 + Math.max(0, t - 300) / 60) * df.hp * 1.5 * 2.4;
  // 🌟 elitní varianta: po minutě 6 % šance na korunku s náhodnou vlastností (3× HP, víc dropů)
  // korunky nedostanou podpůrné druhý (květomil by dvojitě léčil, dravec by byl nezabitelný) a na mapě je jich max 4
  let eliteCount = 0;
  for (const en of g.enemies) {
    if (!en.dead && en.elite) eliteCount++;
  }
  const elite = !g.sandbox && t > 60 && kind !== 9 && kind !== 17 && kind !== 19 && kind !== 20 && eliteCount < 4 && Math.random() < 0.06 ? ["swift", "boom", "vamp", "shield"][Math.floor(Math.random() * 4)] : undefined;
  const eMul = elite ? 3 : 1;
  // 🏰 pochod na hrad: netvoři vyrážejí VŽDY ZE ZÁPADU (les úplně vlevo NEBO
  // hluboko ve spáleništi) - nikdy se nespawnou u hrdiny ani u hradby;
  // sandbox nucený druh se rodí na dohled od hrdiny
  const laneH = ARENA_H - 160;
  const a = Math.random() * Math.PI * 2;
  const dd = forceKind >= 0 ? 150 : (Math.hypot(VW, VH) / 2) * 1.1 + 60;
  let ex: number;
  let ey: number;
  if (px !== undefined) {
    ex = Math.max(40, Math.min(ARENA_W - 40, px));
    ey = Math.max(40, Math.min(ARENA_H - 40, py));
  } else if (forceKind >= 0) {
    ex = Math.max(40, Math.min(ARENA_W - 40, (mpAnyHero(g) || g.hero).x + Math.cos(a) * dd));
    ey = Math.max(40, Math.min(ARENA_H - 40, (mpAnyHero(g) || g.hero).y + Math.sin(a) * dd));
  } else if (g.classic) {
    // 🌾 klasika: netvoři se rodí v kruhu kolem hrdiny, těsně mimo obrazovku (jako dřív)
    ex = Math.max(40, Math.min(ARENA_W - 40, (mpAnyHero(g) || g.hero).x + Math.cos(a) * dd));
    ey = Math.max(40, Math.min(ARENA_H - 40, (mpAnyHero(g) || g.hero).y + Math.sin(a) * dd));
  } else if (Math.random() < 0.5) {
    // 🌲 z lesa úplně vlevo - vynoří se z podrostu na západním okraji mapy
    ex = 30 + Math.random() * 90;
    ey = 80 + Math.random() * laneH;
  } else {
    // 🔥 hluboko ve spáleništi na západě - daleko od hrdiny i od hradby
    ex = 240 + Math.random() * 1400;
    ey = 80 + Math.random() * laneH;
  }
  g.enemies.push({
    id: g.nextId++,
    x: ex,
    y: ey,
    r: d.r,
    hp: d.hp * (kind === 20 ? 1 : hpMul) * eMul,
    maxHp: d.hp * (kind === 20 ? 1 : hpMul) * eMul,
    speed: d.speed,
    dmg: Math.round(d.dmg * (1 + t / 700) * (elite ? 1.3 : 1) * df.dmg * 1.4 * 3),
    hue: d.hue,
    big: d.big,
    flash: 0,
    kbx: 0,
    kby: 0,
    dead: false,
    kind,
    slow: 0,
    lungeCd: 2 + Math.random() * 2,
    lungeT: 0,
    shootCd: 1 + Math.random() * 2,
    boss: false,
    minib: false,
    final: false,
    elite,
    phase: 1,
  });
  if (elite) playSfx(g, "elite");
  // 🌀 v1.27 GFX: jemný vír nabité trávy při vynoření z podrostu
  burst(g, ex, ey, 4, d.hue, 55);
  // 🎯 střílející druhy chodí ve skupinkách - k vládci houfu se zblízka připojí 2 kolegové
  // (elitní vlna má svůj spawner, sandbox a vynucený spawn zůstávají jednotlivé)
  if (!noPack && forceKind < 0 && !g.sandbox && d.ranged && kind !== 9) {
    for (let i = 0; i < 2; i++) {
      spawnEnemy(g, kind, ex + (Math.random() - 0.5) * 80, ey + (Math.random() - 0.5) * 80, true);
    }
    addText(g, ex, ey - 34, "🎯", 0, 13);
  }
}

// 🌟 elitní vlna - skupina extra silných střílejících nepřátel (kind 9)
function spawnEliteWave(g: Game): void {
  const t = g.time;
  const df = DIFFS[g.diff] || DIFFS[1];
  // 💪 v1.21: elitní vlna drží 4,5× HP
  const hpMul = (1 + t / 120 + Math.max(0, t - 300) / 60) * df.hp * 1.5 * 2.4;
  // 🏰 elitní vlna vytáhne z hlubiny lesa úplně vlevo a vydá se na dlouhý pochod na východ
  // 🌾 klasika: zrodí se v kruhu kolem hrdiny, těsně mimo obrazovku
  const ea = Math.random() * Math.PI * 2;
  const edd = (Math.hypot(VW, VH) / 2) * 1.1 + 60;
  const cx = g.classic
    ? Math.max(60, Math.min(ARENA_W - 60, (mpAnyHero(g) || g.hero).x + Math.cos(ea) * edd))
    : 40 + Math.random() * 110;
  const cy = g.classic
    ? Math.max(60, Math.min(ARENA_H - 60, (mpAnyHero(g) || g.hero).y + Math.sin(ea) * edd))
    : Math.max(40, Math.min(ARENA_H - 40, 90 + Math.random() * (ARENA_H - 180)));
  addText(g, cx, cy - 34, "⚠️ ELITNÍ VLNA!", 280, 20);
  const n = Math.min(5, 2 + Math.floor(t / 300));
  for (let i = 0; i < n; i++) {
    g.enemies.push({
      id: g.nextId++,
      x: Math.max(30, Math.min(ARENA_W - 30, cx + (Math.random() - 0.5) * 130)),
      y: Math.max(30, Math.min(ARENA_H - 30, cy + (Math.random() - 0.5) * 130)),
      r: 30,
      hp: 190 * hpMul,
      maxHp: 190 * hpMul,
      speed: 85,
      dmg: Math.round(28 * (1 + t / 700) * df.dmg * 1.4 * 3),
      hue: 265,
      big: true,
      flash: 0,
      kbx: 0,
      kby: 0,
      dead: false,
      kind: 9,
      elite: "wave",
      slow: 0,
      lungeCd: 1 + Math.random() * 2,
      lungeT: 0,
      shootCd: 1.2 + Math.random() * 1.2,
      boss: false,
      minib: false,
      final: false,
      phase: 1,
    });
  }
}

// 💀 finální boss - každý třetí boss je posílená finální podoba (nebo na přání v sandboxu)
function spawnBoss(g: Game, forceType = -1, forceFinal = false): void {
  const t = g.time;
  // druh bosse se střídá podle počtu zabiték (v sandboxu lze vynutit konkrétní druh)
  const isFinal = forceFinal || g.bossKills % 3 === 2;
  // 🎲 druh bosse je čistě náhodný (dřív šel pevně v pořadí - první finální boss byla vždy mumie)
  const bt = forceType >= 0 ? BOSS_TYPES[forceType] : BOSS_TYPES[Math.floor(Math.random() * BOSS_TYPES.length)];
  // 🗼 v1.16: žádná boss aréna a žádné vybíjení louky - boss se zrodí na západě a sám táhne na hrad
  g.arena.active = false;
  g.telegraphs.length = 0;
  g.eBolts.length = 0;
  // 📣 intro banner - první vteřiny po spawnu se rozezní jméno bosse
  g.bossIntroT = 2.6;
  g.bossIntroName = bt.name;
  // 👹 děsivý náraz při zrodu bosse: otřes, rudý záblesk přes obrazovku a táhlý sting
  g.shake = Math.max(g.shake, 10);
  g.goldFlash = 0;
  g.dreadFlash = 1;
  playSfx(g, "boss");
  playSfx(g, "riser");
  // 🌄 boss se zrodí západně od tebe, mimo obraz - a vydá se pochodem na hrad
  // 🌾 klasika: zrodí se v kruhu kolem tebe, mimo obraz
  const dd = (Math.hypot(VW, VH) / 2) * 1.05 + 60;
  const ba = Math.random() * Math.PI * 2;
  const x = g.classic
    ? Math.max(80, Math.min(ARENA_W - 80, (mpAnyHero(g) || g.hero).x + Math.cos(ba) * dd))
    : Math.max(80, Math.min(ARENA_W - 80, (mpAnyHero(g) || g.hero).x - dd));
  const y = g.classic
    ? Math.max(80, Math.min(ARENA_H - 80, (mpAnyHero(g) || g.hero).y + Math.sin(ba) * dd))
    : Math.max(80, Math.min(ARENA_H - 80, (mpAnyHero(g) || g.hero).y + (Math.random() - 0.5) * Math.min(ARENA_H - 160, 900)));
  // ☠️ finální (ultimátní) podoba = 2.3× HP a roste s časem jako u všech bossů
  // 💪 v1.16: bossové o čtvrtinu slabší - 6× HP a 2.25× dmg, bez arény táhnou na hrad
  const hp = (260 + t * 3 + g.bossKills * 90) * 18 * bt.hpMul * (isFinal ? 2.3 : 1) * (DIFFS[g.diff] || DIFFS[1]).hp * g.bossHpMul;
  g.enemies.push({
    id: g.nextId++,
    x,
    y,
    r: bt.r * (isFinal ? 1.3 : 1),
    hp,
    maxHp: hp,
    speed: bt.speed * (isFinal ? 1.12 : 1),
    dmg: Math.round(bt.dmg * (isFinal ? 1.3 : 1) * (DIFFS[g.diff] || DIFFS[1]).dmg * 2.25),
    hue: bt.hue,
    big: true,
    flash: 0,
    kbx: 0,
    kby: 0,
    dead: false,
    kind: bt.kind,
    slow: 0,
    lungeCd: 0,
    lungeT: 0,
    shootCd: 0.29,
    boss: true,
    minib: false,
    final: isFinal,
    phase: 1,
  });
  g.shake = isFinal ? 12 : 8;
  playSfx(g, "boss");
  addText(g, g.hero.x, g.hero.y - 44, isFinal ? `☠️ FINÁLNÍ BOSS: ${bt.name}!` : g.classic ? `⚠️ BOSS: ${bt.name}!` : `⚠️ BOSS: ${bt.name}! TÁHNE NA HRAD!`, 0, isFinal ? 26 : 24);
  burst(g, x, y, isFinal ? 30 : 20, bt.hue, 220);
}

// 🌟 mini-boss: bez arény, 5 variant se specializacemi - spawnuje se během hry
function spawnMini(g: Game, typeIdx = -1): void {
  const t = g.time;
  const mt = MINI_TYPES[typeIdx >= 0 ? typeIdx : Math.floor(Math.random() * MINI_TYPES.length)];
  // 💪 i mini-boss: 4× HP a 3× dmg
  const hp = (95 + t * 1.8 + g.bossKills * 40) * 3.2;
  const a = Math.random() * Math.PI * 2;
  const dd = (Math.hypot(VW, VH) / 2) * 1.05 + 40;
  const x = Math.max(40, Math.min(ARENA_W - 40, (mpAnyHero(g) || g.hero).x + Math.cos(a) * dd));
  const y = Math.max(40, Math.min(ARENA_H - 40, (mpAnyHero(g) || g.hero).y + Math.sin(a) * dd));
  g.enemies.push({
    id: g.nextId++,
    x,
    y,
    r: mt.r,
    hp,
    maxHp: hp,
    speed: mt.speed,
    dmg: Math.round((15 + t * 0.04) * 3),
    hue: mt.hue,
    big: true,
    flash: 0,
    kbx: 0,
    kby: 0,
    dead: false,
    kind: mt.kind,
    slow: 0,
    lungeCd: 1.4 + Math.random(),
    lungeT: 0,
    shootCd: 1.2 + Math.random(),
    boss: false,
    minib: true,
    final: false,
    phase: 1,
  });
  g.shake = 4;
  addText(g, g.hero.x, g.hero.y - 44, `🌟 MINI-BOSS: ${mt.name}!`, mt.hue, 19);
  burst(g, x, y, 14, mt.hue, 160);
}

// 🌱 META PROGRES - semínka za runy → nekonečné trvalé upgrady (localStorage)
const META_KEY = "louka_meta_v1";
// 🏆 jeden zápis v žebříčku nejlepších runů
type ScoreEntry = { name: string; score: number; level: number; kills: number; time: number; cls: string; diff: number; date: string; combo: number };
type Meta = {
  pts: number;
  lvl: Record<string, number>;
  ach?: Record<string, boolean>;
  best?: Record<string, number>;
  unlock?: Record<string, boolean>;
  opts?: { snd: boolean; shk: boolean; nums: boolean };
  vol?: number;
  lang?: string;
  daily?: { key: string; best: number };
  // 🥇 žebříček top 10 + naposledy použité jméno hráče
  board?: ScoreEntry[];
  lastName?: string;
  // 🌳 strom dovedností: { id uzlu: úroveň } + 👑 koruny za finální bosse
  tree?: Record<string, number>;
  crowns?: number;
  // 🔄 v1.24: režim mapy - true = 🌾 klasika (bez hradu), výchozí 🏰 hradový režim
  classic?: boolean;
  // 💾 v1.27: tutoriál (false = už ho viděl, ukládá se po prvním runu)
  tut?: boolean;
};

function loadMeta(): Meta {
  try {
    const s = localStorage.getItem(META_KEY);
    if (s) {
      const p = JSON.parse(s) as Meta;
      if (p && typeof p.pts === "number" && p.lvl) {
        if (p.vol !== undefined) setMasterVol(p.vol / 100);
        if (p.lang) CUR_LANG = p.lang;
        return {
          pts: p.pts,
          lvl: p.lvl,
          ach: p.ach || {},
          best: p.best || {},
          unlock: p.unlock || {},
          opts: p.opts ? { snd: true, shk: true, nums: true, ...p.opts } : { snd: true, shk: true, nums: true },
          vol: p.vol,
          lang: p.lang,
          daily: p.daily || { key: "", best: 0 },
          board: p.board || [],
          lastName: p.lastName || "",
          tree: p.tree || {},
          crowns: p.crowns || 0,
          classic: p.classic === true,
        };
      }
    }
  } catch {
    // localStorage nedostupný - hrajeme bez uložení
  }
  return { pts: 0, lvl: {}, ach: {}, best: {}, unlock: {}, opts: { snd: true, shk: true, nums: true }, daily: { key: "", best: 0 }, board: [], lastName: "", tree: {}, crowns: 0, classic: false };
}

function saveMeta(m: Meta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    // bez uložení
  }
}

// 🎨 v1.19 EDITOR HUD - pozice a velikosti prvků rozhraní (minimapa, životy, abilitky…).
// Žije mimo metu, aby restart hry nerozbil tvoje rozložení obrazovky.
type HudPos = { x?: number; y?: number; s?: number };
const HUD_KEY = "louka_hud_v1";
// HUD_LIVE čte kreslicí smyčka (minimapa + boss bar na canvasu), React do ní přihrává stav
let HUD_LIVE: Record<string, HudPos> = {};
function loadHud(): Record<string, HudPos> {
  try {
    const s = localStorage.getItem(HUD_KEY);
    if (s) {
      const p = JSON.parse(s);
      if (p && typeof p === "object") {
        HUD_LIVE = p;
        return p;
      }
    }
  } catch {
    // localStorage nedostupný - hrajeme s výchozím rozložením
  }
  return {};
}
function saveHud(cfg: Record<string, HudPos>): void {
  HUD_LIVE = cfg;
  try {
    localStorage.setItem(HUD_KEY, JSON.stringify(cfg));
  } catch {
    // bez uložení
  }
}

// 🌍 ONLINE ŽEBŘÍČEK - rekordy se ukládají přes ntfy.sh (veřejné kanálové téma bez registrace),
// takže je vidíš mezi zařízeními a i ostatní hráči. Téma je vlastně heslo k žebříčku:
// kdokoli, kdo ho zná, může záznamy číst i psát (hodí se pro přátelské skóre).
const LB_SERVER = "https://ntfy.sh"; // bezplatný veřejný backend - nic se nikde neregistruje
const LB_TOPIC = "louka-priser-lb-x7k9m2q4"; // kanál s tajným sufixem, ať ho nikdo neuhodne
const LB_SHOW = 20; // kolik globálních rekordů ukázat v tabulce
const LB_SYNC_KEY = "louka_lb_sync_v1"; // poznámka "staré lokální rekordy už jsou na serveru"

// 🥇 ŽEBŘÍČEK - arcade styl: top 10 runů uložených v prohlížeči
const BOARD_MAX = 10;
// dostane se skóre mezi top 10? (sandbox se nezapočítává)
function boardQualifies(m: Meta, score: number): boolean {
  const b = m.board || [];
  return score > 0 && (b.length < BOARD_MAX || score > b[b.length - 1].score);
}
// zápis do žebříčku - setřídí sestupně a uřízne na top 10; jméno si zapamatuje
function pushBoard(m: Meta, e: ScoreEntry): Meta {
  const b = [...(m.board || []), e].sort((x, y) => y.score - x.score).slice(0, BOARD_MAX);
  return { ...m, board: b, lastName: e.name };
}

// 📡 text ze serveru s bezpečným timeoutem - při výpadku prostě použijeme lokální data
async function lbTxt(url: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) return null;
      return await r.text();
    } finally {
      clearTimeout(to);
    }
  } catch {
    // server nedostupný / zablokovaný - nevadí, máme lokální zálohu
    return null;
  }
}
// 📤 zapsat zprávu do kanálu - GET = simple request, žádný CORS preflight ani POST
async function lbPublish(payload: string): Promise<boolean> {
  const t = await lbTxt(LB_SERVER + "/" + LB_TOPIC + "/publish?message=" + encodeURIComponent(payload));
  return !!(t && t.indexOf("message") >= 0); // odpověď serveru potvrdí přijetí
}
// 🦟 normalizace řádku ze serveru - nikdy nevěř vstupu, čísla musí být čísla
function lbRow(r: Record<string, unknown>): ScoreEntry {
  const nn = (v: unknown): number => {
    const x = Number(v);
    return isFinite(x) && x >= 0 ? x : 0;
  };
  return {
    name: String(r && r.name ? r.name : "?").slice(0, 12),
    score: nn(r.score),
    level: nn(r.level),
    kills: nn(r.kills),
    time: nn(r.time),
    cls: typeof r.cls === "string" ? r.cls : "?",
    diff: nn(r.diff),
    date: typeof r.date === "string" ? r.date : "",
    combo: nn(r.combo),
  };
}
// 🌍 stažení globálního top listu z kanálu - přečteme celou cache (posledních 12 h),
// sloučíme běžné záznamy se SNAPSHOTem, každému necháme jen jeho nejlepší skóre
async function lbTop(): Promise<ScoreEntry[] | null> {
  const txt = await lbTxt(LB_SERVER + "/" + LB_TOPIC + "/json?poll=1&since=all");
  if (txt === null) return null;
  const best = new Map<string, ScoreEntry>();
  for (const line of txt.split("\n")) {
    let m: string | null = null;
    try {
      const j = JSON.parse(line);
      if (j && j.event === "message" && typeof j.message === "string") m = j.message;
    } catch {
      // prázdný řádek na konci streamu
    }
    if (!m) continue;
    for (const e of lbParse(m)) {
      const old = best.get(e.name);
      if (!old || e.score > old.score || (e.score === old.score && e.time > old.time)) best.set(e.name, e);
    }
  }
  const rows = [...best.values()].sort((x, y) => y.score - x.score || x.time - y.time).slice(0, LB_SHOW);
  // ⏰ cache na serveru vyprší po 12 h - proto každým otevřením tabu přepíšeme SNAPSHOT
  // s celým top listem: žebříček tak přežije, dokud se na něj aspoň jednou za 12 h někdo podívá
  if (rows.length > 0) lbPublish("SNAP:" + JSON.stringify(rows.map(lbPack)));
  return rows;
}
// 📦 záznam na drátu = krátké pole [jméno, skóre, level, zabité, čas, postava, obtížnost, datum, combo]
type LbPack = [string, number, number, number, number, string, number, string, number];
function lbPack(e: ScoreEntry): LbPack {
  return [e.name, e.score, e.level, e.kills, e.time, e.cls, e.diff, e.date, e.combo];
}
// 🦟 zpráva z kanálu rozbalená do řádků - nikdy nevěř vstupu, vše zkontrolujeme
function lbParse(m: string): ScoreEntry[] {
  try {
    const isSnap = m.indexOf("SNAP:") === 0;
    if (!isSnap && m.indexOf("ROW:") !== 0) return []; // cizí zpráva v kanálu - ignorujeme
    const arr = JSON.parse(isSnap ? m.slice(5) : m.slice(4));
    const rowsIn = isSnap && Array.isArray(arr) ? arr : [arr];
    return (rowsIn as unknown[][])
      .map((a) => lbRow({ name: a[0], score: a[1], level: a[2], kills: a[3], time: a[4], cls: a[5], diff: a[6], date: a[7], combo: a[8] }))
      .filter((e) => e.score > 0);
  } catch {
    return [];
  }
}
// 📤 upload skóre do kanálu - GET = simple request, žádný CORS preflight ani POST
async function lbSubmit(e: ScoreEntry): Promise<boolean> {
  if (e.score <= 0) return false;
  return await lbPublish("ROW:" + JSON.stringify(lbPack(e)));
}

// 🌳 STROM DOVEDNOSTÍ - začíná u Síly, každý normální uzel se dá koupit 5×,
// speciální uzly (až po dokoupení předchůdce) stojí 👑 korunu a jen 1×.
// 👑 korunu dostaneš za každého zabitého FINÁLNÍHO bosse (každý třetí boss).
type TreeNode = {
  id: string;
  emoji: string;
  name: string;
  per: string;
  max: number;
  parent?: string;   // odkud vede čára - musí být aspoň Lv 1
  special?: boolean; // true = stojí 👑 korunu místo semínek, jen 1×
  crownCost?: number; // kolik 👑 korun speciál stojí (výchozí 1)
  base: number;      // cena v semíncích (první level), každý další + growth
  growth: number;
  pos: [number, number]; // pozice ve stromu v % (x, y), střed boxu
  apply: (g: Game, lvl: number) => void;
};

// 🌳 v1.14: strom roste zdola nahoru - ze Síly 💪 vyrůstá kmen a větve,
// nové uzly: Kalich krve 🩸, Průraznost 🏹, Dvojúder 🔱 (poloha v % = střed orbu)
const TREE_NODES: TreeNode[] = [
  // kmen a kořenové ratolesti
  { id: "t_str", emoji: "💪", name: "Síla", per: "+20 % dmg", max: 5, base: 400, growth: 400, pos: [50, 80], apply: (g, l) => { g.stats.dmgMul += 0.2 * l; } },
  { id: "t_arm", emoji: "🛡️", name: "Tvrdá kůže", per: "+20 % zbroje", max: 5, parent: "t_str", base: 400, growth: 350, pos: [26, 80], apply: (g, l) => { g.stats.armor += 0.2 * l; } },
  { id: "t_xp", emoji: "✨", name: "Moudrost", per: "+20 % XP", max: 5, parent: "t_str", base: 300, growth: 300, pos: [74, 80], apply: (g, l) => { g.xpMul += 0.2 * l; } },
  { id: "t_dash", emoji: "💨", name: "Rychlý úskok", per: "-20 % cd úskoku", max: 5, parent: "t_str", base: 300, growth: 300, pos: [50, 62], apply: (g, l) => { g.stats.dashMul = Math.pow(0.8, l); } },
  { id: "t_wpn1", emoji: "🎒", name: "Druhá zbraň", per: "+1 slot zbraně", max: 1, parent: "t_dash", base: 2000, growth: 0, pos: [28, 62], apply: (g) => { g.weaponBonus = (g.weaponBonus || 0) + 1; } },
  { id: "t_wpn2", emoji: "🎯", name: "Třetí zbraň", per: "+1 slot zbraně", max: 1, parent: "t_wpn1", base: 5000, growth: 0, pos: [28, 44], apply: (g) => { g.weaponBonus = (g.weaponBonus || 0) + 1; } },
  // větev života (kmen nahoru, pak vlevo k Kalichu krve)
  { id: "t_hp", emoji: "❤️", name: "Houževnatost", per: "+20 % HP", max: 5, parent: "t_dash", base: 300, growth: 300, pos: [50, 44], apply: (g, l) => { g.hero.maxHp = Math.round(g.hero.maxHp * (1 + 0.2 * l)); g.hero.hp = g.hero.maxHp; } },
  { id: "t_regen", emoji: "🌿", name: "Regenerace", per: "+0.5 HP/s", max: 5, parent: "t_hp", base: 350, growth: 350, pos: [30, 26], apply: (g, l) => { g.stats.regen += 0.5 * l; } },
  { id: "t_blood", emoji: "🩸", name: "Kalich krve", per: "+1 HP/kill", max: 3, parent: "t_regen", base: 600, growth: 600, pos: [10, 8], apply: (g, l) => { g.stats.lifesteal += 1 * l; } },
  // obranná větev (vlevo)
  { id: "t_mag", emoji: "🧲", name: "Sběrná síla", per: "+20 % dosah sběru", max: 5, parent: "t_arm", base: 250, growth: 250, pos: [10, 62], apply: (g, l) => { g.stats.magnetMul += 0.2 * l; } },
  { id: "t_foot", emoji: "👟", name: "Rychlost nohou", per: "+20 % rychlosti", max: 5, parent: "t_mag", base: 300, growth: 300, pos: [10, 44], apply: (g, l) => { g.stats.speedMul += 0.2 * l; } },
  { id: "t_seed", emoji: "🌱", name: "Bohatá úroda", per: "+10 % semínek", max: 5, parent: "t_foot", base: 400, growth: 400, pos: [10, 26], apply: (g, l) => { g.seedBonus = (g.seedBonus || 1) * (1 + 0.1 * l); } },
  // útočná větev (vpravo)
  { id: "t_crit", emoji: "🎯", name: "Střelecké oko", per: "+20 % crit", max: 5, parent: "t_xp", base: 350, growth: 350, pos: [90, 62], apply: (g, l) => { g.stats.crit += 0.2 * l; } },
  { id: "t_cad", emoji: "🌀", name: "Rychlé ruce", per: "+20 % kadence", max: 5, parent: "t_crit", base: 300, growth: 300, pos: [90, 44], apply: (g, l) => { g.stats.fireMul += 0.2 * l; } },
  { id: "t_ult", emoji: "⚡", name: "Ultimátní fokus", per: "-20 % cd ulta", max: 5, parent: "t_cad", base: 500, growth: 500, pos: [90, 26], apply: (g, l) => { g.stats.ultCdMul = Math.pow(0.8, l); } },
  { id: "t_crd", emoji: "💥", name: "Krvavá rána", per: "+40 % crit dmg", max: 5, parent: "t_crit", base: 450, growth: 450, pos: [72, 44], apply: (g, l) => { g.stats.critMul += 0.4 * l; } },
  { id: "t_pierce", emoji: "🏹", name: "Průraznost", per: "+1 průraz", max: 3, parent: "t_crd", base: 600, growth: 600, pos: [72, 26], apply: (g, l) => { g.stats.pierce += 1 * l; } },
  { id: "t_multi", emoji: "🔱", name: "Dvojúder", per: "+1 projektil", max: 2, parent: "t_crd", base: 2500, growth: 2500, pos: [50, 8], apply: (g, l) => { g.stats.multishot += 1 * l; } },
  // 🏰 v1.24: hradní větev stromu (🧱 Hradby, 🏹 Střílny, 🏰 Královský donjon) odebrána -
  // hrad si už nekupuješ ve stromu dovedností
];

// ✨ speciální upgrady (jen 1×) - stojí 👑 korunu z finálních bossů, koupíš je ve stromu
const TREE_SPECIALS: TreeNode[] = [
  { id: "t_home", emoji: "🧿", name: "Vládce střel", per: "+30 % navádění", max: 1, special: true, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.stats.home = Math.min(1, g.stats.home + 0.3); } },
  { id: "t_phoenix", emoji: "🕊️", name: "Fénixovo srdce", per: "1× oživení za run", max: 1, special: true, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.revive = true; } },
  { id: "t_crown", emoji: "👑", name: "Koruna louky", per: "+15 % semínek za run", max: 1, special: true, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.seedBonus = (g.seedBonus || 1) * 1.15; } },
  { id: "t_allwpn", emoji: "🔓", name: "Všechny zbraně", per: "zruší třídní omezení zbraní (ne pro inženýra)", max: 1, special: true, crownCost: 3, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.allWeapons = true; } },
  { id: "t_titan", emoji: "❤️‍🔥", name: "Titánské srdce", per: "+30 max HP", max: 1, special: true, crownCost: 2, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.hero.maxHp += 30; g.hero.hp = Math.min(g.hero.maxHp, g.hero.hp + 30); } },
  { id: "t_castle", emoji: "🏰", name: "Hradní nadace", per: "+250 HP hradu", max: 1, special: true, crownCost: 1, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.castle.maxHp += 250; g.castle.hp += 250; } },
  { id: "t_towmas", emoji: "🗼", name: "Věžmistr", per: "věže střílí o 25 % rychleji", max: 1, special: true, crownCost: 2, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.towerCdMul = Math.min(g.towerCdMul, 0.75); } },
  { id: "t_gold", emoji: "🪙", name: "Zlatý důl", per: "+50 % šance na peníz za kill", max: 1, special: true, crownCost: 1, base: 0, growth: 0, pos: [0, 0], apply: (g) => { g.coinLuck = 1.5; } },
];

const TREE_ALL: TreeNode[] = [...TREE_NODES, ...TREE_SPECIALS];

// 🌳 v1.18: dřevěný strom - geometrie větví, kmene a koruny se počítá jednou při načtení (svg 480×640)
const TREE_GW = 480;
const TREE_GH = 640;
const TREE_KIDS: Record<string, string[]> = {};
for (const tn of TREE_NODES) {
  const key = tn.parent ?? "";
  if (!TREE_KIDS[key]) TREE_KIDS[key] = [];
  TREE_KIDS[key].push(tn.id);
}
const TREE_DEP: Record<string, number> = {};
const treeDepWalk = (id: string, d: number) => {
  TREE_DEP[id] = d;
  for (const c of TREE_KIDS[id] ?? []) treeDepWalk(c, d + 1);
};
treeDepWalk("t_str", 0);
// tloušťka dřeva podle hloubky větve: kmen je nejmohutnější, výhonky tenoulinké
const treeWoodW = (id: string) => Math.max(2.6, 10 * Math.pow(0.74, TREE_DEP[id] ?? 2));
// kuželová dřevěná větev: kvadratická bezier s prohnutím + kolmové ofsety = vyplněný polygon (širší u rodiče)
const treeWood = (ax: number, ay: number, bx: number, by: number, w0: number, w1: number, bow: number) => {
  const cx = (ax + bx) / 2 + (by - ay) * bow;
  const cy = (ay + by) / 2 - (bx - ax) * bow;
  const lft: string[] = [];
  const rgt: string[] = [];
  for (let i = 0; i <= 14; i++) {
    const s = i / 14;
    const u = 1 - s;
    const x = u * u * ax + 2 * u * s * cx + s * s * bx;
    const y = u * u * ay + 2 * u * s * cy + s * s * by;
    let tx = 2 * u * (cx - ax) + 2 * s * (bx - cx);
    let ty = 2 * u * (cy - ay) + 2 * s * (by - cy);
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const hw = (w0 + (w1 - w0) * Math.pow(s, 0.85)) / 2;
    lft.push((i === 0 ? "M" : "L") + (x - ty * hw).toFixed(1) + " " + (y + tx * hw).toFixed(1));
    rgt.push("L" + (x + ty * hw).toFixed(1) + " " + (y - tx * hw).toFixed(1));
  }
  rgt.reverse();
  return lft.join("") + rgt.join("") + "Z";
};
type TreeEdge = { id: string; pid: string; wood: string; sap: string };
const TREE_EDGES: TreeEdge[] = TREE_NODES.filter((tn) => tn.parent).map((tn) => {
  const p = TREE_NODES.find((x) => x.id === tn.parent) as TreeNode;
  const ax = (p.pos[0] / 100) * TREE_GW;
  const ay = (p.pos[1] / 100) * TREE_GH;
  const bx = (tn.pos[0] / 100) * TREE_GW;
  const by = (tn.pos[1] / 100) * TREE_GH;
  const hx = ((ax + bx) / 2 + (by - ay) * 0.12).toFixed(1);
  const hy = ((ay + by) / 2 - (bx - ax) * 0.12).toFixed(1);
  return {
    id: tn.id,
    pid: p.id,
    wood: treeWood(ax, ay, bx, by, treeWoodW(p.id), treeWoodW(tn.id) * 0.8, 0.12),
    sap: "M" + ax.toFixed(1) + " " + ay.toFixed(1) + " Q" + hx + " " + hy + " " + bx.toFixed(1) + " " + by.toFixed(1),
  };
});
// kmen od země ke kořenovému uzlu (Síla 💪 trčí z jeho korunky u paty stromu)
const TREE_TRUNK = treeWood(240, 642, 240, (TREE_NODES[0].pos[1] / 100) * TREE_GH + 14, 20, 12, 0);
// koruna: měkké listnaté polštáře u špiček výhonků
const TREE_TOPS = TREE_NODES.filter((tn) => !(TREE_KIDS[tn.id] ?? []).length).map((tn) => {
  const px = (tn.pos[0] / 100) * TREE_GW;
  const py = (tn.pos[1] / 100) * TREE_GH;
  return { x: px + (tn.pos[0] < 50 ? -16 : tn.pos[0] > 50 ? 16 : 0), y: py - 24, rx: 40 + (TREE_DEP[tn.id] ?? 3) * 3, g: tn.id.length % 2 === 0 };
});
// rozptýlené listí a světlušky - deterministický generátor (stejný obraz na každém zařízení)
const TREE_FLECKS: Array<[number, number, number]> = (() => {
  let sd = 20261122;
  const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < 26; i++) out.push([34 + rnd() * 412, 54 + rnd() * 430, 1.5 + rnd() * 2.4]);
  return out;
})();
const TREE_FLIES: Array<[number, number]> = [[86, 148], [151, 236], [309, 168], [402, 262], [235, 336], [322, 420], [132, 396]];

// 🌱 cena normálního uzlu stromu (semínka); speciály stojí 1 👑 korunu
const treeCost = (tn: TreeNode, lvl: number) => Math.round(tn.base + tn.growth * lvl);

// 🏰 HP hradu: základ 900, každá hradba +100 HP, Královský donjon +200 HP (v1.16 ploché přírůstky)
function castleMaxHp(g: Game): void {
  g.castle.maxHp = 900 + g.castle.walls * 100 + (g.castle.keep ? 200 : 0); // v1.16: nizsi zaklad + plocho +100 HP za hradbu, +200 za donjon
  g.castle.hp = g.castle.maxHp;
}

// ⚡ ULTIMÁTNÍ SCHOPNOSTI - každá classa má jednu (klávesa E), cooldown 26-38 s
const ULTS: Record<string, { emoji: string; name: string; desc: string; cd: number }> = {
  archer: { emoji: "🏹", name: "Déšť šípů", desc: "~20 šípů padá z nebe na netvory kolem tebe", cd: 30 },
  soldier: { emoji: "🎖️", name: "Náletek", desc: "bombardér přeletí louku a shodí 6 bomb kolem tebe", cd: 30 },
  ninja: { emoji: "🥷", name: "Stínová záměna", desc: "3 s neviditelnosti - nepřátelé tě nenajdou, ale ty útočíš 3× silněji", cd: 26 },
  knight: { emoji: "🛡️", name: "Štítová zeď", desc: "5 s nesmrtelnosti se štítem, ale pohyb máš poloviční", cd: 32 },
  mage: { emoji: "☄️", name: "Meteor", desc: "dopadne na netvora: 160 dmg do okolí", cd: 30 },
  engineer: { emoji: "⚙️", name: "Posila", desc: "položí 3 nové turetky kolem sebe - na mapě jich smí být neomezeně", cd: 38 },
};

// 🌍 JAZYKY HRY - čeština, angličtina, polština; výběr perzistuje se do mety
const LANGS = [
  { id: "cs", flag: "🇨🇿", label: "Čeština" },
  { id: "en", flag: "🇬🇧", label: "English" },
  { id: "pl", flag: "🇵🇱", label: "Polski" },
];
// aktuální jazyk (modulová proměnná - čte ji trk() i v komponentách)
let CUR_LANG = "cs";
// překlad klíče; chybějící překlad spadne do češtiny, chybějící klíč zůstane textem klíče
function trk(k: string): string {
  return (LANG[CUR_LANG] && LANG[CUR_LANG][k]) || LANG.cs[k] || k;
}
const LANG: Record<string, Record<string, string>> = {
  cs: {
    title: "Louka příšer",
    tab_mp: "Ko-op",
    mp_create: "Vytvořit místnost",
    mp_join: "Připojit se",
    mp_code_lbl: "Kód místnosti",
    mp_code_ph: "KÓD…",
    mp_copy: "Zkopírovat kód",
    mp_copied: "Zkopírováno!",
    mp_players: "Hráči v místnosti",
    mp_you: "ty",
    mp_host_hint: "Pošli kód spoluhráčům (max 3 hráči, každý jiná classa) a spusť run. Peníze i hrad sdílíte, upgrady má každý svoje. Spoluhráč se připojí kódem na své obrazovce.",
    mp_guest_hint: "Vyber si classu v záložce Classa (každý jinou!) a čekej, až hostitel spustí hru.",
    mp_joining: "Připojuji se",
    mp_waiting: "Připojeno! Čekám, až hostitel spustí hru",
    mp_cls_taken: "Tuhle classu už někdo hraje — vyber si jinou",
    mp_full: "Místnost je plná (max 3 hráči)",
    mp_disc: "Spojení se nepovedlo nebo spadlo",
    mp_note: "Online ko-op pro až 3 hráče přes P2P spojení (experimentální, bez serveru). Každý hraje jinou classu, peníze i hrad sdílíte, upgrady má každý vlastní.",
    mp_respawn: "Oživení za {n} s…",
    mp_leave: "🚪 Opustit místnost",
    mp_host_desc: "Vytvoříš místnost a kód pošleš kamarádům. Jsi hostitel — ty spouštíš run.",
    mp_guest_desc: "Zadej kód od hostitele a připoj se k jeho hře.",
    mp_slot_empty: "Čeká na hráče…",
    more_lang: "🌍 Jazyk",
    tab_cls: "Hráč", tab_sbx: "Sandbox", tab_meta: "Semínka", tab_board: "Žebříček", tab_tree: "Strom", tab_more: "Více", menu_best: "Rekord",
    sbx_live: "Živé staty", sbx_sec_actions: "⚡ Akce", sbx_sec_boss: "👑 Bossové", sbx_sec_mini: "🌟 Mini-bossové", sbx_sec_enemies: "👾 Nepřátelé",
    board_title: "Žebříček nejlepších runů",
    board_empty: "Zatím tu nic není. Zahaj run, zapis se a vyhrávej 🥇",
    ask_name: "Top 10! Zapiš se do žebříčku:",
    name_ph: "Jméno hrdiny…",
    save_score: "Uložit",
    saved_board: "Zapsáno do žebříčku! 🥇",
    player_default: "Hráč",
    board_note: "Žebříček top 10 se ukládá v tomto prohlížeči.",
    board_global: "Sdílený žebříček – rekordy hráčů z celého světa",
    board_global_note: "🌍 Žebříček je sdílený online – vidí ho všichni hráči na všech zařízeních.",
    board_loading: "Načítám světové rekordy…",
    board_offline: "Server nedostupný – ukazuji jen záznamy z tohoto prohlížeče",
    board_clear: "🧹 Smazat žebříček",
    board_confirm: "Opravdu smazat? Klikni znovu!",
    start: "Spustit run",
    sbx_badge: "🧪 Sandbox je zapnutý",
    lv: "Lv", level: "Level", night: "🌙 NOC ×1.5", day: "☀️ DEN",
    lvlup: "⬆️ Level up! Vyber vylepšení",
    keys_pick: "klávesy 1–5 vybírají",
    crate: "📦 Bedna z bosse! Vyber 1 z 5",
    crate_keys: "⌨️ Klávesy 1–5 vybírají z bedny",
    sbx_title: "🧪 Sandbox — navol si, co chceš (bez XP)",
    sbx_clear: "🧹 Smazat nepřátelé", sbx_cleared: "🧹 Nepřátelé smazáni", sbx_final: "☠️ Finální boss", sbx_close: "✖ Zavřít a hrát",
    sbx_hold: " TAP = 1× · PODRŽ = dokola 🔄",
    sbx_hint: "Klikni na kartu = okamžitě se aplikuje · PODRŽ kartu = aplikuje se dokola 🔄 · panel lze otevřít znovu · B = náhodný boss · zbraně: ∞ slotů",
    applied: "✅ Aplikováno:",
    dmg: "dmg", kadence: "kadence", rychlost: "rychlost", crit: "crit", zbroj: "zbroje", projektil: "projektilů", navad: "navádění",
    pause: "⏸ Pauza",
    kills: "killů", bosses: "bossů", hp_kill: "HP/kill", kombo: "kombo",
    hud_edit: "🎨 HUD", hud_title: "🎨 Editor HUD", hud_hint: "Táhni prvek, kam chceš · klepnutím ho vybereš · ➖/➕ mění velikost", hud_done: "✅ Hotovo",
    hud_reset: "🔄 Tento prvek", hud_reset_all: "🚫 Vše výchozí",
    hud_n_chips: "🧭 Statistika nahoře", hud_n_bars: "❤️ Životy a bary", hud_n_abils: "⚡ Abilitky", hud_n_xp: "📈 XP bar", hud_n_mini: "🗺️ Minimapa", hud_n_boss: "💀 Boss bar",
    boss_in: "☠️ Boss za {n} s", night_in: "🌙 Noc za {n} s", day_in: "☀️ Den za {n} s",
    snd: "🔊 Zvuk", snd_off: "🔇 Zvuk", shk: "📳 Třesení", shk_off: "📴 Třesení", nums: "🔢 Čísla dmg", nums_off: "➖ Čísla dmg",
    src_title: "📊 Odkud teče bolest", src_turret: "⚙️ Turetka", src_ult: "⚡ Ultimátum", src_other: "❔",
    pacts: "🩸 Sedm paktů (Krvavý, Šílence, Fénixův, Titán, Skla, Sběratele, Lovce) padá mezi upgrady — každý jednou za run, každý s kletbou.",
    turret_kinds: "⚙️ Druhy turetek:",
    spec_knight: "🛡️ Železná disciplína: vestoj = −40 % přijímaného zranění",
    spec_ninja: "🌫️ Stínový úhyb: úhyb = 0,55 s nezranitelnost",
    autopause: "🏚️ Přepneš na jinou kartu? Hra se sama pozastaví (auto-pauza).",
    resume: "▶ Pokračovat", quit: "🏁 Ukončit run", quit_confirm: "😱 Opravdu? Klikni znovu!",
    pause_hint_touch: "Tlačítkem ▶ Pokračovat se vrátíš do hry", pause_hint_kbd: "Nebo stiskni P / Esc pro pokračování",
    fs_full: "🖥️ Celá obrazovka", fs_exit: "🗗 Zmenšit",
    over: "💀 Hrdina padl",
    over_level: "Level", over_kills: "Zabití", over_time: "Přežito",
    over_best: "🏆 Rekord", over_clsrec: "rekord", over_combo: "kombo max",
    over_nights: "🌙 Nocí přežito:", over_minib: "🌟 Mini-bossů:",
    seeds_got: "Získáno", seeds_total: "celkem", seeds: "semínek",
    daily_record: "📅 Nový denní rekord!",
    new_trophy: "Nová trofej:",
    shop_btn: "🌱 Trvalá vylepšení", again: "Nový run 🔄",
    shop_title: "🌳 Strom dovedností",
    shop_close: "✖ Zavřít",
    hint_touch: "👇 Táhni prstem = pohyb · 💨 = úhyb · ⚡ = ultimátum · zbraně střílí samy",
    hint_kbd: "⌨️ WASD / šipky = pohyb · Mezerník = úhyb · E = ultimátum · zbraně střílí samy · P / Esc = pauza",
    legend: "📜 Legenda praví: louka kdysi patřila slepicím. Pak přišly příšery — a pak přišel ty. 🎒 2 zbraně od startu (další sloty v 🌳 stromu) · ⭐ 5. tier = ULTIMÁTNÍ FORMA · ⚔️ fyzické classy neberou magii (a 🪄 naopak) · každé 3 minuty 💀 boss a 📦 bedna",
    records: "🏅 Rekordy za classy", daily_best: "📅 Nejlepší denní výzva:",
    daily_btn: "📅 Denní výzva", daily_on: "ZAP",
    mode_castle: "🏰 Hradový režim", mode_classic: "🌾 Klasický režim",
    mode_note: "🔄 Režim mapy: 🏰 Hrad = stezka lesem 8000 × 2000, netvoři míří na hrad, věže 🗼 za 🪙. 🌾 Klasika = původní čtvercová louka 6000 × 6000 bez hradu, věží a peněz - jen ty proti příšerám. Přepnutí platí od dalšího runu.",
    daily_note: "📅 Dnes {d} — obtížnost vylosovaná podle data, denní rekord se ukládá zvlášť. Kdo přístroj nepodvádí, ten má čistý měsíc!",
    sbx_on: "🧪 Sandbox ZAPNUTÝ", sbx_off: "🧪 Sandbox VYPNUTÝ",
    sbx_click_on: "Klikni pro vypnutí", sbx_click_off: "Klikni pro zapnutí",
    sbx_1: "🔓 Volné upgrady bez XP — 🧪 tlačítko přímo ve hře",
    sbx_2: "☠️ Spawnování všech bossů a mini-bossů kdykoliv (B / tlačítka)",
    sbx_3: "🎭 Žádná omezení classy — každý bere všechny karty",
    sbx_4: "📊 Live staty a mazání nepřátel na jedno tlačítko",
    sbx_note: "Sandbox je jen na hraní a testování — pro normální průběh ho nech vypnutý.",
    per_lvl: "/ úroveň",
    meta_note: "Semínka získáváš za každý run podle zabití, přežitého času a levelů. Upgrady jsou nekonečné, platí do všech dalších runů a ukládají se.",
    tree_note: "🌳 Strom roste zdola nahoru ze Síly 💪 - 18 upgradů na větvích: dmg, HP, regenerace, kalich krve, zbroj, sběr, rychlost, úskok, semínka, XP, crit, kritická rána, průraznost, dvojúder, kadence, ult i sloty na zbraně 🎒. ✨ Zlaté speciály stojí 👑 koruny z finálního bosse (každý třetí boss).",
    tree_max: "✅ hotovo",
    specials_note: "✨ Zlaté upgrady platí jednou a navždy. Stojí 👑 koruny (1–3) — tu dostaneš za každého zabitého finálního bosse (každý třetí boss).",
    reset_btn: "🔄 Restart upgradů (smaže semínka, strom i koruny)",
    reset_w1: "⚠️ OPRAVDU? Smažou se upgrady, semínka i koruny! (potvrď 2×)",
    reset_w2: "😱 POSLEDNÍ ŠANCE — po kliknutí už nic nevrátíš!",
    reset_done: "✅ Upgrady smazány — rekordy zůstávají",
    locked: "chybí 🌱",
    diff_0: "Procházka", diff_1: "Normál", diff_2: "Peklo",
    w_rain: "Déšť", w_storm: "Bouřka", w_wind: "Silný vítr",
    cls_archer: "Lučištník", cls_soldier: "Voják", cls_ninja: "Ninja", cls_knight: "Rytíř", cls_mage: "Mág", cls_engineer: "Inženýr",
    dsc_archer: "⚔️ Fyzické zbraně, vyšší kadence",
    dsc_soldier: "⚔️ Pistole od startu, +10 % kadence, zbroj",
    dsc_ninja: "⚔️ Šurikeny od startu, +25 % rychlost · 🌫️ Stínový úhyb · 🥷 Ult: 3 s neviditelnost a 3× dmg",
    dsc_knight: "⚔️ Meč na blízko, velká zbroj · 🛡️ Ult: 5 s nesmrtelnosti se štítem, ale −50 % rychlost",
    dsc_mage: "🪄 Blesk od startu, +15 % rychlosti",
    dsc_engineer: "🛡️ Turetky bojují za něj (běžně max 3 na mapě) - každá ulta postaví 3 nové, na mapě neomezeně. Karty odemykají nové druhy",
    wpn_bow: "Luk", wpn_darts: "Šipky", wpn_knives: "Nože", wpn_shotgun: "Brokovnice", wpn_mg: "Kulomet", wpn_pistol: "Pistole", wpn_fireball: "Ohnivá koule", wpn_frost: "Mrazík", wpn_lightning: "Blesk", wpn_flamethrower: "Plamenomet", wpn_shuriken: "Šurikeny", wpn_sword: "Meč", wpn_splinters: "Třísky", wpn_turret: "Turetka",
    tab_save: "Postava",
    tw_build: "🔧 Postavit věž", tw_up: "⬆️ Vylepšit věž", tw_sniper: "🎯 Odstřelovačka",
    twk_guard: "🛡️ Stráž", twk_mortar: "💣 Minomet", twk_frost: "❄️ Mrazák", twk_tesla: "⚡ Tesla",
    save_title: "💾 Tvoje postava",
    save_note: "Zkopíruj si kód postavy a schovej ho. Na jiném zařízení ho vlož níže a dostaneš semínka, strom, koruny i žebříček.",
    save_copy: "📋 Zkopírovat", save_paste: "📥 Načíst kód", save_copied: "✅ Zkopírováno!",
    save_imported: "✅ Postava načtena!", save_bad: "❌ Neplatný kód", save_ph: "Vlož kód postavy…",
    over_rank: "Umístění",
  },
  en: {
    title: "Meadow of Monsters",
    tab_mp: "Co-op",
    mp_create: "Create room",
    mp_join: "Join",
    mp_code_lbl: "Room code",
    mp_code_ph: "CODE…",
    mp_copy: "Copy code",
    mp_copied: "Copied!",
    mp_players: "Players in room",
    mp_you: "you",
    mp_host_hint: "Send the code to your friends (max 3 players, a different class each) and start the run. Coins and castle are shared, upgrades are per player.",
    mp_guest_hint: "Pick your class in the Class tab (each player different!) and wait for the host to start.",
    mp_joining: "Joining",
    mp_waiting: "Connected! Waiting for the host to start",
    mp_cls_taken: "That class is already taken — pick another",
    mp_full: "Room is full (max 3 players)",
    mp_disc: "Connection failed or dropped",
    mp_note: "Online co-op for up to 3 players over P2P (experimental, no server). Different class each, shared coins and castle, own upgrades.",
    mp_respawn: "Reviving in {n}s…",
    mp_leave: "🚪 Leave room",
    mp_host_desc: "You create the room and share the code with friends. You are the host — you start the run.",
    mp_guest_desc: "Enter the code from the host and join their game.",
    mp_slot_empty: "Waiting for a player…",
    more_lang: "🌍 Language",
    tab_cls: "Player", tab_sbx: "Sandbox", tab_meta: "Seeds", tab_board: "Leaderboard", tab_tree: "Tree", tab_more: "More", menu_best: "Best",
    sbx_live: "Live stats", sbx_sec_actions: "⚡ Actions", sbx_sec_boss: "👑 Bosses", sbx_sec_mini: "🌟 Mini-bosses", sbx_sec_enemies: "👾 Enemies",
    board_title: "Best runs leaderboard",
    board_empty: "Nothing here yet. Start a run, sign in and win 🥇",
    ask_name: "Top 10! Sign the leaderboard:",
    name_ph: "Hero name…",
    save_score: "Save",
    saved_board: "Saved to the leaderboard! 🥇",
    player_default: "Player",
    board_note: "Top 10 board is saved in this browser.",
    board_global: "Shared leaderboard – records from players worldwide",
    board_global_note: "🌍 The leaderboard is shared online – every player sees it on every device.",
    board_loading: "Loading world records…",
    board_offline: "Server unreachable – showing only this browser's records",
    board_clear: "🧹 Clear board",
    board_confirm: "Really clear it? Click again!",
    start: "Start run",
    sbx_badge: "🧪 Sandbox is on",
    lv: "Lv", level: "Level", night: "🌙 NIGHT ×1.5", day: "☀️ DAY",
    lvlup: "⬆️ Level up! Pick an upgrade",
    keys_pick: "keys 1–5 pick",
    crate: "📦 Boss crate! Pick 1 of 5",
    crate_keys: "⌨️ Keys 1–5 pick from the crate",
    sbx_title: "🧪 Sandbox — set it up as you like (no XP)",
    sbx_clear: "🧹 Clear enemies", sbx_cleared: "🧹 Enemies cleared", sbx_final: "☠️ Final boss", sbx_close: "✖ Close & play",
    sbx_hold: " TAP = 1× · HOLD = repeats 🔄",
    sbx_hint: "Click a card = applies instantly · HOLD = applies repeatedly 🔄 · panel can be reopened · B = random boss · weapons: ∞ slots",
    applied: "✅ Applied:",
    dmg: "dmg", kadence: "fire rate", rychlost: "speed", crit: "crit", zbroj: "armor", projektil: "projectiles", navad: "homing",
    pause: "⏸ Paused",
    kills: "kills", bosses: "bosses", hp_kill: "HP/kill", kombo: "combo",
    hud_edit: "🎨 HUD", hud_title: "🎨 HUD editor", hud_hint: "Drag any element anywhere · tap to select it · ➕/➕ changes size", hud_done: "✅ Done",
    hud_reset: "🔄 Reset this", hud_reset_all: "🚫 Reset all",
    hud_n_chips: "🧭 Top stats", hud_n_bars: "❤️ Health bars", hud_n_abils: "⚡ Ability buttons", hud_n_xp: "📈 XP bar", hud_n_mini: "🗺️ Minimap", hud_n_boss: "💀 Boss bar",
    boss_in: "☠️ Boss in {n} s", night_in: "🌙 Night in {n} s", day_in: "☀️ Day in {n} s",
    snd: "🔊 Sound", snd_off: "🔇 Sound", shk: "📳 Shake", shk_off: "📴 Shake", nums: "🔢 Dmg numbers", nums_off: "➖ Dmg numbers",
    src_title: "📊 Where the pain comes from", src_turret: "⚙️ Turret", src_ult: "⚡ Ultimate", src_other: "❔",
    pacts: "🩸 Seven pacts (Blood, Madman, Phoenix, Titan, Glass, Collector, Hunter) drop among upgrades — once per run, each with a curse.",
    turret_kinds: "⚙️ Turret kinds:",
    spec_knight: "🛡️ Iron Discipline: standing still = −40 % incoming damage",
    spec_ninja: "🌫️ Shadow Dodge: dash = 0.55 s invulnerability",
    autopause: "🏚️ Switch to another tab? The game auto-pauses.",
    resume: "▶ Resume", quit: "🏁 End run", quit_confirm: "😱 Really? Click again!",
    pause_hint_touch: "Tap ▶ Resume to return to the game", pause_hint_kbd: "Or press P / Esc to continue",
    fs_full: "🖥️ Fullscreen", fs_exit: "🗗 Exit fullscreen",
    over: "💀 The hero has fallen",
    over_level: "Level", over_kills: "Kills", over_time: "Survived",
    over_best: "🏆 Best", over_clsrec: "record", over_combo: "combo max",
    over_nights: "🌙 Nights survived:", over_minib: "🌟 Mini-bosses:",
    seeds_got: "Earned", seeds_total: "total", seeds: "seeds",
    daily_record: "📅 New daily record!",
    new_trophy: "New trophy:",
    shop_btn: "🌱 Permanent upgrades", again: "New run 🔄",
    shop_title: "🌳 Skill tree",
    shop_close: "✖ Close",
    hint_touch: "👇 Drag your finger = move · 💨 = dash · ⚡ = ultimate · weapons fire on their own",
    hint_kbd: "⌨️ WASD / arrows = move · Space = dash · E = ultimate · weapons fire on their own · P / Esc = pause",
    legend: "📜 Legend says: the meadow once belonged to hens. Then the monsters came — and then you came. 🎒 2 weapons from the start (more slots in the 🌳 tree) · ⭐ tier 5 = ULTIMATE FORM · ⚔️ physical classes take no magic (and 🪄 vice versa) · every 3 minutes a 💀 boss and a 📦 crate",
    records: "🏅 Records per class", daily_best: "📅 Best daily challenge:",
    daily_btn: "📅 Daily challenge", daily_on: "ON",
    mode_castle: "🏰 Castle mode", mode_classic: "🌾 Classic mode",
    mode_note: "🔄 Map mode: 🏰 Castle = forest trail 8000 × 2000, monsters march on the castle, towers 🗼 cost 🪙. 🌾 Classic = the original square meadow 6000 × 6000 with no castle, towers or coins - just you against the monsters. Applies from the next run.",
    daily_note: "📅 Today {d} — difficulty drawn from the date, the daily record is stored separately. Who doesn't cheat has a clean month!",
    sbx_on: "🧪 Sandbox ON", sbx_off: "🧪 Sandbox OFF",
    sbx_click_on: "Click to turn off", sbx_click_off: "Click to turn on",
    sbx_1: "🔓 Free upgrades without XP — 🧪 button right in the game",
    sbx_2: "☠️ Spawn any boss or mini-boss anytime (B / buttons)",
    sbx_3: "🎭 No class restrictions — everyone takes all cards",
    sbx_4: "📊 Live stats and one-click enemy clearing",
    sbx_note: "Sandbox is just for playing and testing — keep it off for a normal run.",
    per_lvl: "/ level",
    meta_note: "You earn seeds each run for kills, time survived and levels. Upgrades are endless, apply to all future runs and are saved.",
    tree_note: "🌳 The tree grows upward from Strength 💪 - 18 upgrades on its branches: dmg, HP, regen, blood chalice, armor, magnet, speed, dash, seeds, XP, crit, crit damage, pierce, double shot, fire rate, ult and weapon slots 🎒. ✨ Golden specials cost 👑 crowns from a FINAL boss (every third boss).",
    tree_max: "✅ done",
    specials_note: "✨ Golden upgrades are one-time and permanent. They cost 👑 crowns (1–3) — you get one for every FINAL boss you kill (every third boss).",
    reset_btn: "🔄 Restart upgrades (wipes seeds, tree and crowns)",
    reset_w1: "⚠️ REALLY? Upgrades, seeds and crowns will be wiped! (confirm 2×)",
    reset_w2: "😱 LAST CHANCE — there is no undo after this!",
    reset_done: "✅ Upgrades wiped — records stay",
    locked: "need 🌱",
    diff_0: "Walk", diff_1: "Normal", diff_2: "Hell",
    w_rain: "Rain", w_storm: "Storm", w_wind: "Strong wind",
    cls_archer: "Archer", cls_soldier: "Soldier", cls_ninja: "Ninja", cls_knight: "Knight", cls_mage: "Mage", cls_engineer: "Engineer",
    dsc_archer: "⚔️ Physical weapons, higher fire rate",
    dsc_soldier: "⚔️ Pistol from the start, +10 % fire rate, armor",
    dsc_ninja: "⚔️ Shurikens from the start, +25 % speed · 🌫️ Shadow Dodge · 🥷 Ult: 3 s invisibility with 3× damage",
    dsc_knight: "⚔️ Melee sword, heavy armor · 🛡️ Ult: 5 s immortality behind the shield, but −50 % speed",
    dsc_mage: "🪄 Lightning from the start, +15 % speed",
    dsc_engineer: "🛡️ Turrets fight for him (max 3 built normally) — each ult deploys 3 new ones, no cap on the map. Cards unlock new kinds",
    wpn_bow: "Bow", wpn_darts: "Darts", wpn_knives: "Knives", wpn_shotgun: "Shotgun", wpn_mg: "Machine gun", wpn_pistol: "Pistol", wpn_fireball: "Fireball", wpn_frost: "Frost bolt", wpn_lightning: "Lightning", wpn_flamethrower: "Flamethrower", wpn_shuriken: "Shurikens", wpn_sword: "Sword", wpn_splinters: "Splinters", wpn_turret: "Turret",
    tab_save: "Save",
    tw_build: "🔧 Build tower", tw_up: "⬆️ Upgrade tower", tw_sniper: "🎯 Sniper",
    twk_guard: "🛡️ Guard", twk_mortar: "💣 Mortar", twk_frost: "❄️ Frost", twk_tesla: "⚡ Tesla",
    save_title: "💾 Your hero",
    save_note: "Copy your hero code and keep it safe. Paste it on another device to restore seeds, the skill tree, crowns and the leaderboard.",
    save_copy: "📋 Copy", save_paste: "📥 Load code", save_copied: "✅ Copied!",
    save_imported: "✅ Hero imported!", save_bad: "❌ Invalid code", save_ph: "Paste hero code…",
    over_rank: "Rank",
  },
  pl: {
    title: "Łąka potworów",
    tab_mp: "Ko-op",
    mp_create: "Utwórz pokój",
    mp_join: "Dołącz",
    mp_code_lbl: "Kod pokoju",
    mp_code_ph: "KOD…",
    mp_copy: "Skopiuj kod",
    mp_copied: "Skopiowano!",
    mp_players: "Gracze w pokoju",
    mp_you: "ty",
    mp_host_hint: "Wyślij kod znajomym (max 3 gracze, każda inna klasa) i rozpocznij grę. Monety i zamek są wspólne, ulepszenia ma każdy swoje.",
    mp_guest_hint: "Wybierz klasę w zakładce Klasa (każdy inną!) i czekaj na start gospodarza.",
    mp_joining: "Łączę się",
    mp_waiting: "Połączono! Czekam na start gospodarza",
    mp_cls_taken: "Ta klasa jest już zajęta — wybierz inną",
    mp_full: "Pokój jest pełny (max 3 graczy)",
    mp_disc: "Połączenie nie udało się lub przerwano",
    mp_note: "Online ko-op dla do 3 graczy przez P2P (eksperymentalne, bez serwera). Każdy z inną klasą, wspólne monety i zamek, własne ulepszenia.",
    mp_respawn: "Odrodzenie za {n}s…",
    mp_leave: "🚪 Opuść pokój",
    mp_host_desc: "Tworzysz pokój i wysyłasz kod znajomym. Jesteś hostem — to ty startujesz grę.",
    mp_guest_desc: "Wpisz kod od hosta i dołącz do jego gry.",
    mp_slot_empty: "Czekanie na gracza…",
    more_lang: "🌍 Język",
    tab_cls: "Gracz", tab_sbx: "Sandbox", tab_meta: "Nasiona", tab_board: "Tablica", tab_tree: "Drzewko", tab_more: "Więcej", menu_best: "Rekord",
    sbx_live: "Staty na żywo", sbx_sec_actions: "⚡ Akcje", sbx_sec_boss: "👑 Bossowie", sbx_sec_mini: "🌟 Mini-bossowie", sbx_sec_enemies: "👾 Wrogowie",
    board_title: "Tablica najlepszych runów",
    board_empty: "Jeszcze nic tu nie ma. Zacznij run, zapisz się i wygrywaj 🥇",
    ask_name: "Top 10! Zapisz się na tablicę:",
    name_ph: "Imię bohatera…",
    save_score: "Zapisz",
    saved_board: "Zapisano na tablicy! 🥇",
    player_default: "Gracz",
    board_note: "Tablica top 10 zapisuje się w tej przeglądarce.",
    board_global: "Wspólna tablica – rekordy graczy z całego świata",
    board_global_note: "🌍 Tablica jest współdzielona online – widzą ją wszyscy gracze na wszystkich urządzeniach.",
    board_loading: "Ładuję światowe rekordy…",
    board_offline: "Serwer niedostępny – pokazuję tylko zapisy z tej przeglądarki",
    board_clear: "🧹 Wyczyść tablicę",
    board_confirm: "Na pewno? Kliknij ponownie!",
    start: "Start runu",
    sbx_badge: "🧪 Sandbox jest włączony",
    lv: "Lv", level: "Poziom", night: "🌙 NOC ×1.5", day: "☀️ DZIEŃ",
    lvlup: "⬆️ Nowy poziom! Wybierz ulepszenie",
    keys_pick: "klawisze 1–5 wybierają",
    crate: "📦 Skrzynia z bossem! Wybierz 1 z 5",
    crate_keys: "⌨️ Klawisze 1–5 wybierają ze skrzyni",
    sbx_title: "🧪 Sandbox — ustaw po swojemu (bez XP)",
    sbx_clear: "🧹 Usuń wrogów", sbx_cleared: "🧹 Wrogowie usunięci", sbx_final: "☠️ Finałowy boss", sbx_close: "✖ Zamknij i graj",
    sbx_hold: " TAP = 1× · PRZYTRZYMAJ = powtarza 🔄",
    sbx_hint: "Kliknięcie karty = działa od razu · PRZYTRZYMAJ = stosuje w kółko 🔄 · panel można otworzyć ponownie · B = losowy boss · bronie: ∞ slotów",
    applied: "✅ Zastosowano:",
    dmg: "obr.", kadence: "kadencja", rychlost: "szybkość", crit: "kryt.", zbroj: "pancerza", projektil: "pocisków", navad: "naprowadzanie",
    pause: "⏸ Pauza",
    kills: "zabójstw", bosses: "bossów", hp_kill: "HP/zabójstwo", kombo: "kombo",
    hud_edit: "🎨 HUD", hud_title: "🎨 Edytor HUD", hud_hint: "Przeciągnij element, gdzie chcesz · dotknięciem zaznaczysz · ➖/➕ zmienia rozmiar", hud_done: "✅ Gotowe",
    hud_reset: "🔄 Ten element", hud_reset_all: "🚫 Wszystko",
    hud_n_chips: "🧭 Staty na górze", hud_n_bars: "❤️ Paski życia", hud_n_abils: "⚡ Przyciski mocy", hud_n_xp: "📈 Pasek XP", hud_n_mini: "🗺️ Minimapa", hud_n_boss: "💀 Pasek bossa",
    boss_in: "☠️ Boss za {n} s", night_in: "🌙 Noc za {n} s", day_in: "☀️ Dzień za {n} s",
    snd: "🔊 Dźwięk", snd_off: "🔇 Dźwięk", shk: "📳 Trzęsienie", shk_off: "📴 Trzęsienie", nums: "🔢 Liczby obr.", nums_off: "➖ Liczby obr.",
    src_title: "📊 Skąd płynie ból", src_turret: "⚙️ Wieżyczka", src_ult: "⚡ Ultimatum", src_other: "❔",
    pacts: "🩸 Siedem paktów (Krwawy, Szaleńca, Feniksa, Tytana, Szkła, Kolekcjonera, Łowcy) trafia między ulepszenia — raz na run, każdy z klątwą.",
    turret_kinds: "⚙️ Rodzaje wieżyczek:",
    spec_knight: "🛡️ Żelazna dyscyplina: stanie w miejscu = −40 % otrzymywanych obrażeń",
    spec_ninja: "🌫️ Unik w cień: unik = 0,55 s nietykalności",
    autopause: "🏚️ Przełączysz na inną kartę? Gra się sama zatrzyma (auto-pauza).",
    resume: "▶ Kontynuuj", quit: "🏁 Zakończ run", quit_confirm: "😱 Na pewno? Kliknij ponownie!",
    pause_hint_touch: "Przyciskiem ▶ Kontynuuj wrócisz do gry", pause_hint_kbd: "Albo naciśnij P / Esc, aby kontynuować",
    fs_full: "🖥️ Pełny ekran", fs_exit: "🗗 Zmniejsz",
    over: "💀 Bohater poległ",
    over_level: "Poziom", over_kills: "Zabójstwa", over_time: "Przetrwane",
    over_best: "🏆 Rekord", over_clsrec: "rekord", over_combo: "kombo maks.",
    over_nights: "🌙 Przetrwane noce:", over_minib: "🌟 Mini-bossów:",
    seeds_got: "Zdobyto", seeds_total: "razem", seeds: "nasion",
    daily_record: "📅 Nowy dzienny rekord!",
    new_trophy: "Nowe trofeum:",
    shop_btn: "🌱 Trwałe ulepszenia", again: "Nowy run 🔄",
    shop_title: "🌳 Drzewko umiejętności",
    shop_close: "✖ Zamknij",
    hint_touch: "👇 Przeciągnij palcem = ruch · 💨 = unik · ⚡ = ultimatum · bronie strzelają same",
    hint_kbd: "⌨️ WASD / strzałki = ruch · Spacja = unik · E = ultimatum · bronie strzelają same · P / Esc = pauza",
    legend: "📜 Legenda głosi: łąka niegdyś należała do kur. Potem przyszły potwory — a potem przyszedłeś ty. 🎒 2 bronie od startu (kolejne sloty w 🌳 drzewku) · ⭐ 5. poziom = FORMA OSTATECZNA · ⚔️ fizyczne klasy nie biorą magii (i 🪄 odwrotnie) · co 3 minuty 💀 boss i 📦 skrzynia",
    records: "🏅 Rekordy według klas", daily_best: "📅 Najlepsze dzienne wyzwanie:",
    daily_btn: "📅 Dzienne wyzwanie", daily_on: "WŁ.",
    mode_castle: "🏰 Tryb zamkowy", mode_classic: "🌾 Tryb klasyczny",
    mode_note: "🔄 Tryb mapy: 🏰 Zamek = leśna ścieżka 8000 × 2000, potwory maszerują na zamek, wieże 🗼 za 🪙. 🌾 Klasyka = pierwotna kwadratowa łąka 6000 × 6000 bez zamku, wież i monet - tylko ty kontra potwory. Obowiązuje od następnego runu.",
    daily_note: "📅 Dziś {d} — trudność losowana z daty, dzienny rekord zapisuje się osobno. Kto nie oszukuje, ma czysty miesiąc!",
    sbx_on: "🧪 Sandbox WŁĄCZONY", sbx_off: "🧪 Sandbox WYŁĄCZONY",
    sbx_click_on: "Kliknij, aby wyłączyć", sbx_click_off: "Kliknij, aby włączyć",
    sbx_1: "🔓 Darmowe ulepszenia bez XP — przycisk 🧪 prosto w grze",
    sbx_2: "☠️ Spawn dowolnego bossa i mini-bossa kiedykolwiek (B / przyciski)",
    sbx_3: "🎭 Bez ograniczeń klas — każdy bierze wszystkie karty",
    sbx_4: "📊 Statystyki na żywo i czyszczenie wrogów jednym kliknięciem",
    sbx_note: "Sandbox jest tylko do zabawy i testów — na normalny run zostaw go wyłączonego.",
    per_lvl: "/ poziom",
    meta_note: "Nasiona zdobywasz za każdy run za zabójstwa, przeżyty czas i poziomy. Ulepszenia są nieskończone, działają we wszystkich runach i się zapisują.",
    tree_note: "🌳 Drzewo rośnie w górę od Siły 💪 - 18 ulepszeń na gałęziach: obrażenia, HP, regeneracja, kielich krwi, pancerz, magnes, szybkość, doskok, nasiona, XP, crit, krytyczne obrażenia, przebijanie, podwójny strzał, kadencja, ult i sloty na broń 🎒. ✨ Złote specjały kosztują 👑 korony z FINAŁOWEGO bossa (co trzeci boss).",
    tree_max: "✅ gotowe",
    specials_note: "✨ Złote ulepszenia są jednorazowe i trwałe. Kosztują 👑 korony (1–3) — dostajesz ją za każdego pokonanego FINAŁOWEGO bossa (co trzeci boss).",
    reset_btn: "🔄 Restart ulepszeń (kasuje nasiona, drzewko i korony)",
    reset_w1: "⚠️ NAPRAWDĘ? Skasują się ulepszenia, nasiona i korony! (potwierdź 2×)",
    reset_w2: "😱 OSTATNIA SZANSA — po kliknięciu nie ma odwrotu!",
    reset_done: "✅ Ulepszenia skasowane — rekordy zostają",
    locked: "brak 🌱",
    diff_0: "Spacer", diff_1: "Norma", diff_2: "Piekło",
    w_rain: "Deszcz", w_storm: "Burza", w_wind: "Silny wiatr",
    cls_archer: "Łucznik", cls_soldier: "Żołnierz", cls_ninja: "Ninja", cls_knight: "Rycerz", cls_mage: "Mag", cls_engineer: "Inżynier",
    dsc_archer: "⚔️ Fizyczne bronie, wyższa kadencja",
    dsc_soldier: "⚔️ Pistolet od startu, +10 % kadencji, pancerz",
    dsc_ninja: "⚔️ Shurikeny od startu, +25 % szybkości · 🌫️ Unik w cień · 🥷 Ult: 3 s niewidzialność i 3× obrażenia",
    dsc_knight: "⚔️ Miecz w zwarciu, duży pancerz · 🛡️ Ult: 5 s nieśmiertelności za tarczą, ale −50 % szybkości",
    dsc_mage: "🪄 Błyskawica od startu, +15 % szybkości",
    dsc_engineer: "🛡️ Wieżyczki walczą za niego (maks. 3 normalnie) — każdy ult stawia 3 nowe, bez limitu na mapie. Karty odblokowują nowe rodzaje",
    wpn_bow: "Łuk", wpn_darts: "Lotki", wpn_knives: "Noże", wpn_shotgun: "Strzelba", wpn_mg: "Karabin maszynowy", wpn_pistol: "Pistolet", wpn_fireball: "Kula ognia", wpn_frost: "Mroźny pocisk", wpn_lightning: "Błyskawica", wpn_flamethrower: "Miotacz ognia", wpn_shuriken: "Shurikeny", wpn_sword: "Miecz", wpn_splinters: "Drewniane drzazgi", wpn_turret: "Wieżyczka",
    tab_save: "Zapis",
    tw_build: "🔧 Postaw wieżę", tw_up: "⬆️ Ulepsz wieżę", tw_sniper: "🎯 Snajper",
    twk_guard: "🛡️ Straż", twk_mortar: "💣 Moździerz", twk_frost: "❄️ Mroźak", twk_tesla: "⚡ Tesla",
    save_title: "💾 Twój bohater",
    save_note: "Skopiuj kod bohatera i zachowaj go. Wklej go na innym urządzeniu, aby odzyskać nasiona, drzewko, korony i tablicę wyników.",
    save_copy: "📋 Kopiuj", save_paste: "📥 Wczytaj kod", save_copied: "✅ Skopiowano!",
    save_imported: "✅ Bohater wczytany!", save_bad: "❌ Nieprawidłowy kod", save_ph: "Wklej kod bohatera…",
    over_rank: "Miejsce",
  },
};

// 🌦️ POČASÍ - náhodné epizody se zvláštními pravidly
const WEATHERS: Record<string, { emoji: string; name: string }> = {
  rain: { emoji: "🌧️", name: "Déšť" },
  storm: { emoji: "⛈️", name: "Bouřka" },
  wind: { emoji: "🌬️", name: "Silný vítr" },
};
// 🧮 combo bonusy: dmg i XP rostou s řetězem killů (rozpadá se po 3 s bez zabití)
function heroDmgMul(g: Game): number {
  // 🥷 stínová záměna: dokud je ninja zneviditelněný, útočí z stínu trojnásobnou silou
  const shadow = g.cls === "ninja" && g.hero.invis > 0 ? 3 : 1;
  return (1 + g.stats.dmgMul + Math.min(0.5, g.combo * 0.01)) * shadow;
}
function comboXpMul(g: Game): number {
  return 1 + Math.min(1, g.combo * 0.03);
}

// ⚖️ OBTÍŽNOSTI: multiplikátory HP/dmg nepřátel a výnosu semínek
const DIFFS: { emoji: string; name: string; hp: number; dmg: number; seed: number }[] = [
  { emoji: "🌿", name: "Procházka", hp: 0.8, dmg: 0.8, seed: 0.8 },
  { emoji: "⚔️", name: "Normál", hp: 1, dmg: 1, seed: 1 },
  { emoji: "😈", name: "Peklo", hp: 1.5, dmg: 1.3, seed: 1.6 },
];

// 👥 MULTIPLAYER jádro (v1.28): kontext hráče - g.hero/g.stats/g.weapons/g.xp… se
// za běhu přepínají mezi hráči, takže všechen stávající kód (střelba, ulta, upgrady…)
// funguje pro každého hrdinu beze změn. V singleplayeru je hráč jen jeden.
let MP_CTX: any = null;
let MP_CUR: PlayerRec | null = null;
function mpSwapIn(g: Game, pl: PlayerRec): void {
  if (MP_CUR === pl) return;
  if (MP_CUR) mpSwapOut(g);
  MP_CTX = { hero: g.hero, stats: g.stats, weapons: g.weapons, cls: g.cls, xp: g.xp, level: g.level, need: g.need, pending: g.pending, ultCd: g.ultCd, revive: g.revive, tKinds: g.tKinds, allWeapons: g.allWeapons, weaponBonus: g.weaponBonus, seedBonus: g.seedBonus };
  MP_CUR = pl;
  g.hero = pl.hero;
  g.stats = pl.stats;
  g.weapons = pl.weapons;
  g.cls = pl.cls;
  g.xp = pl.xp;
  g.level = pl.level;
  g.need = pl.need;
  g.pending = pl.pending;
  g.ultCd = pl.ultCd;
  g.revive = pl.revive;
  g.tKinds = pl.tKinds;
  g.allWeapons = pl.allWeapons;
  g.weaponBonus = pl.weaponBonus;
  g.seedBonus = pl.seedBonus;
}
function mpSwapOut(g: Game): void {
  if (!MP_CUR) return;
  const pl = MP_CUR;
  pl.xp = g.xp;
  pl.level = g.level;
  pl.need = g.need;
  pl.pending = g.pending;
  pl.ultCd = g.ultCd;
  pl.revive = g.revive;
  pl.seedBonus = g.seedBonus;
  const c = MP_CTX;
  g.hero = c.hero;
  g.stats = c.stats;
  g.weapons = c.weapons;
  g.cls = c.cls;
  g.xp = c.xp;
  g.level = c.level;
  g.need = c.need;
  g.pending = c.pending;
  g.ultCd = c.ultCd;
  g.revive = c.revive;
  g.tKinds = c.tKinds;
  g.allWeapons = c.allWeapons;
  g.weaponBonus = c.weaponBonus;
  g.seedBonus = c.seedBonus;
  MP_CUR = null;
  MP_CTX = null;
}
function mpNearHero(g: Game, x: number, y: number): HeroUnit | null {
  let best: HeroUnit | null = null;
  let bd = Infinity;
  for (const pl of g.players) {
    if (!pl.ready || !pl.alive) continue;
    const d2 = (pl.hero.x - x) * (pl.hero.x - x) + (pl.hero.y - y) * (pl.hero.y - y);
    if (d2 < bd) {
      bd = d2;
      best = pl.hero;
    }
  }
  return best;
}
function mpAnyHero(g: Game): HeroUnit | null {
  const alive: PlayerRec[] = [];
  for (const p of g.players) {
    if (p.ready && p.alive) alive.push(p);
  }
  if (!alive.length) return null;
  return alive[Math.floor(Math.random() * alive.length)].hero;
}
function mpFindPl(g: Game, hero: HeroUnit): PlayerRec | null {
  for (const pl of g.players) {
    if (pl.hero === hero) return pl;
  }
  return null;
}

// 👥 MULTIPLAYER (v1.28) — online ko-op pro až 3 hráče, každý s jinou classou.
// Signaling: ntfy.sh (téma = kód místnosti, zprávy se posílají jen při navazování spojení),
// samotná hra pak běží P2P přes WebRTC DataChannel (bez serveru, experimentální).
// Hostitel je autorita: simuluje svět i hrdiny spoluhráčů; hosté posílají vstupy (20 Hz)
// a dostávají snímky světa (10 Hz). Peníze i hrad jsou sdílené, upgrady/XP má každý vlastní.

const MP_NET = "https://ntfy.sh";
const MPNET: any = {
  role: "off", // "off" | "host" | "guest"
  code: "", myId: "", mySlot: "", myCls: "archer", myName: "",
  es: null, pc: null, chan: null, pcs: {}, chans: {}, guests: {},
  lobby: [], status: "", started: false,
  snapAcc: 0, inAcc: 0, pendUlt: false, pendAct: "",
  onUi: null, onGame: null, getGame: null, pickUpgrades: null, pickCrate: null,
};

function mpGenCode(): string {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}
function mpTopic(code: string): string {
  return "louka-mp-" + String(code || "").trim().toLowerCase();
}
function mpPublish(code: string, msg: any): void {
  try {
    const url = MP_NET + "/" + mpTopic(code) + "/publish?message=" + encodeURIComponent(JSON.stringify(msg));
    fetch(url, { mode: "cors" }).catch(function () {});
  } catch {}
}
function mpSubscribe(code: string): void {
  try {
    if (MPNET.es) {
      MPNET.es.close();
      MPNET.es = null;
    }
    const es = new EventSource(MP_NET + "/" + mpTopic(code) + "/sse");
    es.onmessage = function (ev: any) {
      let p: any = null;
      try {
        p = JSON.parse(JSON.parse(ev.data).message);
      } catch {}
      if (p && p.k) mpSigMsg(p);
    };
    MPNET.es = es;
  } catch {}
}
function mpTeardown(): void {
  try {
    if (MPNET.es) MPNET.es.close();
  } catch {}
  for (const k in MPNET.pcs) {
    try {
      MPNET.pcs[k].close();
    } catch {}
  }
  for (const k in MPNET.chans) {
    try {
      MPNET.chans[k].close();
    } catch {}
  }
  try {
    if (MPNET.pc) MPNET.pc.close();
  } catch {}
  MPNET.es = null;
  MPNET.pcs = {};
  MPNET.chans = {};
  MPNET.guests = {};
  MPNET.pc = null;
  MPNET.chan = null;
  MPNET.role = "off";
  MPNET.code = "";
  MPNET.started = false;
  MPNET.lobby = [];
  MPNET.status = "";
  MPNET.mySlot = "";
}
function mpUi(): void {
  if (MPNET.onUi) {
    MPNET.onUi({
      role: MPNET.role,
      code: MPNET.code,
      status: MPNET.status || "",
      players: MPNET.lobby.map(function (p: any) {
        return { id: p.id, name: p.name, cls: p.cls, local: !!p.local };
      }),
    });
  }
}
function mpLobbySummary(): any[] {
  return MPNET.lobby.map(function (p: any) {
    return { id: p.id, name: p.name, cls: p.cls };
  });
}

// 🏰 hostitel založí místnost
function mpHostCreate(name: string, cls: string): void {
  mpTeardown();
  MPNET.role = "host";
  MPNET.code = mpGenCode();
  MPNET.myId = "h";
  MPNET.lobby = [{ id: "h", name: name || "Hostitel", cls: cls, local: true }];
  mpSubscribe(MPNET.code);
  mpUi();
}

// 🗝️ host se připojí ke kódu
function mpGuestJoin(code: string, name: string, cls: string): void {
  mpTeardown();
  MPNET.role = "guest";
  MPNET.code = String(code || "").trim().toUpperCase();
  MPNET.myId = "g" + Math.random().toString(36).slice(2, 8);
  MPNET.myCls = cls;
  MPNET.myName = name;
  MPNET.status = "joining";
  mpSubscribe(MPNET.code);
  mpPublish(MPNET.code, { k: "join", f: MPNET.myId, name: name, cls: cls });
  mpUi();
}

function mpRtcConfig(): any {
  return { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
}
// počká na sesbírání ICE kandidátů (celé SDP v jedné zprávě, méně šumu na ntfy)
function mpWaitIce(pc: any, cb: () => void): void {
  let done = false;
  const fin = function () {
    if (done) return;
    done = true;
    cb();
  };
  if (pc.iceGatheringState === "complete") {
    fin();
    return;
  }
  try {
    pc.addEventListener("icegatheringstatechange", function () {
      if (pc.iceGatheringState === "complete") fin();
    });
  } catch {}
  setTimeout(fin, 2500);
}

// 📡 zprávy ze signaling kanálu (ntfy)
function mpSigMsg(m: any): void {
  if (MPNET.role === "host") {
    if (m.k === "join") {
      if (MPNET.started) {
        mpPublish(MPNET.code, { k: "full", to: m.f });
        return;
      }
      if (MPNET.lobby.length >= 3) {
        mpPublish(MPNET.code, { k: "full", to: m.f });
        return;
      }
      const taken: string[] = [];
      for (const p of MPNET.lobby) taken.push(p.cls);
      if (taken.indexOf(m.cls) !== -1) {
        mpPublish(MPNET.code, { k: "clsTaken", to: m.f });
        return;
      }
      const slot = "g" + MPNET.lobby.length;
      MPNET.guests[m.f] = { slot: slot, name: m.name || "Hráč", cls: m.cls, pc: null, chan: null, load: null };
      MPNET.lobby.push({ id: slot, name: m.name || "Hráč", cls: m.cls, local: false, sig: m.f });
      mpPublish(MPNET.code, { k: "joined", to: m.f, slot: slot });
      mpPublish(MPNET.code, { k: "lobby", players: mpLobbySummary() });
      mpUi();
    } else if (m.k === "offer" && MPNET.guests[m.f] && !MPNET.started) {
      const gu = MPNET.guests[m.f];
      if (gu.pc) return;
      const pc = new RTCPeerConnection(mpRtcConfig());
      gu.pc = pc;
      pc.ondatachannel = function (ev: any) {
        gu.chan = ev.channel;
        MPNET.chans[gu.slot] = ev.channel;
        ev.channel.onopen = function () {
          mpUi();
        };
        ev.channel.onclose = function () {
          mpHostDc(gu.slot);
        };
        ev.channel.onmessage = function (e: any) {
          mpHostData(gu.slot, e.data);
        };
      };
      pc.setRemoteDescription({ type: "offer", sdp: m.sdp })
        .then(function () {
          return pc.createAnswer();
        })
        .then(function (ans: any) {
          return pc.setLocalDescription(ans);
        })
        .then(function () {
          mpWaitIce(pc, function () {
            mpPublish(MPNET.code, { k: "answer", to: m.f, sdp: pc.localDescription ? pc.localDescription.sdp : "" });
          });
        })
        .catch(function () {
          mpPublish(MPNET.code, { k: "full", to: m.f });
        });
    } else if (m.k === "cls" && MPNET.guests[m.f] && !MPNET.started) {
      const gu = MPNET.guests[m.f];
      const taken: string[] = [];
      for (const p of MPNET.lobby) {
        if (p.sig !== m.f) taken.push(p.cls);
      }
      if (taken.indexOf(m.cls) !== -1) {
        mpPublish(MPNET.code, { k: "clsTaken", to: m.f });
        return;
      }
      gu.cls = m.cls;
      for (const p of MPNET.lobby) {
        if (p.sig === m.f) p.cls = m.cls;
      }
      mpPublish(MPNET.code, { k: "lobby", players: mpLobbySummary() });
      mpUi();
    }
  } else if (MPNET.role === "guest") {
    if (m.k === "lobby") {
      MPNET.lobby = m.players || [];
      mpUi();
      return;
    }
    if (m.to !== MPNET.myId) return;
    if (m.k === "joined") {
      MPNET.mySlot = m.slot;
      mpGuestRtc();
    } else if (m.k === "clsTaken") {
      MPNET.status = "clsTaken";
      mpUi();
    } else if (m.k === "full") {
      MPNET.status = "full";
      mpUi();
    } else if (m.k === "answer" && MPNET.pc) {
      MPNET.pc.setRemoteDescription({ type: "answer", sdp: m.sdp }).catch(function () {});
    }
  }
}

// host: spoluhráč zmizel (datachannel zavřený)
function mpHostDc(slot: string): void {
  const g: Game | null = MPNET.getGame ? MPNET.getGame() : null;
  if (g && g.mp) {
    const pl = mpPlById(g, slot);
    if (pl) {
      pl.ready = false;
      addText(g, g.hero.x, g.hero.y - 60, "💔 " + (pl.name || "Hráč") + " se odpojil", 0, 16);
    }
  }
  delete MPNET.chans[slot];
}

// 🎒 host spočte svůj loadout ze stromu dovedností (pošle ho hostiteli)
function mpMyLoadout(): any {
  try {
    const meta = loadMeta();
    const gl = initGame(MPNET.myCls, false, meta, 1);
    return {
      stats: gl.stats,
      weapons: gl.weapons,
      maxHp: gl.hero.maxHp,
      weaponBonus: gl.weaponBonus,
      allWeapons: gl.allWeapons,
      revive: gl.revive,
      tKinds: gl.tKinds,
      seedBonus: gl.seedBonus || 1,
    };
  } catch {
    return null;
  }
}

// host: guest si otevřel datachannel a hlásí se
function mpGuestRtc(): void {
  try {
    const pc = new RTCPeerConnection(mpRtcConfig());
    MPNET.pc = pc;
    const dc = pc.createDataChannel("lp", { ordered: true });
    MPNET.chan = dc;
    dc.onopen = function () {
      MPNET.status = "connected";
      mpSend({ t: "join2", name: MPNET.myName, cls: MPNET.myCls, load: mpMyLoadout() });
      mpUi();
    };
    dc.onclose = function () {
      if (MPNET.status !== "lost") {
        MPNET.status = "lost";
        mpUi();
        const g: Game | null = MPNET.getGame ? MPNET.getGame() : null;
        if (g && g.running && !g.over) {
          g.over = true;
          g.running = false;
        }
      }
    };
    dc.onmessage = function (e: any) {
      mpGuestData(e.data);
    };
    pc.createOffer()
      .then(function (of: any) {
        return pc.setLocalDescription(of);
      })
      .then(function () {
        mpWaitIce(pc, function () {
          mpPublish(MPNET.code, { k: "offer", f: MPNET.myId, sdp: pc.localDescription ? pc.localDescription.sdp : "" });
        });
      })
      .catch(function () {
        MPNET.status = "fail";
        mpUi();
      });
  } catch {
    MPNET.status = "fail";
    mpUi();
  }
}

// 📤 zprávy po datovém kanálu
function mpSend(msg: any): void {
  if (MPNET.role === "guest" && MPNET.chan && MPNET.chan.readyState === "open") {
    try {
      MPNET.chan.send(JSON.stringify(msg));
    } catch {}
  }
}
function mpSendTo(pl: PlayerRec, msg: any): void {
  const ch = MPNET.chans[pl.id];
  if (ch && ch.readyState === "open") {
    try {
      ch.send(JSON.stringify(msg));
    } catch {}
  }
}

function mpPlById(g: Game, id: string): PlayerRec | null {
  for (const p of g.players) {
    if (p.id === id) return p;
  }
  return null;
}
function mpEnemyById(g: Game, id: number): Enemy | null {
  for (const e of g.enemies) {
    if (e.id === id) return e;
  }
  return null;
}

// host: přidá spoluhráče do běžící hry (na startu runu)
function mpAddGuest(g: Game, slot: string, m: any): void {
  if (mpPlById(g, slot)) return;
  const cls = CLASSES.find(function (c) {
    return c.id === m.cls;
  }) || CLASSES[0];
  const L = m.load || {};
  const maxHp = L.maxHp || cls.hp;
  const hero = {
    x: g.classic ? ARENA_W / 2 : CASTLE_FRONT - 160,
    y: ARENA_H / 2 + (g.players.length - 1) * 110,
    hp: maxHp,
    maxHp: maxHp,
    invuln: 2,
    dashCd: 0,
    dashT: 0,
    stillT: 0,
    dashDir: { x: 1, y: 0 },
    angle: 0,
    slowT: 0,
    poisT: 0,
    invis: 0,
    shieldT: 0,
    mvx: 0,
    mvy: 0,
  };
  const rec: PlayerRec = {
    id: slot,
    name: m.name || "Hráč",
    cls: m.cls || cls.id,
    local: false,
    ready: true,
    hero: hero,
    stats: L.stats || { dmgMul: 0, fireMul: 0, multishot: 0, pierce: 0, crit: 0, speedMul: 0, magnetMul: 0, armor: 0, lifesteal: 0, home: 0, regen: 0, critMul: 1, dashMul: 1, ultCdMul: 1 },
    weapons: L.weapons || [{ id: cls.weapon, cd: 0.3, lvl: 1 }],
    xp: 0,
    level: 1,
    need: xpNeed(1),
    pending: 0,
    ultCd: 0,
    revive: !!L.revive,
    tKinds: L.tKinds || ["standard"],
    allWeapons: !!L.allWeapons,
    weaponBonus: L.weaponBonus || 0,
    alive: true,
    respawnT: 0,
    input: { mx: 0, my: 0, dash: false, ult: false, act: "" },
    cards: null,
    kills: 0,
    seedBonus: L.seedBonus || 1,
  };
  g.players.push(rec);
  addText(g, hero.x, hero.y - 60, "👥 " + rec.name + " (" + cls.emoji + ") je na louce!", 130, 17);
}

// host: zpráva od spoluhráče
function mpHostData(slot: string, raw: string): void {
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  if (m.t === "join2") {
    for (const sig in MPNET.guests) {
      const gu = MPNET.guests[sig];
      if (gu.slot === slot) {
        gu.load = m.load;
        gu.name = m.name;
        gu.cls = m.cls;
      }
    }
    for (const p of MPNET.lobby) {
      if (p.id === slot) {
        p.name = m.name || p.name;
        p.cls = m.cls || p.cls;
      }
    }
    mpPublish(MPNET.code, { k: "lobby", players: mpLobbySummary() });
    mpUi();
    return;
  }
  const g: Game | null = MPNET.getGame ? MPNET.getGame() : null;
  if (!g || !g.mp) return;
  const pl = mpPlById(g, slot);
  if (!pl) return;
  if (m.t === "in") {
    pl.input.mx = m.mx || 0;
    pl.input.my = m.my || 0;
    if (m.dash) pl.input.dash = true;
    if (m.ult) pl.input.ult = true;
    if (m.act) pl.input.act = m.act;
  } else if (m.t === "upgk") {
    mpHostApplyCard(g, pl, m.id);
  }
}

function mpCardNet(c: Upgrade): any {
  return { id: c.id, emoji: c.emoji, name: c.name, desc: c.desc };
}
function mpMaybeUnpause(g: Game): void {
  let busy = g.pending > 0 || g.crateOpen;
  for (const p of g.players) {
    if (!p.local && (p.pending > 0 || p.cratePending || p.cards)) busy = true;
  }
  if (!busy) g.paused = false;
}
function mpHostApplyCard(g: Game, pl: PlayerRec, cardId: string): void {
  if (!pl.cards) return;
  let card: Upgrade | null = null;
  for (const c of pl.cards) {
    if (c.id === cardId) card = c;
  }
  if (!card) return;
  mpSwapIn(g, pl);
  card.apply(g);
  pl.pending -= 1;
  mpSwapOut(g);
  pl.cards = null;
  if (pl.pending > 0 && MPNET.pickUpgrades) {
    g.paused = true;
    mpSwapIn(g, pl);
    pl.cards = MPNET.pickUpgrades(g);
    mpSwapOut(g);
    mpSendTo(pl, { t: "upg", cards: (pl.cards || []).map(mpCardNet) });
  } else {
    mpMaybeUnpause(g);
  }
}

// host: každý snímek - karty pro hosty + snapshoty světa (10 Hz)
function mpHostTick(g: Game, dt: number): void {
  if (MPNET.role !== "host" || !g.mp) return;
  for (const pl of g.players) {
    if (pl.local || !pl.ready) continue;
    const ch = MPNET.chans[pl.id];
    if (!ch || ch.readyState !== "open") continue;
    if (pl.pending > 0 && !pl.cards && !g.paused && !g.over && MPNET.pickUpgrades) {
      g.paused = true;
      mpSwapIn(g, pl);
      pl.cards = MPNET.pickUpgrades(g);
      mpSwapOut(g);
      mpSendTo(pl, { t: "upg", cards: (pl.cards || []).map(mpCardNet) });
    }
    if (pl.cratePending && !g.paused && !g.over && MPNET.pickCrate) {
      g.paused = true;
      pl.cratePending = false;
      mpSwapIn(g, pl);
      pl.cards = MPNET.pickCrate(g);
      mpSwapOut(g);
      mpSendTo(pl, { t: "upg", cards: (pl.cards || []).map(mpCardNet) });
    }
  }
  MPNET.snapAcc += dt;
  if (MPNET.snapAcc >= 0.1) {
    MPNET.snapAcc = 0;
    const s = mpSnap(g);
    for (const pl of g.players) {
      if (!pl.local && pl.ready) mpSendTo(pl, s);
    }
  }
}

// guest: zpráva od hostitele
function mpGuestData(raw: string): void {
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  if (m.t === "go") {
    MPNET.started = true;
    if (MPNET.onGame) MPNET.onGame(m);
  } else if (m.t === "upg") {
    if (MPNET.onGame) MPNET.onGame(m);
  } else if (m.t === "s") {
    const g: Game | null = MPNET.getGame ? MPNET.getGame() : null;
    if (g) mpApplySnap(g, m);
  }
}

// 📸 snímek světa (kompaktní pole - běžný stav hry má do 30 nepřátel)
function mpSnap(g: Game): any {
  const en: any[] = [];
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (en.length >= 90) break;
    en.push([e.id, e.kind, Math.round(e.x), Math.round(e.y), e.r, Math.round(e.hp), Math.round(e.maxHp), Math.round((e.fa || 0) * 100) / 100, e.boss ? 1 : 0, e.minib ? 1 : 0, e.final ? 1 : 0, e.elite || "", e.hue, e.big ? 1 : 0, Math.round(e.flash * 100) / 100, e.phase || 1]);
  }
  const ps: any[] = [];
  for (const p of g.players) {
    ps.push([p.id, Math.round(p.hero.x), Math.round(p.hero.y), Math.round(p.hero.hp), p.hero.maxHp, p.cls, p.level, Math.round(p.ultCd * 10) / 10, p.alive ? 1 : 0, Math.round(p.hero.angle * 100) / 100, p.name, p.ready ? 1 : 0, Math.round(p.respawnT * 10) / 10, Math.round(p.xp), p.need, p.pending]);
  }
  const tx: any[] = [];
  for (const t of g.texts) {
    if (tx.length < 10) tx.push([Math.round(t.x), Math.round(t.y), t.text, t.hue, t.size]);
  }
  return {
    t: "s",
    tm: Math.round(g.time * 10) / 10,
    ki: g.kills,
    co: g.coins,
    cb: g.combo,
    ca: [Math.round(g.castle.hp), g.castle.maxHp],
    bm: g.bloodMoon ? 1 : 0,
    ni: g.night ? 1 : 0,
    we: g.weather,
    ov: g.over ? 1 : 0,
    cw: g.crownsEarned || 0,
    ps: ps,
    en: en,
    tw: g.towers.map(function (t: Tower) {
      return [Math.round(t.x), Math.round(t.y), t.tier, t.kind];
    }),
    tr: g.traps.map(function (t: any) {
      return [Math.round(t.x), Math.round(t.y)];
    }),
    or: g.orbs.slice(0, 110).map(function (o: Orb) {
      return [Math.round(o.x), Math.round(o.y), o.xp, o.pk || 0];
    }),
    ar: g.arrows.slice(0, 130).map(function (a: Arrow) {
      return [Math.round(a.x), Math.round(a.y), a.kind];
    }),
    sl: g.slashes.map(function (s: Slash) {
      return [Math.round(s.x), Math.round(s.y), Math.round(s.a * 100) / 100, Math.round(s.r)];
    }),
    cr: g.crates.map(function (c: Crate) {
      return [Math.round(c.x), Math.round(c.y)];
    }),
    me: g.meteors.map(function (m: Meteor) {
      return [Math.round(m.x), Math.round(m.y), Math.round(m.tx), Math.round(m.ty), Math.round(m.t * 100) / 100, m.dur];
    }),
    tx: tx,
  };
}

// guest: aplikuje snímek světa na lokální kopii hry
function mpApplySnap(g: Game, m: any): void {
  g.time = m.tm;
  g.kills = m.ki;
  g.coins = m.co;
  g.combo = m.cb;
  g.castle.hp = m.ca[0];
  g.castle.maxHp = m.ca[1];
  g.bloodMoon = !!m.bm;
  g.night = !!m.ni;
  g.weather = m.we || "";
  if (m.ov && !g.over) {
    g.over = true;
    g.running = false;
  }
  // 👑 koruna za finálního bosse se připsuje i hostovi (hostitel ji vynuluje hned po svém připsání)
  if (m.cw > 0) g.crownsEarned = (g.crownsEarned || 0) + m.cw;
  const seen: any = {};
  for (const a of m.ps) {
    seen[a[0]] = true;
    let pl = mpPlById(g, a[0]);
    if (!pl) {
      if (a[0] === MPNET.mySlot) continue;
      const cls = CLASSES.find(function (c: any) {
        return c.id === a[5];
      }) || CLASSES[0];
      const hero = { x: a[1], y: a[2], hp: a[3], maxHp: a[4], invuln: 0, dashCd: 0, dashT: 0, stillT: 0, dashDir: { x: 1, y: 0 }, angle: a[9], slowT: 0, poisT: 0, invis: 0, shieldT: 0 };
      pl = {
        id: a[0],
        name: a[10],
        cls: a[5],
        local: false,
        ready: !!a[11],
        hero: hero,
        stats: { dmgMul: 0, fireMul: 0, multishot: 0, pierce: 0, crit: 0, speedMul: 0, magnetMul: 0, armor: 0, lifesteal: 0, home: 0, regen: 0, critMul: 1, dashMul: 1, ultCdMul: 1 },
        weapons: [{ id: cls.weapon, cd: 0.3, lvl: 1 }],
        xp: a[13],
        level: a[6],
        need: a[14],
        pending: 0,
        ultCd: a[7],
        revive: false,
        tKinds: ["standard"],
        allWeapons: false,
        weaponBonus: 0,
        alive: true,
        respawnT: 0,
        input: { mx: 0, my: 0, dash: false, ult: false, act: "" },
        cards: null,
        kills: 0,
        seedBonus: 1,
      };
      g.players.push(pl);
    }
    (pl as any).__nx = a[1];
    (pl as any).__ny = a[2];
    pl.hero.hp = a[3];
    pl.hero.maxHp = a[4];
    pl.cls = a[5];
    pl.name = a[10];
    pl.ready = !!a[11];
    pl.alive = !!a[8];
    pl.respawnT = a[12];
    pl.ultCd = a[7];
    pl.hero.angle = a[9];
    if (!pl.alive) {
      pl.hero.x = a[1];
      pl.hero.y = a[2];
    }
    if (a[0] === MPNET.mySlot) {
      pl.xp = a[13];
      pl.level = a[6];
      pl.need = a[14];
      pl.pending = a[15];
      // primitiva (xp/level/need) se do g.* nedostanou aliasem - doplníme ručně (HUD, konec runu)
      g.xp = a[13];
      g.level = a[6];
      g.need = a[14];
      g.pending = a[15];
      const ddx = a[1] - pl.hero.x;
      const ddy = a[2] - pl.hero.y;
      const dd = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dd > 150) {
        pl.hero.x = a[1];
        pl.hero.y = a[2];
      } else if (dd > 4) {
        pl.hero.x += ddx * 0.2;
        pl.hero.y += ddy * 0.2;
      }
    }
  }
  for (let i = g.players.length - 1; i >= 0; i--) {
    const p = g.players[i];
    if (!p.local && !seen[p.id]) g.players.splice(i, 1);
  }
  const seenE: any = {};
  for (const a of m.en) {
    seenE[a[0]] = true;
    let e = mpEnemyById(g, a[0]);
    if (!e) {
      e = {
        id: a[0],
        kind: a[1],
        x: a[2],
        y: a[3],
        r: a[4],
        hp: a[5],
        maxHp: a[6],
        speed: 0,
        dmg: 0,
        hue: a[12],
        big: !!a[13],
        flash: a[14],
        kbx: 0,
        kby: 0,
        dead: false,
        slow: 0,
        lungeCd: 0,
        lungeT: 0,
        shootCd: 0,
        boss: !!a[8],
        minib: !!a[9],
        final: !!a[10],
        phase: a[15],
        fa: a[7],
        elite: a[11] || undefined,
        castleCd: 0,
      };
      (e as any).__nx = a[2];
      (e as any).__ny = a[3];
      g.enemies.push(e);
    } else {
      e.hp = a[5];
      e.maxHp = a[6];
      e.flash = a[14];
      e.phase = a[15];
      e.hue = a[12];
      e.r = a[4];
      (e as any).__nx = a[2];
      (e as any).__ny = a[3];
    }
  }
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    if (!seenE[g.enemies[i].id]) g.enemies.splice(i, 1);
  }
  g.towers = m.tw.map(function (a: any) {
    return { x: a[0], y: a[1], r: 74, tier: a[2], hp: a[2] > 0 ? 1 : 0, maxHp: 1, cd: 0, flash: 0, hitT: 0, rise: 1, aim: Math.PI, kind: a[3] };
  });
  g.traps = m.tr.map(function (a: any) {
    return { x: a[0], y: a[1], t: 0 };
  });
  g.orbs = m.or.map(function (a: any) {
    return { x: a[0], y: a[1], vx: 0, vy: 0, r: a[2] > 8 ? 12 : 7, xp: a[2], hue: Math.max(0, 55 - (55 * Math.min(a[2], 8)) / 8), pk: a[3] };
  });
  g.arrows = m.ar.map(function (a: any) {
    return { x: a[0], y: a[1], vx: 0, vy: 0, dmg: 0, pierce: 0, crit: false, life: 0.2, hits: [], kind: a[2], knock: 0, chain: 0, expl: false, frost: false, lvl: 1 };
  });
  g.slashes = m.sl.map(function (a: any) {
    return { x: a[0], y: a[1], a: a[2], r: a[3], t: 0, dur: 0.22 };
  });
  g.crates = m.cr.map(function (a: any) {
    return { x: a[0], y: a[1], t: 0 };
  });
  g.meteors = m.me.map(function (a: any) {
    return { sx: a[0], sy: a[1], x: a[0], y: a[1], tx: a[2], ty: a[3], t: a[4], dur: a[5], dmg: 0 };
  });
  for (const a of m.tx) {
    let have = false;
    for (const t of g.texts) {
      if (t.x === a[0] && t.y === a[1] && t.text === a[2]) {
        have = true;
        break;
      }
    }
    if (!have) g.texts.push({ x: a[0], y: a[1], text: a[2], hue: a[3], size: a[4], life: 1.6, maxLife: 1.6 });
  }
}

// guest: predikce vlastního pohybu + interpolace světa + odeslání vstupu
function mpGuestTick(g: Game, dt: number, move: Vec, wantDash: boolean): void {
  g.time += dt;
  g.gtime += dt;
  const me = g.players.find(function (p: PlayerRec) {
    return p.local;
  });
  if (me && me.alive) {
    const h = g.hero;
    h.dashCd = Math.max(0, h.dashCd - dt);
    h.invuln = Math.max(0, h.invuln - dt);
    h.slowT = Math.max(0, h.slowT - dt);
    h.shieldT = Math.max(0, h.shieldT - dt);
    const mlen = Math.sqrt(move.x * move.x + move.y * move.y);
    if (mlen > 0.01) h.angle = Math.atan2(move.y, move.x);
    let vx = 0;
    let vy = 0;
    if (wantDash && h.dashCd <= 0) {
      h.dashCd = HERO.dashCd * g.stats.dashMul;
      h.invuln = Math.max(h.invuln, 0.3);
      vx = (mlen > 0.01 ? move.x : Math.cos(h.angle)) * HERO.dashSpeed;
      vy = (mlen > 0.01 ? move.y : Math.sin(h.angle)) * HERO.dashSpeed;
    } else {
      const sp = HERO.speed * (1 + g.stats.speedMul) * (h.slowT > 0 ? 0.55 : 1) * (h.shieldT > 0 ? 0.5 : 1);
      // 🏃 v1.30: stejná jemná interpolace pohybu jako na hostiteli, ať predikce sedí
      const acc = 1 - Math.exp(-dt * 13);
      h.mvx += (move.x - h.mvx) * acc;
      h.mvy += (move.y - h.mvy) * acc;
      vx = h.mvx * sp;
      vy = h.mvy * sp;
    }
    h.x = Math.max(20, Math.min(ARENA_W - 20, h.x + vx * dt));
    h.y = Math.max(MEADOW_TOP, Math.min(MEADOW_BOT, h.y + vy * dt));
    if (h.x > CASTLE_FRONT - 18) h.x = CASTLE_FRONT - 18;
    me.ultCd = Math.max(0, me.ultCd - dt);
    g.ultCd = me.ultCd;
    me.hero.x = h.x;
    me.hero.y = h.y;
    me.hero.hp = h.hp;
    me.hero.angle = h.angle;
  }
  for (const e of g.enemies) {
    const nx = (e as any).__nx;
    if (nx !== undefined && nx !== null) {
      e.x += (nx - e.x) * Math.min(1, dt * 10);
      e.y += ((e as any).__ny - e.y) * Math.min(1, dt * 10);
    }
  }
  for (const pl of g.players) {
    if (pl.local) continue;
    const nx = (pl as any).__nx;
    if (nx !== undefined && nx !== null) {
      pl.hero.x += (nx - pl.hero.x) * Math.min(1, dt * 10);
      pl.hero.y += ((pl as any).__ny - pl.hero.y) * Math.min(1, dt * 10);
    }
  }
  MPNET.inAcc += dt;
  if (MPNET.inAcc >= 0.05) {
    MPNET.inAcc = 0;
    const ult = MPNET.pendUlt;
    const act = MPNET.pendAct;
    MPNET.pendUlt = false;
    MPNET.pendAct = "";
    mpSend({ t: "in", mx: Math.round(move.x * 100) / 100, my: Math.round(move.y * 100) / 100, dash: wantDash ? 1 : 0, ult: ult ? 1 : 0, act: act });
  }
}

// guest chce ultimátum / akci (provede je hostitel)
function mpGuestUlt(): void {
  MPNET.pendUlt = true;
}
function mpGuestAct(act: string): void {
  MPNET.pendAct = act;
}
function initGame(clsId = "archer", sandbox = false, meta: Meta | null = null, diff = 1, daily = false): Game {
  const cls = CLASSES.find((c) => c.id === clsId) || CLASSES[0];
  // 🔄 v1.24: režim mapy z mety - 🏰 hrad (výchozí) nebo 🌾 klasika bez hradu.
  // POZOR: initGame() bez mety (idle scéna za menu) se vyhodnocuje při KAŽDÉM renderu
  // komponenty - rozměry mapy přepínáme jen když přichází meta (skutečný start runu),
  // aby za běhu klasického runu žádný render nepřehodil mapu zpět na hrad
  const classic = !!(meta && meta.classic);
  if (meta) setArenaMode(classic);
  const g: Game = {
    hero: {
      x: classic ? ARENA_W / 2 : ARENA_W - 640,
      y: ARENA_H / 2,
      hp: cls.hp,
      maxHp: cls.hp,
      invuln: 0,
      dashCd: 0,
      dashT: 0,
      stillT: 0,
      dashDir: { x: 1, y: 0 },
      angle: 0,
      slowT: 0,
      poisT: 0,
      invis: 0,
      shieldT: 0,
      mvx: 0,
      mvy: 0,
    },
    weapons: [{ id: cls.weapon, cd: 0.3, lvl: 1 }],
    cls: cls.id,
    sandbox,
    enemies: [],
    arrows: [],
    eBolts: [],
    slashes: [],
    meteors: [],
    planes: [],
    bombs: [],
    crates: [],
    telegraphs: [],
    arena: { x: 0, y: 0, r: 0, active: false },
    castle: { x: ARENA_W - 170, y: ARENA_H / 2, r: 150, hp: 900, maxHp: 900, walls: 0, bows: 0, keep: false, regen: 0, flash: 0, hitT: 0, cd: 0 },
    towers: classic
      ? []
      : [
          { x: 2000, y: 800, r: 74, tier: 0, hp: 0, maxHp: 0, cd: 0, flash: 0, hitT: 0, rise: 1, aim: Math.PI, kind: "guard" },
          { x: 2000, y: 1200, r: 74, tier: 0, hp: 0, maxHp: 0, cd: 0, flash: 0, hitT: 0, rise: 1, aim: Math.PI, kind: "guard" },
          { x: 6200, y: 800, r: 74, tier: 0, hp: 0, maxHp: 0, cd: 0, flash: 0, hitT: 0, rise: 1, aim: Math.PI, kind: "guard" },
          { x: 6200, y: 1200, r: 74, tier: 0, hp: 0, maxHp: 0, cd: 0, flash: 0, hitT: 0, rise: 1, aim: Math.PI, kind: "guard" },
        ],
    coins: 0,
    classic,
    trees: [],
    orbs: [],
    particles: [],
    shocks: [],
    texts: [],
    stars: [],
    stats: {
      dmgMul: cls.dmgMul,
      fireMul: cls.fireMul,
      multishot: 0,
      pierce: 0,
      crit: 0,
      speedMul: cls.speedMul,
      magnetMul: 0,
      armor: cls.armor,
      lifesteal: cls.ls ?? 0,
      home: 0,
      regen: 0,
      critMul: 1,
      dashMul: 1,
      ultCdMul: 1,
    },
    kills: 0,
    nightKills: 0,
    spawnT: 0.5,
    nextId: 1,
    bossKills: 0,
    crownsEarned: 0,
    weaponBonus: 0,
    allWeapons: false,
    nextBoss: 180,
    bossWarned: false,
    minibKills: 0,
    nextMini: 40,
    bossT: 100,
    growT: 10,
    waveT: 30,
    time: 0,
    gtime: 0,
    xp: 0,
    xpMul: 1,
    level: 1,
    need: xpNeed(1),
    pending: 0,
    magT: 0,
    revive: false,
    pactTaken: [],
    turrets: [],
    nextTid: 1,
    tKinds: ["standard"],
    tcfg: { fire: 2.2, dmg: 6, flame: false, wind: false, frost: false },
    crateOpen: false,
    running: false,
    paused: false,
    userPaused: false,
    night: false,
    over: false,
    shake: 0,
    hitStop: 0,
    goldFlash: 0,
    dreadFlash: 0,
    combo: 0,
    comboT: 0,
    comboBest: 0,
    ultCd: 0,
    overT: 0,
    bossIntroT: 0,
    bossIntroName: "",
    weather: "",
    weatherT: 20,
    windA: 0,
    windT: 1,
    diff,
    daily,
    enemySpdMul: 1,
    bossHpMul: 1,
    crateBonus: 0,
    dmgSrc: {},
    opts: meta && meta.opts ? { snd: true, shk: true, nums: true, ...meta.opts } : { snd: true, shk: true, nums: true },
    traps: [],
    towerCdMul: 1,
    coinLuck: 1,
    bloodMoon: false,
    bloodT: 0,
    eventT: 75,
    heartT: 0.4,
    tut: !!(meta && meta.tut !== false),
    trapsPlaced: 0,
    repairs: 0,
    goblinsKilled: 0,
    bloodMoons: 0,
    coinsEarned: 0,
    evolvedN: 0,
    towers4: 0,
    towerKindsArr: [],
    mp: false,
    mpRole: "off",
    players: [],
  };
  for (let i = 0; i < 2160; i++) {
    g.stars.push({ x: Math.random() * ARENA_W, y: Math.random() * ARENA_H, r: 0.6 + Math.random() * 1.4 });
  }
  // 🌲 jehličnaté stromy, keře, houby a kameny po louce - na spáleništi už nic nezelená
  // stezka k bráně a okolí hradby zůstanou volné
  // 🌾 klasika: stromy rozeseté po celé čtvercové louce (jen ne na startu), jako vždycky
  const treeN = classic ? 740 : 480;
  for (let i = 0; i < treeN; i++) {
    const kr = Math.random();
    const k = kr < 0.46 ? 0 : kr < 0.72 ? 1 : kr < 0.86 ? 2 : 3;
    const tx = classic
      ? 50 + Math.random() * (ARENA_W - 100)
      : BURN_X + 60 + Math.random() * (CASTLE_FRONT - BURN_X - 420);
    // 🌳 v1.20: stromy jen v pásu lesa nad a pod loukou
    const ty = classic
      ? 50 + Math.random() * (ARENA_H - 100)
      : Math.random() < 0.5
        ? 24 + Math.random() * (MEADOW_TOP - 48)
        : MEADOW_BOT + 24 + Math.random() * (ARENA_H - MEADOW_BOT - 48);
    // 🏰 volno před hradbami / 🌾 volno kolem startu hrdiny
    if (classic) {
      const cdx = tx - ARENA_W / 2;
      const cdy = ty - ARENA_H / 2;
      if (cdx * cdx + cdy * cdy < 150 * 150) continue;
    } else if (tx > CASTLE_FRONT - 260) continue;
    g.trees.push({
      x: tx,
      y: ty,
      r: k === 0 ? 22 + Math.random() * 14 : k === 2 ? 6 + Math.random() * 3 : k === 3 ? 8 + Math.random() * 6 : 10 + Math.random() * 6,
      k,
      rn: Math.random(),
    });
  }
  // 🌱 trvalé bonusy ze stromu dovedností + uložené nastavení
  if (meta) {
    for (const tn of TREE_ALL) {
      const tl = meta.tree?.[tn.id] || 0;
      if (tl > 0) tn.apply(g, tl);
    }
  }
  // 👥 v1.28: místní hráč = první záznam v seznamu hráčů. Objekty (hero/stats/weapons)
  // aliasují g.*, takže všechen singleplayer kód běží beze změn; primitiva drží
  // v synchronu mpSwapIn/mpSwapOut. Na guestovi se id přepíše na jeho slot ("go").
  g.players = [
    {
      id: "h",
      name: "",
      cls: cls.id,
      local: true,
      ready: true,
      hero: g.hero,
      stats: g.stats,
      weapons: g.weapons,
      xp: g.xp,
      level: g.level,
      need: g.need,
      pending: g.pending,
      ultCd: g.ultCd,
      revive: g.revive,
      tKinds: g.tKinds,
      allWeapons: g.allWeapons,
      weaponBonus: g.weaponBonus,
      alive: true,
      respawnT: 0,
      input: { mx: 0, my: 0, dash: false, ult: false, act: "" },
      cards: null,
      cratePending: false,
      kills: 0,
      seedBonus: g.seedBonus || 1,
    },
  ];
  return g;
}

const UPGRADE_POOL: Upgrade[] = [
  // --- COMMON ---
  {
    id: "firerate",
    emoji: "⚡",
    name: "Rychlá ruka",
    desc: "+18% kadence střelby",
    rarity: 0,
    apply: (g) => {
      g.stats.fireMul += 0.18;
    },
  },
  {
    id: "dmg",
    emoji: "💪",
    name: "Silný nátěh",
    desc: "+25% poškození",
    rarity: 0,
    apply: (g) => {
      g.stats.dmgMul += 0.25;
    },
  },
  {
    id: "hp",
    emoji: "❤️",
    name: "Železné zdraví",
    desc: "+20 max HP a plné vyléčení",
    rarity: 0,
    apply: (g) => {
      g.hero.maxHp += 20;
      g.hero.hp = g.hero.maxHp;
    },
  },
  {
    id: "speed",
    emoji: "👟",
    name: "Rychlé nohy",
    desc: "+12% rychlost pohybu",
    rarity: 0,
    apply: (g) => {
      g.stats.speedMul += 0.12;
    },
  },
  {
    id: "magnet",
    emoji: "🧲",
    name: "Runa přitažlivosti",
    desc: "+45% dosah sběru XP",
    rarity: 0,
    apply: (g) => {
      g.stats.magnetMul += 0.45;
    },
  },
  {
    id: "armor",
    emoji: "🛡️",
    name: "Želví krunýř",
    desc: "-12 % přijímaného poškození",
    rarity: 0,
    apply: (g) => {
      g.stats.armor += 0.12;
    },
  },
  // --- RARE ---
  {
    id: "multishot",
    emoji: "🏹",
    name: "Více střel",
    desc: "+1 projektil na výstřel (brokovnice/kulomet +2)",
    rarity: 1,
    apply: (g) => {
      g.stats.multishot += 1;
    },
  },
  {
    id: "pierce",
    emoji: "💠",
    name: "Průrazný hrot",
    desc: "Projektily projdou +1 nepřítelem",
    rarity: 1,
    apply: (g) => {
      g.stats.pierce += 1;
    },
  },
  {
    id: "crit",
    emoji: "🎯",
    name: "Zásah do černého",
    desc: "+10% šance na dvojnásobné poškození",
    rarity: 1,
    apply: (g) => {
      g.stats.crit += 0.1;
    },
  },
  {
    id: "home",
    emoji: "🧿",
    name: "Naváděcí runa",
    desc: "Projektily se samy přitáčí k nepřátelům (+10 % navádění)",
    rarity: 2,
    avail: (g) => g.stats.home < 1,
    apply: (g) => {
      g.stats.home = Math.min(1, g.stats.home + 0.1);
    },
  },
  {
    id: "w_bow",
    emoji: "🏹",
    name: "Luk",
    desc: "Zbraň",
    rarity: 1,
    avail: (g) => weaponAvail(g, "bow"),
    apply: (g) => addWeapon(g, "bow"),
  },
  {
    id: "w_darts",
    emoji: "🎯",
    name: "Vrhač šipek",
    desc: "Zbraň",
    rarity: 1,
    avail: (g) => weaponAvail(g, "darts"),
    apply: (g) => addWeapon(g, "darts"),
  },
  {
    id: "w_pistol",
    emoji: "🎖️",
    name: "Pistole",
    desc: "Zbraň",
    rarity: 1,
    avail: (g) => weaponAvail(g, "pistol"),
    apply: (g) => addWeapon(g, "pistol"),
  },
  {
    id: "w_shuriken",
    emoji: "✴️",
    name: "Šuriken",
    desc: "Zbraň",
    rarity: 1,
    avail: (g) => weaponAvail(g, "shuriken"),
    apply: (g) => addWeapon(g, "shuriken"),
  },
  // --- SUPER RARE ---
  {
    id: "dmg2",
    emoji: "💥",
    name: "Demoliční síla",
    desc: "+50% poškození",
    rarity: 2,
    apply: (g) => {
      g.stats.dmgMul += 0.5;
    },
  },
  {
    id: "crit2",
    emoji: "🎯",
    name: "Mistrovský zásah",
    desc: "+15% šance na kritický zásah",
    rarity: 2,
    apply: (g) => {
      g.stats.crit += 0.15;
    },
  },
  {
    id: "w_knives",
    emoji: "🔪",
    name: "Vrhací nože",
    desc: "Zbraň",
    rarity: 2,
    avail: (g) => weaponAvail(g, "knives"),
    apply: (g) => addWeapon(g, "knives"),
  },
  {
    id: "w_sword",
    emoji: "⚔️",
    name: "Meč",
    desc: "Zbraň",
    rarity: 3,
    avail: (g) => weaponAvail(g, "sword"),
    apply: (g) => addWeapon(g, "sword"),
  },
  {
    id: "w_fireball",
    emoji: "🔥",
    name: "Ohnivá koule",
    desc: "Zbraň",
    rarity: 2,
    avail: (g) => weaponAvail(g, "fireball"),
    apply: (g) => addWeapon(g, "fireball"),
  },
  {
    id: "clover",
    emoji: "🍀",
    name: "Čtyřlístek",
    desc: "+5 % crit, +10 % rychlost, +10 % sběr XP",
    rarity: 2,
    magic: true,
    apply: (g) => {
      g.stats.crit += 0.05;
      g.stats.speedMul += 0.1;
      g.stats.magnetMul += 0.1;
    },
  },
  // --- EPIC ---
  {
    id: "multi2",
    emoji: "🌀",
    name: "Dvojitá salva",
    desc: "+2 projektily na výstřel",
    rarity: 3,
    apply: (g) => {
      g.stats.multishot += 2;
    },
  },
  {
    id: "fire2",
    emoji: "⚡",
    name: "Bleskové instinkty",
    desc: "+40% kadence střelby",
    rarity: 3,
    apply: (g) => {
      g.stats.fireMul += 0.4;
    },
  },
  {
    id: "pierce2",
    emoji: "💠",
    name: "Titánové ostří",
    desc: "+2 průrazy navíc",
    rarity: 3,
    apply: (g) => {
      g.stats.pierce += 2;
    },
  },
  {
    id: "w_shotgun",
    emoji: "🔫",
    name: "Brokovnice",
    desc: "Zbraň",
    rarity: 3,
    avail: (g) => weaponAvail(g, "shotgun"),
    apply: (g) => addWeapon(g, "shotgun"),
  },
  {
    id: "vampiric",
    emoji: "🩸",
    name: "Upírská kletba",
    desc: "+0,6 HP za každého zabitého nepřítele",
    rarity: 3,
    magic: true,
    apply: (g) => {
      g.stats.lifesteal += 0.6;
    },
  },
  {
    id: "w_frost",
    emoji: "❄️",
    name: "Mrazivá koule",
    desc: "Zbraň",
    rarity: 3,
    avail: (g) => weaponAvail(g, "frost"),
    apply: (g) => addWeapon(g, "frost"),
  },
  {
    id: "w_flamethrower",
    emoji: "🔥",
    name: "Plamenomet",
    desc: "Zbraň",
    rarity: 3,
    avail: (g) => weaponAvail(g, "flamethrower"),
    apply: (g) => addWeapon(g, "flamethrower"),
  },
  // --- MYTHIC ---
  {
    id: "dragonblood",
    emoji: "🐉",
    name: "Dračí krev",
    desc: "+60% poškození",
    rarity: 4,
    magic: true,
    apply: (g) => {
      g.stats.dmgMul += 0.6;
    },
  },
  {
    id: "dragonscales",
    emoji: "🛡️",
    name: "Dračí šupiny",
    desc: "+60 max HP a plné vyléčení",
    rarity: 4,
    apply: (g) => {
      g.hero.maxHp += 60;
      g.hero.hp = g.hero.maxHp;
    },
  },
  {
    id: "royalmagnet",
    emoji: "👑",
    name: "Král arény",
    desc: "+100% dosah sběru XP",
    rarity: 4,
    apply: (g) => {
      g.stats.magnetMul += 1.0;
    },
  },
  {
    id: "berserk",
    emoji: "🗡️",
    name: "Berserk",
    desc: "+35 % poškození a +20 % kadence",
    rarity: 4,
    apply: (g) => {
      g.stats.dmgMul += 0.35;
      g.stats.fireMul += 0.2;
    },
  },
  {
    id: "w_lightning",
    emoji: "⚡",
    name: "Řetězový blesk",
    desc: "Zbraň",
    rarity: 4,
    avail: (g) => weaponAvail(g, "lightning"),
    apply: (g) => addWeapon(g, "lightning"),
  },
  {
    id: "falconeye",
    emoji: "🦅",
    name: "Sokolí oko",
    desc: "+25 % šance na kritický zásah",
    rarity: 4,
    apply: (g) => {
      g.stats.crit += 0.25;
    },
  },
  {
    id: "windrunner",
    emoji: "🌪️",
    name: "Zadní vítr",
    desc: "+30 % rychlosti pohybu",
    rarity: 4,
    apply: (g) => {
      g.stats.speedMul += 0.3;
    },
  },
  {
    id: "piercingforce",
    emoji: "🎯",
    name: "Průrazná síla",
    desc: "+1 průraz a +15 % poškození",
    rarity: 4,
    apply: (g) => {
      g.stats.pierce += 1;
      g.stats.dmgMul += 0.15;
    },
  },
  // --- LEGENDARY ---
  {
    id: "w_mg",
    emoji: "⚙️",
    name: "Kulomet",
    desc: "Zbraň",
    rarity: 5,
    avail: (g) => weaponAvail(g, "mg") && g.level >= 8,
    apply: (g) => addWeapon(g, "mg"),
  },
  {
    id: "titanstrength",
    emoji: "💪",
    name: "Titánova síla",
    desc: "+100 % poškození",
    rarity: 5,
    apply: (g) => {
      g.stats.dmgMul += 1.0;
    },
  },
  {
    id: "quickhands",
    emoji: "🌀",
    name: "Bleskové ruce",
    desc: "+60 % rychlosti střelby",
    rarity: 5,
    apply: (g) => {
      g.stats.fireMul += 0.6;
    },
  },
  {
    id: "projectilerain",
    emoji: "🌧️",
    name: "Déšť projektilů",
    desc: "+3 projektily u všech zbraní",
    rarity: 5,
    apply: (g) => {
      g.stats.multishot += 3;
    },
  },
  // --- ULTRA LEGENDARY ---
  {
    id: "phoenix",
    emoji: "🌈",
    name: "Fénixovo peří",
    desc: "Při smrti tě jednou oživí s 50 % HP",
    rarity: 6,
    magic: true,
    avail: (g) => !g.revive && g.level >= 12,
    apply: (g) => {
      g.revive = true;
    },
  },
  {
    id: "zeusbolt",
    emoji: "⚡",
    name: "Zeusův blesk",
    desc: "+2 projektily, +2 průraz a +40 % poškození",
    rarity: 6,
    magic: true,
    apply: (g) => {
      g.stats.multishot += 2;
      g.stats.pierce += 2;
      g.stats.dmgMul += 0.4;
    },
  },
  {
    id: "mastergrail",
    emoji: "🏆",
    name: "Mistrův grál",
    desc: "Všechny zbraně +1 úroveň",
    rarity: 6,
    avail: (g) => g.weapons.some((w) => w.lvl < 5),
    apply: (g) => {
      for (const w of g.weapons) {
        if (w.lvl < 5) {
          w.lvl += 1;
          if (w.lvl >= 5) {
            const def = WEAPONS[w.id];
            addText(g, g.hero.x, g.hero.y - 40, `⭐ ${def.emoji} ${def.name} ULTIMÁTNÍ!`, 290, 16);
          }
        }
      }
    },
  },
  {
    id: "divineguard",
    emoji: "🕊️",
    name: "Božská ochrana",
    desc: "+20 % panceru, +100 max HP a plné vyléčení",
    rarity: 6,
    apply: (g) => {
      g.stats.armor = Math.min(0.7, g.stats.armor + 0.2);
      g.hero.maxHp += 100;
      g.hero.hp = g.hero.maxHp;
    },
  },
  // 🩸 ODVÁŽNÉ PAKTY - obří posílení, ale každé s kletbou; každé jen jednou za run
  {
    id: "pact_blood",
    emoji: "🩸",
    name: "Krvavý pakt",
    desc: "+25 % poškození a +1 HP za každý kill, ale -20 % max HP",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_blood"),
    apply: (g) => {
      g.pactTaken.push("pact_blood");
      g.stats.dmgMul += 0.25;
      g.stats.lifesteal += 1;
      g.hero.maxHp = Math.max(20, Math.round(g.hero.maxHp * 0.8));
      g.hero.hp = Math.min(g.hero.hp, g.hero.maxHp);
    },
  },
  {
    id: "pact_chaos",
    emoji: "🎰",
    name: "Pakt šílence",
    desc: "+1 projektil na každý výstřel, ale -15 % rychlosti a o 10 % slabší zbroj",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_chaos"),
    apply: (g) => {
      g.pactTaken.push("pact_chaos");
      g.stats.multishot += 1;
      g.stats.speedMul *= 0.85;
      g.stats.armor *= 0.9;
    },
  },
  {
    id: "pact_phoenix",
    emoji: "🔥",
    name: "Fénixův pakt",
    desc: "Poprvé tě zabijí, ožiješ s plným HP - ale sbíráš o 20 % méně XP",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_phoenix") && !g.revive,
    apply: (g) => {
      g.pactTaken.push("pact_phoenix");
      g.revive = true;
      g.xpMul *= 0.8;
    },
  },
  {
    id: "pact_titan",
    emoji: "🏔️",
    name: "Pakt titána",
    desc: "+40 % max HP (hned se vyléčíš) a +10 % zbroje, ale -12 % poškození",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_titan"),
    apply: (g) => {
      g.pactTaken.push("pact_titan");
      g.hero.maxHp = Math.round(g.hero.maxHp * 1.4);
      g.hero.hp = g.hero.maxHp;
      g.stats.armor += 0.1;
      g.stats.dmgMul *= 0.88;
    },
  },
  {
    id: "pact_glass",
    emoji: "🪞",
    name: "Pakt skla",
    desc: "+80 % poškození, ale -40 % max HP",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_glass"),
    apply: (g) => {
      g.pactTaken.push("pact_glass");
      g.stats.dmgMul += 0.8;
      g.hero.maxHp = Math.max(30, Math.round(g.hero.maxHp * 0.6));
      g.hero.hp = Math.min(g.hero.hp, g.hero.maxHp);
      playSfx(g, "glass");
    },
  },
  {
    id: "pact_hoard",
    emoji: "🫙",
    name: "Pakt sběratele",
    desc: "+100 % XP, ale nepřátelé jsou o 25 % rychlejší",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_hoard"),
    apply: (g) => {
      g.pactTaken.push("pact_hoard");
      g.xpMul *= 2;
      g.enemySpdMul *= 1.25;
    },
  },
  {
    id: "pact_hunter",
    emoji: "🏹",
    name: "Pakt lovce",
    desc: "Bossové padají s 3 bednami a elitní vlny přicházejí častěji, ale bossové mají +30 % HP",
    rarity: 5,
    avail: (g) => !g.pactTaken.includes("pact_hunter"),
    apply: (g) => {
      g.pactTaken.push("pact_hunter");
      g.bossHpMul *= 1.3;
    },
  },
  // ⚙️ TURETKY (jen inženýr) - vylepšení autonomních turetek
  {
    id: "turret_flame",
    emoji: "🔥",
    name: "Plamenomety",
    desc: "Turetky střílí souvislé proudy plamenů (rychleji, na blízko)",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tcfg.flame,
    apply: (g) => {
      g.tcfg.flame = true;
    },
  },
  {
    id: "turret_wind",
    emoji: "🌪️",
    name: "Větrné turetky",
    desc: "Turetky navíc poryvem větru odhazují nepřátele od sebe",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tcfg.wind,
    apply: (g) => {
      g.tcfg.wind = true;
    },
  },
  {
    id: "turret_frost",
    emoji: "❄️",
    name: "Mrazivé turetky",
    desc: "Střely turetek navíc zpomalí nepřátele",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tcfg.frost,
    apply: (g) => {
      g.tcfg.frost = true;
    },
  },
  {
    id: "turret_tesla",
    emoji: "⚡",
    name: "Tesla turetky",
    desc: "Nový druh: turetky střílí řetězové blesky, které přeskakují na další nepřátele",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tKinds.includes("tesla"),
    apply: (g) => {
      g.tKinds.push("tesla");
      addText(g, g.hero.x, g.hero.y - 44, "⚡ NOVÝ DRUH TURETKY!", 60, 16);
    },
  },
  {
    id: "turret_sniper",
    emoji: "🎯",
    name: "Ostřelovací turetky",
    desc: "Nový druh: obří dosah a ráže, střela probodne řadu nepřátel",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tKinds.includes("sniper"),
    apply: (g) => {
      g.tKinds.push("sniper");
      addText(g, g.hero.x, g.hero.y - 44, "🎯 NOVÝ DRUH TURETKY!", 60, 16);
    },
  },
  {
    id: "turret_mortar",
    emoji: "💣",
    name: "Minometné turetky",
    desc: "Nový druh: vrhají granáty s plošnou explozí do davu",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tKinds.includes("mortar"),
    apply: (g) => {
      g.tKinds.push("mortar");
      addText(g, g.hero.x, g.hero.y - 44, "💣 NOVÝ DRUH TURETKY!", 60, 16);
    },
  },
  {
    id: "turret_scatter",
    emoji: "🔱",
    name: "Brokovnicové turetky",
    desc: "Nový druh: na blízko rozstřílí vějíř tří nábojů",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tKinds.includes("scatter"),
    apply: (g) => {
      g.tKinds.push("scatter");
      addText(g, g.hero.x, g.hero.y - 44, "🔱 NOVÝ DRUH TURETKY!", 60, 16);
    },
  },
  {
    id: "turret_laser",
    emoji: "☄️",
    name: "Laserové turetky",
    desc: "Nový druh: rychlé paprsky proříznou celé řady nepřátel",
    rarity: 3,
    avail: (g) => g.cls === "engineer" && !g.tKinds.includes("laser"),
    apply: (g) => {
      g.tKinds.push("laser");
      addText(g, g.hero.x, g.hero.y - 44, "☄️ NOVÝ DRUH TURETKY!", 60, 16);
    },
  },
  {
    id: "turret_plasma",
    emoji: "💥",
    name: "PLAZMOVÁ TURETKA",
    desc: "ULTIMÁTNÍ druh: plazmové koule s explozí. Všechny položené turetky se přestaví!",
    rarity: 6,
    avail: (g) =>
      g.cls === "engineer" &&
      !g.tKinds.includes("plasma") &&
      ["tesla", "sniper", "mortar", "scatter", "laser"].every((k) => g.tKinds.includes(k)),
    apply: (g) => {
      g.tKinds.push("plasma");
      for (const tu of g.turrets) tu.type = "plasma";
      burst(g, g.hero.x, g.hero.y, 26, 300, 40);
      addText(g, g.hero.x, g.hero.y - 48, "💥 ULTIMÁTNÍ PLAZMOVÁ TURETKA!", 80, 20);
      g.shake = Math.max(g.shake, 6);
    },
  },
  {
    id: "turret_rate",
    emoji: "⚡",
    name: "Přetážené motory",
    desc: "+60 % kadence všech turetek (lze opakovat)",
    rarity: 2,
    avail: (g) => g.cls === "engineer",
    apply: (g) => {
      g.tcfg.fire *= 1.6;
    },
  },
  {
    id: "turret_dmg",
    emoji: "🎯",
    name: "Silnější ráže",
    desc: "+60 % poškození všech turetek (lze opakovat)",
    rarity: 2,
    avail: (g) => g.cls === "engineer",
    apply: (g) => {
      g.tcfg.dmg *= 1.6;
    },
  },
  {
    id: "evolve",
    emoji: "✨",
    name: "Evoluce zbraně",
    desc: "Zbraň na 5. úrovni získá EVOLUCI: +50 % dmg a +1 průraznost",
    rarity: 3,
    avail: (g) => g.weapons.some((w) => w.lvl >= 5 && !w.ev),
    apply: (g) => {
      for (const w of g.weapons) {
        if (w.lvl >= 5 && !w.ev) {
          w.ev = true;
          g.evolvedN += 1;
          addText(g, g.hero.x, g.hero.y - 64, `✨ ${WEAPONS[w.id].emoji} EVOLUCE!`, 45, 20);
          playSfx(g, "fanfare");
          g.shake = Math.max(g.shake, 5);
          break;
        }
      }
    },
  },
];

function killEnemy(g: Game, e: Enemy): void {
  // ☠️ kostlivec - poprvé se po "smrti" znovu složí z kostí (jednou za život)
  if (e.kind === 14 && !e.revived && !e.boss && !e.minib) {
    e.revived = true;
    e.hp = Math.round(e.maxHp * 0.45);
    e.flash = 0.15;
    burst(g, e.x, e.y, 12, 0, 150);
    addText(g, e.x, e.y - e.r - 12, "☠️ ZNOVU POVSTÁVÁ!", 0, 15);
    g.shake = Math.max(g.shake, 3);
    return;
  }
  e.dead = true;
  g.kills += 1;
  // 🧨 pokladní skřítek - vysype celou mošnu
  if (e.kind === 20) {
    g.goblinsKilled += 1;
    const gc = 10 + Math.floor(Math.random() * 6);
    g.coins += gc;
    g.coinsEarned += gc;
    addText(g, e.x, e.y - e.r - 30, `🪙 +${gc}!`, 45, 18);
    burst(g, e.x, e.y, 16, 45, 190);
    playSfx(g, "coin");
    g.shake = Math.max(g.shake, 3);
  }
  // 🪙 peníze za hlídku: každé druhé zabití vysype jeden peníz (jen v hradovém režimu)
  if (!g.classic && (g.kills % 2 === 0 || Math.random() < g.coinLuck - 1)) {
    g.coins += 1;
    g.coinsEarned += 1;
    addText(g, e.x, e.y - e.r - 26, "🪙 +1", 40, 14);
  }
  if (g.night) g.nightKills += 1;
  if (g.stats.lifesteal > 0) {
    g.hero.hp = Math.min(g.hero.maxHp, g.hero.hp + g.stats.lifesteal);
  }
  // 🔥 combo - řetěz killů zvyšuje dmg i XP, rozpadne se po 3 s bez zabití
  g.combo += 1;
  g.comboT = 3;
  g.comboBest = Math.max(g.comboBest, g.combo);
  if (g.combo % 5 === 0) {
    addText(g, e.x, e.y - e.r - 22, `🔥 COMBO ×${g.combo}!`, 25, 15);
    playSfx(g, "combo");
  }
  // 🔥 FEVER - při kombu 15 se rozjede hype režim: fanfára, zlatá vlna a fever hudba
  if (g.combo === 15) {
    addText(g, g.hero.x, g.hero.y - 40, "🔥 FEVER MODE! 🔥", 45, 21);
    shock(g, g.hero.x, g.hero.y, 220, 45, 0.55, 9, 0.28);
    playSfx(g, "fever");
  }
  // 🌟 každé desáté combo vystřelí zlatý prstenec kolem hrdiny
  if (g.combo > 0 && g.combo % 10 === 0) shock(g, g.hero.x, g.hero.y, 150, 45, 0.4, 6, 0.18);
  playSfx(g, "kill");
  // 💥 elitní vlastnost "boom" - korunka vybuchne a zraní i tebe
  if (e.elite === "boom" && !e.boss && !e.minib) {
    burst(g, e.x, e.y, 18, 25, 240);
    playSfx(g, "boom");
    const boomH = mpNearHero(g, e.x, e.y) || g.hero;
    if (dist2(e.x, e.y, boomH.x, boomH.y) < 130 * 130 && boomH.invuln <= 0) damageHero(g, Math.round(e.dmg * 0.8), boomH);
  }
  // 🫧 rozpuk: po smrti se rozpadne na tři menší kopie - ale už jen JEDNOU generaci
  // (děti i princové dostanou noSplit, ať se lavina nerozmnoží exponenciálně)
  if (e.kind === 18 && !e.boss && !e.minib && !e.noSplit) {
    for (let s = 0; s < 3; s++) {
      const shp = Math.max(8, e.maxHp * 0.3);
      g.enemies.push({
        id: g.nextId++,
        x: e.x + (s - 1) * 14,
        y: e.y + (s - 1) * 8,
        r: 14,
        hp: shp,
        maxHp: shp,
        speed: 78,
        dmg: Math.max(6, Math.round(e.dmg * 0.5)),
        hue: 300,
        big: false,
        flash: 0,
        kbx: 0,
        kby: 0,
        dead: false,
        kind: 18,
        noSplit: true,
        slow: 0,
        lungeCd: 1,
        lungeT: 0,
        shootCd: 1,
        boss: false,
        minib: false,
        final: false,
        phase: 1,
      });
    }
    addText(g, e.x, e.y - 20, "🫧🫧🫧", 300, 13);
  }
  if (e.boss) {
    // boss upustí bednu s 5 upgrady (finální boss hned dvě!); pakt lovce přidá třetí
    g.bossKills += 1;
    g.hitStop = 0.14;
    burst(g, e.x, e.y, e.final ? 60 : 40, 350, 300);
    // 💥 pád bosse otřese celou loukou - trojitá vlna v barvě bosse
    shock(g, e.x, e.y, e.final ? 560 : 420, e.hue, 0.8, 14, 0.3);
    shock(g, e.x, e.y, 260, 48, 0.6, 8, 0.2);
    shock(g, e.x, e.y, 130, 0, 0.4, 5, 0.25);
    g.shake = e.final ? 18 : 14;
    // 🏆 zlatý záblesk přes celou obrazovku - pád bosse musí být vidět na orbitek
    g.goldFlash = 1;
    playSfx(g, "boom");
    // 🎺 hrdinná fanfára - pád bosse musí znít jako vítězství
    playSfx(g, "fanfare");
    g.crates.push({ x: e.x, y: e.y, t: 0 });
    if (e.final) g.crates.push({ x: e.x + 40, y: e.y + 24, t: 0 });
    if (g.pactTaken.includes("pact_hunter")) g.crates.push({ x: e.x - 40, y: e.y - 20, t: 0 });
    // 👑 finální boss padl = koruna do stromu dovedností
    if (e.final && !g.sandbox) {
      g.crownsEarned += 1;
      addText(g, e.x, e.y - 78, "👑 +1 KORUNA!", 52, 24);
    }
    addText(g, e.x, e.y - 44, e.final ? "☠️ FINÁLNÍ BOSS PADL! 2× 📦" : "📦 BEDNA!", 48, e.final ? 24 : 20);
    for (let i = 0; i < (e.final ? 12 : 8); i++) {
      spawnOrb(g, e.x + (Math.random() - 0.5) * 70, e.y + (Math.random() - 0.5) * 70, Math.round((3 + Math.floor(e.maxHp / 500)) * 1.5625));
    }
    spawnOrb(g, e.x, e.y, 0, 1);
    // bossové občas upustí i bombu či magnet
    if (Math.random() < 0.35) spawnOrb(g, e.x - 30, e.y + 10, 0, 2);
    if (Math.random() < 0.35) spawnOrb(g, e.x + 34, e.y + 16, 0, 3);
    // 🫧 rozpuk král drží slovo: i po smrti se rozpadne na tři prince
    if (e.kind === 18) {
      for (let s = 0; s < 3; s++) {
        const shp = Math.max(14, e.maxHp * 0.06);
        g.enemies.push({
          id: g.nextId++,
          x: e.x + (s - 1) * 26,
          y: e.y + (s - 1) * 14,
          r: 15,
          hp: shp,
          maxHp: shp,
          speed: 70,
          dmg: Math.max(8, Math.round(e.dmg * 0.4)),
          hue: 300,
          big: false,
          flash: 0,
          kbx: 0,
          kby: 0,
          dead: false,
          kind: 18,
          noSplit: true,
          slow: 0,
          lungeCd: 1,
          lungeT: 0,
          shootCd: 1,
          boss: false,
          minib: false,
          final: false,
          phase: 1,
        });
      }
      addText(g, e.x, e.y - 20, "🫧🫧🫧", 300, 13);
    }
    // pokud už nežije žádný jiný boss, aréna padá
    let anyBoss = false;
    for (const e2 of g.enemies) {
      if (!e2.dead && e2.boss) {
        anyBoss = true;
        break;
      }
    }
    if (!anyBoss) {
      g.arena.active = false;
      g.telegraphs.length = 0;
    }
    return;
  }
  if (e.minib) {
    // mini-boss - hojné odměny, ale bez bedny
    burst(g, e.x, e.y, 26, e.hue, 220);
    g.shake = 7;
    g.hitStop = 0.07;
    g.minibKills += 1;
    playSfx(g, "kill");
    addText(g, e.x, e.y - 40, "✨ MINI-BOSS!", 48, 18);
    for (let i = 0; i < 6; i++) {
      spawnOrb(g, e.x + (Math.random() - 0.5) * 60, e.y + (Math.random() - 0.5) * 60, Math.round((2 + Math.floor(e.maxHp / 40)) * 1.5625));
    }
    spawnOrb(g, e.x, e.y, 0, 1);
    // mini-boss občas upustí bombu či magnet
    if (Math.random() < 0.15) spawnOrb(g, e.x - 24, e.y + 8, 0, 2);
    if (Math.random() < 0.15) spawnOrb(g, e.x + 24, e.y + 12, 0, 3);
    return;
  }
  // 🎨 druhová barevná smrt - kosti, střepy ledu, plameny, zelené lístky
  const KILL_FX: Record<number, [number, number]> = { 14: [220, 8], 15: [25, 10], 16: [195, 10], 17: [145, 10], 18: [300, 8], 19: [100, 8], 12: [55, 6], 13: [30, 6] };
  const kfx = KILL_FX[e.kind];
  if (kfx) burst(g, e.x, e.y, kfx[1], kfx[0], 190);
  burst(g, e.x, e.y, e.big ? 18 : 10, e.hue, 160);
  // rozpulc se rozpadne na dva malé slizouny
  if (e.kind === 8 && !e.boss) {
    for (let s = 0; s < 2; s++) {
      const shp = Math.max(6, e.maxHp * 0.3);
      g.enemies.push({
        id: g.nextId++,
        x: e.x + (s === 0 ? -12 : 12),
        y: e.y + (s - 0.5) * 14,
        r: 9,
        hp: shp,
        maxHp: shp,
        speed: 88,
        dmg: Math.max(6, Math.round(e.dmg * 0.6)),
        hue: 300,
        big: false,
        flash: 0,
        kbx: 0,
        kby: 0,
        dead: false,
        kind: 0,
        slow: 0,
        lungeCd: 1,
        lungeT: 0,
        shootCd: 1,
        boss: false,
        minib: false,
        final: false,
        phase: 1,
      });
    }
    addText(g, e.x, e.y - 20, "🫧🫧", 300, 13);
  }
  const drops = e.big ? 4 : 1 + (Math.random() < 0.5 ? 1 : 0);
  // 💡 silnější nepřítel = víc XP (POZOR: maxHp roste s časem, takže pozdější vlny vydělávají víc)
  const orbXp = Math.round((1 + Math.floor(e.maxHp / 20)) * 1.5625); // v1.23: +25 % XP · v1.28: dalších +25 %
  for (let i = 0; i < drops; i++) {
    spawnOrb(g, e.x + (Math.random() - 0.5) * 24, e.y + (Math.random() - 0.5) * 24, orbXp);
  }
  // vzácné dropy - všechno s malým droprate
  const roll = Math.random();
  if (roll < 0.02) {
    spawnOrb(g, e.x, e.y, 0, 2); // 💣 bomba
  } else if (roll < 0.04) {
    spawnOrb(g, e.x, e.y, 0, 3); // 🧲 magnet
  } else if (roll < 0.1) {
    spawnOrb(g, e.x, e.y, 0, 1); // ❤️ srdíčko
  }
}

// poškození hrdiny se zbrojí, fénixem a smrtí
function damageHero(g: Game, dmg: number, hh?: HeroUnit): void {
  // 👥 v multiplayeru může rána zasáhnout i hrdinu spoluhráče: kontext se na něj
  // přepne, projede stávající kód a pak se vrátí zpět (funguje i zanořeně)
  const prevCur = MP_CUR;
  const tgtPl = hh && hh !== g.hero ? mpFindPl(g, hh) : null;
  if (tgtPl) mpSwapIn(g, tgtPl);
  const h = hh || g.hero;
  // 🌙 v noci útočí nepřátelé o polovinu silněji
  const real = dmg * (g.night ? 1.5 : 1);
  // 🛡️ Železná disciplína (rytíř) - vestoj přes 0,25 s: rány přichází o 40 % slabší
  const braced = g.cls === "knight" && (h.stillT ?? 0) > 0.25;
  if (braced) burst(g, h.x, h.y, 6, 210, 130);
  // 🛡️ zbroj pohltí část rány - floating text ukáže skutečnou ztrátu HP
  const after = real * (1 - Math.min(0.7, g.stats.armor + (braced ? 0.4 : 0)));
  h.hp -= after;
  h.invuln = 0.9;
  g.shake = Math.max(g.shake, 6);
  playSfx(g, "hurt");
  burst(g, h.x, h.y, 10, 0, 150);
  addText(g, h.x, h.y - 24, `-${Math.round(after)}`, 0, 17);
  if (h.hp <= 0) {
    if (g.revive) {
      // 🌈 Fénixovo peří - jednorázové oživení
      g.revive = false;
      h.hp = Math.ceil(h.maxHp * 0.5);
      h.invuln = 2.5;
      g.shake = 12;
      addText(g, h.x, h.y - 34, "🌈 FÉNIX! OŽIVUJI", 330, 18);
      burst(g, h.x, h.y, 24, 330, 220);
      burst(g, h.x, h.y, 16, 48, 180);
    } else {
      h.hp = 0;
      const dpl = MP_CUR || mpFindPl(g, h);
      if (g.mp && dpl) {
        // 👥 v multiplayeru smrt neznamená konec - hráč se za 12 s probudí u brány
        dpl.alive = false;
        dpl.respawnT = 12;
        addText(g, h.x, h.y - 40, `💀 ${dpl.name || "Hráč"} padl!`, 0, 18);
        g.shake = 16;
        burst(g, h.x, h.y, 30, 140, 240);
      } else {
        g.over = true;
        g.running = false;
        g.shake = 16;
        burst(g, h.x, h.y, 30, 140, 240);
      }
    }
  }
  if (tgtPl) {
    mpSwapOut(g);
    if (prevCur && prevCur !== tgtPl) mpSwapIn(g, prevCur);
  }
}

// 🏰 rána do hradby - hrad drží, dokud jeho HP neklesne na nulu; pak běh končí
function damageCastle(g: Game, dmg: number): void {
  const c = g.castle;
  if (c.hp <= 0) return; // dobořený hrad už necouvá
  c.hp -= dmg;
  c.flash = 0.16;
  c.hitT = Math.max(c.hitT, 3);
  g.shake = Math.max(g.shake, 2.5);
  playSfx(g, "castle");
  if (c.hp <= 0) {
    c.hp = 0;
    g.over = true;
    g.running = false;
    g.shake = 22;
    addText(g, c.x, c.y - 210, "🏰 HRAD PADL!", 0, 34);
    burst(g, c.x, c.y - 60, 42, 25, 260);
    burst(g, c.x, c.y + 40, 30, 0, 220);
    playSfx(g, "boss");
  } else if (Math.random() < 0.04) {
    addText(g, c.x + (Math.random() - 0.5) * 80, c.y - 170, "⚠️ HRAD POD ÚTOKEM!", 10, 20);
  }
}

// 🗼 věž nejblíž hrdinovi (na dosah ruky)
function towerNear(g: Game): Tower | null {
  let best: Tower | null = null;
  let bds = 220 * 220;
  for (const tw of g.towers) {
    const d2 = dist2(g.hero.x, g.hero.y, tw.x, tw.y);
    if (d2 < bds) {
      bds = d2;
      best = tw;
    }
  }
  return best;
}

type TowerPlan = { kind: "build" | "up"; cost: number; label: string };

// 🪙 co se s věží dá právě teď dělat a kolik to stojí
function towerPlan(tw: Tower): TowerPlan | null {
  // 🌍 v1.27: labely věží lokalizované přes trk (cs/en/pl)
  if (tw.tier <= 0) return { kind: "build", cost: TOWER_BUILD_COST, label: `${trk("tw_build")} · ${TOWER_BUILD_COST} 🪙` };
  // 🎯 finální upgrade: nezničitelná odstřelovačka s obří průraznou ranou
  if (tw.tier === 3) return { kind: "up", cost: SNIPER_COST, label: `${trk("tw_sniper")} · ${SNIPER_COST} 🪙` };
  if (tw.tier < TOWER_MAX_TIER) return { kind: "up", cost: TOWER_UP_COST[tw.tier] ?? 8, label: `${trk("tw_up")} T${tw.tier + 1} · ${TOWER_UP_COST[tw.tier] ?? 8} 🪙` };
  return null;
}

// 🗼 hlavní kouzlo s věží: postavit / opravit / vylepšit přímo v runu za peníze (tlačítko nebo klávesa F)
function towerAct(g: Game): void {
  if (!g || !g.running || g.over || g.userPaused || g.paused) return;
  const tw = towerNear(g);
  if (!tw) return;
  const plan = towerPlan(tw);
  if (!plan) {
    addText(g, tw.x, tw.y - tw.r - 46, "⭐ Věž je na maximum!", 40, 14);
    return;
  }
  if (g.coins < plan.cost) {
    addText(g, g.hero.x, g.hero.y - 56, "🪙 Nemáš dost peněz!", 0, 15);
    playSfx(g, "tower");
    return;
  }
  g.coins -= plan.cost;
  if (plan.kind === "build") {
    tw.tier = 1;
    tw.rise = 0.01;
    tw.kind = "guard";
  } else if (plan.kind === "up") {
    tw.tier += 1;
    if (tw.tier >= 4) g.towers4 += 1;
  }
  if (g.towerKindsArr.indexOf(tw.kind) === -1) g.towerKindsArr.push(tw.kind);
  tw.maxHp = towerMaxHp(tw.tier);
  tw.hp = tw.maxHp;
  tw.cd = 0.35;
  tw.aim = Math.PI; // 🎯 hledí na západ, odkud valí netvoři
  burst(g, tw.x, tw.y - tw.r, 18, 40, 170);
  g.shake = Math.max(g.shake, 4);
  addText(g, tw.x, tw.y - tw.r - 58, tw.tier >= 4 ? "🎯 Odstřelovačka!" : plan.kind === "build" ? "🗼 POSTAVENO!" : `⬆️ VĚŽ T${tw.tier}!`, 40, 17);
  playSfx(g, "tower");
}

// 🪤 v1.27 PASTI - položíš ji pod sebe, šlápne-li netvor, vybuchne AoE ranou a zpomalí okolní
const TRAP_COST = 2; // 🪙 za past
const TRAP_MAX = 6; // max pastí na mapě najednou
function trapAct(g: Game): void {
  if (!g || !g.running || g.over || g.userPaused || g.paused) return;
  if (g.classic) return;
  if (g.traps.length >= TRAP_MAX) {
    addText(g, g.hero.x, g.hero.y - 56, "🪤 Pastí max 6!", 0, 15);
    return;
  }
  if (g.coins < TRAP_COST) {
    addText(g, g.hero.x, g.hero.y - 56, "🪙 Nemáš dost peněz!", 0, 15);
    playSfx(g, "tower");
    return;
  }
  g.coins -= TRAP_COST;
  g.traps.push({ x: g.hero.x, y: g.hero.y, t: 0 });
  g.trapsPlaced += 1;
  addText(g, g.hero.x, g.hero.y - 40, "🪤 Past položena!", 120, 14);
  playSfx(g, "tower");
}

// 🧱 v1.27 OPRAVA HRADU - za peníze doplníš hradu zdi (R)
const REPAIR_COST = 5; // 🪙 za opravu
function repairCastle(g: Game): void {
  if (!g || !g.running || g.over || g.userPaused || g.paused) return;
  if (g.classic) return;
  const c = g.castle;
  if (c.hp >= c.maxHp) {
    addText(g, g.hero.x, g.hero.y - 56, "🏰 Hrad je celý!", 120, 15);
    return;
  }
  if (g.coins < REPAIR_COST) {
    addText(g, g.hero.x, g.hero.y - 56, "🪙 Nemáš dost peněz!", 0, 15);
    playSfx(g, "tower");
    return;
  }
  g.coins -= REPAIR_COST;
  c.hp = Math.min(c.maxHp, c.hp + 180);
  g.repairs += 1;
  addText(g, c.x, c.y - 190, "🧱 +180 HP HRADU!", 120, 17);
  burst(g, c.x, c.y - 60, 14, 30, 150);
  playSfx(g, "tower");
}

// 🗼 v1.27 DRUHY VĚŽÍ - postavenou věž (T1-T3) přepneš: stráž → minomet → mrazák → tesla
const TOWER_KINDS = ["guard", "mortar", "frost", "tesla"];
function cycleTowerSel(g: Game): void {
  if (!g || !g.running || g.over || g.userPaused || g.paused) return;
  const tw = towerNear(g);
  if (!tw || tw.tier <= 0 || tw.tier >= 4) return;
  const ki = TOWER_KINDS.indexOf(tw.kind);
  tw.kind = TOWER_KINDS[(ki < 0 ? 0 : ki + 1) % TOWER_KINDS.length];
  addText(g, tw.x, tw.y - tw.r - 58, trk("twk_" + tw.kind), 200, 16);
  if (g.towerKindsArr.indexOf(tw.kind) === -1) g.towerKindsArr.push(tw.kind);
  playSfx(g, "tower");
}

function hasWeapon(g: Game, id: string): boolean {
  for (const w of g.weapons) if (w.id === id) return true;
  return false;
}

// ⚡ ULTIMÁTNÍ SCHOPNOST TŘÍDY - klávesa E / tlačítko 💥, cooldown dle classy
function castUlt(g: Game): void {
  if (g.ultCd > 0 || g.over || !g.running || g.paused || g.userPaused) return;
  const u = ULTS[g.cls];
  if (!u) return;
  const h = g.hero;
  g.ultCd = u.cd * g.stats.ultCdMul;
  g.hitStop = 0.06;
  g.shake = Math.max(g.shake, 7);
  addText(g, h.x, h.y - 52, `${u.emoji} ${u.name}!`, 290, 20);
  burst(g, h.x, h.y, 18, 280, 220);
  playSfx(g, "ult");
  playSfx(g, "ult_" + g.cls);
  const dm = heroDmgMul(g);
  // kruhová dávka projektilů
  const volley = (n: number, kind: number, dmg: number, pierce: number, sp = 640) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.arrows.push(
        Object.assign(arrowNew(), {
        x: h.x + Math.cos(a) * 14,
        y: h.y + Math.sin(a) * 14,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        dmg: dmg * dm,
        pierce,
        crit: true,
        life: 1.1,
        hits: [],
        kind,
        knock: 1.6,
        chain: 0,
        expl: false,
        frost: false,
        lvl: 5,
        src: "ult",
        })
      );
    }
  };
  switch (g.cls) {
    case "archer": {
      // 🏹 Déšť šípů - doopravdy z nebe: každý šíp padá na jiného netvora v okolí
      // (ninjova kruhová salva zůstává jediná svého druhu)
      const targets: Enemy[] = [];
      for (const e of g.enemies) {
        if (e.dead || (e.immT ?? 0) > 0 || (e.subT ?? 0) > 0) continue;
        if (dist2(h.x, h.y, e.x, e.y) < 420 * 420) targets.push(e);
      }
      const nA = Math.max(8, Math.min(20, targets.length * 2));
      for (let i = 0; i < nA; i++) {
        const tgt = targets.length > 0 ? targets[i % targets.length] : null;
        const ax2 = tgt ? tgt.x + (Math.random() - 0.5) * 26 : h.x + (Math.random() - 0.5) * 320;
        const ay2 = tgt ? tgt.y + (Math.random() - 0.5) * 26 : h.y + (Math.random() - 0.5) * 320;
        g.arrows.push(
          Object.assign(arrowNew(), {
            x: ax2 + (Math.random() - 0.5) * 36,
            y: ay2 - 300 - Math.random() * 80,
            vx: (Math.random() - 0.5) * 30,
            vy: 880 + Math.random() * 160,
            dmg: 15 * dm,
            pierce: 1,
            crit: true,
            life: 0.7,
            hits: [],
            kind: 0,
            knock: 1.4,
            chain: 0,
            expl: false,
            frost: false,
            lvl: 5,
            src: "ult",
          })
        );
      }
      // 🏹 zlatá rázová vlna od hrdiny + větrné víry
      shock(g, h.x, h.y, 170, 48, 0.5, 7, 0.2);
      shock(g, h.x, h.y, 90, 200, 0.35, 4, 0.12);
      burst(g, h.x, h.y, 12, 48, 260);
      break;
    }
    case "soldier": {
      // ✈️ Náletek - bombardér skutečně přeletí louku a shodne 6 bomb
      // (telegrafované jantarové zóny udělují damage netvorům; bomby padají ve směru letu
      //  zleva doprava a každá dopadne přesně v okamžiku, kdy její zóna vybuchne)
      const startX = h.x - VW / 2 - 80;
      const planeY = h.y - VH / 2 + 70;
      // 🐢 bombardér přeletí louku na půlku rychlosti - nálet trvá půlku déle
      const pvx = 280;
      const tgts: { x: number; y: number }[] = [];
      for (let i = 0; i < 6; i++) {
        const a2 = (i / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        const dd2 = 140 + Math.random() * 110;
        tgts.push({
          x: Math.max(30, Math.min(ARENA_W - 30, h.x + Math.cos(a2) * dd2)),
          y: Math.max(30, Math.min(ARENA_H - 30, h.y + Math.sin(a2) * dd2)),
        });
      }
      tgts.sort((p, q) => p.x - q.x); // shazuje je za sebou, jak pod nimi letí
      for (const tgp of tgts) {
        const dropT = Math.max(0, (tgp.x - startX) / pvx); // kdy je letadlo nad cílem
        const fallT = 0.55;
        const fireT = dropT + fallT; // kdy zóna vybuchne
        g.telegraphs.push({ x: tgp.x, y: tgp.y, r: 115, t: 0.7 - fireT, dur: 0.7, dmg: Math.round(48 * dm), friendly: true });
        g.bombs.push({ sx: startX + pvx * dropT, sy: planeY + 16, x: startX + pvx * dropT, y: planeY + 16, tx: tgp.x, ty: tgp.y, t: -dropT, dur: fallT });
      }
      g.planes.push({ x: startX, y: planeY, vx: pvx, t: 0, dur: (VW + 160) / pvx });
      playSfx(g, "plane");
      // 💥 dvojitá výbušná vlna - tlumená oranžová + jiskřivá jantarová
      shock(g, h.x, h.y, 340, 25, 0.55, 11, 0.28);
      shock(g, h.x, h.y, 220, 40, 0.4, 7, 0.18);
      burst(g, h.x, h.y, 16, 40, 380);
      break;
    }
    case "ninja":
      // 🥷 kouřová bomba: ninja se rozplyne ve stínu - 3 s ho nepřátelé nevidí,
      // ránou se k němu nedostanou a z stínu útočí trojnásobnou silou (viz heroDmgMul)
      h.invis = Math.max(h.invis, 3);
      h.invuln = Math.max(h.invuln, 3);
      shock(g, h.x, h.y, 210, 275, 0.5, 8, 0.3);
      burst(g, h.x, h.y, 22, 270, 190);
      shock(g, h.x, h.y, 110, 290, 0.32, 4, 0.2);
      break;
    case "knight": {
      // 🛡️ Štítová vlna - poškození je drobné, ale vše živé odletí půlku mapy daleko
      // (na rozdíl od upírovy hostiny: tady je hlavní odhoz, ne vysávání)
      for (const e of g.enemies) {
        if (e.dead || (e.immT ?? 0) > 0 || (e.subT ?? 0) > 0) continue;
        const dd = dist2(h.x, h.y, e.x, e.y);
        if (dd < 380 * 380) {
          e.hp -= 20 * dm;
          e.flash = 0.1;
          const kd = Math.sqrt(dd) || 1;
          const kb = e.boss ? 280 : 780;
          e.kbx += ((e.x - h.x) / kd) * kb;
          e.kby += ((e.y - h.y) / kd) * kb;
          if (e.hp <= 0) killEnemy(g, e);
        }
      }
      // 🛡️ rytíř zvedne štítovou zeď: 5 s je nesmrtelný, ale bez spěchu (−50 % rychlost)
      h.shieldT = Math.max(h.shieldT, 5);
      h.invuln = Math.max(h.invuln, 5);
      // 🛡️ svatá aura - modré a blankytné prstence jako štítová bariéra
      shock(g, h.x, h.y, 380, 210, 0.6, 9, 0.2);
      shock(g, h.x, h.y, 250, 190, 0.45, 6, 0.14);
      burst(g, h.x, h.y, 18, 210, 240);
      break;
    }
    case "mage": {
      // ☄️ meteor na nejbližší chvost
      let mt: Enemy | null = null;
      let md = 600 * 600;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const dd = dist2(h.x, h.y, e.x, e.y);
        if (dd < md) {
          md = dd;
          mt = e;
        }
      }
      const tx = mt ? mt.x : h.x;
      const ty = mt ? mt.y : h.y;
      // ☄️ meteor se vyvolá z nebe - přiletí šikmo zleva nahoře, nově pomalu: dopad až za ~1,6 s
      // (anticipace = cíl vidí, kam padá; výbuch + damage až při dopadu ve updateFx)
      g.meteors.push({ sx: tx - 260, sy: ty - (VH / 2 + 140), x: tx - 260, y: ty - (VH / 2 + 140), tx, ty, t: 0, dur: 1.6, dmg: Math.round(160 * dm) });
      playSfx(g, "meteor");
      break;
    }
    case "engineer": {
      // ⚙️ Posila: ult postaví 3 ZCELA NOVÉ turetky kolem hrdiny - nic nepřemísťuje,
      // na mapě smí stát neomezeně mnoho turetek (běžná zbraň staví jen do max 3)
      for (let i = 0; i < 3; i++) {
        const ta = (i / 3) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
        const tx2 = Math.max(30, Math.min(ARENA_W - 30, h.x + Math.cos(ta) * 54));
        const ty2 = Math.max(30, Math.min(ARENA_H - 30, h.y + Math.sin(ta) * 54));
        const ttype = g.tKinds[g.nextTid % g.tKinds.length];
        const thp = turretHp(g);
        g.turrets.push({ x: tx2, y: ty2, cd: 0.1, windCd: 0.5, t: 0, aim: h.angle, id: g.nextTid++, hp: thp, maxHp: thp, type: ttype });
        burst(g, tx2, ty2, 8, 45, 120);
        // ⚙️ každá turetka se zrodí s jiskrovou vlnou
        shock(g, tx2, ty2, 95, 45, 0.4, 5, 0.2);
      }
      addText(g, h.x, h.y - 78, `⚙️ +3 turetky! (na mapě ${g.turrets.length})`, 200, 15);
      playSfx(g, "turret");
      break;
    }
  }
}

function weaponLvl(g: Game, id: string): number {
  for (const w of g.weapons) if (w.id === id) return w.lvl;
  return 0;
}

// 🎒 kolik zbraní smíš nést: v1.28 základ 2 zbraně + extra sloty ze stromu dovedností (sandbox = neomezeně)
function maxWeapons(g: Game): number {
  return g.sandbox ? 99 : 2 + (g.weaponBonus || 0);
}

// zbraň lze vzít, jen když je nevlastněná (volný slot) nebo levelovaná (< 5)
// v sandboxu je slotů neomezeně - poskládej si všech zbraní najednou
function weaponAvail(g: Game, id: string): boolean {
  if (hasWeapon(g, id)) return weaponLvl(g, id) < 5;
  return g.weapons.length < maxWeapons(g);
}

// classa povoluje jen své karty - fyzické classy neberou magii a naopak
// (🔓 speciál "Všechny zbraně" třídní omezení zbraní ruší; inženýr zbraně nebere nikdy)
function upgradeAllowed(g: Game, u: Upgrade): boolean {
  const cls = CLASSES.find((c) => c.id === g.cls) || CLASSES[0];
  if (u.id.startsWith("w_")) {
    // ⚙️ inženýr si žádné zbraně nebere - bojují za něj turetky (max 3)
    if (g.cls === "engineer") return false;
    const def = WEAPONS[u.id.slice(2)];
    if (def && !g.allWeapons) {
      if (!cls.magic && def.magic) return false;
      if (cls.magic && !def.magic) return false;
    }
  } else if (u.magic && !cls.magic) {
    return false;
  }
  if (u.avail && !u.avail(g)) return false;
  return true;
}

function weaponRate(def: WeaponDef, lvl: number): number {
  let r = def.rate * (1 + 0.12 * (lvl - 1));
  if (lvl >= 5 && def.id === "mg") r *= 1.5;
  if (lvl >= 5 && def.id === "flamethrower") r *= 1.3;
  if (lvl >= 5 && def.id === "pistol") r *= 1.35;
  return r;
}

function addWeapon(g: Game, id: string): void {
  const def = WEAPONS[id];
  if (hasWeapon(g, id)) {
    // level up zbraně (max 5 = ultimate forma)
    let w: WSlot | null = null;
    for (const x of g.weapons) if (x.id === id) w = x;
    if (!w) return;
    w.lvl = Math.min(5, w.lvl + 1);
    if (w.lvl >= 5) {
      addText(g, g.hero.x, g.hero.y - 34, `⭐ ${def.name} ULTIMÁTNÍ!`, 48, 19);
      burst(g, g.hero.x, g.hero.y, 24, 48, 210);
      g.shake = Math.max(g.shake, 5);
    } else {
      addText(g, g.hero.x, g.hero.y - 32, `${def.emoji} ${def.name} Lv ${w.lvl}!`, 200, 16);
      burst(g, g.hero.x, g.hero.y, 10, 200, 160);
    }
    return;
  }
  if (g.weapons.length >= maxWeapons(g)) return;
  g.weapons.push({ id, cd: 0.3, lvl: 1 });
  addText(g, g.hero.x, g.hero.y - 30, `${def.emoji} ${def.name}!`, 48, 17);
  burst(g, g.hero.x, g.hero.y, 14, 48, 160);
}

// dynamický popis karty zbraně podle současné úrovně
function describeWeapon(g: Game, id: string, u: Upgrade): Upgrade {
  if (!hasWeapon(g, id)) {
    return { ...u, desc: g.sandbox ? `Nová zbraň: ${WEAPONS[id].name} (sandbox: ∞ slotů)` : `Nová zbraň: ${WEAPONS[id].name} (zbývá ${maxWeapons(g) - g.weapons.length} slotů)` };
  }
  const lvl = weaponLvl(g, id);
  if (lvl >= 4) {
    return {
      ...u,
      name: `${WEAPONS[id].name} ⭐`,
      desc: "ULTIMÁTNÍ FORMA - nejvyšší tier!",
      rarity: 6,
    };
  }
  return {
    ...u,
    name: `${WEAPONS[id].name} Lv ${lvl + 1}`,
    desc: `Úroveň ${lvl + 1}/5: +20 % dmg, +12 % kadence`,
  };
}

// ústí zbraně - odkud letí projektily (špička luku, hlaveň pistole, hůlka, házecí ruce)
function muzzleLen(g: Game): number {
  if (g.cls === "archer") return 22;
  if (g.cls === "soldier") return 23;
  if (g.cls === "knight") return 14;
  if (g.cls === "ninja") return 17;
  if (g.cls === "mage") return 20;
  if (g.cls === "engineer") return 13;
  return 19;
}

function fireWeapon(g: Game, w: WSlot, tgt: Enemy): void {
  const def = WEAPONS[w.id];
  const h = g.hero;
  const lvl = w.lvl;
  // ♻️ pojistka proti přetečení projektilů (vulkan u síry / sandbox)
  if (!def.melee && g.arrows.length > 400) return;
  // ⚔️ meč - útok na blízko: mohutný švih obloukem s obřím poškozením
  if (def.melee) {
    const range = def.range + lvl * 4;
    const arc = 1.3 + (lvl >= 5 ? 0.4 : 0);
    const a = Math.atan2(tgt.y - h.y, tgt.x - h.x);
    g.slashes.push({ x: h.x, y: h.y, a, r: range, t: 0, dur: 0.22 });
    // ⚔️ slyšitelný švih meče (dřív ticho)
    playSfx(g, "swing");
    let hitAny = false;
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (e.immT && e.immT > 0) continue; // boss v imunitě mezi fázemi
      if ((e.subT ?? 0) > 0) continue; // 🦡 zahrabaný jezevec - pod zemí nezranitelný
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const d2v = dx * dx + dy * dy;
      const rr = range + e.r;
      if (d2v > rr * rr) continue;
      let da = Math.atan2(dy, dx) - a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > arc) continue;
      const crit = Math.random() < g.stats.crit;
      const dmg = def.dmg * (1 + 0.2 * (lvl - 1)) * (lvl >= 5 ? 1.5 : 1) * (w.ev ? 1.5 : 1) * heroDmgMul(g) * (crit ? 2 * g.stats.critMul : 1); // v1.13: crit dmg ze stromu
      e.hp -= dmg;
      e.flash = 0.09;
      const dd = Math.sqrt(d2v) || 1;
      e.kbx += (dx / dd) * 240;
      e.kby += (dy / dd) * 240;
      dmgText(g, e, dmg, crit, def.id);
      if (crit) playSfx(g, "crit");
      if (e.hp <= 0) killEnemy(g, e);
      hitAny = true;
    }
    if (hitAny) g.shake = Math.max(g.shake, 2.5);
    return;
  }
  let dmgMul = 1 + 0.2 * (lvl - 1);
  // 🌲 třístí mají per 0,5 - multishot jim přidává střelu až každou druhou kartu
  let count = def.count + Math.floor(g.stats.multishot * def.per);
  let pierce = def.pierceBase + g.stats.pierce;
  let chain = def.chain || 0;
  if (lvl >= 5) {
    // ⭐ ultimate formy (5. tier)
    if (def.id === "bow") {
      count += 2;
      pierce += 2;
    } else if (def.id === "darts") {
      count += 2;
    } else if (def.id === "knives") {
      dmgMul *= 1.5;
      pierce += 2;
    } else if (def.id === "shotgun") {
      count += 4;
    } else if (def.id === "mg") {
      dmgMul *= 1.25;
    } else if (def.id === "fireball") {
      dmgMul *= 1.3;
    } else if (def.id === "frost") {
      pierce += 2;
    } else if (def.id === "lightning") {
      dmgMul *= 1.35;
      chain += 4;
    } else if (def.id === "flamethrower") {
      dmgMul *= 1.4;
      count += 2;
    } else if (def.id === "pistol") {
      dmgMul *= 1.5;
    } else if (def.id === "shuriken") {
      count += 2;
      dmgMul *= 1.25;
    } else if (def.id === "splinters") {
      // ⭐ dřevěné třístí: hutnější a širší vějíř
      dmgMul *= 1.4;
      count += 2;
      pierce += 1;
    }
  }
  // ✨ v1.27 EVOLUCE: karta z 5.úrovňové zbraně ji povýší (+50 % dmg, +1 průraznost)
  if (w.ev) {
    dmgMul *= 1.5;
    pierce += 1;
  }
  const baseA = Math.atan2(tgt.y - h.y, tgt.x - h.x);
  const mz = muzzleLen(g);
  playSfx(g, "shoot");
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * def.spread;
    const a = baseA + off + (Math.random() - 0.5) * def.inacc;
    const crit = Math.random() < g.stats.crit;
    const sp = def.speed * (0.92 + Math.random() * 0.16);
    // rytíř hází střídavě z obou rukou
    const perp = g.cls === "knight" ? ((i % 2) * 2 - 1) * 11 : 0;
    const pa = a + Math.PI / 2;
    g.arrows.push(
      Object.assign(arrowNew(), {
      x: h.x + Math.cos(a) * mz + Math.cos(pa) * perp,
      y: h.y + Math.sin(a) * mz + Math.sin(pa) * perp,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      dmg: def.dmg * dmgMul * heroDmgMul(g) * (crit ? 2 * g.stats.critMul : 1),
      pierce,
      crit,
      life: def.life,
      hits: [],
      kind: def.kind,
      knock: def.knock,
      chain,
      expl: !!def.expl,
      frost: !!def.frost,
      lvl,
      src: def.id,
      })
    );
  }
  const mx = h.x + Math.cos(baseA) * (mz + 4);
  const my = h.y + Math.sin(baseA) * (mz + 4);
  if (def.kind === 3) burst(g, mx, my, 6, 20, 120);
  else if (def.kind === 4) burst(g, mx, my, 2, 40, 70);
  else burst(g, mx, my, 3, 190, 80);
}

function updateGame(g: Game, dt: number, move: Vec, wantDash: boolean): void {
  let h = g.hero;
  g.time += dt;
  g.gtime += dt;
  g.magT = Math.max(0, g.magT - dt);
  if (g.comboT > 0) {
    g.comboT -= dt;
    if (g.comboT <= 0) g.combo = 0;
  }
  // 🌙☀️ střídání dne a noci - den 5 minut, pak noc 5 minut, a tak dokola
  const night = Math.floor(g.time / 300) % 2 === 1;
  if (night !== g.night) {
    g.night = night;
    addText(g, h.x, h.y - 60, night ? "🌙 NOC! Nepřátelé silnější a rychlejší!" : "☀️ SVÍTÁ! Nepřátelé oslabli.", night ? 270 : 45, 22);
    g.shake = night ? 10 : 4;
    playSfx(g, night ? "night" : "day");
    burst(g, h.x, h.y, night ? 20 : 14, night ? 270 : 45, 200);
  }
  // 🏰 hrad: rány do hradeb se zahojí jen s Královským donjonem (regen), indikátor útoku
  g.castle.flash = Math.max(0, g.castle.flash - dt);
  g.castle.hitT = Math.max(0, g.castle.hitT - dt);
  if (g.castle.regen > 0 && g.castle.hp > 0) g.castle.hp = Math.min(g.castle.maxHp, g.castle.hp + g.castle.regen * dt);
  // 👥 v1.28: každý hráč se hýbe, střílí a leveluje sám. Hosté řídí své hrdiny
  // podle vstupů poslaných po síti; místní hráč používá klávesnici/joystick.
  for (const pl of g.players) {
    if (!pl.ready) continue;
    if (!pl.alive) {
      // 💀 padlý hráč se za 12 s probudí u brány (klasika: uprostřed louky)
      if (pl.respawnT > 0) {
        pl.respawnT -= dt;
        if (pl.respawnT <= 0) {
          pl.alive = true;
          pl.hero.hp = pl.hero.maxHp;
          pl.hero.x = g.classic ? ARENA_W / 2 : CASTLE_FRONT - 70;
          pl.hero.y = ARENA_H / 2;
          pl.hero.invuln = 2.5;
          if (pl.local) addText(g, pl.hero.x, pl.hero.y - 60, "✨ OŽIVEN!", 130, 18);
        }
      }
      continue;
    }
    mpSwapIn(g, pl);
    h = g.hero;
    const mv = pl.local ? move : { x: pl.input.mx, y: pl.input.my };
    const wd = pl.local ? wantDash : pl.input.dash;
    // hostova ulta a tlačítka (věž/past/oprava/druh věže) vykoná hostitel
    if (!pl.local) {
      if (pl.input.ult) {
        pl.input.ult = false;
        castUlt(g);
      }
      if (pl.input.act) {
        const act = pl.input.act;
        pl.input.act = "";
        if (act === "trap") trapAct(g);
        else if (act === "repair") repairCastle(g);
        else if (act === "tower") towerAct(g);
        else if (act === "twkind") cycleTowerSel(g);
      }
    }
    // ⏱ časovače hrdiny: invuln, dash, regenerace ze stromu, ultimátum
    h.invuln = Math.max(0, h.invuln - dt);
    h.dashCd = Math.max(0, h.dashCd - dt);
    if (g.stats.regen > 0) h.hp = Math.min(h.maxHp, h.hp + g.stats.regen * dt);
    g.ultCd = Math.max(0, g.ultCd - dt);
    // ❄️🤢 statusy hrdiny - zpomalení od ledovce a jed od vosy
    h.slowT = Math.max(0, h.slowT - dt);
    h.invis = Math.max(0, h.invis - dt);
    h.shieldT = Math.max(0, h.shieldT - dt);
    if (h.poisT > 0) {
      h.poisT = Math.max(0, h.poisT - dt);
      h.hp -= 3.5 * dt;
      if (Math.random() < dt * 1.2) addText(g, h.x + (Math.random() - 0.5) * 18, h.y - 16, "🤢", 100, 12);
      if (h.hp <= 0) damageHero(g, 1);
    }

  // pohyb / dash
  const mlen = Math.sqrt(mv.x * mv.x + mv.y * mv.y);
  if (mlen > 0.01) {
    h.angle = Math.atan2(mv.y, mv.x);
    h.dashDir = { x: mv.x / mlen, y: mv.y / mlen };
  }
  // 🛡️ Železná disciplína (rytíř) - vestoj se počítá jako pevný postoj
  h.stillT = mlen > 0.01 || h.dashT > 0 ? 0 : h.stillT + dt;
  if (wd && h.dashCd <= 0 && h.dashT <= 0) {
    h.dashT = HERO.dashDur;
    h.dashCd = HERO.dashCd * g.stats.dashMul;
    // 🌫️ Stínový úhyb (ninja) - po úhybu zůstaneš půl vteřiny v kouřovém stínu
    h.invuln = Math.max(h.invuln, g.cls === "ninja" ? 0.55 : HERO.dashDur + 0.06);
    playSfx(g, "dash");
    burst(g, h.x, h.y, 8, 195, 120);
    if (g.cls === "ninja") {
      burst(g, h.x, h.y, 16, 275, 150);
      addText(g, h.x, h.y - 32, "🌫️", 275, 14);
    }
  }
  let vx = 0;
  let vy = 0;
  if (h.dashT > 0) {
    h.dashT -= dt;
    vx = h.dashDir.x * HERO.dashSpeed;
    vy = h.dashDir.y * HERO.dashSpeed;
  } else {
    // 🐢 rytíř se vztyčeným štítem se valí jen poloviční rychlostí (dash zůstává plný)
    const sp = HERO.speed * (1 + g.stats.speedMul) * (h.slowT > 0 ? 0.55 : 1) * (h.shieldT > 0 ? 0.5 : 1);
    // 🏃 v1.30: jemné rozjezdnění a brzdění - pohyb na klávesnici už nepůsobí roboticky
    const acc = 1 - Math.exp(-dt * 13);
    h.mvx += (mv.x - h.mvx) * acc;
    h.mvy += (mv.y - h.mvy) * acc;
    vx = h.mvx * sp;
    vy = h.mvy * sp;
  }
  h.x = Math.max(20, Math.min(ARENA_W - 20, h.x + vx * dt));
  h.y = Math.max(MEADOW_TOP, Math.min(MEADOW_BOT, h.y + vy * dt)); // 🌳 v1.20: jen po louce
  // 🌬️ silný vítr postrkuje i tebe
  if (g.weather === "wind") {
    h.x = Math.max(20, Math.min(ARENA_W - 20, h.x + Math.cos(g.windA) * 16 * dt));
    h.y = Math.max(MEADOW_TOP, Math.min(MEADOW_BOT, h.y + Math.sin(g.windA) * 16 * dt));
  }
  // 🏟️ boss aréna - hrdina nemůže ven

  // 🏰 hrdina nechodí po hradě - zeď stojí po celé pravé straně, brání se před ní
  if (h.x > CASTLE_FRONT - 18) h.x = CASTLE_FRONT - 18;
  // 🗼 v1.21.1: přes žádnou věž se nepřejde - postavená blokuje celé zdivo (+ okap),
  // rozvalina (nepostavená nebo zbořená) drží aspoň hromadu kvádrů; vždycky se dá obejít
  for (const tw of g.towers) {
    const blockR = tw.tier > 0 && tw.hp > 0 ? tw.r + 12 : tw.r * 0.5;
    const thd = Math.hypot(h.x - tw.x, h.y - tw.y);
    if (thd < blockR) {
      const tAng = Math.atan2(h.y - tw.y, h.x - tw.x);
      h.x = tw.x + Math.cos(tAng) * blockR;
      h.y = tw.y + Math.sin(tAng) * blockR;
    }
  }

  // 🏟️ (v1.16: hrdinovo uvěznění v boss aréně zrušeno)

  // každá zbraň střílí sama na nejbližšího nepřítele ve svém dosahu
  for (const w of g.weapons) {
    const def = WEAPONS[w.id];
    w.cd -= dt;
    // ⚙️ TURETKY - místo střelby pokládají na zem turetky (max 3; ult přidává další bez limitu)
    if (def.deploy) {
      if (w.cd <= 0) {
        // kadence urychluje i pokládání nových turetek
        w.cd = 7 / (1 + g.stats.fireMul);
        // ⚙️ na mapě smí stát max 3 turetky - další postaví, až nějaká padne
        if (g.turrets.length >= 3) { w.cd = 1.2; continue; }
        // druhy se střídají v pořadí, v jakém jsi je odemkl
        const ttype = g.tKinds[g.nextTid % g.tKinds.length];
        // ⚙️ výdrž turetek roste s časem - ať je pozdní vlny nesejmou na jeden dotek
        const thp = turretHp(g);
        g.turrets.push({ x: h.x, y: h.y, cd: 0.4, windCd: 1.2, t: 0, aim: h.angle, id: g.nextTid++, hp: thp, maxHp: thp, type: ttype });
        burst(g, h.x, h.y, 8, 45, 120);
        addText(g, h.x, h.y - 30, `${TURRET_TYPES[ttype].emoji} Turetka!`, 45, 14);
        g.shake = Math.max(g.shake, 2);
      }
      continue;
    }
    let target: Enemy | null = null;
    let bd = def.range * def.range;
    for (const e of g.enemies) {
      if (e.dead) continue;
      // 🦡 zahrabaný jezevec - zbraně do něj netrefí, počkej, až vyleze
      if ((e.subT ?? 0) > 0) continue;
      const d2 = dist2(h.x, h.y, e.x, e.y);
      if (d2 < bd) {
        bd = d2;
        target = e;
      }
    }
    // postava se dívá a míří tam, kam střílí
    if (target) h.angle = Math.atan2(target.y - h.y, target.x - h.x);
    // v1.23 fix: bez cile cooldown zamrzne na 0 - driv padal do zapornych hodnot a animace mireni (krystal maga, natzeny luk...) rostla donekonecna
    if (!target && w.cd < 0) w.cd = 0;
    if (target && w.cd <= 0) {
      w.cd = 1 / (weaponRate(def, w.lvl) * (1 + g.stats.fireMul));
      fireWeapon(g, w, target);
    }
  }

  // levely (👥 per hráč - každý sbírá vlastní XP z orbů, které načechrá)
  while (g.xp >= g.need) {
    g.xp -= g.need;
    g.level += 1;
    g.need = xpNeed(g.level);
    g.pending += 1;
    // 🌟 level-up záblesk - zlatý gejzír, vlna světla a doušek adrenalinu
    burst(g, h.x, h.y, 22, 48, 230);
    shock(g, h.x, h.y, 180, 48, 0.55, 8, 0.22);
    addText(g, h.x, h.y - 44, "⭐ LEVEL UP!", 90, 19);
    playSfx(g, "levelup");
    g.shake = Math.max(g.shake, 2);
  }

  mpSwapOut(g);
  }
  h = g.hero;

  // ⚙️ turetky inženýra - každý druh střílí jinak, normální upgrady (kadence/crit/multishot/průraznost) fungují i na ně
  for (const tu of g.turrets) {
    tu.t += dt;
    tu.cd -= dt;
    const tdef = TURRET_TYPES[tu.type] || TURRET_TYPES.standard;
    const flameMode = g.tcfg.flame && tu.type === "standard";
    if (tu.cd <= 0) {
      // najdi nejbližšího nezahrabaného nepřítele v dosahu turetky
      let tgt: Enemy | null = null;
      const rng = flameMode ? 150 : tdef.rng;
      let bd = rng * rng;
      for (const e of g.enemies) {
        if (e.dead) continue;
        if ((e.subT ?? 0) > 0) continue;
        const d2 = dist2(tu.x, tu.y, e.x, e.y);
        if (d2 < bd) {
          bd = d2;
          tgt = e;
        }
      }
      if (tgt) {
        tu.aim = Math.atan2(tgt.y - tu.y, tgt.x - tu.x);
        // kadence: základní druh × karta turetek × normální upgrade kadence
        const rate = (flameMode ? 8 : g.tcfg.fire * tdef.rate) * (1 + g.stats.fireMul);
        tu.cd = 1 / rate;
        // multishot přidá turetkám další hlavně do vějíře
        const ms = Math.min(2, Math.max(0, g.stats.multishot));
        const shots = (tdef.shots ?? 1) + ms;
        const spread = tdef.spread ?? 0.1;
        for (let i = 0; i < shots; i++) {
          const sa = shots > 1 ? tu.aim + (i - (shots - 1) / 2) * spread : tu.aim;
          const crit = Math.random() < g.stats.crit;
          const dmg = g.tcfg.dmg * (flameMode ? 0.5 : tdef.dmg) * heroDmgMul(g) * (crit ? 2 * g.stats.critMul : 1);
          const sp = flameMode ? 300 : tdef.sp;
          g.arrows.push(
            Object.assign(arrowNew(), {
              x: tu.x + Math.cos(sa) * 10,
              y: tu.y - 2 + Math.sin(sa) * 10,
              vx: Math.cos(sa) * sp,
              vy: Math.sin(sa) * sp,
              dmg,
              pierce: flameMode ? 0 : (tdef.pierce ?? 0) + g.stats.pierce,
              crit,
              life: flameMode ? 0.38 : tdef.life,
              hits: [],
              kind: flameMode ? 8 : tdef.kind,
              knock: flameMode ? 0.2 : tdef.knock,
              chain: flameMode ? 0 : tdef.chain ?? 0,
              expl: !flameMode && !!tdef.expl,
              frost: g.tcfg.frost,
              lvl: 1,
              src: "turret",
            })
          );
        }
      } else {
        tu.cd = 0.25; // žádný cíl - jen projdi smyčku a hledej dál
      }
    }
    // 🌪️ větrná turetka - poryv odhodí nepřátele od turetky
    if (g.tcfg.wind) {
      tu.windCd -= dt;
      if (tu.windCd <= 0) {
        tu.windCd = 1.7;
        let hitAny = false;
        gridEach(tu.x, tu.y, 170, (e) => {
          if (e.dead) return;
          const d2v = dist2(tu.x, tu.y, e.x, e.y);
          if (d2v < 170 * 170) {
            const dd = Math.sqrt(d2v) || 1;
            const kb = e.boss ? 90 : 300;
            e.kbx += ((e.x - tu.x) / dd) * kb;
            e.kby += ((e.y - tu.y) / dd) * kb;
            const wdmg = 2 * heroDmgMul(g);
            e.hp -= wdmg;
            dmgText(g, e, wdmg, false, "turret");
            e.flash = 0.06;
            if (e.hp <= 0) killEnemy(g, e);
            hitAny = true;
          }
        });
        if (hitAny) burst(g, tu.x, tu.y, 10, 195, 130);
      }
    }
  }

  // šípy
  // 🕸️ nejdřív mřížka nepřátel - kolize šípů pak běží jen v sousedství, ne přes celou mapu
  buildGrid(g);
  for (let i = g.arrows.length - 1; i >= 0; i--) {
    const a = g.arrows[i];
    const ppx = a.x;
    const ppy = a.y;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    // 💫 v1.27 GFX: jemná stopa za projektilem (crit zlatě)
    if (g.particles.length < 100 && Math.random() < 0.6) {
      g.particles.push({ x: ppx, y: ppy, vx: (Math.random() - 0.5) * 16, vy: (Math.random() - 0.5) * 16, life: 0.16, maxLife: 0.16, r: 2.1, hue: a.crit ? 45 : 160 });
    }
    // 🧿 naváděcí runa - střela se přitáčí k nejbližšímu nepříteli v dohledu
    if (g.stats.home > 0 && Math.hypot(a.vx, a.vy) > 1) {
      let htgt: Enemy | null = null;
      let hbest = 260 * 260;
      gridEach(a.x, a.y, 260, (e) => {
        if (e.dead) return;
        const hd2 = dist2(a.x, a.y, e.x, e.y);
        if (hd2 < hbest) {
          hbest = hd2;
          htgt = e;
        }
      });
      if (htgt) {
        const hsp = Math.hypot(a.vx, a.vy) || 1;
        const hcA = Math.atan2(a.vy, a.vx);
        const htA = Math.atan2(htgt.y - a.y, htgt.x - a.x);
        let hdA = htA - hcA;
        while (hdA > Math.PI) hdA -= Math.PI * 2;
        while (hdA < -Math.PI) hdA += Math.PI * 2;
          // v1.13: 100 % navádění točí o polovinu víc (2.2 → 3.3 rad/s)
        const hturn = Math.max(-3.3 * g.stats.home * dt, Math.min(3.3 * g.stats.home * dt, hdA));
        a.vx = Math.cos(hcA + hturn) * hsp;
        a.vy = Math.sin(hcA + hturn) * hsp;
      }
    }
    // 🌬️ vítr žene i projektil
    if (g.weather === "wind") {
      a.x += Math.cos(g.windA) * 60 * dt;
      a.y += Math.sin(g.windA) * 60 * dt;
    }
    a.life -= dt;
    let remove = a.life <= 0 || a.x < 0 || a.x > ARENA_W || a.y < 0 || a.y > ARENA_H;
    if (!remove) {
      let hit = false;
      gridEach(a.x, a.y, 170, (e) => {
        if (hit) return;
        if (e.dead || a.hits.indexOf(e.id) !== -1) return;
        // 🛡️ boss v imunitě - projektily ho proletí bez poškození
        if (e.immT && e.immT > 0) return;
        // 👻 duch ve fázi - prolnul skrze střely
        if (e.kind === 6 && !e.boss && e.lungeT > 0) return;
        // 🦡 zahrabaný jezevec - pod zemí nezranitelný
        if ((e.subT ?? 0) > 0) return;
        const rr = e.r + 5;
        // 🧙‍♂️ swept kolize po celé úsečce letu - při výkyvu dt projektil cíl nesmí přeskočit nezasažený
        if (segHit(ppx, ppy, a.x, a.y, e.x, e.y, rr)) {
          a.hits.push(e.id);
          e.hp -= a.dmg;
          e.flash = 0.09;
          if (a.frost) {
            e.slow = a.lvl >= 5 ? 2.6 : 1.6;
            playSfx(g, "freeze");
          }
          // 🌲 dřevěné třístí při zásahu vysype zelené lístečky
          if (a.kind === 16) burst(g, a.x, a.y, 2, 100, 80);
          const kb = (e.big ? 40 : 130) * a.knock * (e.boss ? 0.12 : 1);
          const al = Math.atan2(a.vy, a.vx);
          e.kbx += Math.cos(al) * kb;
          e.kby += Math.sin(al) * kb;
          dmgText(g, e, a.dmg, a.crit, a.src || "other");
          playSfx(g, a.crit ? "crit" : "hit");
          if (e.hp <= 0) killEnemy(g, e);
          if (a.expl) {
            // 🔥 ohnivá koule - plošná exploze (ultimate = větší radius)
            const aoe = a.lvl >= 5 ? 100 : 64;
            burst(g, a.x, a.y, 12, 20, 210);
            g.shake = Math.max(g.shake, 3);
            gridEach(a.x, a.y, aoe + 100, (e2) => {
              if (e2.dead || e2.id === e.id) return;
              if (e2.immT && e2.immT > 0) return;
              if (e2.kind === 6 && !e2.boss && e2.lungeT > 0) return;
              if ((e2.subT ?? 0) > 0) return;
              if (dist2(a.x, a.y, e2.x, e2.y) < aoe * aoe) {
                e2.hp -= a.dmg * 0.75;
                e2.flash = 0.09;
                if (e2.hp <= 0) killEnemy(g, e2);
              }
            });
            remove = true;
          } else if (a.chain > 0) {
            // ⚡ řetězový blesk - přeskočí na další cíl v okolí
            let nt: Enemy | null = null;
            let nd = 300 * 300;
            gridEach(a.x, a.y, 300, (e2) => {
              if (e2.dead || a.hits.indexOf(e2.id) !== -1) return;
              if (e2.immT && e2.immT > 0) return; // blesk nepřeskočí na bosse v imunitě
              const d2 = dist2(a.x, a.y, e2.x, e2.y);
              if (d2 < nd) {
                nd = d2;
                nt = e2;
              }
            });
            if (nt) {
              a.chain -= 1;
              const na = Math.atan2(nt.y - a.y, nt.x - a.x);
              const spd = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
              a.vx = Math.cos(na) * spd;
              a.vy = Math.sin(na) * spd;
              a.x += a.vx * dt;
              a.y += a.vy * dt;
            } else {
              remove = true;
            }
          } else if (a.pierce > 0) {
            a.pierce -= 1;
          } else {
            remove = true;
          }
          hit = true; // místo break - jsme v callbacku
        }
      });
    }
    if (remove) {
      // ♻️ swap-pop + návrat do bazénu - žádné splice, žádné GC škytání
      if (ARROW_POOL.length < 300) ARROW_POOL.push(a);
      g.arrows[i] = g.arrows[g.arrows.length - 1];
      g.arrows.pop();
    }
  }

  // 🗼 strážní věže: každá postavená věž sama pálí šípy na netvory v dosahu (cílí na nejodlehlejší k hradu)
  if (!g.over) {
    for (const tw of g.towers) {
      tw.flash = Math.max(0, tw.flash - dt);
      tw.hitT = Math.max(0, tw.hitT - dt);
      if (tw.rise > 0 && tw.rise < 1) tw.rise = Math.min(1, tw.rise + dt * 2.4);
      if (tw.tier <= 0 || tw.hp <= 0) {
        tw.cd = 0.5;
        continue;
      }
      tw.cd -= dt;
      if (tw.cd > 0) continue;
      // 🎯 odstřelovačka (T4): daleký dosah, volí netvora nejblíž hradu, obří průrazná rána
      if (tw.tier >= 4) {
        const rng4 = 1600;
        let st: Enemy | null = null;
        let sx4 = -1;
        // 👑 v1.27: bossové a mini-bossové mají přednost - odstřelovačka si je vybere dřív
        let sBoss: Enemy | null = null;
        let sBossD = Infinity;
        for (const e of g.enemies) {
          if (e.dead || (e.subT ?? 0) > 0) continue;
          const d42 = dist2(e.x, e.y, tw.x, tw.y);
          if (d42 > rng4 * rng4) continue;
          if ((e.boss || e.minib) && d42 < sBossD) { sBossD = d42; sBoss = e; }
          if (e.x > sx4) { sx4 = e.x; st = e; }
        }
        if (sBoss) st = sBoss;
        if (!st) { tw.cd = 0.4; continue; }
        const sAng = Math.atan2(st.y - (tw.y - 210), st.x - tw.x);
        tw.aim = sAng;
        const sCrit = Math.random() < 0.25;
        g.arrows.push({ x: tw.x + Math.cos(sAng) * 30, y: tw.y - 210 + Math.sin(sAng) * 30, vx: Math.cos(sAng) * 1500, vy: Math.sin(sAng) * 1500, dmg: Math.round((150 + g.time * 1.8) * (sCrit ? 2 : 1)), pierce: 3, crit: sCrit, life: 1.6, hits: [], kind: 1, knock: 120, chain: 0, expl: false, frost: false, lvl: 1, src: "tower" });
        tw.cd = 2.2 * g.towerCdMul;
        tw.flash = 0.14;
        playSfx(g, "snipe");
        continue;
      }
      const rng = 540 + tw.tier * 80;
      let tgt: Enemy | null = null;
      let bestD = rng * rng;
      let bestX = -1;
      for (const e of g.enemies) {
        if (e.dead || (e.subT ?? 0) > 0) continue;
        const d2 = dist2(e.x, e.y, tw.x, tw.y);
        if (d2 < bestD && e.x > bestX) {
          bestD = d2;
          tgt = e;
          bestX = e.x;
        }
      }
      if (!tgt) {
        tw.cd = 0.4;
        continue;
      }
      const ang = Math.atan2(tgt.y - (tw.y - tw.r - 16), tgt.x - tw.x);
      // 🗼 v1.27 druhy věží: 💣 minomet (AoE, pomalá velká rána), ❄️ mrazák (zpomalí), ⚡ tesla (řetězový blesk)
      let tDmg = Math.round(14 + g.time * 0.22 + tw.tier * 12);
      let tCd = Math.max(0.55, 1.3 - tw.tier * 0.14);
      let tExpl = false;
      let tFrost = false;
      let tChain = 0;
      let tLife = 1.1;
      if (tw.kind === "mortar") {
        tDmg = Math.round(tDmg * 1.7);
        tCd *= 1.9;
        tExpl = true;
        tLife = 1.6;
      } else if (tw.kind === "frost") {
        tDmg = Math.round(tDmg * 0.8);
        tCd *= 1.25;
        tFrost = true;
      } else if (tw.kind === "tesla") {
        tDmg = Math.round(tDmg * 0.9);
        tCd *= 1.15;
        tChain = 3;
      }
      g.arrows.push({ x: tw.x + Math.cos(ang) * 26, y: tw.y - tw.r - 16 + Math.sin(ang) * 26, vx: Math.cos(ang) * 900, vy: Math.sin(ang) * 900, dmg: tDmg, pierce: 0, crit: false, life: tLife, hits: [], kind: 1, knock: 55, chain: tChain, expl: tExpl, frost: tFrost, lvl: 1, src: "tower" });
      tw.cd = tCd * g.towerCdMul;
      tw.flash = 0.12;
      playSfx(g, "shoot");
    }
  }

  // 🏰 střílny ze stromu dovedností: lučištníci na hradbách střílí na netvory pod hradbami
  if (!g.classic && g.castle.bows > 0 && !g.over) {
    g.castle.cd -= dt;
    if (g.castle.cd <= 0) {
      g.castle.cd = 1.15;
      const tg: Enemy[] = [];
      for (const e of g.enemies) {
        if (e.dead || (e.subT ?? 0) > 0) continue;
        if (dist2(e.x, e.y, CASTLE_FRONT - 30, g.castle.y) < 780 * 780) tg.push(e);
        if (tg.length >= g.castle.bows * 2) break;
      }
      const bDmg = Math.round((26 + g.time * 0.5) * (1 + 0.35 * (g.castle.bows - 1)) * (g.castle.keep ? 1.4 : 1));
      let fired = 0;
      for (const e of tg) {
        if (fired >= g.castle.bows) break;
        const byy = castleBowY(g, fired);
        const ba = Math.atan2(e.y - byy, e.x - (CASTLE_FRONT - 30));
        g.arrows.push({ x: CASTLE_FRONT - 44, y: byy, vx: Math.cos(ba) * 820, vy: Math.sin(ba) * 820, dmg: bDmg, pierce: 0, crit: false, life: 1.3, hits: [], kind: 1, knock: 60, chain: 0, expl: false, frost: false, lvl: 1, src: "castle" });
        fired++;
      }
      if (fired > 0) playSfx(g, "shoot");
    }
  }
  // nepřátelé
  for (const e of g.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt);
    e.slow = Math.max(0, e.slow - dt);
    // 🔢 vylití sčítaného poškození nad hlavu
    if ((e.dmgAccT ?? 0) > 0) {
      e.dmgAccT -= dt;
      if ((e.dmgAccT ?? 0) <= 0) {
        addText(g, e.x, e.y - e.r - 6, `${Math.round(e.dmgAcc ?? 0)}`, e.dmgAccCrit ? 48 : 0, e.dmgAccCrit ? 18 : 13);
        e.dmgAcc = 0;
        e.dmgAccCrit = false;
      }
    }
    // 🛡️ imunita bosse mezi fázemi
    if (e.immT && e.immT > 0) e.immT -= dt;
    const th = mpNearHero(g, e.x, e.y) || h;
    const dx = th.x - e.x;
    const dy = th.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    // déšť nepřátel zdržuje, pakt sběratele a noční tempo je zrychlují, korunka "swift" dvojnásobně
    let sp = e.speed * (e.slow > 0 ? 0.45 : 1) * (g.night ? 1.6 : 1) * g.enemySpdMul * (g.weather === "rain" ? 0.85 : 1) * (e.elite === "swift" ? 1.5 : 1);
    let dirx = dx / d;
    let diry = dy / d;
    // 🏰 pochod na hrad: bossové i běžní netvoři míří na východ, po tobě jdou jen mini-bossové
    // (jezevec zahrabaný, rozpulec se teleportuje za tebe a dravec číhá - ti zůstávají lovecké)
    const cdx = g.castle.x - e.x;
    const cdy = g.castle.y - e.y;
    const cd = Math.sqrt(cdx * cdx + cdy * cdy) || 1;
    const marches = !g.classic && !g.sandbox && !e.minib && e.kind !== 8 && e.kind !== 13 && e.kind !== 19 && e.kind !== 20; // v1.16: bossové taky táhnou na hrad; 🌾 v1.24: v klasice jdou po tobě
    let attackingCastle = false;
    if (marches) {
      dirx = cdx / cd;
      diry = cdy / cd;
      // daleko od hradu jdou vojenským pochodem, ať loukou neutáhnou celou věčnost
      if (cd > 2600) sp *= 2.6;
      else if (cd > 1300) sp *= 1.6;
      // 🏰 u hradby se zastaví a sekají do zdi/brány (zeď vede po celé pravé straně)
      if (e.x + e.r >= CASTLE_FRONT - 6) {
        attackingCastle = true;
        sp = 0;
      }
    }
    // 🧨 pokladní skřítek: pádí na východ a kličkuje, u hradby ti zmizí i s mincema
    if (e.kind === 20 && !e.boss && !e.minib) {
      dirx = 1;
      diry = Math.sin(g.gtime * 2.6 + e.id) * 0.5;
      if (!g.classic && e.x > CASTLE_FRONT - 160) {
        e.dead = true;
        addText(g, e.x, e.y - 30, "💨 Utekl s mincema!", 0, 14);
      }
    }
    // ⚙️ běžní nepřátelé v okolí turetek je cíleně napadnou (bossové jdou vždy po tobě)
    if (!e.boss && !e.minib && e.kind !== 19 && e.kind !== 20 && g.turrets.length > 0) {
      let tt: Turret | null = null;
      let tds = 360 * 360;
      for (const tu of g.turrets) {
        const dd2 = dist2(e.x, e.y, tu.x, tu.y);
        if (dd2 < tds) {
          tds = dd2;
          tt = tu;
        }
      }
      if (tt) {
        const tdd = Math.sqrt(tds) || 1;
        dirx = (tt.x - e.x) / tdd;
        diry = (tt.y - e.y) / tdd;
        sp *= 1.25;
      }
    }
    // 🌟 elitní korunky: "shield" občas zneviditelní rány, "vamp" léčí okolí
    if (e.elite === "shield") {
      e.eliteT = (e.eliteT ?? 0) - dt;
      if ((e.eliteT ?? 0) <= 0) {
        e.eliteT = 4;
        e.immT = 0.8;
        burst(g, e.x, e.y, 6, 220, 90);
      }
    }
    if (e.elite === "vamp") {
      e.eliteT = (e.eliteT ?? 0) - dt;
      if ((e.eliteT ?? 0) <= 0) {
        e.eliteT = 1.4;
        for (const e2 of g.enemies) {
          if (e2.dead || e2 === e || e2.hp >= e2.maxHp) continue;
          if (dist2(e.x, e.y, e2.x, e2.y) < 190 * 190) e2.hp = Math.min(e2.maxHp, e2.hp + e2.maxHp * 0.03);
        }
      }
    }
    // 🐍 dravec: číhá nehybně schovaný v trávě, na dohled telegrafovaně skočí
    if (e.kind === 19 && !e.boss && !e.minib) {
      e.lungeCd -= dt;
      if (e.lungeT > 0) {
        e.lungeT -= dt;
        sp = 430;
        if (e.lungeT <= 0) e.lungeCd = 3.5 + Math.random();
      } else {
        sp = 0;
        if (e.lungeCd <= 0 && d < 330) {
          e.lungeT = 0.95;
          g.telegraphs.push({ x: e.x, y: e.y, r: 42, t: 0, dur: 0.5, dmg: e.dmg });
          burst(g, e.x, e.y, 10, 100, 150);
        }
      }
    }
    // 🌷 květomil: drží odstup a doléčuje zraněné nepřátele v okolí - zabij ho nejdřív!
    if (e.kind === 17 && !e.boss && !e.minib) {
      if (d < 230) {
        dirx = -dirx;
        diry = -diry;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0) {
        e.shootCd = 1.4;
        let ht: Enemy | null = null;
        let bw = 0.3;
        for (const e2 of g.enemies) {
          if (e2.dead || e2 === e || e2.hp >= e2.maxHp) continue;
          if (dist2(e.x, e.y, e2.x, e2.y) > 300 * 300) continue;
          const fr = e2.hp / e2.maxHp;
          if (fr < bw) {
            bw = fr;
            ht = e2;
          }
        }
        if (ht) {
          // bossovi doléčuje jen polovinu - ať ho jdeš zabít, ne čekat na vyhlazení
          const hAmt = ht.boss ? ht.maxHp * 0.025 + 3 : ht.maxHp * 0.06 + 5;
          ht.hp = Math.min(ht.maxHp, ht.hp + hAmt);
          ht.flash = 0.06;
          g.particles.push({ x: e.x, y: e.y - e.r, vx: (ht.x - e.x) * 0.9, vy: (ht.y - e.y) * 0.9 - 20, life: 0.45, maxLife: 0.45, r: 2.2, hue: 145 });
          addText(g, ht.x, ht.y - ht.r - 8, "💚", 145, 12);
        }
      }
    }
    // štvanec: náhodné výpady
    if (e.kind === 3) {
      e.lungeCd -= dt;
      if (e.lungeT > 0) {
        e.lungeT -= dt;
        sp *= 3.2;
      } else if (e.lungeCd <= 0 && d < 460) {
        e.lungeT = 0.45;
        e.lungeCd = 2.4 + Math.random();
      }
    }
    // duch: vlnivý let ze strany na stranu
    if (e.kind === 6) {
      const wob = Math.sin(g.gtime * 6 + e.id * 1.7) * 0.55;
      const ndx = dirx - diry * wob;
      const ndy = diry + dirx * wob;
      dirx = ndx;
      diry = ndy;
    }
    // boss: speciální útoky podle druhu
    if (e.boss) {
      // ⚔️ fáze bosse - normální boss má 2, finální 4 fáze; přechod = 10 s imunity a N× silnější boss
      const phases = e.final ? 4 : 2;
      if (e.phase < phases && e.hp <= e.maxHp * (1 - e.phase / phases)) {
        e.phase += 1;
        // vzchopení: 5 s imunity, trochu HP, větší rychlost
        e.immT = 5;
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.12);
        e.speed *= 1.12;
        // fáze N = N× větší poškození oproti základu (1→2 ×2, 2→3 ×1.5, 3→4 ×1.33)
        e.dmg = Math.round(e.dmg * (e.phase / (e.phase - 1)));
        g.shake = 12;
        burst(g, e.x, e.y, 30, e.hue, 240);
        addText(g, e.x, e.y - e.r - 16, `🛡️ FÁZE ${e.phase}! IMUNITA!`, 195, 20);
      }
      const phMul = 1 / e.phase; // fáze N = N× rychlejší kadence útoků
      // 🌷 květomil král se sám dotahuje - zabij ho dřív, než tě přeběhá
      if (e.kind === 17 && e.hp < e.maxHp && (e.immT ?? 0) <= 0) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.012 * dt);
      // mumie král & král duchů - prudký výpad (dash) k hrdinovi
      if (e.kind === 2 || e.kind === 6) {
        e.lungeCd -= dt;
        if (e.lungeT > 0) {
          e.lungeT -= dt;
          sp *= e.kind === 6 ? 4.2 : 3.8;
        } else if (e.lungeCd <= 0 && d < 420) {
          e.lungeT = e.kind === 6 ? 0.4 : 0.5;
          e.lungeCd = e.kind === 6 ? 2.6 : 3.2;
          burst(g, e.x, e.y, 6, e.hue, 140);
        }
      }
      // rozpulčák - pravidelně plodí malé rozpulce
      if (e.kind === 8) {
        e.lungeCd -= dt;
        if (e.lungeCd <= 0) {
          e.lungeCd = 4.5;
          for (let s = 0; s < 2; s++) {
            const shp = 20 + g.time * 0.3;
            g.enemies.push({
              id: g.nextId++,
              x: e.x + (Math.random() - 0.5) * 50,
              y: e.y + (Math.random() - 0.5) * 50,
              r: 12,
              hp: shp,
              maxHp: shp,
              speed: 62,
              dmg: Math.round(e.dmg * 0.45),
              hue: 300,
              big: false,
              flash: 0,
              kbx: 0,
              kby: 0,
              dead: false,
              kind: 8,
              slow: 0,
              lungeCd: 1,
              lungeT: 0,
              shootCd: 1,
              boss: false,
              minib: false,
              final: false,
              phase: 1,
            });
          }
          burst(g, e.x, e.y, 8, 300, 120);
        }
      }
      // král slizů - pravidelně plodí slizy
      if (e.kind === 0) {
        e.lungeCd -= dt;
        if (e.lungeCd <= 0) {
          e.lungeCd = 4.2;
          for (let s = 0; s < 2; s++) {
            const shp = 16 + g.time * 0.25;
            g.enemies.push({
              id: g.nextId++,
              x: e.x + (Math.random() - 0.5) * 50,
              y: e.y + (Math.random() - 0.5) * 50,
              r: 11,
              hp: shp,
              maxHp: shp,
              speed: 72,
              dmg: Math.round(e.dmg * 0.4),
              hue: 120,
              big: false,
              flash: 0,
              kbx: 0,
              kby: 0,
              dead: false,
              kind: 0,
              slow: 0,
              lungeCd: 1,
              lungeT: 0,
              shootCd: 1,
              boss: false,
              minib: false,
              final: false,
              phase: 1,
            });
          }
          burst(g, e.x, e.y, 8, 120, 120);
        }
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0) {
        // telegrafované zóny - každý druh jinak rychlý a hustý
        if (e.kind === 5) {
          e.shootCd = 0.28 * (e.final ? 0.75 : 1) * phMul; // v1.13.x: o 50 % rychleji než v1.13 (×5→×7,5 původní)
          for (let k = 0; k < (e.final ? 5 : 3); k++) {
            const tx = th.x + (Math.random() - 0.5) * 150;
            const ty = th.y + (Math.random() - 0.5) * 150;
            g.telegraphs.push({ x: tx, y: ty, r: 46, t: 0, dur: 0.7, dmg: e.dmg * 0.7 });
          }
          // arcišaman navíc vystřelí koule do tří stran
          const ba = Math.atan2(dy, dx);
          for (let s = -1; s <= 1; s++) {
            g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(ba + s * 0.28) * 260, vy: Math.sin(ba + s * 0.28) * 260, life: 4, dmg: e.dmg * 0.5 });
          }
        } else if (e.kind === 6) {
          // král duchů - rychlé drobné zóny
          e.shootCd = 0.23 * (e.final ? 0.75 : 1) * phMul; // v1.13.x: o 50 % rychleji než v1.13
          for (let k = 0; k < (e.final ? 7 : 4); k++) {
            const tx = th.x + (Math.random() - 0.5) * 170;
            const ty = th.y + (Math.random() - 0.5) * 170;
            g.telegraphs.push({ x: tx, y: ty, r: 40, t: 0, dur: 0.6, dmg: e.dmg * 0.7 });
          }
        } else if (e.kind === 7) {
          // kanón obr - obří zóny, ale pomaleji
          e.shootCd = 0.37 * (e.final ? 0.75 : 1) * phMul; // v1.13.x: o 50 % rychleji než v1.13
          for (let k = 0; k < (e.final ? 4 : 2); k++) {
            const tx = th.x + (Math.random() - 0.5) * 120;
            const ty = th.y + (Math.random() - 0.5) * 120;
            g.telegraphs.push({ x: tx, y: ty, r: 92, t: 0, dur: 0.95, dmg: e.dmg * 0.7 });
          }
        } else if (e.kind === 8) {
          // rozpulčák - zóny ve středním tempu
          e.shootCd = 0.32 * (e.final ? 0.75 : 1) * phMul; // v1.13.x: o 50 % rychleji než v1.13
          const n = (e.final ? 4 : 2) + (Math.random() < 0.5 ? 1 : 0);
          for (let k = 0; k < n; k++) {
            const tx = th.x + (Math.random() - 0.5) * 150;
            const ty = th.y + (Math.random() - 0.5) * 150;
            g.telegraphs.push({ x: tx, y: ty, r: 55, t: 0, dur: 0.75, dmg: e.dmg * 0.7 });
          }
        } else {
          e.shootCd = 0.35 * (e.final ? 0.75 : 1) * phMul; // v1.13.x: o 50 % rychleji než v1.13
          const n = (e.final ? 4 : 2) + (Math.random() < 0.4 ? 1 : 0);
          for (let k = 0; k < n; k++) {
            const tx = th.x + (Math.random() - 0.5) * 140;
            const ty = th.y + (Math.random() - 0.5) * 140;
            g.telegraphs.push({ x: tx, y: ty, r: 60, t: 0, dur: 0.8, dmg: e.dmg * 0.7 });
          }
        }
        // fáze 2+: nový útok - přímé projektily na hrdinu
        // finální bossové střílí spršku lehce naváděných projektilů
        if (e.phase >= 2) {
          const ba = Math.atan2(dy, dx);
          const cnt = e.final ? (e.phase >= 4 ? 12 : e.phase >= 3 ? 8 : 5) : e.phase >= 3 ? 5 : 3;
          for (let s = -(cnt - 1) / 2; s <= (cnt - 1) / 2; s++) {
            g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(ba + s * 0.22) * 300, vy: Math.sin(ba + s * 0.22) * 300, life: 4, dmg: Math.round(e.dmg * 0.4), home: e.final ? 0.6 : 0 });
          }
        }
        // fáze 3 (finální zúřilost): kruhová sprška projektilů
        if (e.phase >= 3) {
          const n2 = e.final ? (e.phase >= 4 ? 18 : 14) : 10;
          const off = Math.random() * Math.PI;
          for (let s = 0; s < n2; s++) {
            const sa = off + (s / n2) * Math.PI * 2;
            g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(sa) * 220, vy: Math.sin(sa) * 220, life: 3.5, dmg: Math.round(e.dmg * 0.35), home: e.final && s % 2 === 0 ? 0.6 : 0 });
          }
        }
        burst(g, e.x, e.y, 5, e.hue, 120);
      }
      // 🏟️ (v1.16: boss už není držen v aréně - volně táhne na hrad)
    }
    // šaman: drží odstup a střílí koule (boss-arcišaman má vlastní režim)
    if (e.kind === 5 && !e.boss) {
      if (d < 190) {
        dirx = -dirx;
        diry = -diry;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 480) {
        e.shootCd = 2.6;
        const bs = 240;
        g.eBolts.push({ x: e.x, y: e.y, vx: dirx * bs, vy: diry * bs, life: 4, dmg: e.dmg });
        burst(g, e.x, e.y, 3, 195, 90);
      }
    }
    // 🌟 elitní příšera: drží odstup a pálí dávku tří rychlých kouli
    if (e.kind === 9) {
      if (d < 240) {
        dirx = -dirx;
        diry = -diry;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 520) {
        e.shootCd = 1.7;
        const ba2 = Math.atan2(th.y - e.y, th.x - e.x);
        for (let s2 = -1; s2 <= 1; s2++) {
          g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(ba2 + s2 * 0.16) * 300, vy: Math.sin(ba2 + s2 * 0.16) * 300, life: 4, dmg: e.dmg });
        }
        burst(g, e.x, e.y, 4, 265, 110);
      }
    }
    // 💣 dynamiter: drží střední odstup, obchází tě a háže dynamit (polovina HP!)
    // 🧟 mumie: obvazy se stahují a rány se samy zacelují
    if (e.kind === 2 && !e.boss && !e.minib && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + 2.5 * dt);
    }
    // 👹 brut: rozřízené dupnutí - rázová vlnka zraní blízko stojícího hrdinu
    if (e.kind === 4 && !e.boss && !e.minib) {
      e.lungeCd -= dt;
      if (e.lungeCd <= 0 && d < 180) {
        e.lungeCd = 4.5;
        g.shake = Math.max(g.shake, 5);
        burst(g, e.x, e.y, 16, e.hue, 200);
        addText(g, e.x, e.y - e.r - 12, "💢", 70, 17);
        if (d < 150 && th.invuln <= 0) damageHero(g, Math.round(e.dmg * 0.7), th);
      }
    }
    // 👻 duch: fáze - prolnul skrze hrdinu i střely
    if (e.kind === 6 && !e.boss) {
      e.lungeCd -= dt;
      if (e.lungeT > 0) {
        e.lungeT -= dt;
      } else if (e.lungeCd <= 0) {
        e.lungeT = 1.6;
        e.lungeCd = 5 + Math.random() * 2;
        burst(g, e.x, e.y, 7, 175, 90);
        addText(g, e.x, e.y - e.r - 10, "🌀", 60, 14);
      }
    }
    // 🗿 kamenáč: mrští balvanem po hrdinovi
    if (e.kind === 7 && !e.boss && !e.minib) {
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 520) {
        e.shootCd = 4;
        const ra = Math.atan2(th.y - e.y, th.x - e.x);
        g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(ra) * 240, vy: Math.sin(ra) * 240, life: 4, dmg: Math.round(e.dmg * 0.6) });
        burst(g, e.x, e.y, 7, e.hue, 130);
        addText(g, e.x, e.y - e.r - 12, "🪨", 60, 15);
      }
    }
    // 😈 rozpulc: blik-teleport blízko hrdiny
    if (e.kind === 8 && !e.boss && !e.minib) {
      e.lungeCd -= dt;
      if (e.lungeCd <= 0 && d > 90) {
        e.lungeCd = 5.5 + Math.random() * 1.5;
        burst(g, e.x, e.y, 9, 300, 150);
        const ta = Math.random() * Math.PI * 2;
        const td = 130 + Math.random() * 70;
        e.x = Math.max(e.r, Math.min(ARENA_W - e.r, th.x + Math.cos(ta) * td));
        e.y = Math.max(e.r, Math.min(ARENA_H - e.r, th.y + Math.sin(ta) * td));
        burst(g, e.x, e.y, 9, 300, 150);
        addText(g, e.x, e.y - e.r - 10, "✨", 60, 15);
      }
    }
    if (e.kind === 10) {
      if (d < 280) {
        dirx = -dirx;
        diry = -diry;
      } else if (d < 460) {
        // drží odstup a těkavě obchází hrdinu v obráceném směru
        const sg = Math.sin(g.gtime * 1.3 + e.id * 2.1) >= 0 ? 1 : -1;
        const ndx = -diry * sg;
        const ndy = dirx * sg;
        dirx = ndx;
        diry = ndy;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 620) {
        e.shootCd = 3.2;
        // 💣 zóna dopadu: rudá → zežloutne těsně před výbuchem, dmg = polovina max HP
        g.telegraphs.push({ x: th.x + (Math.random() - 0.5) * 40, y: th.y + (Math.random() - 0.5) * 40, r: 58, t: 0, dur: 1.1, dmg: th.maxHp * 0.5, dyn: true });
        addText(g, e.x, e.y - e.r - 10, "💣", 20, 15);
      }
    }
    if (e.kind === 11) {
      // ⛏️ MINER - drží větší odstup než dynamiter, couvá, když se přiblížíš
      if (d < 190) {
        dirx = -dirx;
        diry = -diry;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 900) {
        e.shootCd = 3.4;
        // krumpáč-bumerang: vyletí k tobě, brzdí se a vrací se zpět k minerovi
        const pa = Math.atan2(dy, dx);
        g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(pa) * 400, vy: Math.sin(pa) * 400, life: 6, dmg: e.dmg, boom: 0, oid: e.id });
        addText(g, e.x, e.y - e.r - 10, "⛏️", 20, 15);
      }
    }
    // 🐝 vosa: kličkuje ze strany na stranu (úhyb se musí předvídat)
    if (e.kind === 12) {
      const sw = Math.sin(g.gtime * 8 + e.id * 3.1) * 0.85;
      const nx = dirx - diry * sw;
      const ny = diry + dirx * sw;
      dirx = nx;
      diry = ny;
    }
    // 🦡 jezevec: zahrabe se, proběhne pod zemí k hrdinovi a vyletí výbuchem
    if (e.kind === 13) {
      e.lungeCd -= dt;
      if ((e.subT ?? 0) <= 0 && e.lungeCd <= 0) {
        e.subT = 2.4;
        burst(g, e.x, e.y, 10, 30, 120);
        addText(g, e.x, e.y - e.r - 10, "🕳️", 60, 14);
      }
      if ((e.subT ?? 0) > 0) {
        e.subT = (e.subT ?? 0) - dt;
        sp = 200; // pod zemí se plazí rychle
        if ((e.subT ?? 0) <= 0) {
          e.subT = 0;
          e.lungeCd = 6.5 + Math.random() * 1.5;
          // výstup - výbuch hlíny: telegrafovaná zóna přímo na místě vynoření
          g.telegraphs.push({ x: e.x, y: e.y, r: 55, t: 0, dur: 0.65, dmg: e.dmg });
          burst(g, e.x, e.y, 14, 30, 170);
          g.shake = Math.max(g.shake, 4);
        }
      }
    }
    // ☠️ kostlivec: schopnost povstat řeší killEnemy (jeden restart za život)
    // 🔥 sopkaš: za sebou nechává hořící stopu z malých zón
    if (e.kind === 15) {
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 700) {
        e.shootCd = 0.55;
        g.telegraphs.push({ x: e.x, y: e.y, r: 22, t: 0, dur: 0.85, dmg: Math.max(4, e.dmg * 0.35) });
      }
    }
    // ❄️ ledovec: drží odstup a střílí mrazivé koule, které hrdinu zpomalí
    if (e.kind === 16) {
      if (d < 200) {
        dirx = -dirx;
        diry = -diry;
      }
      e.shootCd -= dt;
      if (e.shootCd <= 0 && d < 560) {
        e.shootCd = 3.8;
        const fa = Math.atan2(dy, dx);
        g.eBolts.push({ x: e.x, y: e.y, vx: Math.cos(fa) * 230, vy: Math.sin(fa) * 230, life: 4, dmg: e.dmg, slow: true });
        addText(g, e.x, e.y - e.r - 10, "❄️", 30, 15);
      }
    }
    e.x += (dirx * sp + e.kbx) * dt;
    e.y += (diry * sp + e.kby) * dt;
    e.kbx *= 0.86;
    e.kby *= 0.86;
    // 🏰 směr, kterým netvor letí - podle něj se orientují siluety na pochodu
    if (sp > 1) e.fa = Math.atan2(diry, dirx);
    // 🏰 útok na hradbu: dokud hrad stojí, buší sekána do brány
    if (attackingCastle) {
      e.castleCd = (e.castleCd ?? 0.6) - dt;
      if (e.castleCd <= 0) {
        e.castleCd = 1.1;
        damageCastle(g, Math.max(2, Math.round(e.dmg * 0.45)));
        addText(g, e.x + (Math.random() - 0.5) * 16, e.y - e.r - 8, "🔨", 30, 13);
      }
    }
    // 🌬️ silný vítr postrkuje i nepřátele
    if (g.weather === "wind") {
      e.x += Math.cos(g.windA) * 26 * dt;
      e.y += Math.sin(g.windA) * 26 * dt;
    }
    e.x = Math.max(e.r, Math.min(ARENA_W - e.r, e.x));
    e.y = Math.max(e.r, Math.min(ARENA_H - e.r, e.y));
    // 🏰 za hradbu nikdo nevleze - zeď stojí po celé pravé straně mapy
    if (e.x > CASTLE_FRONT - e.r) e.x = CASTLE_FRONT - e.r;
    if (marches) {
      // 🗼 ani zdivem postavenou věží se neproejde - couvne se ven z kruhu
      for (const tw of g.towers) {
        if (tw.tier <= 0 || tw.hp <= 0) continue;
        const tcx = e.x - tw.x;
        const tcy = e.y - tw.y;
        const tcd = Math.hypot(tcx, tcy) || 1;
        if (tcd < tw.r + e.r) {
          e.x = tw.x + (tcx / tcd) * (tw.r + e.r);
          e.y = tw.y + (tcy / tcd) * (tw.r + e.r);
        }
      }
    }
    // kontakt s hrdinou (duch ve fázi prolnul skrz a neubližuje, zahrabaný jezevec taky ne)
    const rr = e.r + 13;
    const phased6 = e.kind === 6 && !e.boss && e.lungeT > 0;
    const subbed13 = (e.subT ?? 0) > 0;
    if (!phased6 && !subbed13 && dist2(e.x, e.y, th.x, th.y) < rr * rr && th.invuln <= 0) {
      damageHero(g, e.dmg, th);
      // 🩸 netopýr-upír: při kousnutí se napije a vzpamatuje se
      if (e.kind === 1 && !e.dead) {
        e.hp = Math.min(e.maxHp, e.hp + 6);
        burst(g, e.x, e.y, 5, 350, 110);
        addText(g, e.x, e.y - e.r - 10, "🩸", 45, 14);
      }
      // 🐝 vosa: žihadlo otráví - jed tická pár sekund
      if (e.kind === 12) {
        th.poisT = 3;
        addText(g, th.x, th.y - 34, "🤢 OTRAVEN!", 100, 14);
      }
    }
    // ⚙️ nepřátelé ničí turetky dotykem (v noci dvakrát rychleji)
    if (!phased6 && !subbed13 && g.turrets.length > 0) {
      for (const tu of g.turrets) {
        const trr = e.r + 9;
        if (dist2(e.x, e.y, tu.x, tu.y) < trr * trr) {
          damageTurret(g, tu, e.dmg * (g.night ? 2 : 1) * 0.8 * dt);
        }
      }
    }
  }
  // ⏱ na bosse máš 1:40 - čas vyprší = automatická smrt
  // ⏱ v1.16: minutový limit na bosse je pryč - bez arény si boss na hrad časuje sám

  // telegrafy bossů - za časového limitu projektily dopadnou
  for (let i = g.telegraphs.length - 1; i >= 0; i--) {
    const tl = g.telegraphs[i];
    tl.t += dt;
    if (tl.t >= tl.dur) {
      // 💥 dopad - výbuch
      burst(g, tl.x, tl.y, 14, 0, 240);
      burst(g, tl.x, tl.y, 8, 30, 160);
      g.shake = Math.max(g.shake, 6);
      if (g.gtime - (g.lastBoomSfx ?? 99) > 0.18) {
        g.lastBoomSfx = g.gtime;
        playSfx(g, "boom");
      }
      // 💣 přátelská bomba (náletek vojáka) - pálení platí netvorům, ne tobě
      if (tl.friendly) {
        // 🕸️ jen nepřátelé v dosahu zóny
        gridEach(tl.x, tl.y, tl.r + 120, (e) => {
          if (e.dead || (e.immT ?? 0) > 0 || (e.subT ?? 0) > 0) return;
          if (dist2(e.x, e.y, tl.x, tl.y) < (tl.r + e.r) * (tl.r + e.r)) {
            e.hp -= tl.dmg;
            e.flash = 0.1;
            const kd = Math.hypot(e.x - tl.x, e.y - tl.y) || 1;
            e.kbx += ((e.x - tl.x) / kd) * 200;
            e.kby += ((e.y - tl.y) / kd) * 200;
            if (e.hp <= 0) killEnemy(g, e);
          }
        });
      } else {
        for (const pl of g.players) {
          if (!pl.ready || !pl.alive) continue;
          mpSwapIn(g, pl);
          if (g.hero.invuln <= 0 && dist2(g.hero.x, g.hero.y, tl.x, tl.y) < (tl.r + 13) * (tl.r + 13)) {
            damageHero(g, tl.dmg);
          }
          mpSwapOut(g);
        }
        // ⚙️ výbuch zóny rozstřílí i turetky v dosahu
        for (const tu of g.turrets) {
          if (dist2(tu.x, tu.y, tl.x, tl.y) < (tl.r + 10) * (tl.r + 10)) {
            damageTurret(g, tu, tl.dmg);
          }
        }
      }
      g.telegraphs.splice(i, 1);
    }
  }
  // nepřátelské koule (šaman)
  for (let i = g.eBolts.length - 1; i >= 0; i--) {
    const b = g.eBolts[i];
    // ⛏️ krumpáč-bumerang: nejdřív se brzdí, pak se vrací k minerovi, který ho chytne
    if (b.boom !== undefined) {
      b.boom += dt;
      if (b.boom < 1.25) {
        const f = 1 - 0.85 * dt;
        b.vx *= f;
        b.vy *= f;
      } else {
        const own = g.enemies.find((oe) => oe.id === b.oid && !oe.dead);
        if (own) {
          const oa = Math.atan2(own.y - b.y, own.x - b.x);
          const osp = Math.min(380, 140 + (b.boom - 1.25) * 300);
          b.vx = Math.cos(oa) * osp;
          b.vy = Math.sin(oa) * osp;
          if (dist2(b.x, b.y, own.x, own.y) < (own.r + 8) * (own.r + 8)) b.life = 0;
        } else {
          b.life = Math.min(b.life, 0.4);
        }
      }
    }
    // lehce naváděný projektil - pomalé přitáčení k hrdinovi (uhýbat jde)
    if (b.home) {
      const bh = mpNearHero(g, b.x, b.y) || h;
      const hd = Math.hypot(bh.x - b.x, bh.y - b.y) || 1;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const tA = Math.atan2(bh.y - b.y, bh.x - b.x);
      const cA = Math.atan2(b.vy, b.vx);
      let dA = tA - cA;
      while (dA > Math.PI) dA -= Math.PI * 2;
      while (dA < -Math.PI) dA += Math.PI * 2;
      // 🧭 síla navádění: finální bossové 60 % (dřív 40 %); samotné navádění točí o půlku víc (2.2 → 3.3)
      const turn = Math.max(-3.3 * (b.home || 0) * dt, Math.min(3.3 * (b.home || 0) * dt, dA));
      b.vx = Math.cos(cA + turn) * sp;
      b.vy = Math.sin(cA + turn) * sp;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    let remove = b.life <= 0 || b.x < 0 || b.x > ARENA_W || b.y < 0 || b.y > ARENA_H;
    if (!remove) {
      for (const pl of g.players) {
        if (!pl.ready || !pl.alive) continue;
        mpSwapIn(g, pl);
        if (g.hero.invuln <= 0 && dist2(b.x, b.y, g.hero.x, g.hero.y) < 17 * 17) {
          damageHero(g, b.dmg);
          // ❄️ mrazivá koule ledovce - hrdinu na chvíli zpomalí
          if (b.slow) {
            g.hero.slowT = Math.max(g.hero.slowT, 2.4);
            burst(g, b.x, b.y, 8, 195, 130);
            addText(g, g.hero.x, g.hero.y - 34, "❄️ ZPOMALEN!", 195, 14);
          }
          burst(g, b.x, b.y, 8, 195, 150);
          remove = true;
        }
        mpSwapOut(g);
        if (remove) break;
      }
    }
    // 🏰 koule, které přeletí hrdinu, naráz do hradby (🌾 v klasice jen zmizí na okraji mapy)
    if (!remove && b.x + 10 > CASTLE_FRONT) {
      if (!g.classic) damageCastle(g, Math.max(2, Math.round(b.dmg * 0.5)));
      burst(g, b.x, b.y, 6, 30, 130);
      remove = true;
    }
    if (remove) {
      g.eBolts[i] = g.eBolts[g.eBolts.length - 1];
      g.eBolts.pop();
    }
  }
  // jednoduchá separace, aby se nehrnuli do jednoho bodu
  const es = g.enemies;
  // při zácpě přes 110 nepřátel řešíme jen bossy/minibossy (O(n²) by zaseklo FPS)
  const heavy = es.length > 110;
  // 🕸️ mřížka se přestaví podle aktuálních pozic - separace běží jen mezi sousedy
  buildGrid(g);
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (a.dead) continue;
    gridEach(a.x, a.y, a.r + 100, (b) => {
      // každý pár jen jednou (a.id < b.id) a bez přesahu přes hranice buněk
      if (b === a || b.dead || a.id >= b.id) return;
      if (heavy && !a.boss && !a.minib && !b.boss && !b.minib) return;
      const rr = a.r + b.r;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < rr * rr) {
        const d = Math.sqrt(d2);
        const push = ((rr - d) / d) * 0.4;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    });
  }
  for (let i = es.length - 1; i >= 0; i--) {
    if (es[i].dead) es.splice(i, 1);
  }

  // 🔗 slučování XP orbů (v1.13): dotknou-li se jejich barevné zóny, pohltí jedna druhou
  // a XP se sečtou - koule tak na louce postupně roste 🟡 → 🔴 (64 XP) → 🔵 (16 384 XP)
  for (let oi = 0; oi < g.orbs.length; oi++) {
    const a = g.orbs[oi];
    if (a.pk !== 0) continue;
    for (let oj = oi + 1; oj < g.orbs.length; oj++) {
      const b = g.orbs[oj];
      if (b.pk !== 0) continue;
      const rr = (a.r + b.r) * 2.2 + 6;
      if (dist2(a.x, a.y, b.x, b.y) >= rr * rr) continue;
      // pohltí vždy ta větší koule (obsahy se prohodí, aby indexy zůstaly v pořádku)
      if (b.xp > a.xp) {
        const t = { x: a.x, y: a.y, vx: a.vx, vy: a.vy, r: a.r, xp: a.xp, hue: a.hue };
        a.x = b.x; a.y = b.y; a.vx = b.vx; a.vy = b.vy; a.r = b.r; a.xp = b.xp; a.hue = b.hue;
        b.x = t.x; b.y = t.y; b.vx = t.vx; b.vy = t.vy; b.r = t.r; b.xp = t.xp; b.hue = t.hue;
      }
      a.xp += b.xp;
      const st = orbStyle(a.xp);
      a.r = st.r;
      a.hue = st.hue;
      g.orbs.splice(oj, 1);
      oj--; // po splice se zbytek pole posune - další kandidát je na stejném indexu
    }
  }

  // orby: magnet + sběr (👥 v multiplayeru každou kouli přitahuje a sbírá nejbližší živý hrdina)
  for (let i = g.orbs.length - 1; i >= 0; i--) {
    const o = g.orbs[i];
    const oh = mpNearHero(g, o.x, o.y) || h;
    const oPl = oh !== h ? mpFindPl(g, oh) : null;
    if (oPl) mpSwapIn(g, oPl);
    const magnetR = HERO.magnet * (1 + g.stats.magnetMul);
    const m2 = magnetR * magnetR;
    const magAll = g.magT > 0;
    const dx = oh.x - o.x;
    const dy = oh.y - o.y;
    const d2 = dx * dx + dy * dy;
    if (magAll || d2 < m2) {
      const d = Math.sqrt(d2) || 1;
      o.vx += (dx / d) * (magAll ? 1500 : 900) * dt;
      o.vy += (dy / d) * (magAll ? 1500 : 900) * dt;
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.vx *= 0.94;
    o.vy *= 0.94;
    // 🟠 zóna sběru = celá barevná plocha orbu (halo 2.2× poloměr), ne jen bod v centru
    const takeR = o.r * 2.2;
    if (d2 < takeR * takeR) {
      if (o.pk === 1) {
        // ❤️ srdíčko
        oh.hp = Math.min(oh.maxHp, oh.hp + 35);
        addText(g, oh.x, oh.y - 26, "+35 HP", 130, 16);
        burst(g, o.x, o.y, 6, 130, 90);
        playSfx(g, "ding");
      } else if (o.pk === 2) {
        // 💣 bomba - velký plošný výbuch, okruh označí dosah
        const br = 260;
        const bdmg = 50 + g.level * 8;
        g.shake = Math.max(g.shake, 12);
        playSfx(g, "boom");
        burst(g, oh.x, oh.y, 20, 25, 280);
        burst(g, oh.x, oh.y, 12, 48, 220);
        // okruh ohně kolem hrdiny vymezuje celý dosah výbuchu
        for (let p = 0; p < 36; p++) {
          const pa = (p / 36) * Math.PI * 2;
          g.particles.push({
            x: oh.x + Math.cos(pa) * (br - 8),
            y: oh.y + Math.sin(pa) * (br - 8),
            vx: Math.cos(pa) * 140,
            vy: Math.sin(pa) * 140,
            life: 0.55,
            maxLife: 0.55,
            r: 3.2,
            hue: 25,
          });
        }
        addText(g, oh.x, oh.y - 28, "💣 BUM!", 25, 18);
        // 💥 mohutná dvojitá rázová vlna výbuchu
        shock(g, oh.x, oh.y, br + 40, 25, 0.6, 12, 0.3);
        shock(g, oh.x, oh.y, br * 0.55, 40, 0.45, 7, 0.2);
        // 🕸️ výbuch zasáhne jen nepřátele v dosahu (mřížka místo celé mapy)
        gridEach(oh.x, oh.y, br + 100, (e) => {
          if (e.dead) return;
          if (e.immT && e.immT > 0) return;
          const dd = dist2(e.x, e.y, oh.x, oh.y);
          if (dd < br * br) {
            e.hp -= bdmg * (1 - Math.sqrt(dd) / (br * 1.4));
            e.flash = 0.09;
            if (e.hp <= 0) killEnemy(g, e);
          }
        });
      } else if (o.pk === 3) {
        // 🧲 magnet - vysaje všechny koule z celé mapy
        g.magT = 2.2;
        addText(g, oh.x, oh.y - 28, "🧲 MAGNET!", 210, 18);
        burst(g, oh.x, oh.y, 14, 210, 160);
        playSfx(g, "magnet");
        // modrá pulzující vlna přitahuje koule k hrdinovi
        shock(g, oh.x, oh.y, 420, 210, 0.7, 6, 0.1);
      } else {
        // 🔥 XP s combo bonusem
        g.xp += o.xp * g.xpMul * comboXpMul(g) * (g.bloodMoon ? 2 : 1);
        playSfx(g, "orb");
        burst(g, o.x, o.y, 4, 48, 90);
      }
      g.orbs.splice(i, 1);
    }
    if (oPl) mpSwapOut(g);
  }

  // endgame: nepřátelé na mapě sílí - +2 % životů i rychlosti každých 14 s
  g.growT -= dt;
  if (g.growT <= 0) {
    g.growT = 14;
    for (const e of g.enemies) {
      if (e.dead) continue;
      e.maxHp *= 1.02;
      e.hp *= 1.02;
      // ⚖️ rychlost roste jen do stropu - ať endgame nepřátelé neběží nadzvukově
      if (e.speed < 230) e.speed *= 1.02;
    }
  }

  // spawn ředitel (během bosse se běžní nepřátelé nerozmnožují; déšť = rychlejší porod)
  g.spawnT -= dt;
  // 👇 míň nepřátel, ale každý je tvrdší: pomalejší porod + nižší strop + vzácnější dvojité spawny
  // 👇 v1.12: netvorů polovina, ale každý je 4× tvrdší - pomalý porod, nižší strop
  const interval = Math.max(0.12, ((1.05 - g.time * 0.005) / 9.6) * (g.weather === "rain" ? 0.6 : 1) * (g.bloodMoon ? 0.5 : 1));
  if (g.spawnT <= 0 && g.enemies.length < (g.time > 600 ? 22 : 28) && !g.arena.active) {
    g.spawnT = interval;
    spawnEnemy(g);
    // dvojité spawny jsou vzácnější - ať si skupinky střílejců vyniknou
    if (Math.random() < Math.min(0.55, 0.06 + g.time * 0.001)) spawnEnemy(g);
  }

  // 🌟 elitní vlna - po 3. minutě každých 35 s přibude skupina extra silných nepřátel (pakt lovce častěji)
  if (g.time > 180 && !g.arena.active) {
    g.waveT -= dt;
    if (g.waveT <= 0) {
      g.waveT = g.pactTaken.includes("pact_hunter") ? 22 : 35;
      spawnEliteWave(g);
      g.shake = Math.max(g.shake, 6);
    }
  }

  // boss každých 3 minuty (v1.23: dřív 90 s) - vždy, i když žije starý boss
  // (každý nový boss odročí kill-timer zase na 100 s)
  if (g.time >= g.nextBoss) {
    g.nextBoss += 180;
    g.bossWarned = false;
    spawnBoss(g);
  }

  // ⚠️ varování 10 s před bossem - ať tě nezaskočí zelený nebe
  if (!g.bossWarned && g.nextBoss - g.time <= 10) {
    g.bossWarned = true;
    addText(g, h.x, h.y - 70, "⚠️ BOSS SE BLÍŽÍ!", 0, 17);
    playSfx(g, "elite");
  }

  // 🌟 mini-boss každých 45 s (ne uprostřed souboje v aréně)
  if (g.time >= g.nextMini && !g.arena.active) {
    g.nextMini += 45;
    spawnMini(g);
  }

  // bedny z bosse: přitahují se a sbírají (👥 sebere je nejbližší živý hrdina)
  const crateMagR = HERO.magnet * (1 + g.stats.magnetMul);
  const cmr2 = crateMagR * crateMagR;
  for (let i = g.crates.length - 1; i >= 0; i--) {
    const c = g.crates[i];
    c.t += dt;
    const ch = mpNearHero(g, c.x, c.y) || h;
    const cdx = ch.x - c.x;
    const cdy = ch.y - c.y;
    const cd2 = cdx * cdx + cdy * cdy;
    if (cd2 < cmr2 && cd2 > 1) {
      const cd = Math.sqrt(cd2);
      c.x += (cdx / cd) * 220 * dt;
      c.y += (cdy / cd) * 220 * dt;
    }
    if (cd2 < 26 * 26) {
      g.crates.splice(i, 1);
      // 👥 bednu otevře ten, kdo ji sebral - hostovi pošle karty hostitel po síti
      const cPl = ch !== h ? mpFindPl(g, ch) : null;
      if (cPl) cPl.cratePending = true;
      else g.crateOpen = true;
      playSfx(g, "crate");
      burst(g, c.x, c.y, 16, 48, 190);
      shock(g, c.x, c.y, 140, 48, 0.45, 6, 0.18);
      addText(g, c.x, c.y - 30, "📦 +5 upgradů!", 48, 17);
    }
  }

  // 🪤 v1.27 pasti - netvor šlápne a vybouchne (AoE + zpomalení), vydrží 45 s
  for (let tri = g.traps.length - 1; tri >= 0; tri--) {
    const trp = g.traps[tri];
    trp.t += dt;
    if (trp.t > 45) {
      g.traps.splice(tri, 1);
      continue;
    }
    let boomT = false;
    for (const e of g.enemies) {
      if (e.dead || (e.subT ?? 0) > 0) continue;
      if (dist2(e.x, e.y, trp.x, trp.y) < (e.r + 16) * (e.r + 16)) {
        boomT = true;
        break;
      }
    }
    if (boomT) {
      const dmgT = 45 + g.time * 0.35;
      for (const e of g.enemies) {
        if (e.dead || (e.subT ?? 0) > 0) continue;
        if (dist2(e.x, e.y, trp.x, trp.y) < 110 * 110) {
          e.hp -= dmgT;
          e.slow = Math.max(e.slow, 1.6);
          e.flash = 0.15;
          if (e.hp <= 0) killEnemy(g, e);
        }
      }
      burst(g, trp.x, trp.y, 16, 25, 210);
      shock(g, trp.x, trp.y, 110, 25, 0.4, 6, 0.2);
      playSfx(g, "boom");
      g.traps.splice(tri, 1);
    }
  }

  // 💓 v1.27 heartbeat - při HP pod 25 % ti v hrudi buší (sfx + jemné otřesy)
  if (!g.over && g.running && h.hp < h.maxHp * 0.25) {
    g.heartT -= dt;
    if (g.heartT <= 0) {
      g.heartT = 1.15;
      playSfx(g, "heart");
      g.shake = Math.max(g.shake, 1.2);
    }
  } else {
    g.heartT = 0.4;
  }

  // 🩸 v1.27 KRVAVÝ MĚSÍC + 🧨 POKLADNÍ SKŘÍTEK - náhodné eventy v průběhu runu
  if (!g.over && g.running && !g.sandbox) {
    if (g.bloodMoon) {
      g.bloodT -= dt;
      if (g.bloodT <= 0) {
        g.bloodMoon = false;
        addText(g, h.x, h.y - 64, "🌙 Krvavý měsíc pominul", 200, 16);
      }
    } else {
      g.eventT -= dt;
      if (g.eventT <= 0) {
        g.eventT = 70 + Math.random() * 40;
        const roll = Math.random();
        if (g.time > 90 && roll < 0.3) {
          g.bloodMoon = true;
          g.bloodT = 20;
          g.bloodMoons += 1;
          addText(g, h.x, h.y - 78, "🩸 KRVAVÝ MĚSÍC! Netvoři se rojí — XP ×2!", 0, 20);
          g.shake = Math.max(g.shake, 8);
          playSfx(g, "moon");
        } else if (!g.classic && g.time > 60 && roll < 0.65) {
          spawnEnemy(g, 20, 260, 140 + Math.random() * (ARENA_H - 280));
          addText(g, h.x, h.y - 78, "🧨 POKLADNÍ SKŘÍTEK! Chyť ho, než uteče!", 120, 18);
          playSfx(g, "goblin");
        }
      }
    }
  }

  // 🎓 v1.27 tutoriál - prvních 50 s úplně prvního runu napoví ovládání
  if (g.tut && !g.over && g.running) {
    const tutAt = (tt: number, msg: string) => {
      if (g.time > tt && g.time - dt <= tt) addText(g, h.x, h.y - 96, msg, 60, 17);
    };
    tutAt(2, "👇 Pohyb: WASD / šipky / prstem");
    tutAt(9, "💨 Úhyb: MEZERNÍK / tlačítko");
    tutAt(17, "⚡ Ultimátum třídy: E / tlačítko");
    tutAt(26, "🗼 U rozpadliny: F postaví věž za 🪙");
    tutAt(38, "🪤 G past · 🧱 R oprava hradu · 🗼 V druh věže");
    if (g.time > 50) g.tut = false;
  }

  // 🌦️ POČASÍ - náhodné epizody se zvláštními pravidly (déšť/bouřka/vítr)
  g.weatherT -= dt;
  if (g.weatherT <= 0) {
    if (g.weather === "") {
      if (g.time > 60 && Math.random() < 0.45) {
        g.weather = ["rain", "storm", "wind"][Math.floor(Math.random() * 3)];
        g.weatherT = 25;
        g.windA = Math.random() * Math.PI * 2;
        g.windT = 1.2;
        addText(g, h.x, h.y - 72, `${WEATHERS[g.weather].emoji} ${WEATHERS[g.weather].name}!`, 210, 19);
        playSfx(g, "weather");
      } else {
        g.weatherT = 30;
      }
    } else {
      g.weather = "";
      g.weatherT = 45 + Math.random() * 30;
      addText(g, h.x, h.y - 60, "🌤️ Vyjasnilo se", 100, 15);
    }
  }
  // ⛈️ bouřka - náhodné blesky bijí kolem hrdiny (telegrafované!)
  if (g.weather === "storm") {
    g.windT -= dt;
    if (g.windT <= 0) {
      g.windT = 1.3;
      const mh = mpAnyHero(g) || h;
      const bx = Math.max(30, Math.min(ARENA_W - 30, mh.x + (Math.random() - 0.5) * 560));
      const by = Math.max(30, Math.min(ARENA_H - 30, mh.y + (Math.random() - 0.5) * 560));
      g.telegraphs.push({ x: bx, y: by, r: 36, t: 0, dur: 0.7, dmg: Math.round(12 + g.time * 0.02) });
      burst(g, bx, by, 5, 280, 160);
    }
  }

  // 👥 v multiplayeru klasika končí, až padnou všichni hráči najednou
  if (g.mp && g.classic && g.running && g.players.length > 1 && g.players.every((p) => !p.ready || !p.alive)) {
    g.over = true;
    g.running = false;
  }
}

function updateFx(g: Game, dt: number): void {
  g.shake = Math.max(0, g.shake - dt * 26);
  // 💀 závěrečný fade - svět po smrti hrdiny pomalu ztmavne
  if (g.over) g.overT = Math.min(1, g.overT + dt * 0.7);
  // 📣 boss intro banner vydrží 2,6 s a pak tiše zmizí
  if (g.bossIntroT > 0) g.bossIntroT = Math.max(0, g.bossIntroT - dt);
  // ⚔️ švihy meče dožívají krátce
  for (let i = g.slashes.length - 1; i >= 0; i--) {
    const sl = g.slashes[i];
    sl.t += dt;
    if (sl.t >= sl.dur) g.slashes.splice(i, 1);
  }
  // ☄️ meteory - zrychlují k zemi, za sebou plápolají ohnivou stopu, dopad = velký výbuch
  for (let i = g.meteors.length - 1; i >= 0; i--) {
    const m = g.meteors[i];
    m.t += dt;
    const f = Math.min(1, Math.max(0, m.t / m.dur));
    const f2 = f * f; // gravitační zrychlení
    m.x = m.sx + (m.tx - m.sx) * f2;
    m.y = m.sy + (m.ty - m.sy) * f2;
    if (g.particles.length < 150) {
      for (let k = 0; k < 2; k++) {
        const p = PART_POOL.pop() || { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, r: 0, hue: 0 };
        p.x = m.x + (Math.random() - 0.5) * 10;
        p.y = m.y + (Math.random() - 0.5) * 10;
        p.vx = -70 + (Math.random() - 0.5) * 90;
        p.vy = -50 + (Math.random() - 0.5) * 90;
        p.life = 0.28 + Math.random() * 0.3;
        p.maxLife = p.life;
        p.r = 2.5 + Math.random() * 3;
        p.hue = 14 + Math.random() * 26;
        g.particles.push(p);
      }
    }
    if (f >= 1) {
      // 💥 dopad - kráter, dvojitá rázová vlna a hořící trosky
      burst(g, m.tx, m.ty, 34, 25, 320);
      burst(g, m.tx, m.ty, 14, 12, 260);
      burst(g, m.tx, m.ty - 50, 10, 30, 200);
      shock(g, m.tx, m.ty, 280, 25, 0.6, 13, 0.3);
      shock(g, m.tx, m.ty, 170, 45, 0.45, 8, 0.2);
      shock(g, m.tx, m.ty, 90, 15, 0.3, 5, 0.25);
      g.shake = Math.max(g.shake, 16);
      g.hitStop = Math.max(g.hitStop ?? 0, 0.05);
      playSfx(g, "meteor_hit");
      addText(g, m.tx, m.ty - 40, "☄️ BOOM!", 14, 22);
      for (const e of g.enemies) {
        if (e.dead || (e.immT ?? 0) > 0) continue;
        if (dist2(m.tx, m.ty, e.x, e.y) < 280 * 280) {
          e.hp -= m.dmg;
          e.flash = 0.12;
          const kd = Math.hypot(e.x - m.tx, e.y - m.ty) || 1;
          e.kbx += ((e.x - m.tx) / kd) * 260;
          e.kby += ((e.y - m.ty) / kd) * 260;
          if (e.hp <= 0) killEnemy(g, e);
        }
      }
      g.meteors.splice(i, 1);
    }
  }
  // ✈️ bombardér náletku - poletí rovnoběžně nad obrazovkou a zase zmizí
  for (let i = g.planes.length - 1; i >= 0; i--) {
    const pl = g.planes[i];
    pl.t += dt;
    pl.x += pl.vx * dt;
    if (pl.t >= pl.dur) g.planes.splice(i, 1);
  }
  // 💣 bomby náletku - padají z letadla, pískají a dopadnou se svou zónou
  for (let i = g.bombs.length - 1; i >= 0; i--) {
    const b = g.bombs[i];
    const wasT = b.t;
    b.t += dt;
    if (wasT < 0 && b.t >= 0) playSfx(g, "whistle"); // písknutí při odhození
    const f = Math.min(1, Math.max(0, b.t / b.dur));
    const f2 = f * f;
    b.x = b.sx + (b.tx - b.sx) * f2;
    b.y = b.sy + (b.ty - b.sy) * f2;
    if (f >= 1) g.bombs.splice(i, 1); // výbuch a damage udělá telegraf
  }
  // 💥 rázové vlny - expandují a doznívají
  for (let i = g.shocks.length - 1; i >= 0; i--) {
    const sk = g.shocks[i];
    sk.t += dt;
    if (sk.t >= sk.dur) g.shocks.splice(i, 1);
  }
  // 💨 duchové stopy za hrdinou při úhybu
  if (g.hero.dashT > 0 && g.particles.length < 150) {
    const p = PART_POOL.pop() || { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, r: 0, hue: 0 };
    p.x = g.hero.x;
    p.y = g.hero.y + 2;
    p.vx = 0;
    p.vy = 0;
    p.life = 0.28;
    p.maxLife = 0.28;
    p.r = 4.5;
    p.hue = 200;
    g.particles.push(p);
  }
  for (let i = g.particles.length - 1; i >= 0; i--) {
    const p = g.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.985;
    p.vy *= 0.985;
    p.life -= dt;
    if (p.life <= 0) {
      // ♻️ vrátit do bazénu a swap-popnout bez splice
      if (PART_POOL.length < 200) PART_POOL.push(p);
      g.particles[i] = g.particles[g.particles.length - 1];
      g.particles.pop();
    }
  }
  for (let i = g.texts.length - 1; i >= 0; i--) {
    const t = g.texts[i];
    t.y -= 34 * dt;
    t.life -= dt;
    if (t.life <= 0) g.texts.splice(i, 1);
  }
}

// 🏰 hrad na východě louky - fiktivní 2.5D fasáda: roste s upgrady ze stromu
// (Hradby 🧱 = vyšší a širší zdi, Střílny 🏹 = lučištníci, Královský donjon 🏰 = palác + příkop)
// 🗼 strážní věž podél cesty na hrad - od rozpadliny zdiva po honosnou baštu s vlajkami
function drawTower(ctx: CanvasRenderingContext2D, g: Game, tw: Tower): void {
  const x = tw.x;
  const y = tw.y;
  const r = tw.r;
  const active = tw.tier > 0 && tw.hp > 0;
  const broken = !active;
  // 🪨 deterministický šum per věž - kvádry ani praskliny nemizí mezi snímky
  const tid = Math.round(x * 0.37 + y * 0.11);
  const hsh = (i: number) => (((tid * 31 + i * 2654435761) % 997) + 997) % 997 / 997;
  ctx.save();
  // stín pod věží
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.5, r * 1.2, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  if (broken) {
    // 🗿 rozvalina: hromada kvádrů se sesutou hranou, vyčnívající zlomky zdi a mech
    for (let i = 0; i < 10; i++) {
      const brx = x - r * 0.85 + hsh(i) * r * 1.5;
      const bry = y - 1 - hsh(i + 20) * 15;
      const brw = 13 + hsh(i + 40) * 15;
      const brh = 9 + hsh(i + 60) * 9;
      ctx.fillStyle = ["#6d675a", "#7c7565", "#5f5a4e"][i % 3];
      ctx.fillRect(brx, bry, brw, brh);
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      ctx.fillRect(brx, bry, brw, 3);
    }
    // dva čnějící zlomky zdi s vypálenými spárami
    ctx.fillStyle = "#8a8474";
    ctx.fillRect(x - r * 0.78, y - 46, 18, 46);
    ctx.fillStyle = "rgba(40,36,28,0.4)";
    for (let i = 0; i < 3; i++) ctx.fillRect(x - r * 0.78, y - 40 + i * 14, 18, 1.5);
    ctx.fillStyle = "#78725f";
    ctx.fillRect(x + r * 0.5, y - 30, 14, 30);
    // mech a tráva kolem
    ctx.fillStyle = "rgba(74,105,42,0.75)";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.55, y + 6, r * 0.3, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + r * 0.6, y + 10, r * 0.26, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    // doutnající kouř po pádu
    if (tw.tier > 0) {
      ctx.fillStyle = `rgba(60,55,48,${0.35 + 0.15 * Math.sin(g.gtime * 2 + x * 0.1)})`;
      ctx.beginPath();
      ctx.ellipse(x, y - 40, 26, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const rise = Math.max(0.25, tw.rise >= 1 ? 1 : tw.rise);
    const hgt = (64 + tw.tier * 26) * rise;
    const top = y - hgt - r * 0.42;
    const bodyW = r * 0.92;
    // 🪨 základna z balvanů - věž nestojí ve vzduchu
    for (let i = 0; i < 8; i++) {
      const bx2 = x - r + (i / 7) * r * 2 + (hsh(i + 90) - 0.5) * 10;
      const brw = 16 + hsh(i + 110) * 10;
      ctx.fillStyle = i % 2 ? "#6b6558" : "#78725f";
      ctx.beginPath();
      ctx.ellipse(bx2, y + r * 0.18 + (hsh(i + 130) - 0.5) * 8, brw, brw * 0.55, hsh(i + 150) * 0.8 - 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // tělo - opukové zdivo: řady kvádrů s proměnnou šířkou, tmavé spáry
    const grad = ctx.createLinearGradient(x - bodyW, 0, x + bodyW, 0);
    grad.addColorStop(0, "#7d7768");
    grad.addColorStop(0.45, "#938c7b");
    grad.addColorStop(1, "#655f53");
    ctx.fillStyle = grad;
    ctx.fillRect(x - bodyW, top, bodyW * 2, hgt + r * 0.3);
    ctx.strokeStyle = "rgba(40,36,28,0.32)";
    ctx.lineWidth = 1.6;
    let rowY = top + 9;
    let rowIdx = 0;
    while (rowY < y + r * 0.2) {
      ctx.beginPath();
      ctx.moveTo(x - bodyW, rowY);
      ctx.lineTo(x + bodyW, rowY);
      ctx.stroke();
      let bx2 = x - bodyW + 8 + hsh(rowIdx * 7 + 200) * 16;
      while (bx2 < x + bodyW - 6) {
        ctx.beginPath();
        ctx.moveTo(bx2, rowY);
        ctx.lineTo(bx2, Math.min(rowY + 17, y + r * 0.2));
        ctx.stroke();
        bx2 += 22 + hsh(rowIdx * 13 + Math.round(bx2)) * 20;
      }
      rowY += 17;
      rowIdx++;
    }
    // povětrnostní šmouhy pod cimbuřím
    const wear = ctx.createLinearGradient(0, top, 0, top + 26);
    wear.addColorStop(0, "rgba(30,26,20,0.35)");
    wear.addColorStop(1, "rgba(30,26,20,0)");
    ctx.fillStyle = wear;
    ctx.fillRect(x - bodyW, top, bodyW * 2, 26);
    // mech na severozápadní stěně (vlhko od lesa)
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = "rgba(74,105,42,0.5)";
      ctx.beginPath();
      ctx.ellipse(x - bodyW + 4 + hsh(i + 300) * 6, top + 18 + hsh(i + 320) * (hgt * 0.55), 3 + hsh(i + 340) * 4, 6 + hsh(i + 360) * 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // ⚔️ dřevěné podsebití (hoarding) na dřevěných konzolách - kulaté klády
    ctx.fillStyle = "#5c3f22";
    ctx.fillRect(x - bodyW - 7, top - 16, bodyW * 2 + 14, 18);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(x - bodyW - 7, top - 16, bodyW * 2 + 14, 4);
    ctx.strokeStyle = "#4a3018";
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const cx2 = x - bodyW + 2 + (i / 3) * (bodyW * 2 - 8);
      ctx.beginPath();
      ctx.moveTo(cx2, top + 4);
      ctx.lineTo(cx2 - 7, top + 20);
      ctx.stroke();
    }
    // křížová střílna uprostřed podsebití
    ctx.fillStyle = "#14110c";
    ctx.fillRect(x - 7, top + 14, 14, 22);
    ctx.fillRect(x - 16, top + 21, 32, 7);
    // dubová vrata dole - zaoblený oblouk, železné pásky a práh
    ctx.fillStyle = "#5a3d20";
    ctx.beginPath();
    ctx.moveTo(x - 14, y + r * 0.24);
    ctx.lineTo(x - 14, y - 26);
    ctx.arc(x, y - 26, 14, Math.PI, 0);
    ctx.lineTo(x + 14, y + r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#3a2814";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x - 14, y - 8 - i * 14);
      ctx.lineTo(x + 14, y - 8 - i * 14);
      ctx.stroke();
    }
    ctx.fillStyle = "#2b2016";
    ctx.fillRect(x - 16, y - 2, 32, 5);
    if (tw.tier >= 4) {
      // 🎯 odstřelovačka: otevřená střelecká platforma s hnízdem a dlouhou hlavní
      const py = top - 14;
      // cimbuří balustrády platformy
      ctx.fillStyle = "#847d6d";
      for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 16 - 5, py - 13, 10, 13);
      // dřevěné sloupy lešení
      ctx.strokeStyle = "#4a3018";
      ctx.lineWidth = 3;
      for (const dx of [bodyW - 10, -bodyW + 10]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, py - 12);
        ctx.lineTo(x + dx * 0.72, py - 40);
        ctx.stroke();
      }
      // břidlicová stříška hnízda
      ctx.fillStyle = "#3a424b";
      ctx.beginPath();
      ctx.moveTo(x - bodyW + 8, py - 38);
      ctx.lineTo(x + bodyW - 8, py - 38);
      ctx.lineTo(x + bodyW - 20, py - 56);
      ctx.lineTo(x - bodyW + 20, py - 56);
      ctx.closePath();
      ctx.fill();
      // dlouhá hlaveň s dalekohledem, laserové mířidlo k cíli
      const aim = tw.aim;
      const mzx = x + Math.cos(aim) * 36;
      const mzy = py - 20 + Math.sin(aim) * 12;
      ctx.strokeStyle = "#23282e";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(aim) * 10, py - 20 - Math.sin(aim) * 4);
      ctx.lineTo(mzx, mzy);
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = "#9fd3e8";
      ctx.beginPath();
      ctx.arc(x + Math.cos(aim) * 14, py - 27 + Math.sin(aim) * 5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tw.flash > 0 ? "rgba(255,120,120,0.9)" : "rgba(248,113,113,0.28)";
      ctx.lineWidth = tw.flash > 0 ? 2.5 : 1;
      ctx.beginPath();
      ctx.moveTo(mzx, mzy);
      ctx.lineTo(mzx + Math.cos(aim) * 280, mzy + Math.sin(aim) * 280);
      ctx.stroke();
      // záblesk z ústí hlavně
      if (tw.flash > 0) {
        ctx.fillStyle = "rgba(255,240,190,0.9)";
        ctx.beginPath();
        ctx.arc(mzx, mzy, 7 + tw.flash * 46, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (tw.tier >= 2) {
      // 🏠 kuželová střecha: T2 slaměný došek, T3 břidlicové šupiny (žádný neon)
      const roofH = 34 + tw.tier * 8;
      const slate = tw.tier >= 3;
      const roofA = slate ? "#4c565f" : "#a8823f";
      const roofB = slate ? "#38424b" : "#8a6a32";
      const rg = ctx.createLinearGradient(x - bodyW, 0, x + bodyW, 0);
      rg.addColorStop(0, roofB);
      rg.addColorStop(0.5, roofA);
      rg.addColorStop(1, roofB);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(x - bodyW - 6, top - 14);
      ctx.lineTo(x + bodyW + 6, top - 14);
      ctx.lineTo(x, top - 14 - roofH);
      ctx.closePath();
      ctx.fill();
      // řady šupin / svazků slámy
      ctx.strokeStyle = slate ? "rgba(20,26,32,0.45)" : "rgba(90,64,26,0.45)";
      ctx.lineWidth = 2;
      for (let i = 1; i <= 3; i++) {
        const fy = top - 14 - (roofH * i) / 4;
        const fw = (bodyW + 6) * (1 - i / 4);
        ctx.beginPath();
        ctx.moveTo(x - fw, fy);
        ctx.lineTo(x + fw, fy);
        ctx.stroke();
      }
      // korouhev na hřebínku - rudé plátno vlaje ve vlnách
      const flagWave = Math.sin(g.gtime * 3 + x * 0.05) * 3;
      ctx.strokeStyle = "#4a3b28";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, top - 14 - roofH);
      ctx.lineTo(x, top - 14 - roofH - 24);
      ctx.stroke();
      ctx.fillStyle = "#b8452f";
      ctx.beginPath();
      ctx.moveTo(x, top - 14 - roofH - 24);
      ctx.lineTo(x + 22 + flagWave, top - 14 - roofH - 19);
      ctx.lineTo(x, top - 14 - roofH - 13);
      ctx.closePath();
      ctx.fill();
      if (slate) {
        // 🏮 kovářský kotel s žhavým ohněm místo zářící lucerny - jiskřičky létají
        const fx = x;
        const fy = top - 14 - roofH - 30;
        ctx.strokeStyle = "#3a2814";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx, fy + 7, 7, 0, Math.PI * 2);
        ctx.stroke();
        const flick = Math.sin(g.gtime * 7 + x) * 2;
        ctx.fillStyle = "rgba(251,146,60,0.9)";
        ctx.beginPath();
        ctx.moveTo(fx - 4, fy + 4);
        ctx.quadraticCurveTo(fx + flick, fy - 8, fx, fy - 11);
        ctx.quadraticCurveTo(fx - flick, fy - 4, fx + 4, fy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(250,204,21,0.8)";
        ctx.beginPath();
        ctx.arc(fx, fy + 1, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // okénka ve staré zdi - štěrbinová, bez rámu
    ctx.fillStyle = "#14110c";
    ctx.fillRect(x - 5, top + 46, 10, 15);
    if (tw.tier >= 3) ctx.fillRect(x - 5, top + 76, 10, 15);
    // liány přerostlé z lesa
    ctx.strokeStyle = "rgba(74,105,42,0.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const vx = x - bodyW + 6 + hsh(i + 400) * 10;
      ctx.beginPath();
      ctx.moveTo(vx, top + 30);
      ctx.quadraticCurveTo(vx + 5 * Math.sin(g.gtime * 1.5 + i), top + 60 + hsh(i + 420) * 40, vx + 3, top + 90 + hsh(i + 440) * 50);
      ctx.stroke();
    }
    // záblesk výstřelu ze střílny
    if (tw.cd < 0.12 && tw.flash > 0) {
      ctx.fillStyle = "rgba(255,236,150,0.85)";
      ctx.beginPath();
      ctx.arc(x, top + 22, 9 + tw.flash * 30, 0, Math.PI * 2);
      ctx.fill();
    }
    // rána do zdiva: bílý záblesk
    if (tw.flash > 0 && (tw.hitT > 0 || tw.hp < tw.maxHp)) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.5, tw.flash * 2.4)})`;
      ctx.fillRect(x - bodyW, top, bodyW * 2, hgt + r * 0.3);
    }
    // HP bar + tečky úrovní
    if (tw.hp < tw.maxHp) {
      const bw = 64;
      const frac = Math.max(0, tw.hp / tw.maxHp);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x - bw / 2 - 1, top - 30, bw + 2, 7);
      ctx.fillStyle = frac > 0.5 ? "#4ade80" : frac > 0.25 ? "#fbbf24" : "#f87171";
      ctx.fillRect(x - bw / 2, top - 29, bw * frac, 5);
    }
    for (let i = 0; i < tw.tier; i++) {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(x - (tw.tier - 1) * 5 + i * 10, top - 18, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // nápověda nad věží, když hrdina stojí nadosah
  if (!g.over) {
    const near = towerNear(g);
    if (near === tw) {
      const plan = towerPlan(tw);
      if (plan) {
        ctx.font = "bold 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        const label = g.coins >= plan.cost ? plan.label : `${plan.label} (málo 🪙)`;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        const half = ctx.measureText(label).width / 2 + 10;
        ctx.fillRect(x - half, y - r - (broken ? 76 : 108), half * 2, 20);
        ctx.fillStyle = g.coins >= plan.cost ? "#fde68a" : "#fca5a5";
        ctx.fillText(label, x, y - r - (broken ? 62 : 94));
      }
    }
  }
  ctx.restore();
}
// 🏰 hrad zakrývá celou pravou stranu mapy - zeď vede po celé výšce (sever-jih),
// brána hledí na ZÁPAD, odkud valí netvoři, "výška" staveb se kreslí na východ
function drawCastle(ctx: CanvasRenderingContext2D, g: Game): void {
  const c = g.castle;
  const t = g.gtime;
  const F = CASTLE_FRONT;
  const H2 = ARENA_H;
  const walls = c.walls; // 0 = dřevěná palisáda, 1..5 = kamenné hradby
  const bw = 62 + walls * 12; // "výška" hradby (roste s upgradem Hradby)
  const wood = walls === 0;
  const stone = wood ? "#9a6a3d" : "#ded7c9";
  const stoneM = wood ? "#855a30" : "#c9bfae";
  const stoneD = wood ? "#6d4527" : "#a89c8a";
  const stoneDD = wood ? "#4d2f19" : "#7c7161";
  const capCol = wood ? "#8f6236" : "#e8dfcf";
  const dead = c.hp <= 0;
  const frac = Math.max(0, c.hp / c.maxHp);
  const gy = c.y; // brána přesně na středu stezky
  // 🎲 deterministický šum - kameny i mech vypadají rozmanitě, ale každý snímek stejně
  const hsh = (aa: number, bb: number): number => {
    const x = Math.sin(aa * 127.1 + bb * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  // --- 0) 🌇 zlatá hodina: teplá svatozář za hradem + dvůr, který do hloubky tmavne
  const glow = ctx.createRadialGradient(F + 170, gy, 40, F + 170, gy, 560);
  glow.addColorStop(0, "rgba(255,187,110,0.34)");
  glow.addColorStop(0.5, "rgba(255,160,90,0.13)");
  glow.addColorStop(1, "rgba(255,150,80,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(F - 160, -60, ARENA_W - F + 160, H2 + 120);
  const grY = ctx.createLinearGradient(F, 0, ARENA_W, 0);
  grY.addColorStop(0, "#4c4136");
  grY.addColorStop(1, "#120e0a");
  ctx.fillStyle = grY;
  ctx.fillRect(F, -40, ARENA_W - F, H2 + 80);

  if (!dead) {
    // --- 1) zástavba dvora - domy s prkny, komíny s kouřem a svitem oken
    if (walls >= 2) {
      const roofC = ["#8f2626", "#5c5651", "#43434c"];
      let hi = 0;
      for (let hy = 24; hy < H2 - 90; hy += 150) {
        const hx = F + bw + 30 + (hi % 3) * 22;
        const hw = 54 + (hi % 2) * 26;
        const grH = ctx.createLinearGradient(hx, 0, hx + hw, 0);
        grH.addColorStop(0, "#77664f");
        grH.addColorStop(1, "#4b4136");
        ctx.fillStyle = grH;
        ctx.fillRect(hx, hy, hw, 84);
        ctx.strokeStyle = "rgba(30,25,20,0.35)";
        ctx.lineWidth = 1;
        for (let py2 = hy + 12; py2 < hy + 84; py2 += 18) {
          ctx.beginPath();
          ctx.moveTo(hx, py2);
          ctx.lineTo(hx + hw, py2);
          ctx.stroke();
        }
        ctx.fillStyle = roofC[hi % 3];
        ctx.beginPath();
        ctx.moveTo(hx - 6, hy + 88);
        ctx.lineTo(hx + hw + 6, hy + 88);
        ctx.lineTo(hx + hw * 0.5 + 8, hy + 124);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.beginPath();
        ctx.moveTo(hx - 6, hy + 88);
        ctx.lineTo(hx + hw * 0.5 - 3, hy + 88);
        ctx.lineTo(hx + hw * 0.5 + 2, hy + 124);
        ctx.closePath();
        ctx.fill();
        // komín a stoupající kouř
        ctx.fillStyle = "#57534e";
        ctx.fillRect(hx + hw - 14, hy + 92, 7, 24);
        for (let s2 = 0; s2 < 3; s2++) {
          const drift = (t * 7 + hi * 40) % 26;
          ctx.fillStyle = "rgba(180,171,160," + Math.max(0.04, 0.2 - s2 * 0.06).toFixed(2) + ")";
          ctx.beginPath();
          ctx.ellipse(hx + hw - 10 + Math.sin(t * 1.3 + s2 + hi) * 4, hy + 86 - s2 * 9 - drift, 5 + s2 * 3.4, 4 + s2 * 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // v oknech zabliká večerní světlo
        const wf = 0.55 + 0.2 * Math.sin(t * 2.2 + hi * 2.7);
        ctx.fillStyle = "rgba(253,224,120," + wf.toFixed(2) + ")";
        ctx.fillRect(hx + 10, hy + 34, 7, 10);
        ctx.fillRect(hx + hw - 17, hy + 34, 7, 10);
        hi++;
      }
    }

    // --- 2) Královský donjon - tyčí se přes dvůr, na střeše vlaje korouhev
    if (c.keep) {
      const dkx = F + bw + 40;
      const dkw = 96;
      const grK = ctx.createLinearGradient(dkx, 0, dkx + dkw, 0);
      grK.addColorStop(0, stone);
      grK.addColorStop(0.55, stoneM);
      grK.addColorStop(1, stoneD);
      ctx.fillStyle = grK;
      ctx.fillRect(dkx, gy - 148, dkw, 296);
      ctx.strokeStyle = stoneD;
      ctx.lineWidth = 1.4;
      for (let by = gy - 128; by < gy + 146; by += 26) {
        ctx.beginPath();
        ctx.moveTo(dkx, by);
        ctx.lineTo(dkx + dkw, by);
        ctx.stroke();
      }
      // gotická okna s teplým svitem
      const wf2 = 0.55 + 0.25 * Math.sin(t * 1.7);
      for (const wy of [gy - 106, gy + 12]) {
        for (const wx of [dkx + 13, dkx + dkw - 30]) {
          ctx.fillStyle = "rgba(254,240,138," + wf2.toFixed(2) + ")";
          ctx.beginPath();
          ctx.moveTo(wx, wy + 30);
          ctx.lineTo(wx, wy + 10);
          ctx.quadraticCurveTo(wx + 9, wy - 8, wx + 18, wy + 10);
          ctx.lineTo(wx + 18, wy + 30);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "rgba(60,50,38,0.7)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      // cimbuří koruny donjonu
      ctx.fillStyle = stone;
      for (let i = 0; i < 6; i++) ctx.fillRect(dkx + dkw, gy - 148 + i * 50, 12, 24);
      // velitelská korouhev
      ctx.strokeStyle = "#4b4441";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(dkx + dkw + 14, gy - 140);
      ctx.lineTo(dkx + dkw + 84, gy - 128);
      ctx.stroke();
      const fk = dkx + dkw + 84;
      const fw = Math.sin(t * 3 + 1) * 5;
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.moveTo(fk, gy - 128);
      ctx.lineTo(fk + 34 + fw, gy - 122 + fw * 0.6);
      ctx.lineTo(fk, gy - 108);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(180,120,20,0.5)";
      ctx.beginPath();
      ctx.moveTo(fk, gy - 128);
      ctx.lineTo(fk + 17, gy - 118 + fw * 0.3);
      ctx.lineTo(fk, gy - 108);
      ctx.closePath();
      ctx.fill();
    }

    // --- 3) věže - kamenné tělo se stínem, kuželová břidlicová střecha, korouhev
    const tower2 = (x0: number, ty: number, tw2: number, tall: number, roof: boolean) => {
      const top2 = F + bw + tall;
      const grT = ctx.createLinearGradient(0, ty - tw2 / 2, 0, ty + tw2 / 2);
      grT.addColorStop(0, stoneDD);
      grT.addColorStop(0.42, stone);
      grT.addColorStop(1, stoneD);
      ctx.fillStyle = grT;
      ctx.fillRect(x0, ty - tw2 / 2, top2 - x0, tw2);
      // kamenné řády na věži
      ctx.strokeStyle = "rgba(70,58,44,0.35)";
      ctx.lineWidth = 1;
      for (let ly2 = ty - tw2 / 2 + 8; ly2 < ty + tw2 / 2; ly2 += 17) {
        ctx.beginPath();
        ctx.moveTo(x0 + 4, ly2);
        ctx.lineTo(top2 - 4, ly2);
        ctx.stroke();
      }
      // korunní římsa s podporou (drápkové konzolky)
      ctx.fillStyle = stoneD;
      ctx.fillRect(top2 - 10, ty - tw2 / 2 - 7, 10, tw2 + 14);
      ctx.fillStyle = stoneDD;
      for (let kr = ty - tw2 / 2; kr < ty + tw2 / 2; kr += 11) ctx.fillRect(top2 - 14, kr, 4, 7);
      if (roof) {
        // dvoubarevná kuželová střecha s hřebenovými latěmi
        ctx.fillStyle = "#a32121";
        ctx.beginPath();
        ctx.moveTo(top2 - 2, ty - tw2 / 2 - 10);
        ctx.lineTo(top2 - 2, ty);
        ctx.lineTo(top2 + 62, ty);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#7f1d1d";
        ctx.beginPath();
        ctx.moveTo(top2 - 2, ty);
        ctx.lineTo(top2 + 62, ty);
        ctx.lineTo(top2 - 2, ty + tw2 / 2 + 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(60,10,10,0.45)";
        ctx.lineWidth = 1.2;
        for (let sh2 = 1; sh2 <= 3; sh2++) {
          ctx.beginPath();
          ctx.moveTo(top2 - 2 + sh2 * 15, ty - tw2 / 2 - 10 + sh2 * (tw2 / 2 + 10) / 3.2);
          ctx.lineTo(top2 - 2 + sh2 * 15, ty + tw2 / 2 + 10 - sh2 * (tw2 / 2 + 10) / 3.2);
          ctx.stroke();
        }
        // zlatá koule na hrotu + korouhev
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.arc(top2 + 62, ty, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#4b4441";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(top2 + 62, ty);
        ctx.lineTo(top2 + 92, ty);
        ctx.stroke();
        const fw2 = Math.sin(t * 4 + ty * 0.05) * 4;
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.moveTo(top2 + 92, ty - 2);
        ctx.lineTo(top2 + 112 + fw2, ty + 6 + fw2 * 0.7);
        ctx.lineTo(top2 + 92, ty + 14);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = stone;
        for (let i = 0; i < 3; i++) ctx.fillRect(top2, ty - tw2 / 2 - 18 + i * 22, 10, 22);
      }
      // střílny na čelní stěně
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(x0 + 5, ty - 26, 5, 15);
      ctx.fillRect(x0 + 5, ty + 11, 5, 15);
      ctx.fillStyle = "rgba(254,240,138," + (0.3 + 0.18 * Math.sin(t * 2.4 + ty * 0.03)).toFixed(2) + ")";
      ctx.fillRect(x0 + 6, ty - 20, 3, 8);
      ctx.fillRect(x0 + 6, ty + 17, 3, 8);
    };
    tower2(F, 94, 152, 46, walls >= 3);
    tower2(F, H2 - 94, 152, 46, walls >= 3);
    tower2(F - 30, gy - 168, 142, 26 + walls * 8, true);
    tower2(F - 30, gy + 168, 142, 26 + walls * 8, true);
  }
  // brána hledí na západ - stav za stezku
  const gw2 = 76;

  // --- 4) kontaktní stín před hradbou + vyšlapaná půda u brány
  const grS = ctx.createLinearGradient(F - 84, 0, F - 20, 0);
  grS.addColorStop(0, "rgba(0,0,0,0)");
  grS.addColorStop(1, "rgba(0,0,0,0.34)");
  ctx.fillStyle = grS;
  ctx.fillRect(F - 84, -20, 66, H2 + 40);
  ctx.fillStyle = "rgba(64,48,32,0.42)";
  ctx.beginPath();
  ctx.ellipse(F - 42, gy, 44, 132, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- 5) hradba po celé výšce mapy
  if (walls === 0) {
    // dřevěná palisáda - svislé špičaté kůly s rozvrstvením
    for (let py = 6; py < H2; py += 15) {
      const jit = hsh(py, 9) * 2;
      ctx.fillStyle = "#8a5c33";
      ctx.fillRect(F - 8 + jit, py, 16, 15);
      ctx.fillStyle = "#6d4527";
      ctx.fillRect(F - 8 + jit, py, 16, 3);
      ctx.fillStyle = "#b0793f";
      ctx.beginPath();
      ctx.moveTo(F - 8 + jit, py + 3);
      ctx.lineTo(F + jit, py - 7);
      ctx.lineTo(F + 8 + jit, py + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#4d2f19";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(F - 4, 0);
    ctx.lineTo(F - 4, H2);
    ctx.stroke();
  } else {
    // kamenná zeď s cihelnou vazbou
    const grW = ctx.createLinearGradient(F - 26, 0, F + bw, 0);
    grW.addColorStop(0, stoneD);
    grW.addColorStop(0.35, stone);
    grW.addColorStop(1, stoneDD);
    ctx.fillStyle = grW;
    ctx.fillRect(F - 26, -20, bw + 26, H2 + 40);
    ctx.strokeStyle = "rgba(74,62,46,0.4)";
    ctx.lineWidth = 1.4;
    const rows: number[] = [];
    for (let by = -6; by < H2 + 20; by += 26) rows.push(by);
    for (const by of rows) {
      ctx.beginPath();
      ctx.moveTo(F - 26, by);
      ctx.lineTo(F + bw, by);
      ctx.stroke();
      const off = ((by / 26) | 0) % 2 ? 0 : 27;
      for (let bx = F - 26 + off; bx < F + bw; bx += 54) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + 26);
        ctx.stroke();
        // 🎨 per-kvádr šum - zeď není jednotvárná placka
        const sh3 = hsh(bx, by);
        if (sh3 > 0.62) {
          ctx.fillStyle = "rgba(255,250,238," + ((sh3 - 0.62) * 0.3).toFixed(2) + ")";
          ctx.fillRect(bx + 1, by + 1, Math.min(52, F + bw - bx - 2), 24);
        } else if (sh3 < 0.2) {
          ctx.fillStyle = "rgba(40,28,16," + ((0.2 - sh3) * 0.35).toFixed(2) + ")";
          ctx.fillRect(bx + 1, by + 1, Math.min(52, F + bw - bx - 2), 24);
        }
      }
    }
    // ejektorové šmouhy od deště
    for (let sy = 46; sy < H2; sy += 137) {
      const sw = 10 + hsh(sy, 7) * 16;
      ctx.fillStyle = "rgba(56,46,34,0.10)";
      ctx.fillRect(F - 20 + hsh(sy, 3) * 42, sy, sw, 90 + hsh(sy, 5) * 70);
    }
    // střílny s teplým nitrem
    for (let sy2 = 120; sy2 < H2 - 60; sy2 += 210) {
      if (Math.abs(sy2 - gy) < 130) continue;
      ctx.fillStyle = "#221c14";
      ctx.fillRect(F - 5, sy2, 5, 14);
      ctx.fillRect(F - 5, sy2 + 5, 11, 4);
      ctx.fillStyle = "rgba(254,240,138," + (0.24 + 0.15 * Math.sin(t * 2 + sy2 * 0.13)).toFixed(2) + ")";
      ctx.fillRect(F - 4, sy2 + 6, 9, 2);
    }
    // mech a livány - zeď vypadá, jako tu stojí stovky let
    ctx.fillStyle = "rgba(74,124,54,0.42)";
    for (let my = 60; my < H2; my += 260) {
      ctx.beginPath();
      ctx.ellipse(F - 18, my, 9, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(60,105,45,0.4)";
      ctx.beginPath();
      ctx.ellipse(F + 30, my + 130, 7, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(74,124,54,0.42)";
    }
  }

  // --- 6) cimbuří na koruně hradby - merlony s čepci, mechem a praporci
  {
    const toothCol = walls === 0 ? "#7a4f2c" : stoneD;
    let mi = 0;
    for (let my = 6; my < H2; my += 38) {
      if (dead && ((my / 38) | 0) % 3 === 1) {
        mi++;
        continue; // zbořené zuby po dobytí
      }
      ctx.fillStyle = toothCol;
      ctx.fillRect(F + bw, my, 13, 22);
      ctx.fillStyle = capCol;
      ctx.fillRect(F + bw, my, 13, 4);
      if (hsh(my, 4) > 0.6 && !dead) {
        ctx.fillStyle = "rgba(88,138,60,0.5)";
        ctx.beginPath();
        ctx.ellipse(F + bw + 6, my + 22, 5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 🚩 praporec mezi merlony - hrad se chlubí svými barvami
      if (mi % 4 === 2 && walls >= 1 && !dead) {
        const px2 = F + bw + 13;
        ctx.strokeStyle = "#4b4441";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(px2, my + 2);
        ctx.lineTo(px2 + 20, my - 2 + Math.sin(t * 5 + mi) * 1.5);
        ctx.stroke();
        const fx2 = px2 + 20;
        const fwv = Math.sin(t * 5.5 + mi * 1.7) * 3;
        ctx.fillStyle = mi % 8 === 2 ? "#facc15" : "#dc2626";
        ctx.beginPath();
        ctx.moveTo(fx2, my - 3);
        ctx.lineTo(fx2 + 13 + fwv, my + 2 + fwv * 0.6);
        ctx.lineTo(fx2, my + 7);
        ctx.closePath();
        ctx.fill();
      }
      mi++;
    }
    // chodba stráže za cimbuřím
    ctx.fillStyle = "rgba(0,0,0,0.20)";
    ctx.fillRect(F + bw + 13, 0, 5, H2);
  }

  // --- 7) hlavní brána - hrotitý oblouk s vrstvenými ostěními hledí na západ
  // tmavý vchod, na jeho konci prosvítá dvůr
  const grGate = ctx.createLinearGradient(F - 4, 0, F + 44, 0);
  grGate.addColorStop(0, "#0c0906");
  grGate.addColorStop(1, "#231408");
  ctx.fillStyle = grGate;
  ctx.beginPath();
  ctx.moveTo(F - 4, gy - gw2);
  ctx.lineTo(F + 44, gy - gw2 - 8);
  ctx.lineTo(F + 44, gy + gw2 + 8);
  ctx.lineTo(F - 4, gy + gw2);
  ctx.closePath();
  ctx.fill();
  if (!dead) {
    // dubová vrata s kovovými pásky a pantdáky
    ctx.fillStyle = "#4a2f18";
    ctx.fillRect(F, gy - gw2, 13, gw2 * 2);
    ctx.strokeStyle = "#2c1c0e";
    ctx.lineWidth = 1.4;
    for (let dy = gy - gw2 + 10; dy < gy + gw2; dy += 18) {
      ctx.beginPath();
      ctx.moveTo(F, dy);
      ctx.lineTo(F + 13, dy);
      ctx.stroke();
    }
    ctx.fillStyle = "#6b7280";
    ctx.fillRect(F, gy - gw2 + 16, 13, 4);
    ctx.fillRect(F, gy + gw2 - 22, 13, 4);
    for (let st = 0; st < 5; st++) {
      ctx.fillStyle = "#9ca3af";
      ctx.beginPath();
      ctx.arc(F + 6, gy - gw2 + 30 + st * 22, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // padací mříž spuštěná přes vchod
    ctx.strokeStyle = "#57534e";
    ctx.lineWidth = 2;
    for (let m = gy - gw2 + 6; m < gy + gw2 - 2; m += 12) {
      ctx.beginPath();
      ctx.moveTo(F - 6, m);
      ctx.lineTo(F + 30, m);
      ctx.stroke();
    }
    for (const mx of [F - 1, F + 9, F + 21]) {
      ctx.beginPath();
      ctx.moveTo(mx, gy - gw2 + 2);
      ctx.lineTo(mx, gy + gw2 - 2);
      ctx.stroke();
    }
  }
  // vrstvená kamenná ostění (archivolty) - tři soustředné oblouky
  for (let ai = 0; ai < 3; ai++) {
    const aw = 6 + ai * 2;
    ctx.strokeStyle = ai === 0 ? stone : ai === 1 ? stoneM : stoneD;
    ctx.lineWidth = aw;
    ctx.beginPath();
    ctx.moveTo(F + 4 + ai * 6, gy - gw2 - 6 - ai * 8);
    ctx.quadraticCurveTo(F - 6 - ai * 7, gy - gw2 - 8 - ai * 5, F - 32 - ai * 8, gy - gw2 - 22 - ai * 9);
    ctx.moveTo(F + 4 + ai * 6, gy + gw2 + 6 + ai * 8);
    ctx.quadraticCurveTo(F - 6 - ai * 7, gy + gw2 + 8 + ai * 5, F - 32 - ai * 8, gy + gw2 + 22 + ai * 9);
    ctx.stroke();
  }
  // klíčový kámen na hrotě oblouku
  ctx.fillStyle = capCol;
  ctx.beginPath();
  ctx.moveTo(F - 30, gy - gw2 - 30);
  ctx.lineTo(F - 22, gy - gw2 - 34);
  ctx.lineTo(F - 16, gy - gw2 - 26);
  ctx.lineTo(F - 18, gy + gw2 + 28);
  ctx.lineTo(F - 24, gy + gw2 + 34);
  ctx.lineTo(F - 30, gy + gw2 + 30);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = stoneD;
  ctx.lineWidth = 2;
  ctx.stroke();
  // machanice - kamenná římsa s otvory nad branou
  if (!dead) {
    ctx.fillStyle = stoneD;
    ctx.fillRect(F - 26, gy - gw2 - 44, 26, 9);
    ctx.fillStyle = "#1c1917";
    for (const hyx of [gy - gw2 - 34, gy - 10, gy + gw2 + 12]) ctx.fillRect(F - 24, hyx, 5, 6);
  }
  if (c.keep && !dead) {
    // Královský donjon - zlatý rám brány
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.strokeRect(F - 34, gy - gw2 - 28, 44, gw2 * 2 + 56);
    ctx.fillStyle = "rgba(250,204,21,0.14)";
    ctx.fillRect(F - 34, gy - gw2 - 28, 44, gw2 * 2 + 56);
  }
  // znak brány - štít s korunou + rozvinutý látkový prapor pod ním
  if (walls >= 1 && !dead) {
    const shy = gy - gw2 - 84;
    const fwv2 = Math.sin(t * 2.6) * 2;
    ctx.fillStyle = "#7f1d1d";
    ctx.beginPath();
    ctx.moveTo(F - 12, shy + 20);
    ctx.lineTo(F + 20, shy + 24 + fwv2);
    ctx.lineTo(F + 18, shy + 38 + fwv2 * 1.4);
    ctx.lineTo(F - 12, shy + 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2d1b4e";
    ctx.beginPath();
    ctx.moveTo(F - 10, shy - 15);
    ctx.lineTo(F + 16, shy - 15);
    ctx.lineTo(F + 16, shy + 8);
    ctx.lineTo(F + 3, shy + 17);
    ctx.lineTo(F - 10, shy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(F - 4, shy - 2);
    ctx.lineTo(F - 4, shy - 11);
    ctx.lineTo(F - 1, shy - 7);
    ctx.lineTo(F + 3, shy - 12);
    ctx.lineTo(F + 7, shy - 7);
    ctx.lineTo(F + 10, shy - 11);
    ctx.lineTo(F + 10, shy - 2);
    ctx.closePath();
    ctx.fill();
  }

  // --- 8) pochodně a košály po celé hradbě - plápolají, dokud hrad žije
  if (!dead) {
    for (let py = 46; py < H2 - 20; py += 236) {
      if (Math.abs(py - gy) < 130) continue; // u brány hoří samostatné košály
      const fl2 = 0.6 + 0.35 * Math.sin(t * 9 + py * 0.11);
      // měkká teplá svatozář plamínku
      const gh2 = ctx.createRadialGradient(F - 34, py - 4, 2, F - 34, py - 4, 26);
      gh2.addColorStop(0, "rgba(251,146,60," + (fl2 * 0.38).toFixed(2) + ")");
      gh2.addColorStop(1, "rgba(251,146,60,0)");
      ctx.fillStyle = gh2;
      ctx.fillRect(F - 60, py - 30, 52, 52);
      ctx.strokeStyle = "#57534e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(F - 34, py + 8);
      ctx.lineTo(F - 34, py);
      ctx.stroke();
      ctx.fillStyle = "rgba(251,146,60," + fl2.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(F - 34, py - 5 + Math.sin(t * 11 + py) * 1.5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(254,240,138," + (fl2 * 0.8).toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(F - 34, py - 6, 2, 0, Math.PI * 2);
      ctx.fill();
      // jiskérky stoupající nad pochodně
      for (let es = 0; es < 2; es++) {
        const ey2 = py - 10 - ((t * 13 + py + es * 9) % 26);
        ctx.fillStyle = "rgba(253,224,71," + (0.55 - ((t * 13 + es * 9) % 26) * 0.02).toFixed(2) + ")";
        ctx.fillRect(F - 35 + Math.sin(t * 5 + es * 2 + py) * 4 + es * 2, ey2, 2, 2);
      }
    }
    // košály po stranách brány
    for (const byy of [gy - 106, gy + 106]) {
      const gh3 = ctx.createRadialGradient(F - 40, byy - 6, 3, F - 40, byy - 6, 34);
      gh3.addColorStop(0, "rgba(249,115,22,0.42)");
      gh3.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = gh3;
      ctx.fillRect(F - 74, byy - 40, 68, 68);
      ctx.fillStyle = "#3f3f46";
      ctx.beginPath();
      ctx.ellipse(F - 40, byy + 10, 8, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#57534e";
      ctx.fillRect(F - 43, byy, 6, 10);
      const fl3 = 0.65 + 0.3 * Math.sin(t * 8 + byy * 0.07);
      ctx.fillStyle = "rgba(249,115,22," + fl3.toFixed(2) + ")";
      ctx.beginPath();
      ctx.ellipse(F - 40, byy - 6 + Math.sin(t * 10 + byy) * 1.6, 6, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(254,240,138," + (fl3 * 0.85).toFixed(2) + ")";
      ctx.beginPath();
      ctx.ellipse(F - 40, byy - 5, 2.6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- 9) lučištníci na hradbě (střílny ze stromu dovedností) - živí obránci s lukem
  if (c.bows > 0 && !dead) {
    for (let b = 0; b < c.bows; b++) {
      const ay = castleBowY(g, b);
      const ax = F + bw - 20;
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(ax - 13, ay - 13, 26, 26); // tmavý výklenek arkýdy
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fillRect(ax - 13, ay - 16, 26, 5); // stříška arkýdy
      ctx.fillStyle = "#bfdbfe"; // hlava v přilbě
      ctx.beginPath();
      ctx.arc(ax, ay - 5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2563eb"; // tělo v modrém plášti
      ctx.fillRect(ax - 4, ay - 1, 8, 10);
      ctx.fillStyle = "rgba(147,197,253,0.5)";
      ctx.fillRect(ax - 4, ay - 1, 8, 3);
      ctx.strokeStyle = "#92400e"; // luk
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ax - 14, ay - 4, 7, -1.1, 1.1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(229,231,235,0.7)"; // tětiva
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(ax - 14 + Math.cos(-1.1) * 7, ay - 4 + Math.sin(-1.1) * 7);
      ctx.lineTo(ax - 14 + Math.cos(1.1) * 7, ay - 4 + Math.sin(1.1) * 7);
      ctx.stroke();
      if (c.cd < 0.12) {
        // záblesk výstřelu
        const sb = 1 - c.cd / 0.12;
        ctx.fillStyle = "rgba(254,240,138," + (0.95 - sb * 0.5).toFixed(2) + ")";
        ctx.beginPath();
        ctx.arc(ax - 18, ay - 4, 3 + sb * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // --- 10) poškození: praskliny, saze a popraskané zuby
  if (!dead && frac < 0.66) {
    const cracks = frac < 0.33 ? [130, 350, 600, 790] : [220, 700];
    ctx.lineWidth = 2.4;
    for (let ci = 0; ci < cracks.length; ci++) {
      const cy0 = cracks[ci];
      const crook = (hsh(ci, 3) - 0.5) * 14;
      ctx.strokeStyle = "rgba(20,16,12,0.8)";
      ctx.beginPath();
      ctx.moveTo(F - 22, cy0);
      ctx.lineTo(F + 8, cy0 + 10 + crook);
      ctx.lineTo(F - 4, cy0 + 24);
      ctx.lineTo(F + 20, cy0 + 30 + crook * 0.5);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,240,210,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(F - 20, cy0 - 2);
      ctx.lineTo(F + 6, cy0 + 9 + crook);
      ctx.stroke();
      ctx.lineWidth = 2.4;
    }
    // saze a spálená výplň nad branou
    const scorch = frac < 0.33 ? 0.5 : 0.32;
    ctx.fillStyle = "rgba(20,16,12," + scorch.toFixed(2) + ")";
    ctx.beginPath();
    ctx.ellipse(F + 2, gy - 44, 18, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(F + 2, gy + 44, 18, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    // vypadlé kvádry u paty zdi
    if (frac < 0.33) {
      for (let rb = 0; rb < 8; rb++) {
        ctx.fillStyle = rb % 2 ? "#6d675d" : "#837a6c";
        ctx.beginPath();
        ctx.arc(F - 40 - hsh(rb, 8) * 26, 90 + hsh(rb, 4) * (H2 - 160), 4 + hsh(rb, 2) * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // --- 11) dobytý hrad: trosky, protržená brána, dým a burnerství
  if (dead) {
    ctx.fillStyle = "rgba(28,25,23,0.55)";
    ctx.fillRect(F - 26, -20, bw + 26, H2 + 40);
    for (let rI = 0; rI < 26; rI++) {
      const ry = 40 + ((rI * 383) % (H2 - 60));
      const rx2 = F - 24 - ((rI * 617) % 46);
      ctx.fillStyle = rI % 3 === 0 ? "#78716c" : "#57534e";
      ctx.beginPath();
      ctx.arc(rx2, ry, 6 + (rI % 4) * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(rx2, ry + 4, 6 + (rI % 4) * 3.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // rozbitá vratna visící v pantech
    ctx.fillStyle = "#3a2712";
    ctx.beginPath();
    ctx.moveTo(F + 2, gy - gw2);
    ctx.lineTo(F + 14, gy - gw2 + 8);
    ctx.lineTo(F + 8, gy - 6);
    ctx.lineTo(F + 2, gy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2c1c0e";
    ctx.beginPath();
    ctx.moveTo(F + 2, gy + gw2);
    ctx.lineTo(F + 15, gy + gw2 - 10);
    ctx.lineTo(F + 9, gy + 6);
    ctx.closePath();
    ctx.fill();
    // protržená brána - zbytky mříže vypadly ven
    ctx.strokeStyle = "#3f3527";
    ctx.lineWidth = 2;
    for (let m = gy - gw2 + 8; m < gy + gw2 - 4; m += 14) {
      ctx.beginPath();
      ctx.moveTo(F - 8, m);
      ctx.lineTo(F - 34, m + 6);
      ctx.stroke();
    }
    // stoupající dým + dohořívající žhavé ohniska
    for (let sI = 0; sI < 5; sI++) {
      const sy = gy - 60 + Math.sin(t * 0.7 + sI * 1.7) * 30;
      ctx.fillStyle = "rgba(120,113,108," + (0.1 + 0.05 * Math.sin(t + sI)).toFixed(2) + ")";
      ctx.beginPath();
      ctx.ellipse(F + bw + 30 + sI * 12, sy, 26 + sI * 8, 40, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let em = 0; em < 6; em++) {
      const eyy = H2 * 0.2 + hsh(em, 6) * H2 * 0.6;
      const glowm = 0.25 + 0.2 * Math.sin(t * 3 + em * 2.1);
      ctx.fillStyle = "rgba(249,115,22," + glowm.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(F - 18 + hsh(em, 9) * 34, eyy, 2.2 + hsh(em, 1) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- 12) záblesk rány
  if (c.flash > 0) {
    ctx.fillStyle = "rgba(255,90,60," + Math.min(0.45, c.flash * 2.4).toFixed(2) + ")";
    ctx.fillRect(F - 26, -20, bw + 26, H2 + 40);
  }

  // --- 13) 🔰 HP hradu: svislý bar na koruně hradby u brány
  const bhX = F + bw + 18;
  const bhY = gy - 176;
  const bhH = 352;
  ctx.fillStyle = "rgba(0,0,0,0.58)";
  ctx.fillRect(bhX - 2, bhY - 16, 18, bhH + 34);
  ctx.strokeStyle = "rgba(250,204,21,0.55)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bhX - 2, bhY - 16, 18, bhH + 34);
  ctx.fillStyle = "rgba(22,18,14,0.8)";
  ctx.fillRect(bhX, bhY - 14, 14, bhH + 30);
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 1;
  ctx.strokeRect(bhX, bhY - 14, 14, bhH + 30);
  const grad = frac > 0.5 ? "#fbbf24" : frac > 0.25 ? "#fb923c" : "#ef4444";
  ctx.fillStyle = grad;
  ctx.fillRect(bhX + 2, bhY + bhH - bhH * frac, 10, bhH * frac);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(bhX + 2, bhY + bhH - bhH * frac, 10, Math.min(4, bhH * frac));
  // díly odpovídají úrovni Hradeb - vidíš kolik zbývá
  if (c.walls > 0) {
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    for (let pi = 1; pi <= c.walls; pi++) {
      const pyy = bhY + bhH * pi / (c.walls + 1);
      ctx.beginPath();
      ctx.moveTo(bhX + 2, pyy);
      ctx.lineTo(bhX + 12, pyy);
      ctx.stroke();
    }
  }
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff7ed";
  ctx.fillText("🏰", bhX - 1, bhY - 2);
  if (c.hitT > 0 && c.hp > 0) {
    ctx.fillStyle = "rgba(248,113,113," + (0.6 + 0.4 * Math.sin(t * 8)).toFixed(2) + ")";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⚔️ HRAD POD ÚTOKEM!", F + bw + 26, gy - 206);
    ctx.textAlign = "left";
  }
}


function drawHero(ctx: CanvasRenderingContext2D, g: Game): void {
  const h = g.hero;
  const t = g.gtime;
  const cls = CLASSES.find((c) => c.id === g.cls) || CLASSES[0];
  const col = cls.color;
  const bob = Math.sin(t * 7) * 1.2;
  const y = h.y + bob;
  const ex = Math.cos(h.angle);
  const ey = Math.sin(h.angle);
  // stín
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(h.x, h.y + 13, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // 🥷 stínová záměna - ninja v kouři je skoro nevidět
  if (h.invis > 0) {
    ctx.globalAlpha = 0.32 + 0.08 * Math.sin(t * 9);
  }
  // 🛡️ rytířova štítová zeď - velký kulatý štít se zlatým hrotem
  if (h.shieldT > 0) {
    const sr = 27 + Math.sin(t * 8) * 2.5;
    ctx.save();
    ctx.fillStyle = "rgba(59,130,246,.14)";
    ctx.beginPath();
    ctx.arc(h.x, y, sr + 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(96,165,250,.45)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(h.x, y, sr + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(147,197,253,.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h.x, y, sr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(h.x + ex * (sr - 6), y + ey * (sr - 6), 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // 🎨 originální vzhled postavy - každá classa má úplně jiné tělo, hlavu i detaily
  const perpX = Math.cos(h.angle + Math.PI / 2);
  const perpY = Math.sin(h.angle + Math.PI / 2);
  const faceY = y - 4;
  if (cls.id === "archer") {
    // 🏹 LUČIŠTNÍK - tmavě zelený plášť, kožená tunika, toulec se šípy, kapuce s červeným pérem
    const backX = h.x - ex * (17 + Math.sin(t * 6) * 3);
    const backY = y - ey * (17 + Math.sin(t * 6) * 3);
    ctx.fillStyle = "#14532d";
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 10, y + perpY * 10);
    ctx.lineTo(backX + perpX * 7, backY + perpY * 7);
    ctx.lineTo(backX - perpX * 7, backY - perpY * 7);
    ctx.lineTo(h.x - perpX * 10, y - perpY * 10);
    ctx.closePath();
    ctx.fill();
    // toulec za zády s červenobílými péry šípů
    ctx.save();
    ctx.translate(h.x - ex * 11, y - ey * 11);
    ctx.rotate(h.angle);
    ctx.fillStyle = "#6b4226";
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeStyle = "#3f2413";
    ctx.lineWidth = 1;
    ctx.strokeRect(-4, -4, 8, 8);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(-6, -3);
    ctx.lineTo(-2, -1.5);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(-6, 1);
    ctx.lineTo(-2, 2);
    ctx.lineTo(-6, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // tělo - kožená tunika (špičatý střih, žádný kruh)
    const bg = ctx.createRadialGradient(h.x - 4, y - 5, 2, h.x, y, 14);
    bg.addColorStop(0, "#8a6b3d");
    bg.addColorStop(1, "#4a3520");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(h.x, y - 10);
    ctx.quadraticCurveTo(h.x + 9, y - 6, h.x + 8, y + 1);
    ctx.quadraticCurveTo(h.x + 7, y + 7, h.x + 10, y + 13);
    ctx.lineTo(h.x - 10, y + 13);
    ctx.quadraticCurveTo(h.x - 7, y + 7, h.x - 8, y + 1);
    ctx.quadraticCurveTo(h.x - 9, y - 6, h.x, y - 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // šikmý popruh toulce přes hruď
    ctx.strokeStyle = "#3f2413";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 10, y + perpY * 10 - 3);
    ctx.lineTo(h.x - perpX * 10, y - perpY * 10 + 5);
    ctx.stroke();
    // hlava - obličej + špičatá kapuce
    ctx.fillStyle = "#f5d0a9";
    ctx.beginPath();
    ctx.arc(h.x, faceY, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#166534";
    ctx.beginPath();
    ctx.arc(h.x, faceY - 1, 7.8, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(h.x, faceY - 1, 7.8, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
    // červené pero na kapuci (vlní se s časem)
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(h.x - ex * 3 - perpX * 4, faceY - 7);
    ctx.quadraticCurveTo(h.x - ex * 8 - perpX * 7, faceY - 11 + Math.sin(t * 5) * 1.5, h.x - ex * 11 - perpX * 8, faceY - 8);
    ctx.stroke();
  } else if (cls.id === "soldier") {
    // 🎖️ VOJÁK - žádný plášť: uniforma, ocelová přilbice s okrajem, zlaté epolety
    // tělo - hranatá uniforma (šestiúhelník, žádný kruh)
    const bg = ctx.createRadialGradient(h.x - 4, y - 5, 2, h.x, y, 14);
    bg.addColorStop(0, "#3d5a80");
    bg.addColorStop(1, "#16233a");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(h.x, y - 11);
    ctx.lineTo(h.x + 9, y - 4);
    ctx.lineTo(h.x + 7, y + 9);
    ctx.lineTo(h.x, y + 12);
    ctx.lineTo(h.x - 7, y + 9);
    ctx.lineTo(h.x - 9, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // ocelová náprsní destička
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 8, y + perpY * 8 - 2);
    ctx.lineTo(h.x + ex * 8, y + ey * 8 + 3);
    ctx.lineTo(h.x - perpX * 8, y - perpY * 8 - 2);
    ctx.lineTo(h.x - ex * 4, y - ey * 4 - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.stroke();
    // zlaté epolety na ramenech
    for (const side of [-1, 1]) {
      const sx = h.x + perpX * side * 11;
      const sy = y + perpY * side * 11;
      ctx.fillStyle = "#b45309";
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    // hlava - obličej + ocelová přilbice s okrajem a podbradkovým řemínkem
    ctx.fillStyle = "#f5d0a9";
    ctx.beginPath();
    ctx.arc(h.x, faceY, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6b7280";
    ctx.beginPath();
    ctx.arc(h.x, faceY - 1, 7.5, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9ca3af";
    ctx.beginPath();
    ctx.ellipse(h.x, faceY - 1.5, 9, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(h.x - 7, faceY + 2);
    ctx.lineTo(h.x + 7, faceY + 2);
    ctx.stroke();
    // hvězda na přilbici
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(h.x, faceY - 6, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (cls.id === "ninja") {
    // 🥷 NINJA - celočerný stealth oblek, plná maska, čelenka se dvěma vlajícími pásky
    // úzká vlnící se šála za krkem
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 4, y - 6 + perpY * 4);
    ctx.quadraticCurveTo(h.x - ex * 14, y - 8 - ey * 14 + Math.sin(t * 8) * 3, h.x - ex * 24 - perpX * 2, y - 10 - ey * 24 + Math.sin(t * 8 + 1) * 4);
    ctx.lineTo(h.x - ex * 24 + perpX * 1, y - 8 - ey * 24 + Math.sin(t * 8 + 1) * 4);
    ctx.quadraticCurveTo(h.x - ex * 13, y - 6 - ey * 13 + Math.sin(t * 8) * 3, h.x - perpX * 4, y - 4 - perpY * 4);
    ctx.closePath();
    ctx.fill();
    // tělo - aerodynamický diamant nasměrovaný proti míření (žádný kruh)
    const bg = ctx.createRadialGradient(h.x - 4, y - 5, 2, h.x, y, 14);
    bg.addColorStop(0, "#2b3448");
    bg.addColorStop(1, "#0b101d");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(h.x - ex * 16, y - ey * 16);
    ctx.lineTo(h.x + perpX * 9 - ex * 2, y + perpY * 9 - ey * 2);
    ctx.lineTo(h.x + ex * 8, y + ey * 8);
    ctx.lineTo(h.x - perpX * 9 - ex * 2, y - perpY * 9 - ey * 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    // šikmý obinouc přes hruď
    ctx.strokeStyle = "#0b101d";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 10, y + perpY * 10 - 2);
    ctx.lineTo(h.x - perpX * 10, y - perpY * 10 + 4);
    ctx.stroke();
    // hlava - plná maska, vidět jsou jen oči
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(h.x, faceY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0b101d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(h.x, faceY, 7, 0, Math.PI * 2);
    ctx.stroke();
    // čelenka v barvě classy + dva vlající pásky
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.rect(h.x - 7, faceY - 4, 14, 3.5);
    ctx.fill();
    const rb1 = Math.sin(t * 9) * 4;
    const rb2 = Math.sin(t * 9 + 1.4) * 5;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(h.x - ex * 6 - perpX * 5, faceY - 2.5);
    ctx.quadraticCurveTo(h.x - ex * 14, faceY - 6 + rb1, h.x - ex * 22 - perpX * 3, faceY - 2 + rb1 * 1.2);
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(h.x - ex * 6 + perpX * 5, faceY - 2.5);
    ctx.quadraticCurveTo(h.x - ex * 13, faceY - 1 + rb2, h.x - ex * 20 + perpX * 4, faceY + 2 + rb2);
    ctx.stroke();
  } else if (cls.id === "knight") {
    // ⚔️ RYTÍŘ - plná plátová zbroj s nity, hranaté epolety, velká helma s vizírou a chocholem
    // širší tmavý plášť
    const backX = h.x - ex * (19 + Math.sin(t * 5) * 3);
    const backY = y - ey * (19 + Math.sin(t * 5) * 3);
    ctx.fillStyle = "#312e81";
    ctx.beginPath();
    ctx.moveTo(h.x + perpX * 12, y + perpY * 12);
    ctx.lineTo(backX + perpX * 9, backY + perpY * 9);
    ctx.lineTo(backX - perpX * 9, backY - perpY * 9);
    ctx.lineTo(h.x - perpX * 12, y - perpY * 12);
    ctx.closePath();
    ctx.fill();
    // tělo - mohutné brnění (osmiúhelník, žádný kruh)
    const bg = ctx.createRadialGradient(h.x - 4, y - 5, 2, h.x, y, 14);
    bg.addColorStop(0, "#cbd5e1");
    bg.addColorStop(1, "#5b6774");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(h.x, y - 12);
    ctx.lineTo(h.x + 10, y - 5);
    ctx.lineTo(h.x + 10, y + 6);
    ctx.lineTo(h.x + 5, y + 13);
    ctx.lineTo(h.x - 5, y + 13);
    ctx.lineTo(h.x - 10, y + 6);
    ctx.lineTo(h.x - 10, y - 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // nity po obvodu brnění
    ctx.fillStyle = "#334155";
    for (const na of [0.6, 2.1, 3.6, 5.1]) {
      ctx.beginPath();
      ctx.arc(h.x + Math.cos(na) * 10, y + Math.sin(na) * 10, 1, 0, Math.PI * 2);
      ctx.fill();
    }
    // hranaté plátové nárameníky
    for (const side of [-1, 1]) {
      const sx = h.x + perpX * side * 12;
      const sy = y + perpY * side * 12;
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(sx - perpX * side * 5, sy - perpY * side * 5);
      ctx.lineTo(sx + ex * 5, sy + ey * 5);
      ctx.lineTo(sx + perpX * side * 5, sy + perpY * side * 5);
      ctx.lineTo(sx - ex * 3, sy - ey * 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // hlava - velká helma s vertikální vizírovou škvírou
    ctx.fillStyle = "#aab4c2";
    ctx.beginPath();
    ctx.moveTo(h.x - 7, faceY + 3);
    ctx.lineTo(h.x - 7, faceY - 5);
    ctx.quadraticCurveTo(h.x, faceY - 12, h.x + 7, faceY - 5);
    ctx.lineTo(h.x + 7, faceY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(h.x - 1.1, faceY - 3.5, 2.2, 5);
    // chochol v barvě classy (vlní se)
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(h.x - ex * 2, faceY - 9);
    ctx.quadraticCurveTo(h.x - ex * 7, faceY - 14 + Math.sin(t * 6) * 1.5, h.x - ex * 12, faceY - 11 + Math.sin(t * 6) * 2);
    ctx.stroke();
  } else if (cls.id === "engineer") {
    // ⚙️ INŽENÝR - montérky, žlutá přilba, svářečské brýle a batoh s nářadím
    const hem4 = Math.sin(t * 5) * 1.2;
    ctx.fillStyle = "#44602b";
    ctx.beginPath();
    ctx.moveTo(h.x - 8, y - 2);
    ctx.quadraticCurveTo(h.x - 11, y + 8, h.x - 9 + hem4, y + 14);
    ctx.lineTo(h.x + 9 - hem4, y + 14);
    ctx.quadraticCurveTo(h.x + 11, y + 8, h.x + 8, y - 2);
    ctx.closePath();
    ctx.fill();
    // kšandy montérek
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(h.x - 3, y - 1);
    ctx.lineTo(h.x - 4, y + 9);
    ctx.moveTo(h.x + 3, y - 1);
    ctx.lineTo(h.x + 4, y + 9);
    ctx.stroke();
    // batoh s nářadím za zády
    ctx.fillStyle = "#78350f";
    ctx.fillRect(h.x - 6 - ex * 8, y - 4 - ey * 8, 12, 10);
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(h.x - 2 - ex * 8, y + 1 - ey * 8, 4, 3);
    // tvář
    ctx.fillStyle = "#e7d8b9";
    ctx.beginPath();
    ctx.arc(h.x, faceY - 1, 5, 0, Math.PI * 2);
    ctx.fill();
    // svářečské brýle (zvednuté na čelo)
    ctx.fillStyle = "#334155";
    ctx.fillRect(h.x - 4.6, faceY - 6.4, 9.2, 2.6);
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(h.x - 3.4, faceY - 6, 2.2, 1.8);
    ctx.fillRect(h.x + 1.2, faceY - 6, 2.2, 1.8);
    // žlutá přilba s kšiltem
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(h.x, faceY - 4.5, 5.4, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(h.x - 6.4, faceY - 4.8, 12.8, 1.8);
    ctx.fillStyle = "#b45309";
    ctx.fillRect(h.x - 6.4, faceY - 3.6, 12.8, 0.9);
  } else if (cls.id === "mage") {
    // 🔮 MÁG - fialová róba se zlatými hvězdami, provazový pás, šedý plnovous, vysoký klobouk
    const hem5 = Math.sin(t * 4) * 1.6;
    // splývavá róba - dole se vlní
    const rg = ctx.createLinearGradient(h.x, y - 12, h.x, y + 14);
    rg.addColorStop(0, "#8b5cf6");
    rg.addColorStop(1, "#4c1d95");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(h.x, y - 11);
    ctx.quadraticCurveTo(h.x + 10, y - 3, h.x + 9, y + 7);
    ctx.quadraticCurveTo(h.x + 10 + hem5, y + 12, h.x + 11 + hem5, y + 14);
    ctx.lineTo(h.x - 11 - hem5, y + 14);
    ctx.quadraticCurveTo(h.x - 10 - hem5, y + 12, h.x - 9, y + 7);
    ctx.quadraticCurveTo(h.x - 10, y - 3, h.x, y - 11);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    // zlaté hvězdičky na róbě
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(h.x - 4, y + 4, 0.9, 0, Math.PI * 2);
    ctx.arc(h.x + 4.5, y + 8, 0.8, 0, Math.PI * 2);
    ctx.arc(h.x + 1, y + 1.5, 0.7, 0, Math.PI * 2);
    ctx.fill();
    // provazový pás s váčkem na kouzla
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(h.x - 8, y + 2);
    ctx.lineTo(h.x + 8, y + 2);
    ctx.stroke();
    ctx.fillStyle = "#78350f";
    ctx.beginPath();
    ctx.arc(h.x + 6, y + 4.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // tvář
    ctx.fillStyle = "#e7d8b9";
    ctx.beginPath();
    ctx.arc(h.x, faceY, 5.4, 0, Math.PI * 2);
    ctx.fill();
    // šedý plnovous
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(h.x - 4.4, faceY + 2);
    ctx.quadraticCurveTo(h.x, faceY + 12, h.x + 4.4, faceY + 2);
    ctx.quadraticCurveTo(h.x, faceY + 5, h.x - 4.4, faceY + 2);
    ctx.closePath();
    ctx.fill();
    // vysoký klobouk se širokým okrajem
    ctx.fillStyle = "#5b21b6";
    ctx.beginPath();
    ctx.moveTo(h.x - 7.5, faceY - 4);
    ctx.lineTo(h.x - 4, faceY - 15);
    ctx.quadraticCurveTo(h.x, faceY - 17, h.x + 4, faceY - 15);
    ctx.lineTo(h.x + 7.5, faceY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#6d28d9";
    ctx.fillRect(h.x - 8.6, faceY - 4.8, 17.2, 2);
    // zlatá hvězda na klobouku
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(h.x + 2, faceY - 9.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
    // ✨ runa krouží kolem mága
    const ra = t * 3.2;
    ctx.fillStyle = "rgba(196,181,253,0.9)";
    ctx.beginPath();
    ctx.arc(h.x + Math.cos(ra) * 13, y - 4 + Math.sin(ra) * 5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // svítící oči ve směru míření - barva podle classy, rytíř má vizírové škvíry
  const eyeCol =
    cls.id === "knight" ? "#93c5fd" : cls.id === "ninja" ? "#f8fafc" : cls.id === "mage" ? "#c4b5fd" : cls.id === "soldier" ? "#1e293b" : cls.id === "engineer" ? "#fbbf24" : "#fde68a";
  for (const side of [-0.45, 0.45]) {
    const ea = h.angle + side;
    const eX = h.x + Math.cos(ea) * 3.2;
    const eY = faceY + Math.sin(ea) * 3.2;
    if (cls.id === "knight") {
      ctx.fillStyle = eyeCol;
      ctx.fillRect(eX - 0.7, eY - 1.7, 1.4, 3.4);
    } else {
      ctx.fillStyle = eyeCol;
      ctx.beginPath();
      ctx.arc(eX, eY, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // zbraň ve směru míření - každá classa má svůj vzhled
  const w0 = g.weapons[0];
  const rate = w0 ? weaponRate(WEAPONS[w0.id], w0.lvl) * (1 + g.stats.fireMul) : 1;
  const draw = w0 ? w0.cd / (1 / rate) : 1;
  const pull = Math.max(0, 1 - draw); // 0 po výstřelu → 1 před výstřelem
  const kick = Math.max(0, 1 - (1 - draw) / 0.25); // 1 těsně po výstřelu
  const bx = h.x + ex * 13;
  const by = y + ey * 13;
  if (cls.id === "archer") {
    // 🏹 lučištník - luk s omotanou rukojetí
    ctx.strokeStyle = "#d9a066";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx, by, 10, h.angle - 1.15, h.angle + 1.15);
    ctx.stroke();
    ctx.strokeStyle = "#8a5a2b";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(bx, by, 10, h.angle - 0.18, h.angle + 0.18);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(h.angle - 1.15) * 10, by + Math.sin(h.angle - 1.15) * 10);
    ctx.lineTo(bx + Math.cos(h.angle + 1.15) * 10, by + Math.sin(h.angle + 1.15) * 10);
    ctx.stroke();
    // napnutý šíp
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - ex * (8 - pull * 5), by - ey * (8 - pull * 5));
    ctx.lineTo(bx + ex * 9, by + ey * 9);
    ctx.stroke();
  } else if (cls.id === "engineer") {
    // ⚙️ inženýr - v ruce klíč, položené turetky bojují samy
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(h.angle + Math.sin(t * 3) * 0.18);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(5.5, -3.4, 3, 6.8);
    ctx.restore();
  } else if (cls.id === "soldier") {
    // 🎖️ voják - pistole se zpětným rázem a úsťovou září
    const px = bx - ex * kick * 3;
    const py = by - ey * kick * 3;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(h.angle);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-3, -2.8, 10, 5.6);
    ctx.fillStyle = "#334155";
    ctx.fillRect(-1, -1.6, 6, 3.2);
    ctx.fillStyle = "#64748b";
    ctx.fillRect(5, -1.3, 5, 2.6);
    ctx.restore();
    if (kick > 0.45) {
      ctx.fillStyle = `rgba(253,224,71,${kick})`;
      ctx.beginPath();
      ctx.arc(px + ex * 11, py + ey * 11, 4 + kick * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${kick * 0.8})`;
      ctx.beginPath();
      ctx.arc(px + ex * 11, py + ey * 11, 2 + kick * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cls.id === "knight") {
    // ⚔️ rytíř - dlouhý meč v ruce, po útoku švihne obloukem
    // 🛡️ železná disciplína - vestoj: kolem hrdiny se objeví štítová bariéra
    if ((h.stillT ?? 0) > 0.25) {
      ctx.strokeStyle = `rgba(147,197,253,${0.45 + 0.2 * Math.sin(t * 6)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, y - 6, 15, 0, Math.PI * 2);
      ctx.stroke();
    }
    const shX = h.x + perpX * 11;
    const shY = y + perpY * 11;
    // meč odpočívá stranou, po výstřelu švihne přes cílový směr
    const swA = kick > 0 ? h.angle - 1.2 + (1 - kick) * 2.4 : h.angle + 0.55;
    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(swA);
    // rukojet'
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(6, 0);
    ctx.stroke();
    // hlava koruny meče
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, -4.5);
    ctx.lineTo(6, 4.5);
    ctx.stroke();
    // čepel s leskem
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(24, 0);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(7, -1);
    ctx.lineTo(22, -1);
    ctx.stroke();
    // ruka v železné rukavici
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // záře švihu těsně po útoku
    if (kick > 0.2) {
      ctx.strokeStyle = `rgba(226,232,240,${kick * 0.8})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(h.x, y, 26, h.angle - 1.1 + (1 - kick) * 1.4, h.angle + 0.3 + (1 - kick) * 1.4);
      ctx.stroke();
    }
  } else if (cls.id === "ninja") {
    // 🥷 ninja - rotující ostří mezi prsty
    const nsx = bx - ex * kick * 3;
    const nsy = by - ey * kick * 3;
    ctx.save();
    ctx.translate(nsx, nsy);
    ctx.rotate(t * 14 + pull * 4);
    ctx.fillStyle = "#e2e8f0";
    for (let b = 0; b < 4; b++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -1.6);
      ctx.lineTo(6, -0.5);
      ctx.lineTo(6, 0.5);
      ctx.lineTo(0, 1.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // ruka ve tmavé rukavici
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(bx - ex * 4, by - ey * 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    // 🔮 mág - hůlka s nabíjejícím se krystalem
    const sx = h.x - ex * 6;
    const sy = y - ey * 6;
    const tx2 = h.x + ex * 17;
    const ty2 = y + ey * 17;
    ctx.strokeStyle = "#8a5a2b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx2, ty2);
    ctx.stroke();
    ctx.strokeStyle = "#d9a066";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 1);
    ctx.lineTo(tx2, ty2 - 1);
    ctx.stroke();
    // krystal pulzuje s nabitím
    const orbR = 3 + pull * 3 + Math.sin(t * 12) * 0.5;
    ctx.fillStyle = "rgba(196,181,253,0.35)";
    ctx.beginPath();
    ctx.arc(tx2, ty2, orbR + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.arc(tx2, ty2, orbR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(tx2, ty2, orbR * 0.4, 0, Math.PI * 2);
    ctx.fill();
    // jiskřičky před výstřelem
    if (pull > 0.7) {
      ctx.strokeStyle = `rgba(255,255,255,${(pull - 0.7) * 3})`;
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const sa = t * 20 + k * 2.1;
        ctx.beginPath();
        ctx.moveTo(tx2 + Math.cos(sa) * (orbR + 2), ty2 + Math.sin(sa) * (orbR + 2));
        ctx.lineTo(tx2 + Math.cos(sa + 0.4) * (orbR + 5), ty2 + Math.sin(sa + 0.4) * (orbR + 5));
        ctx.stroke();
      }
    }
  }
  // nezranitelnost - zlatý kruh
  if (h.invuln > 0) {
    ctx.strokeStyle = hsla(48, 100, 65, 0.5 + 0.3 * Math.sin(t * 18));
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(h.x, h.y, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // ❄️ zpomalen mrazivou koulí - ledový věnec
  if (h.slowT > 0) {
    ctx.strokeStyle = `rgba(147,197,253,${0.55 + 0.3 * Math.sin(t * 10)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(224,242,254,0.8)";
    for (let k = 0; k < 4; k++) {
      const ia = (k / 4) * Math.PI * 2 + t * 1.5;
      ctx.beginPath();
      ctx.arc(h.x + Math.cos(ia) * 20, h.y + Math.sin(ia) * 20, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 🤢 otráven vosou - zelené boulíčky
  if (h.poisT > 0) {
    ctx.fillStyle = `rgba(134,239,172,${0.5 + 0.3 * Math.sin(t * 7)})`;
    for (let k = 0; k < 3; k++) {
      const pa2 = t * 2.2 + k * 2.1;
      ctx.beginPath();
      ctx.arc(h.x + Math.cos(pa2) * 17, h.y - 6 - k * 7 + Math.sin(pa2) * 3, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 🥷 návrat plné viditelnosti (i po vypršení záměny)
  ctx.globalAlpha = 1;
}

// reálné barevné paleti podle druhu - netopýr hnědý srst, mumie plátno, vlk šedohnědý,
// brut zelenkavá kůže, kamenáč šedá skála, rozpulc červený ďáblem, elita tmavý krunýř
const KIND_COLORS: Record<number, { base: string; shade: string; line: string }> = {
  0: { base: "hsl(120,42%,46%)", shade: "hsl(120,50%,30%)", line: "hsl(120,55%,12%)" },
  1: { base: "hsl(24,42%,36%)", shade: "hsl(24,48%,22%)", line: "hsl(24,50%,12%)" },
  2: { base: "#d8cba6", shade: "#b3a37e", line: "#4a3b20" },
  3: { base: "hsl(24,30%,48%)", shade: "hsl(24,38%,30%)", line: "hsl(24,45%,14%)" },
  4: { base: "hsl(95,26%,46%)", shade: "hsl(95,32%,28%)", line: "hsl(95,40%,14%)" },
  5: { base: "hsl(195,55%,52%)", shade: "hsl(195,62%,34%)", line: "hsl(200,70%,14%)" },
  6: { base: "hsl(175,42%,66%)", shade: "hsl(175,52%,44%)", line: "hsl(180,60%,16%)" },
  7: { base: "hsl(35,8%,48%)", shade: "hsl(35,12%,32%)", line: "hsl(35,18%,15%)" },
  8: { base: "hsl(4,72%,50%)", shade: "hsl(4,80%,32%)", line: "hsl(4,90%,16%)" },
  9: { base: "hsl(265,22%,32%)", shade: "hsl(265,30%,20%)", line: "hsl(265,40%,12%)" },
  10: { base: "hsl(20,48%,46%)", shade: "hsl(20,56%,30%)", line: "hsl(20,65%,12%)" },
  11: { base: "hsl(28,35%,40%)", shade: "hsl(28,40%,24%)", line: "hsl(28,45%,12%)" },
  12: { base: "hsl(50,85%,55%)", shade: "hsl(45,90%,38%)", line: "hsl(45,90%,15%)" },
  13: { base: "hsl(25,30%,38%)", shade: "hsl(25,35%,24%)", line: "hsl(25,40%,12%)" },
  14: { base: "#e5e7eb", shade: "#9ca3af", line: "#374151" },
  15: { base: "hsl(18,90%,50%)", shade: "hsl(15,95%,32%)", line: "hsl(10,90%,14%)" },
  16: { base: "hsl(195,70%,70%)", shade: "hsl(200,60%,45%)", line: "hsl(205,60%,18%)" },
  17: { base: "hsl(145,45%,55%)", shade: "hsl(145,50%,35%)", line: "hsl(145,55%,14%)" },
  18: { base: "hsl(300,55%,60%)", shade: "hsl(300,60%,38%)", line: "hsl(300,70%,16%)" },
  19: { base: "hsl(100,32%,44%)", shade: "hsl(100,40%,28%)", line: "hsl(100,45%,12%)" },
};

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, hx: number, hy: number, t: number): void {
  const ea = e.fa !== undefined ? e.fa : Math.atan2(hy - e.y, hx - e.x);
  // 🦡 zahrabaný jezevec - vidět je jen hromádka hlíny s odhazovanými hrudkami
  if ((e.subT ?? 0) > 0) {
    ctx.fillStyle = "rgba(70,48,25,0.9)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.r * 1.05, e.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(35,22,10,0.95)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y - e.r * 0.15, e.r * 0.55, e.r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    // hrudky hlíny létající za ním (směrem od hrdiny)
    ctx.fillStyle = "rgba(120,90,60,0.55)";
    for (let k = 0; k < 3; k++) {
      const off = ((t * 220 + k * 40 + e.id * 30) % 90) / 90;
      ctx.beginPath();
      ctx.arc(e.x - Math.cos(ea) * off * e.r * 1.8, e.y + Math.sin(k * 2.1 + t * 6) * e.r * 0.3, 2.6 - off, 0, Math.PI * 2);
      ctx.fill();
    }
    // hp bar i pod zemí
    if (e.hp < e.maxHp) {
      const w = e.r * 2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
      ctx.fillStyle = "#f87171";
      ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * Math.max(0, e.hp / e.maxHp), 4);
    }
    return;
  }
  // tělo - netopýr drží kulaté tělo, všichni ostatní (i bossové a mini) mají vlastní siluetu z více tvarů
  const pal = !e.boss && !e.minib ? KIND_COLORS[e.kind] : undefined;
  const dark = pal ? pal.line : hsla(e.hue, 80, 18, 1);
  const main = e.flash > 0 ? "#ffffff" : pal ? pal.base : e.kind === 6 ? hsla(e.hue, 75, 62, 0.55) : hsla(e.hue, 75, 50, 1);
  // 🖤 jednotný měkký stín pod siluetou (Brotato/VS styl - každý stojí na zemi)
  if (e.kind !== 6) {
    const flying = e.kind === 1 || e.kind === 13;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.85, e.r * (flying ? 0.55 : 0.85), e.r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const trace = () => {
    ctx.beginPath();
    if (e.kind === 1) {
      // NETOPÝR - reálný zvrchu: roztácená křídla s prstovitými napínáky, chlupaté tělo, hlava s ušima
      const fl = Math.sin(t * 13 + e.id) * 0.3;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(ea);
      const base = [2.7, 2.2, 1.75];
      const lens = [e.r * 1.55, e.r * 1.95, e.r * 1.5];
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * fl);
        for (let wi = 0; wi < 3; wi++) {
          const wa = side * base[wi];
          const wx = Math.cos(wa) * lens[wi];
          const wy = Math.sin(wa) * lens[wi];
          if (wi === 0) ctx.moveTo(0, 0);
          ctx.lineTo(wx, wy);
        }
        ctx.lineTo(0, side * e.r * 0.25);
        ctx.closePath();
        ctx.restore();
      }
      // tělo
      ctx.ellipse(-e.r * 0.1, 0, e.r * 0.55, e.r * 0.42, 0, 0, Math.PI * 2);
      // hlava
      ctx.moveTo(e.r * 0.75, 0);
      ctx.arc(e.r * 0.45, 0, e.r * 0.3, 0, Math.PI * 2);
      ctx.restore();
    } else if (e.kind === 2) {
      // MUMIE - hlava, kapsle torza a obě ruce natažené k hrdinovi
      const ca = ea;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(e.x + Math.cos(ca) * e.r * 0.05 - Math.sin(ca) * side * e.r * 0.45, e.y + Math.sin(ca) * e.r * 0.05 + Math.cos(ca) * side * e.r * 0.45);
        ctx.rotate(ca);
        ctx.rect(-e.r * 0.05, -e.r * 0.13, e.r * 1.25, e.r * 0.26);
        ctx.restore();
      }
      ctx.moveTo(e.x + e.r * 0.55, e.y - e.r * 0.1);
      ctx.arc(e.x, e.y - e.r * 0.1, e.r * 0.55, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 0.6, e.y + e.r * 0.6);
      ctx.ellipse(e.x, e.y + e.r * 0.6, e.r * 0.6, e.r * 0.72, 0, 0, Math.PI * 2);
    } else if (e.kind === 3) {
      // ŠTVANEC - čtyřnohá šelma natočená k hrdinovi: trup, hlava, rypák, uši, nohy, ocas
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(ea);
      ctx.ellipse(-e.r * 0.5, 0, e.r * 0.68, e.r * 0.42, 0, 0, Math.PI * 2);
      ctx.moveTo(e.r * 0.67, -e.r * 0.08);
      ctx.arc(e.r * 0.25, -e.r * 0.08, e.r * 0.42, 0, Math.PI * 2);
      ctx.rect(e.r * 0.5, -e.r * 0.2, e.r * 0.62, e.r * 0.32);
      // uši
      ctx.moveTo(-e.r * 0.05, -e.r * 0.35);
      ctx.lineTo(-e.r * 0.25, -e.r * 0.75);
      ctx.lineTo(-e.r * 0.45, -e.r * 0.3);
      ctx.moveTo(e.r * 0.15, -e.r * 0.42);
      ctx.lineTo(e.r * 0.02, -e.r * 0.85);
      ctx.lineTo(-e.r * 0.18, -e.r * 0.4);
      // čtyři nohy
      for (let lg = 0; lg < 4; lg++) {
        ctx.rect(-e.r * 0.85 + lg * e.r * 0.42, e.r * 0.25, e.r * 0.15, e.r * 0.62);
      }
      // ocas
      ctx.moveTo(-e.r * 1.05, -e.r * 0.05);
      ctx.lineTo(-e.r * 1.5, -e.r * 0.35);
      ctx.lineTo(-e.r * 1.05, -e.r * 0.25);
      ctx.closePath();
      ctx.restore();
    } else if (e.kind === 4) {
      // BRUT - velká hlava, mohutné ramenní hrboly, trup a nohy
      ctx.moveTo(e.x + e.r * 0.62, e.y - e.r * 0.1);
      ctx.arc(e.x, e.y - e.r * 0.1, e.r * 0.62, 0, Math.PI * 2);
      ctx.moveTo(e.x - e.r * 0.22, e.y + e.r * 0.2);
      ctx.arc(e.x - e.r * 0.72, e.y + e.r * 0.2, e.r * 0.5, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 1.22, e.y + e.r * 0.2);
      ctx.arc(e.x + e.r * 0.72, e.y + e.r * 0.2, e.r * 0.5, 0, Math.PI * 2);
      ctx.moveTo(e.x - e.r * 0.55, e.y + e.r * 0.15);
      ctx.lineTo(e.x - e.r * 0.42, e.y + e.r * 0.95);
      ctx.lineTo(e.x + e.r * 0.42, e.y + e.r * 0.95);
      ctx.lineTo(e.x + e.r * 0.55, e.y + e.r * 0.15);
      ctx.closePath();
      ctx.rect(e.x - e.r * 0.45, e.y + e.r * 0.85, e.r * 0.3, e.r * 0.5);
      ctx.rect(e.x + e.r * 0.15, e.y + e.r * 0.85, e.r * 0.3, e.r * 0.5);
    } else if (e.kind === 5) {
      // ŠAMAN - kápě nad hlavou a kuželovitá róba
      ctx.moveTo(e.x - e.r * 0.62, e.y - e.r * 0.15);
      ctx.lineTo(e.x - e.r * 0.5, e.y - e.r * 1.05);
      ctx.lineTo(e.x + e.r * 0.5, e.y - e.r * 1.05);
      ctx.lineTo(e.x + e.r * 0.62, e.y - e.r * 0.15);
      ctx.lineTo(e.x + e.r * 0.75, e.y + e.r * 1.15);
      ctx.lineTo(e.x - e.r * 0.75, e.y + e.r * 1.15);
      ctx.closePath();
    } else if (e.kind === 6) {
      // DUCH - kopule s vlnitým pláštěm dole
      ctx.moveTo(e.x - e.r * 0.85, e.y + e.r * 0.35);
      ctx.quadraticCurveTo(e.x - e.r * 0.95, e.y - e.r * 0.75, e.x, e.y - e.r * 1.05);
      ctx.quadraticCurveTo(e.x + e.r * 0.95, e.y - e.r * 0.75, e.x + e.r * 0.85, e.y + e.r * 0.35);
      ctx.quadraticCurveTo(e.x + e.r * 0.65, e.y + e.r * 0.7, e.x + e.r * 0.45, e.y + e.r * 0.45);
      ctx.quadraticCurveTo(e.x + e.r * 0.25, e.y + e.r * 0.85, e.x, e.y + e.r * 0.5);
      ctx.quadraticCurveTo(e.x - e.r * 0.3, e.y + e.r * 0.9, e.x - e.r * 0.5, e.y + e.r * 0.45);
      ctx.quadraticCurveTo(e.x - e.r * 0.7, e.y + e.r * 0.75, e.x - e.r * 0.85, e.y + e.r * 0.35);
      ctx.closePath();
    } else if (e.kind === 7) {
      // KAMENÁČ - balvan z hran a dva hrboly-ramena
      const iv = 7;
      for (let vi = 0; vi <= iv; vi++) {
        const va = (vi / iv) * Math.PI * 2 - Math.PI / 2;
        const vr = e.r * (0.8 + ((vi * 5 + e.id * 3) % 7) / 20);
        const vx = e.x + Math.cos(va) * vr;
        const vy = e.y + Math.sin(va) * vr * 0.92;
        if (vi === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.moveTo(e.x - e.r * 0.45, e.y + e.r * 0.05);
      ctx.arc(e.x - e.r * 0.85, e.y + e.r * 0.05, e.r * 0.4, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 1.25, e.y + e.r * 0.05);
      ctx.arc(e.x + e.r * 0.85, e.y + e.r * 0.05, e.r * 0.4, 0, Math.PI * 2);
      // kamenná hlavička nahoře
      ctx.moveTo(e.x + e.r * 0.38, e.y - e.r * 0.72);
      ctx.arc(e.x, e.y - e.r * 0.72, e.r * 0.38, 0, Math.PI * 2);
    } else if (e.kind === 8) {
      // ROZPULC - kapkovité tělo s kývanci dole
      ctx.moveTo(e.x, e.y - e.r * 1.05);
      ctx.quadraticCurveTo(e.x + e.r * 0.85, e.y - e.r * 0.5, e.x + e.r * 0.62, e.y + e.r * 0.25);
      ctx.quadraticCurveTo(e.x + e.r * 0.5, e.y + e.r * 0.9, e.x + e.r * 0.18, e.y + e.r * 0.85);
      ctx.quadraticCurveTo(e.x, e.y + e.r * 1.15, e.x - e.r * 0.18, e.y + e.r * 0.85);
      ctx.quadraticCurveTo(e.x - e.r * 0.5, e.y + e.r * 0.9, e.x - e.r * 0.62, e.y + e.r * 0.25);
      ctx.quadraticCurveTo(e.x - e.r * 0.85, e.y - e.r * 0.5, e.x, e.y - e.r * 1.05);
      ctx.closePath();
    } else if (e.kind === 9) {
      // ELITA - temný rytíř: přilbice s rohy, nárameníky, plášť a torzo
      ctx.moveTo(e.x + e.r * 0.48, e.y - e.r * 0.25);
      ctx.arc(e.x, e.y - e.r * 0.25, e.r * 0.48, 0, Math.PI * 2);
      // přilbení rohy
      ctx.moveTo(e.x - e.r * 0.38, e.y - e.r * 0.55);
      ctx.lineTo(e.x - e.r * 0.85, e.y - e.r * 1.15);
      ctx.lineTo(e.x - e.r * 0.12, e.y - e.r * 0.62);
      ctx.moveTo(e.x + e.r * 0.38, e.y - e.r * 0.55);
      ctx.lineTo(e.x + e.r * 0.85, e.y - e.r * 1.15);
      ctx.lineTo(e.x + e.r * 0.12, e.y - e.r * 0.62);
      // nárameníky
      ctx.moveTo(e.x - e.r * 0.43, e.y + e.r * 0.05);
      ctx.arc(e.x - e.r * 0.72, e.y + e.r * 0.05, e.r * 0.32, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 1.04, e.y + e.r * 0.05);
      ctx.arc(e.x + e.r * 0.72, e.y + e.r * 0.05, e.r * 0.32, 0, Math.PI * 2);
      // torzo
      ctx.moveTo(e.x - e.r * 0.5, e.y - e.r * 0.1);
      ctx.lineTo(e.x - e.r * 0.42, e.y + e.r * 0.75);
      ctx.lineTo(e.x + e.r * 0.42, e.y + e.r * 0.75);
      ctx.lineTo(e.x + e.r * 0.5, e.y - e.r * 0.1);
      ctx.closePath();
      // plášť s roztřepeným okrajem
      ctx.moveTo(e.x - e.r * 0.5, e.y + e.r * 0.1);
      ctx.lineTo(e.x - e.r * 0.8, e.y + e.r * 0.95);
      ctx.lineTo(e.x - e.r * 0.45, e.y + e.r * 0.75);
      ctx.lineTo(e.x - e.r * 0.2, e.y + e.r * 1.05);
      ctx.lineTo(e.x, e.y + e.r * 0.8);
      ctx.lineTo(e.x + e.r * 0.2, e.y + e.r * 1.05);
      ctx.lineTo(e.x + e.r * 0.45, e.y + e.r * 0.75);
      ctx.lineTo(e.x + e.r * 0.8, e.y + e.r * 0.95);
      ctx.lineTo(e.x + e.r * 0.5, e.y + e.r * 0.1);
      ctx.closePath();
    } else if (e.kind === 10) {
      // DYNAMITER - reálný horník: přilba s lampou, obličej, tělo v kombinéze, nožky
      ctx.moveTo(e.x + e.r * 0.5, e.y - e.r * 0.3);
      ctx.arc(e.x, e.y - e.r * 0.3, e.r * 0.5, 0, Math.PI * 2);
      // kšiltovka-lem přilby
      ctx.rect(e.x - e.r * 0.6, e.y - e.r * 0.38, e.r * 1.2, e.r * 0.14);
      // obličej
      ctx.moveTo(e.x + e.r * 0.38, e.y - e.r * 0.1);
      ctx.arc(e.x, e.y - e.r * 0.02, e.r * 0.38, 0, Math.PI * 2);
      // torzo v kombinéze
      ctx.moveTo(e.x - e.r * 0.45, e.y + e.r * 0.3);
      ctx.lineTo(e.x - e.r * 0.3, e.y + e.r * 1.05);
      ctx.lineTo(e.x + e.r * 0.3, e.y + e.r * 1.05);
      ctx.lineTo(e.x + e.r * 0.45, e.y + e.r * 0.3);
      ctx.closePath();
      ctx.rect(e.x - e.r * 0.26, e.y + e.r * 1.0, e.r * 0.2, e.r * 0.4);
      ctx.rect(e.x + e.r * 0.06, e.y + e.r * 1.0, e.r * 0.2, e.r * 0.4);
    } else if (e.kind === 11) {
      // MINER - širokoramenný horník s velkou přilbou, plnovousem a krumpáčem
      ctx.moveTo(e.x + e.r * 0.58, e.y - e.r * 0.38);
      ctx.arc(e.x, e.y - e.r * 0.38, e.r * 0.58, 0, Math.PI * 2);
      // široký lem přilby
      ctx.rect(e.x - e.r * 0.72, e.y - e.r * 0.46, e.r * 1.44, e.r * 0.16);
      // obličej
      ctx.moveTo(e.x + e.r * 0.42, e.y - e.r * 0.14);
      ctx.arc(e.x, e.y - e.r * 0.06, e.r * 0.42, 0, Math.PI * 2);
      // široké rameno (trapéz od ramen k pasu)
      ctx.moveTo(e.x - e.r * 0.62, e.y + e.r * 0.28);
      ctx.lineTo(e.x - e.r * 0.3, e.y + e.r * 1.02);
      ctx.lineTo(e.x + e.r * 0.3, e.y + e.r * 1.02);
      ctx.lineTo(e.x + e.r * 0.62, e.y + e.r * 0.28);
      ctx.closePath();
      ctx.rect(e.x - e.r * 0.28, e.y + e.r * 0.97, e.r * 0.22, e.r * 0.4);
      ctx.rect(e.x + e.r * 0.06, e.y + e.r * 0.97, e.r * 0.22, e.r * 0.4);
    } else if (e.kind === 12) {
      // VOSA - pruhované tělo, hlava a žihadlo
      ctx.moveTo(e.x + e.r * 0.85, e.y + e.r * 0.1);
      ctx.ellipse(e.x, e.y + e.r * 0.1, e.r * 0.85, e.r * 0.95, 0, 0, Math.PI * 2);
      // hlava
      ctx.moveTo(e.x + e.r * 0.4, e.y - e.r * 0.85);
      ctx.arc(e.x, e.y - e.r * 0.85, e.r * 0.4, 0, Math.PI * 2);
      // žihadlo
      ctx.moveTo(e.x - e.r * 0.16, e.y + e.r * 0.95);
      ctx.lineTo(e.x + e.r * 0.16, e.y + e.r * 0.95);
      ctx.lineTo(e.x, e.y + e.r * 1.5);
      ctx.closePath();
    } else if (e.kind === 13) {
      // JEZEVEC - zavalité tělo, pruhovaná hlava, ouška a drápy
      ctx.moveTo(e.x + e.r * 0.95, e.y + e.r * 0.15);
      ctx.ellipse(e.x, e.y + e.r * 0.15, e.r * 0.95, e.r * 0.8, 0, 0, Math.PI * 2);
      // hlava
      ctx.moveTo(e.x + e.r * 0.52, e.y - e.r * 0.35);
      ctx.arc(e.x, e.y - e.r * 0.35, e.r * 0.52, 0, Math.PI * 2);
      // ouška
      ctx.moveTo(e.x - e.r * 0.18, e.y - e.r * 0.9);
      ctx.arc(e.x - e.r * 0.32, e.y - e.r * 0.9, e.r * 0.14, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 0.18, e.y - e.r * 0.9);
      ctx.arc(e.x + e.r * 0.32, e.y - e.r * 0.9, e.r * 0.14, 0, Math.PI * 2);
      // drápy
      ctx.rect(e.x - e.r * 0.7, e.y + e.r * 0.8, e.r * 0.5, e.r * 0.35);
      ctx.rect(e.x + e.r * 0.2, e.y + e.r * 0.8, e.r * 0.5, e.r * 0.35);
    } else if (e.kind === 14) {
      // KOSTLIVEC - lebka, páteř se žebry, kosti rukou a nohy
      ctx.moveTo(e.x + e.r * 0.48, e.y - e.r * 0.55);
      ctx.arc(e.x, e.y - e.r * 0.55, e.r * 0.48, 0, Math.PI * 2);
      // čelist
      ctx.rect(e.x - e.r * 0.24, e.y - e.r * 0.4, e.r * 0.48, e.r * 0.22);
      // páteř + žebra
      ctx.rect(e.x - e.r * 0.08, e.y - e.r * 0.15, e.r * 0.16, e.r * 0.85);
      ctx.rect(e.x - e.r * 0.42, e.y + e.r * 0.1, e.r * 0.84, e.r * 0.14);
      ctx.rect(e.x - e.r * 0.36, e.y + e.r * 0.35, e.r * 0.72, e.r * 0.14);
      // ruce-kosti
      ctx.rect(e.x - e.r * 0.62, e.y - e.r * 0.1, e.r * 0.18, e.r * 0.7);
      ctx.rect(e.x + e.r * 0.44, e.y - e.r * 0.1, e.r * 0.18, e.r * 0.7);
      // nohy
      ctx.rect(e.x - e.r * 0.26, e.y + e.r * 0.7, e.r * 0.16, e.r * 0.5);
      ctx.rect(e.x + e.r * 0.1, e.y + e.r * 0.7, e.r * 0.16, e.r * 0.5);
    } else if (e.kind === 15 || e.kind === 16) {
      // SOPKAŠ / LEDOVEC - zlobivý skřítek: tělo, velká hlava, nožky
      ctx.moveTo(e.x + e.r * 0.8, e.y + e.r * 0.1);
      ctx.ellipse(e.x, e.y + e.r * 0.1, e.r * 0.8, e.r * 0.75, 0, 0, Math.PI * 2);
      // hlava
      ctx.moveTo(e.x + e.r * 0.55, e.y - e.r * 0.45);
      ctx.arc(e.x, e.y - e.r * 0.45, e.r * 0.55, 0, Math.PI * 2);
      // nožky
      ctx.rect(e.x - e.r * 0.4, e.y + e.r * 0.75, e.r * 0.3, e.r * 0.45);
      ctx.rect(e.x + e.r * 0.1, e.y + e.r * 0.75, e.r * 0.3, e.r * 0.45);
    } else if (e.kind === 17) {
      // KVĚTOMIL - květinka s okvětními plátky a lodyhou
      ctx.moveTo(e.x + e.r * 0.62, e.y);
      ctx.arc(e.x, e.y, e.r * 0.62, 0, Math.PI * 2);
      for (let pl = 0; pl < 6; pl++) {
        const pa = (pl * Math.PI) / 3 + 0.3;
        ctx.moveTo(e.x + Math.cos(pa) * e.r * 0.8, e.y + Math.sin(pa) * e.r * 0.8);
        ctx.arc(e.x + Math.cos(pa) * e.r * 0.85, e.y + Math.sin(pa) * e.r * 0.85, e.r * 0.36, 0, Math.PI * 2);
      }
      ctx.rect(e.x - e.r * 0.12, e.y + e.r * 0.55, e.r * 0.24, e.r * 0.5);
    } else if (e.kind === 18) {
      // ROZPUK - nafouknutá bublina ze dvou laloků, která se brzy rozprdne
      ctx.moveTo(e.x + e.r * 0.62, e.y);
      ctx.ellipse(e.x - e.r * 0.42, e.y, e.r * 0.62, e.r * 0.62, 0, 0, Math.PI * 2);
      ctx.moveTo(e.x + e.r * 1.02, e.y);
      ctx.ellipse(e.x + e.r * 0.48, e.y, e.r * 0.56, e.r * 0.56, 0, 0, Math.PI * 2);
    } else if (e.kind === 19) {
      // DRAVEC - hadí tělo stočené do S (splyne s trávou)
      ctx.moveTo(e.x - e.r, e.y + e.r * 0.6);
      ctx.quadraticCurveTo(e.x - e.r * 0.2, e.y + e.r * 0.9, e.x - e.r * 0.1, e.y + e.r * 0.2);
      ctx.quadraticCurveTo(e.x, e.y - e.r * 0.4, e.x + e.r * 0.4, e.y - e.r * 0.2);
      ctx.quadraticCurveTo(e.x + e.r * 0.9, e.y, e.x + e.r * 0.95, e.y + e.r * 0.55);
      ctx.quadraticCurveTo(e.x + e.r * 0.6, e.y + e.r * 0.85, e.x + e.r * 0.3, e.y + e.r * 0.7);
      ctx.quadraticCurveTo(e.x + e.r * 0.1, e.y + e.r * 0.2, e.x - e.r * 0.4, e.y + e.r * 0.15);
      ctx.quadraticCurveTo(e.x - e.r * 0.8, e.y + e.r * 0.2, e.x - e.r, e.y + e.r * 0.6);
    } else {
      // SLIZ - rozplácnutá kapka s dýchajícím hřbetem a stékajícím spodkem
      const wob = Math.sin(t * 6 + e.id) * e.r * 0.08;
      ctx.moveTo(e.x - e.r * 1.12, e.y + e.r * 0.3);
      ctx.quadraticCurveTo(e.x - e.r * 1.22 - wob, e.y - e.r * 0.55, e.x - e.r * 0.4, e.y - e.r * 0.9);
      ctx.quadraticCurveTo(e.x, e.y - e.r * 1.1 + wob * 2, e.x + e.r * 0.4, e.y - e.r * 0.9);
      ctx.quadraticCurveTo(e.x + e.r * 1.22 + wob, e.y - e.r * 0.55, e.x + e.r * 1.12, e.y + e.r * 0.3);
      ctx.quadraticCurveTo(e.x + e.r * 0.75, e.y + e.r * 0.8, e.x + e.r * 0.5, e.y + e.r * 0.4);
      ctx.quadraticCurveTo(e.x + e.r * 0.3, e.y + e.r * 0.95, e.x, e.y + e.r * 0.55);
      ctx.quadraticCurveTo(e.x - e.r * 0.35, e.y + e.r * 1.0, e.x - e.r * 0.55, e.y + e.r * 0.45);
      ctx.quadraticCurveTo(e.x - e.r * 0.8, e.y + e.r * 0.9, e.x - e.r * 1.12, e.y + e.r * 0.3);
      ctx.closePath();
    }
  };
  // vlastní silueta: tmavá linka, výplň, zastíněný spodek, odlesk, obrys
  trace();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = main;
  ctx.fill();
  ctx.save();
  trace();
  ctx.clip();
  ctx.fillStyle = pal ? pal.shade : hsla(e.hue, 75, 34, 1);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(e.x - e.r * 2, e.y + e.r * 0.3, e.r * 4, e.r * 2.5);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.arc(e.x - e.r * 0.35, e.y - e.r * 0.4, e.r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // 🌟 rim light - světlá hrana nahoře siluety, tělo vypadá plastické (Survivor.io gloss)
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = e.r * 0.13;
  ctx.beginPath();
  ctx.arc(e.x, e.y - e.r * 0.1, e.r * 0.72, -Math.PI * 0.82, -Math.PI * 0.18);
  ctx.stroke();
  ctx.restore();
  trace();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // detaily podle typu
  if (e.kind === 0) {
    // sliz - kapky + bublající hřbet
    ctx.fillStyle = hsla(e.hue, 80, 42, 1);
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.5, e.y + e.r * 0.55, e.r * 0.18, 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.6, e.y + e.r * 0.35, e.r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    const bub = Math.sin(t * 5 + e.id) * e.r * 0.08;
    ctx.fillStyle = hsla(e.hue, 75, 55, 1);
    ctx.beginPath();
    ctx.arc(e.x + e.r * 0.1, e.y - e.r * 0.62 + bub, e.r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    // otevřená slizká pusa s tekoucím gelem
    ctx.fillStyle = hsla(e.hue, 85, 20, 1);
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.45, e.r * 0.3, e.r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hsla(e.hue, 85, 60, 0.9);
    ctx.beginPath();
    ctx.arc(e.x, e.y + e.r * 0.95 + Math.sin(t * 6 + e.id) * 2, e.r * 0.11, 0, Math.PI * 2);
    ctx.fill();
    //jádro s organelami (jak u skutečné buňky)
    ctx.fillStyle = hsla(e.hue, 85, 28, 0.7);
    ctx.beginPath();
    ctx.arc(e.x, e.y + e.r * 0.02, e.r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hsla(e.hue, 85, 45, 0.6);
    ctx.beginPath();
    ctx.arc(e.x + e.r * 0.1, e.y - e.r * 0.04, e.r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // tři pulzující bubliny uvnitř těla
    for (let bi = 0; bi < 3; bi++) {
      const bx = e.x + Math.cos(bi * 2.4 + e.id) * e.r * 0.34;
      const by = e.y + Math.sin(bi * 2.1 + e.id) * e.r * 0.3 - e.r * 0.08;
      ctx.fillStyle = hsla(e.hue, 80, 70, 0.5);
      ctx.beginPath();
      ctx.arc(bx, by, e.r * (0.09 + bi * 0.03) + Math.sin(t * 7 + bi * 2 + e.id) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // jazyk v puse
    ctx.fillStyle = hsla(e.hue, 90, 68, 1);
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.5, e.r * 0.14, e.r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    // druhá stékající kapka
    ctx.fillStyle = hsla(e.hue, 85, 55, 0.85);
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.55, e.y + e.r * 0.85 + Math.sin(t * 5 + e.id * 2) * 2, e.r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 1) {
    // netopýr - křidelní kosti, srst na hrudi, uši s růžovým vnitřkem a tesáčky (vše rotované k hrdinovi)
    const fl2 = Math.sin(t * 13 + e.id) * 0.3;
    const base2 = [2.7, 2.2, 1.75];
    const lens2 = [e.r * 1.55, e.r * 1.95, e.r * 1.5];
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(ea);
    // kosti křídel (napínáky blány)
    ctx.strokeStyle = "rgba(40,25,12,0.85)";
    ctx.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * fl2);
      for (let wi = 0; wi < 3; wi++) {
        const wa = side * base2[wi];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(wa) * lens2[wi], Math.sin(wa) * lens2[wi]);
        ctx.stroke();
      }
      ctx.restore();
    }
    // uši mířící vpřed s růžovým vnitřkem
    for (const side of [-1, 1]) {
      ctx.fillStyle = "hsl(24,45%,28%)";
      ctx.beginPath();
      ctx.moveTo(e.r * 0.5, side * e.r * 0.1);
      ctx.lineTo(e.r * 0.95, side * e.r * 0.42);
      ctx.lineTo(e.r * 0.45, side * e.r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(244,114,182,0.55)";
      ctx.beginPath();
      ctx.moveTo(e.r * 0.58, side * e.r * 0.14);
      ctx.lineTo(e.r * 0.82, side * e.r * 0.34);
      ctx.lineTo(e.r * 0.55, side * e.r * 0.26);
      ctx.closePath();
      ctx.fill();
    }
    // dva bílé tesáčky pod čumákem
    ctx.fillStyle = "#fff";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.r * 0.58 + side * 1.6, side * e.r * 0.14);
      ctx.lineTo(e.r * 0.62 + side * 2.4, side * e.r * 0.34);
      ctx.lineTo(e.r * 0.66 + side * 1.6, side * e.r * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    // chlupatá hruď
    ctx.fillStyle = "hsl(24,50%,22%)";
    ctx.beginPath();
    ctx.ellipse(-e.r * 0.15, 0, e.r * 0.32, e.r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (e.kind === 2) {
    // mumie - křížem omotané obvazy, volný vlající konec, skvrny rozkladu
    ctx.strokeStyle = "#e8ddc0";
    ctx.lineWidth = Math.max(2, e.r * 0.16);
    for (let band = -2; band <= 2; band++) {
      ctx.beginPath();
      ctx.moveTo(e.x - e.r * 0.62, e.y + band * e.r * 0.34 - e.r * 0.15);
      ctx.lineTo(e.x + e.r * 0.62, e.y + band * e.r * 0.34 + e.r * 0.15);
      ctx.stroke();
    }
    // rozbitý pruh obvazu
    ctx.strokeStyle = "#d6c9a8";
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.6, e.y - e.r * 0.62);
    ctx.lineTo(e.x + e.r * 0.15, e.y - e.r * 0.4);
    ctx.stroke();
    // volný obvaz, který vlaje za pohybem
    const fl = Math.sin(t * 7 + e.id) * 3;
    ctx.strokeStyle = "#efe6cd";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(e.x + e.r * 0.5, e.y + e.r * 0.55);
    ctx.quadraticCurveTo(e.x + e.r * 1.3, e.y + e.r * 0.7 + fl, e.x + e.r * 1.7, e.y + e.r * 0.2 + fl * 1.4);
    ctx.stroke();
    // skvrny
    ctx.fillStyle = "rgba(90,70,40,0.35)";
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.45, e.y + e.r * 0.3, e.r * 0.16, 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.3, e.y - e.r * 0.55, e.r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // svislé obvazy na hlavě
    ctx.strokeStyle = "#e8ddc0";
    ctx.lineWidth = Math.max(1.4, e.r * 0.09);
    for (let hb = -2; hb <= 2; hb++) {
      ctx.beginPath();
      ctx.moveTo(e.x + hb * e.r * 0.2, e.y - e.r * 0.58);
      ctx.lineTo(e.x + hb * e.r * 0.24, e.y + e.r * 0.12);
      ctx.stroke();
    }
    // křížem přes čelo
    ctx.strokeStyle = "#d6c9a8";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.5, e.y - e.r * 0.42);
    ctx.lineTo(e.x + e.r * 0.5, e.y - e.r * 0.24);
    ctx.stroke();
    // hluboké oční důlce - na pevném místě (oči se dokreslí později na vrch)
    ctx.fillStyle = "rgba(20,12,4,0.8)";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(e.x + side * e.r * 0.4, e.y - e.r * 0.12, e.r * 0.16, e.r * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // prstenec na přední ruce
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(e.x + Math.cos(ea) * e.r * 1.05 - Math.sin(ea) * e.r * 0.45, e.y + Math.sin(ea) * e.r * 1.05 + Math.cos(ea) * e.r * 0.45, e.r * 0.1, 0, Math.PI * 2);
    ctx.stroke();
  } else if (e.kind === 4) {
    // brut - jizvy + kly (platí i pro bosse)
    ctx.strokeStyle = hsla(e.hue, 85, 25, 1);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.5, e.y - e.r * 0.4);
    ctx.lineTo(e.x - e.r * 0.2, e.y + e.r * 0.1);
    ctx.moveTo(e.x + e.r * 0.25, e.y - e.r * 0.3);
    ctx.lineTo(e.x + e.r * 0.5, e.y + e.r * 0.2);
    ctx.stroke();
    ctx.fillStyle = "#f5f5f4";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.x + side * e.r * 0.3, e.y + e.r * 0.42);
      ctx.lineTo(e.x + side * e.r * 0.4, e.y + e.r * 0.8);
      ctx.lineTo(e.x + side * e.r * 0.48, e.y + e.r * 0.38);
      ctx.closePath();
      ctx.fill();
    }
    // zlobivá obočí
    ctx.strokeStyle = hsla(e.hue, 85, 15, 1);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.6, e.y - e.r * 0.6);
    ctx.lineTo(e.x - e.r * 0.12, e.y - e.r * 0.34);
    ctx.moveTo(e.x + e.r * 0.6, e.y - e.r * 0.6);
    ctx.lineTo(e.x + e.r * 0.12, e.y - e.r * 0.34);
    ctx.stroke();
    // řada zubů mezi tesáky
    ctx.fillStyle = "#f5f5f4";
    for (let ti = -2; ti <= 2; ti++) {
      if (ti === 0) continue;
      ctx.beginPath();
      ctx.moveTo(e.x + ti * e.r * 0.16 - e.r * 0.04, e.y + e.r * 0.5);
      ctx.lineTo(e.x + ti * e.r * 0.16, e.y + e.r * 0.66);
      ctx.lineTo(e.x + ti * e.r * 0.16 + e.r * 0.04, e.y + e.r * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    // kožený opasek se zlatou přezkou
    ctx.fillStyle = "#78350f";
    ctx.fillRect(e.x - e.r * 0.4, e.y + e.r * 0.72, e.r * 0.8, e.r * 0.13);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(e.x - e.r * 0.07, e.y + e.r * 0.7, e.r * 0.14, e.r * 0.17);
    // ušní špičky
    ctx.fillStyle = hsla(e.hue, 85, 30, 1);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.x + side * e.r * 0.3, e.y - e.r * 0.52);
      ctx.lineTo(e.x + side * e.r * 0.42, e.y - e.r * 0.82);
      ctx.lineTo(e.x + side * e.r * 0.48, e.y - e.r * 0.48);
      ctx.closePath();
      ctx.fill();
    }
  } else if (e.kind === 6) {
    // duch - průsvitnost, vlnitá suknička, sekundní oční obálka
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.32, e.y - e.r * 0.42, e.r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    // sténající dutá pusa
    ctx.fillStyle = "rgba(15,23,42,0.5)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.42, e.r * 0.26, e.r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    // průsvitné pažičky natažené k hrdinovi
    ctx.strokeStyle = e.flash > 0 ? "#fff" : hsla(e.hue, 75, 62, 0.55);
    ctx.lineWidth = e.r * 0.24;
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(ea) * e.r * 0.2 - Math.sin(ea) * side * e.r * 0.55, e.y + Math.sin(ea) * e.r * 0.2 + Math.cos(ea) * side * e.r * 0.55);
      ctx.lineTo(e.x + Math.cos(ea) * (e.r * 0.95) - Math.sin(ea) * side * e.r * 0.5, e.y + Math.sin(ea) * (e.r * 0.95) + Math.cos(ea) * side * e.r * 0.5);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    // svítící jádro
    ctx.fillStyle = `rgba(190,255,240,${0.35 + 0.25 * Math.sin(t * 4 + e.id)})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 7) {
    // obr - kamenné praskliny (platí i pro bosse)
    ctx.strokeStyle = hsla(e.hue, 40, 20, 1);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.55, e.y - e.r * 0.3);
    ctx.lineTo(e.x - e.r * 0.2, e.y - e.r * 0.05);
    ctx.lineTo(e.x - e.r * 0.4, e.y + e.r * 0.32);
    ctx.moveTo(e.x + e.r * 0.3, e.y - e.r * 0.45);
    ctx.lineTo(e.x + e.r * 0.45, e.y + e.r * 0.1);
    ctx.lineTo(e.x + e.r * 0.65, e.y + e.r * 0.05);
    ctx.stroke();
    // mech a lišejník na kameni
    ctx.fillStyle = "rgba(74,124,54,0.55)";
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.4, e.y - e.r * 0.5, e.r * 0.2, 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.45, e.y - e.r * 0.35, e.r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(163,163,120,0.5)";
    ctx.beginPath();
    ctx.arc(e.x + e.r * 0.2, e.y - e.r * 0.62, e.r * 0.11, 0, Math.PI * 2);
    ctx.fill();
    // zářící krystalové jádro v hrudi
    ctx.fillStyle = `rgba(253,224,71,${0.55 + 0.3 * Math.sin(t * 3 + e.id)})`;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y - e.r * 0.24);
    ctx.lineTo(e.x + e.r * 0.17, e.y);
    ctx.lineTo(e.x, e.y + e.r * 0.24);
    ctx.lineTo(e.x - e.r * 0.17, e.y);
    ctx.closePath();
    ctx.fill();
    // kamínky u paty
    ctx.fillStyle = "rgba(120,113,108,0.9)";
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.55, e.y + e.r * 0.75, e.r * 0.12, 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.6, e.y + e.r * 0.7, e.r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 8) {
    // rozpulc - pulzující bubliny, růžky a čertovský ocásek
    const bp = 0.55 + 0.45 * Math.sin(t * 6 + e.id);
    ctx.fillStyle = hsla(300, 80, 74, 0.45 + bp * 0.25);
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.28, e.y - e.r * 0.15, e.r * 0.26 * (0.8 + bp * 0.3), 0, Math.PI * 2);
    ctx.arc(e.x + e.r * 0.3, e.y + e.r * 0.2, e.r * 0.2 * (0.9 + bp * 0.25), 0, Math.PI * 2);
    ctx.fill();
    // dva spirálovité růžky
    ctx.fillStyle = "#7f1d1d";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.x + side * e.r * 0.4, e.y - e.r * 0.75);
      ctx.quadraticCurveTo(e.x + side * e.r * 0.62, e.y - e.r * 1.35, e.x + side * e.r * 0.3, e.y - e.r * 1.3);
      ctx.quadraticCurveTo(e.x + side * e.r * 0.45, e.y - e.r * 1.0, e.x + side * e.r * 0.2, e.y - e.r * 0.8);
      ctx.closePath();
      ctx.fill();
    }
    // čertovský ocásek s špičkou
    ctx.strokeStyle = "#991b1b";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(e.x + e.r * 0.6, e.y + e.r * 0.4);
    const tl = Math.sin(t * 8 + e.id) * 4;
    ctx.quadraticCurveTo(e.x + e.r * 1.5, e.y + e.r * 0.9 + tl, e.x + e.r * 1.7, e.y + e.r * 0.3 + tl * 1.5);
    ctx.stroke();
    ctx.fillStyle = "#a855f7";
    ctx.beginPath();
    ctx.arc(e.x + e.r * 1.7, e.y + e.r * 0.3 + tl * 1.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    // mlsný škleb
    ctx.strokeStyle = "#450a0a";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(e.x, e.y + e.r * 0.18, e.r * 0.3, 0.3, Math.PI - 0.3);
    ctx.stroke();
    // miniaturní třepetající křidélka
    const flap2 = Math.sin(t * 18 + e.id);
    ctx.fillStyle = "#5b1616";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(e.x + side * e.r * 0.5, e.y - e.r * 0.2);
      ctx.quadraticCurveTo(e.x + side * e.r * 1.1, e.y - e.r * 0.55 + flap2 * 4, e.x + side * e.r * 1.25, e.y - e.r * 0.05 + flap2 * 6);
      ctx.quadraticCurveTo(e.x + side * e.r * 0.9, e.y + e.r * 0.15, e.x + side * e.r * 0.55, e.y + e.r * 0.15);
      ctx.closePath();
      ctx.fill();
    }
  } else if (e.kind === 17) {
    // květomil - zlatý střed květu s tyčinkami a vlídným úsměvem
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let an = 0; an < 4; an++) {
      const aa = an * (Math.PI / 2) + 0.4;
      ctx.moveTo(e.x + Math.cos(aa) * e.r * 0.34, e.y + Math.sin(aa) * e.r * 0.34);
      ctx.lineTo(e.x + Math.cos(aa) * e.r * 0.52, e.y + Math.sin(aa) * e.r * 0.52);
    }
    ctx.stroke();
    //listy na lodyze
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.ellipse(e.x - e.r * 0.4, e.y + e.r * 0.8, e.r * 0.3, e.r * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 18) {
    // rozpuk - prasklina mezi laloky a přeskakující jiskra
    ctx.strokeStyle = "rgba(88,28,135,0.8)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(e.x + e.r * 0.1, e.y - e.r * 0.5);
    ctx.lineTo(e.x + e.r * 0.02, e.y - e.r * 0.1);
    ctx.lineTo(e.x + e.r * 0.14, e.y + e.r * 0.3);
    ctx.stroke();
    const sp2 = Math.sin(t * 9 + e.id);
    ctx.fillStyle = `rgba(251,191,36,${0.5 + sp2 * 0.3})`;
    ctx.beginPath();
    ctx.arc(e.x + e.r * 0.06, e.y - e.r * 0.08 + sp2 * 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // 🫧 pod 35 % HP se nafoukne a chvěje se - varování, že se za chvíli rozpadne
    if (!e.noSplit && e.hp < e.maxHp * 0.35) {
      const puf = e.r * (1 + 0.12 * Math.sin(t * 12 + e.id)) + 3;
      ctx.strokeStyle = `rgba(244,114,182,${0.5 + 0.3 * Math.sin(t * 12 + e.id)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, puf, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (e.kind === 19) {
    // dravec - trávové stély na hřbetu (kamufláž) a jelenčí čumáček
    ctx.strokeStyle = "rgba(63,98,18,0.9)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let bl = 0; bl < 4; bl++) {
      const bx = e.x - e.r * 0.6 + bl * e.r * 0.35;
      const sw2 = Math.sin(t * 4 + bl) * 2;
      ctx.moveTo(bx, e.y + e.r * 0.35);
      ctx.quadraticCurveTo(bx - 2 + sw2, e.y - e.r * 0.3, bx - 4 + sw2, e.y - e.r * 0.85);
    }
    ctx.stroke();
    ctx.fillStyle = "#4d7c0f";
    ctx.beginPath();
    ctx.ellipse(e.x + e.r * 0.8, e.y + e.r * 0.45, e.r * 0.2, e.r * 0.14, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // oči - bělma zůstávají vždy na stejném místě (na hlavě druhu), po hrdinovi se otáčejí jen zorničky
  const eyeW = e.kind === 1 ? "#dc2626" : e.kind === 6 ? "rgba(30,41,59,0.85)" : e.kind === 2 ? "#fcd34d" : e.kind === 14 ? "#1f2937" : e.kind === 15 ? "#fb923c" : e.kind === 16 ? "#bae6fd" : e.kind === 17 ? "#fff7ed" : e.kind === 19 ? "#facc15" : "#fff";
  const eyeP = e.kind === 1 ? "#450a0a" : e.kind === 6 ? "#0f172a" : e.kind === 14 ? "#f87171" : e.kind === 15 ? "#7c2d12" : e.kind === 16 ? "#0c4a6e" : e.kind === 17 ? "#166534" : e.kind === 19 ? "#422006" : "#111";
  // výška očí podle druhu - kde má který nepřítel hlavu
  const eyeY = e.kind === 12 ? -0.85 : e.kind === 13 ? -0.35 : e.kind === 14 ? -0.55 : (e.kind === 15 || e.kind === 16) ? -0.45 : e.kind === 18 ? -0.3 : e.kind === 19 ? 0.35 : -0.12;
  for (const side of [-1, 1]) {
    const cx = e.x + side * e.r * 0.4;
    const cy = e.y + eyeY * e.r;
    // 👁️ Vampire Survivors oko - tmavý obrys, bělíčko, zornička sledující hrdinu + jiskřička
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1, e.r * 0.055);
    ctx.fillStyle = eyeW;
    ctx.beginPath();
    ctx.arc(cx, cy, e.r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const px = cx + Math.cos(ea) * e.r * 0.08;
    const py = cy + Math.sin(ea) * e.r * 0.08;
    ctx.fillStyle = eyeP;
    ctx.beginPath();
    ctx.arc(px, py, e.r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(px + e.r * 0.035, py - e.r * 0.045, e.r * 0.035, 0, Math.PI * 2);
    ctx.fill();
    // 😠 zlobivé obočí šikmo ke středu - duch a netopýr ho nedostávají (jiná tvář)
    if (e.kind !== 6 && e.kind !== 1) {
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1.5, e.r * 0.095);
      ctx.beginPath();
      ctx.moveTo(cx - side * e.r * 0.17, cy - e.r * 0.32);
      ctx.lineTo(cx + side * e.r * 0.2, cy - e.r * 0.17);
      ctx.stroke();
      ctx.lineCap = "butt";
    }
  }
  // 🌟 elitní korunka - barva podle vlastnosti (⚡ rychlá / 💥 výbuch / 🩸 léčivá / 🛡️ štít)
  if (e.elite) {
    const ec = e.elite === "swift" ? "#fde047" : e.elite === "boom" ? "#f97316" : e.elite === "vamp" ? "#f43f5e" : "#38bdf8";
    if (e.elite === "shield" && (e.immT ?? 0) > 0) {
      // 🛡️ hexagonový štít kolem celého těla - vidět dřív, než rána odlete
      ctx.strokeStyle = `rgba(56,189,248,${0.5 + 0.3 * Math.sin(t * 12)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let hx = 0; hx < 6; hx++) {
        const ha = (hx / 6) * Math.PI * 2 + t * 1.5;
        const px = e.x + Math.cos(ha) * (e.r + 7);
        const py = e.y + Math.sin(ha) * (e.r + 7);
        if (hx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = `rgba(56,189,248,${0.12 + 0.08 * Math.sin(t * 12)})`;
      ctx.fill();
    }
    ctx.fillStyle = ec;
    ctx.beginPath();
    ctx.moveTo(e.x - 5, e.y - e.r - 3);
    ctx.lineTo(e.x - 5, e.y - e.r - 9);
    ctx.lineTo(e.x - 1.8, e.y - e.r - 5.5);
    ctx.lineTo(e.x, e.y - e.r - 10);
    ctx.lineTo(e.x + 1.8, e.y - e.r - 5.5);
    ctx.lineTo(e.x + 5, e.y - e.r - 9);
    ctx.lineTo(e.x + 5, e.y - e.r - 3);
    ctx.closePath();
    ctx.fill();
  }
  if (e.boss) {
    // boss - pulzující aura + rotující ostny (barva podle druhu)
    ctx.strokeStyle = hsla(e.hue, 90, 72, 0.35 + 0.25 * Math.sin(t * 5));
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hsla(e.hue, 95, 78, 1);
    for (let k = 0; k < 8; k++) {
      const ka = (k / 8) * Math.PI * 2 + t * 0.6;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(ka) * e.r, e.y + Math.sin(ka) * e.r);
      ctx.lineTo(e.x + Math.cos(ka + 0.16) * (e.r + 8), e.y + Math.sin(ka + 0.16) * (e.r + 8));
      ctx.lineTo(e.x + Math.cos(ka - 0.16) * (e.r + 8), e.y + Math.sin(ka - 0.16) * (e.r + 8));
      ctx.closePath();
      ctx.fill();
    }
    // korunka bosse
    ctx.fillStyle = "#fbbf24";
    const cyb = e.y - e.r - 6;
    ctx.beginPath();
    ctx.moveTo(e.x - 9, cyb);
    ctx.lineTo(e.x - 9, cyb - 8);
    ctx.lineTo(e.x - 4, cyb - 3);
    ctx.lineTo(e.x, cyb - 9);
    ctx.lineTo(e.x + 4, cyb - 3);
    ctx.lineTo(e.x + 9, cyb - 8);
    ctx.lineTo(e.x + 9, cyb);
    ctx.closePath();
    ctx.fill();
    // 🛡️ imunita mezi fázemi - pulzující štít + odpočet
    if (e.immT && e.immT > 0) {
      ctx.strokeStyle = `rgba(103,232,249,${0.55 + 0.35 * Math.sin(t * 10)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(103,232,249,${0.14 + 0.1 * Math.sin(t * 10)})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a5f3fc";
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`🛡️ ${Math.ceil(e.immT)}`, e.x, e.y - e.r - 20);
    }
    // fáze bosse - každá další fáze přidá zářivý prstenec
    for (let p = 2; p <= e.phase; p++) {
      ctx.strokeStyle = `rgba(248,113,113,${0.35 + 0.2 * Math.sin(t * 8 + p)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 8 + (p - 1) * 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    // finální boss - dvojitá vzplanulá aura
    if (e.final) {
      ctx.strokeStyle = `rgba(127,29,29,${0.5 + 0.3 * Math.sin(t * 7)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(248,113,113,${0.25 + 0.15 * Math.sin(t * 9)})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (e.minib) {
    // mini-boss - jiskřivá jantarová aura + malá korunka
    ctx.strokeStyle = `rgba(251,191,36,${0.4 + 0.25 * Math.sin(t * 6)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    const cym = e.y - e.r - 5;
    ctx.beginPath();
    ctx.moveTo(e.x - 6, cym);
    ctx.lineTo(e.x - 6, cym - 5);
    ctx.lineTo(e.x - 2.5, cym - 2);
    ctx.lineTo(e.x, cym - 6);
    ctx.lineTo(e.x + 2.5, cym - 2);
    ctx.lineTo(e.x + 6, cym - 5);
    ctx.lineTo(e.x + 6, cym);
    ctx.closePath();
    ctx.fill();
    // dasher - krátké záblesky při výpadu
    if (e.lungeT > 0) {
      ctx.strokeStyle = "rgba(253,224,71,0.8)";
      ctx.lineWidth = 3;
      const la = Math.atan2(hy - e.y, hx - e.x) + Math.PI;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(la) * e.r, e.y + Math.sin(la) * e.r);
      ctx.lineTo(e.x + Math.cos(la) * (e.r + 14), e.y + Math.sin(la) * (e.r + 14));
      ctx.stroke();
    }
  } else if (e.kind === 5) {
    // šaman - přerušovaná magická aura + zářící koule v ruce
    ctx.strokeStyle = "rgba(103,232,249,0.5)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const ox = e.x + Math.cos(ea) * (e.r + 7);
    const oy = e.y + Math.sin(ea) * (e.r + 7) + Math.sin(t * 5 + e.id) * 2;
    // hůl od ramene ke kouli
    ctx.strokeStyle = "#7c4a1e";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(e.x + Math.cos(ea) * e.r * 0.15 - Math.sin(ea) * e.r * 0.55, e.y + Math.sin(ea) * e.r * 0.15 + Math.cos(ea) * e.r * 0.55);
    ctx.lineTo(ox, oy);
    ctx.stroke();
    ctx.fillStyle = "rgba(103,232,249,0.35)";
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a5f3fc";
    ctx.beginPath();
    ctx.arc(ox, oy, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // náhrdelník z lebek
    ctx.fillStyle = "#e7e5e4";
    for (let ni = -1; ni <= 1; ni++) {
      ctx.beginPath();
      ctx.arc(e.x + ni * e.r * 0.3, e.y + e.r * 0.12, e.r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#111";
    for (let ni = -1; ni <= 1; ni++) {
      ctx.beginPath();
      ctx.arc(e.x + ni * e.r * 0.3 - e.r * 0.03, e.y + e.r * 0.11, e.r * 0.02, 0, Math.PI * 2);
      ctx.arc(e.x + ni * e.r * 0.3 + e.r * 0.03, e.y + e.r * 0.11, e.r * 0.02, 0, Math.PI * 2);
      ctx.fill();
    }
    // runa na róbě
    ctx.strokeStyle = `rgba(103,232,249,${0.55 + 0.3 * Math.sin(t * 3 + e.id)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.16, e.y + e.r * 0.85);
    ctx.lineTo(e.x + e.r * 0.16, e.y + e.r * 0.85);
    ctx.moveTo(e.x, e.y + e.r * 0.55);
    ctx.lineTo(e.x, e.y + e.r * 0.9);
    ctx.moveTo(e.x - e.r * 0.12, e.y + e.r * 1.0);
    ctx.lineTo(e.x, e.y + e.r * 0.85);
    ctx.lineTo(e.x + e.r * 0.12, e.y + e.r * 1.0);
    ctx.stroke();
  } else if (e.kind === 3) {
    // štvanec - rohy + zavrčený rypák
    ctx.fillStyle = "#7c2d12";
    for (const side of [-1, 1]) {
      const ka = ea + side * 0.5;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(ka) * e.r, e.y + Math.sin(ka) * e.r);
      ctx.lineTo(e.x + Math.cos(ka) * (e.r + 6), e.y + Math.sin(ka) * (e.r + 6));
      ctx.lineTo(e.x + Math.cos(ka + side * 0.45) * e.r, e.y + Math.sin(ka + side * 0.45) * e.r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#450a0a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(e.x + Math.cos(ea) * e.r * 0.45, e.y + Math.sin(ea) * e.r * 0.45);
    ctx.lineTo(e.x + Math.cos(ea) * e.r * 1.05, e.y + Math.sin(ea) * e.r * 1.05);
    ctx.stroke();
    // zběsilé zoubky v tlamce (rotované s tělem)
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(ea);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(e.r * 0.5, e.r * 0.12);
    ctx.lineTo(e.r * 0.62, e.r * 0.26);
    ctx.lineTo(e.r * 0.74, e.r * 0.12);
    ctx.lineTo(e.r * 0.86, e.r * 0.26);
    ctx.lineTo(e.r * 0.98, e.r * 0.12);
    ctx.stroke();
    // hřbetní srst
    ctx.strokeStyle = "rgba(60,30,10,0.6)";
    ctx.lineWidth = 1.2;
    for (let fi = 0; fi < 5; fi++) {
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.85 + fi * e.r * 0.24, -e.r * 0.38);
      ctx.lineTo(-e.r * 0.78 + fi * e.r * 0.24, -e.r * 0.56);
      ctx.stroke();
    }
    // drápky na všech čtyřech
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.3;
    for (let lg = 0; lg < 4; lg++) {
      const lx = -e.r * 0.85 + lg * e.r * 0.42 + e.r * 0.075;
      for (const cside of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(lx, e.r * 0.85);
        ctx.lineTo(lx + cside * e.r * 0.09, e.r * 0.98);
        ctx.stroke();
      }
    }
    // vyplazený jazýček
    ctx.fillStyle = "#f87171";
    ctx.beginPath();
    ctx.ellipse(e.r * 0.72, e.r * 0.16, e.r * 0.15, e.r * 0.07, 0.3, 0, Math.PI * 2);
    ctx.fill();
    // tmavší hřbet (dvojtónová srst)
    ctx.fillStyle = "rgba(45,28,12,0.6)";
    ctx.beginPath();
    ctx.ellipse(-e.r * 0.5, -e.r * 0.05, e.r * 0.5, e.r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    // černý nos na rypáku
    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    ctx.arc(e.r * 1.05, -e.r * 0.04, e.r * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (e.kind === 9) {
    // 🌟 elitní příšera - zářící fialová aura + rotační hroty
    ctx.strokeStyle = `rgba(192,38,211,${0.45 + 0.3 * Math.sin(t * 6 + e.id)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 5, 0, Math.PI * 2);
    ctx.stroke();
    for (let hi = 0; hi < 5; hi++) {
      const ha = (hi / 5) * Math.PI * 2 + t * 1.2;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(ha) * e.r, e.y + Math.sin(ha) * e.r);
      ctx.lineTo(e.x + Math.cos(ha) * (e.r + 9), e.y + Math.sin(ha) * (e.r + 9));
      ctx.stroke();
    }
    // pulzující drahokamové jádro
    ctx.fillStyle = `rgba(244,114,182,${0.6 + 0.3 * Math.sin(t * 5 + e.id)})`;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y - e.r * 0.3);
    ctx.lineTo(e.x + e.r * 0.3, e.y);
    ctx.lineTo(e.x, e.y + e.r * 0.3);
    ctx.lineTo(e.x - e.r * 0.3, e.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.08, e.y - e.r * 0.1, e.r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 10) {
    // 💣 dynamiter - horník: svítící lampa na přilbě, knír, kombinéza a svazek dynamitu mířící na hrdinu
    // svítící lampa na přilbě
    const lampA = 0.6 + 0.3 * Math.sin(t * 8 + e.id);
    ctx.fillStyle = `rgba(253,224,71,${lampA})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.r * 0.66, e.r * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(253,224,71,${lampA * 0.3})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.r * 0.66, e.r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    // knír
    ctx.strokeStyle = "#57534e";
    ctx.lineWidth = Math.max(1.6, e.r * 0.11);
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.18, e.y + e.r * 0.1);
    ctx.lineTo(e.x, e.y + e.r * 0.05);
    ctx.lineTo(e.x + e.r * 0.18, e.y + e.r * 0.1);
    ctx.stroke();
    // kšandy kombinézy
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(1.4, e.r * 0.09);
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.22, e.y + e.r * 0.32);
    ctx.lineTo(e.x - e.r * 0.13, e.y + e.r * 0.9);
    ctx.moveTo(e.x + e.r * 0.22, e.y + e.r * 0.32);
    ctx.lineTo(e.x + e.r * 0.13, e.y + e.r * 0.9);
    ctx.stroke();
    // svazek dynamitu natažený k hrdinovi
    const bx = e.x + Math.cos(ea) * (e.r + 9);
    const by = e.y + Math.sin(ea) * (e.r + 9);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ea + Math.PI / 2);
    ctx.fillStyle = "#dc2626";
    for (let di = -1; di <= 1; di++) {
      ctx.fillRect(di * e.r * 0.16 - e.r * 0.07, -e.r * 0.28, e.r * 0.14, e.r * 0.56);
    }
    ctx.restore();
    // doutnající knot na svazku
    const spark = 0.5 + 0.5 * Math.sin(t * 13 + e.id);
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by - e.r * 0.28);
    ctx.quadraticCurveTo(bx + e.r * 0.3, by - e.r * 0.5, bx + e.r * 0.18, by - e.r * 0.8);
    ctx.stroke();
    ctx.fillStyle = `rgba(251,191,36,${0.5 + spark * 0.5})`;
    ctx.beginPath();
    ctx.arc(bx + e.r * 0.18, by - e.r * 0.85, 2 + spark * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(249,115,22,${spark * 0.4})`;
    ctx.beginPath();
    ctx.arc(bx + e.r * 0.18, by - e.r * 0.85, 4 + spark * 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 11) {
    // ⛏️ miner - lampa na přilbě, plnovous, kšandy a krumpáč u boku (mizí při hodu)
    const lampB = 0.55 + 0.35 * Math.sin(t * 7 + e.id);
    ctx.fillStyle = `rgba(253,224,71,${lampB})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.r * 0.74, e.r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(253,224,71,${lampB * 0.3})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.r * 0.74, e.r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    // plnovous
    ctx.fillStyle = "#9a3412";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.16, e.r * 0.26, e.r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // kšandy kombinézy
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(1.4, e.r * 0.09);
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.28, e.y + e.r * 0.3);
    ctx.lineTo(e.x - e.r * 0.15, e.y + e.r * 0.88);
    ctx.moveTo(e.x + e.r * 0.28, e.y + e.r * 0.3);
    ctx.lineTo(e.x + e.r * 0.15, e.y + e.r * 0.88);
    ctx.stroke();
    // krumpáč u boku mířící na hrdinu - drží ho jen mezi hody
    if (e.shootCd > 1) {
      ctx.save();
      ctx.translate(e.x + Math.cos(ea) * e.r * 0.72, e.y + Math.sin(ea) * e.r * 0.72);
      ctx.rotate(ea + 0.7);
      ctx.strokeStyle = "#8b5a2b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-7, 6);
      ctx.lineTo(8, -5);
      ctx.stroke();
      ctx.strokeStyle = "#d4d4d8";
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(1, -3, 10, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();
      ctx.restore();
    }
  } else if (e.kind === 12) {
    // 🐝 vosa - třepetající křidélka a černé pruhy na těle
    const fl = 0.35 + 0.3 * Math.sin(t * 26 + e.id);
    ctx.fillStyle = `rgba(226,232,240,${fl})`;
    ctx.beginPath();
    ctx.ellipse(e.x - e.r * 0.85, e.y - e.r * 0.15, e.r * 0.5, e.r * 0.22, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(e.x + e.r * 0.85, e.y - e.r * 0.15, e.r * 0.5, e.r * 0.22, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#18181b";
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + e.r * (0.3 + s * 0.36), e.r * (0.82 - s * 0.06), e.r * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (e.kind === 13) {
    // 🦡 jezevec - černé pruhy přes tvář a rypák
    ctx.fillStyle = "#18181b";
    ctx.beginPath();
    ctx.ellipse(e.x - e.r * 0.32, e.y - e.r * 0.35, e.r * 0.13, e.r * 0.42, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(e.x + e.r * 0.32, e.y - e.r * 0.35, e.r * 0.13, e.r * 0.42, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#57534e";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y - e.r * 0.2, e.r * 0.14, e.r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 14) {
    // ☠️ kostlivec - prasklá lebka; po povstání z kostí září zelenou
    if (e.revived) {
      ctx.strokeStyle = `rgba(74,222,128,${0.45 + 0.3 * Math.sin(t * 6 + e.id)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.2, e.y - e.r * 0.78);
    ctx.lineTo(e.x + e.r * 0.12, e.y - e.r * 0.68);
    ctx.stroke();
  } else if (e.kind === 15) {
    // 🔥 sopkaš - plamenová hříva a jiskřičky
    ctx.fillStyle = "rgba(251,146,60,0.9)";
    ctx.beginPath();
    ctx.moveTo(e.x - e.r * 0.5, e.y - e.r * 0.78);
    ctx.lineTo(e.x - e.r * 0.2, e.y - e.r * (1.25 + 0.15 * Math.sin(t * 9 + e.id)));
    ctx.lineTo(e.x, e.y - e.r * 0.85);
    ctx.lineTo(e.x + e.r * 0.2, e.y - e.r * (1.3 + 0.1 * Math.cos(t * 8 + e.id)));
    ctx.lineTo(e.x + e.r * 0.5, e.y - e.r * 0.78);
    ctx.closePath();
    ctx.fill();
    const fk = 0.6 + 0.4 * Math.sin(t * 11 + e.id * 2);
    ctx.fillStyle = `rgba(254,240,138,${fk})`;
    ctx.beginPath();
    ctx.arc(e.x - e.r * 0.16, e.y - e.r * 0.95, e.r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 16) {
    // ❄️ ledovec - rampouchy na hlavě a ledový opar
    ctx.fillStyle = "#e0f2fe";
    for (let ic = -1; ic <= 1; ic++) {
      ctx.beginPath();
      ctx.moveTo(e.x + ic * e.r * 0.28 - e.r * 0.08, e.y - e.r * 0.82);
      ctx.lineTo(e.x + ic * e.r * 0.28, e.y - e.r * (1.3 - Math.abs(ic) * 0.12));
      ctx.lineTo(e.x + ic * e.r * 0.28 + e.r * 0.08, e.y - e.r * 0.82);
      ctx.closePath();
      ctx.fill();
    }
    const mist = 0.18 + 0.12 * Math.sin(t * 3 + e.id);
    ctx.fillStyle = `rgba(186,230,253,${mist})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y + e.r * 0.1, e.r * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
  // zpomalený mrazem - ledový kroužek
  if (e.slow > 0) {
    ctx.strokeStyle = "rgba(165,243,252,0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // hp bar, jen když je zraněný
  if (e.hp < e.maxHp) {
    const w = e.r * 2;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
    ctx.fillStyle = e.elite ? "#fde047" : "#f87171";
    ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * Math.max(0, e.hp / e.maxHp), 4);
  }
}

// 🏰 pozice lučištníka na hradbě - střílny se rozkládají kolem brány
function castleBowY(g: Game, b: number): number {
  return g.castle.y + (b - (g.castle.bows - 1) / 2) * 150;
}

// deterministický "náhodný" generátor - pozadí je vždy stejně uspořádané
const bgHash = (i: number) => (((i * 2654435761) % 997) + 997) % 997 / 997;

// 🛣️ stezka od západního lesa k bráně hradu - jemně kličkuje, aby byla živá
function paintTrail(c: CanvasRenderingContext2D): void {
  const y0 = ARENA_H / 2;
  const wob = (x: number) => Math.sin(x * 0.004) * 26;
  c.lineCap = "round";
  c.lineJoin = "round";
  // hlavní pás cesty (udusaná hlína)
  c.strokeStyle = "rgba(138,106,69,0.85)";
  c.lineWidth = 84;
  c.beginPath();
  c.moveTo(-30, y0);
  for (let x = 0; x <= CASTLE_FRONT; x += 90) c.lineTo(x, y0 + wob(x));
  c.lineTo(CASTLE_FRONT + 10, y0);
  c.stroke();
  // rozježděné koleje
  c.strokeStyle = "rgba(94,70,45,0.6)";
  c.lineWidth = 7;
  for (const off of [-17, 17]) {
    c.beginPath();
    c.moveTo(-30, y0 + off);
    for (let x = 0; x <= CASTLE_FRONT; x += 90) c.lineTo(x, y0 + off + wob(x));
    c.stroke();
  }
  // rozsypané kamínky a trs trávy po krajích stezky
  let i = 0;
  for (let x = 40; x < CASTLE_FRONT - 40; x += 54) {
    const side = bgHash(i * 3 + 1) > 0.5 ? 1 : -1;
    const px2 = x + (bgHash(i * 5 + 2) - 0.5) * 30;
    const py2 = y0 + side * (46 + bgHash(i * 7 + 3) * 22) + wob(x) * side * 0.4;
    if (bgHash(i * 11 + 4) > 0.45) {
      c.fillStyle = "rgba(120,110,95,0.5)";
      c.beginPath();
      c.ellipse(px2, py2, 3 + bgHash(i * 13 + 5) * 4, 2 + bgHash(i * 17 + 6) * 2, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = "rgba(60,120,55,0.6)";
      c.fillRect(px2, py2, 2, 4 + bgHash(i * 19 + 7) * 4);
      c.fillRect(px2 + 4, py2 + 2, 2, 3 + bgHash(i * 23 + 8) * 3);
    }
    i++;
  }
}

// 🌲 hučatý jehličnatý les místo plotu - zeď smrků podél celého okraje stezky
function paintForestWalls(c: CanvasRenderingContext2D): void {
  // 🌳 v1.20: hustý les VŠUDE mimo louku - od horního i dolního okraje až k louce
  // tmavý podrost přes celou horní půlku (nejtmavší u kraje, u louky řídnou)
  let gr = c.createLinearGradient(0, 0, 0, MEADOW_TOP + 16);
  gr.addColorStop(0, "rgba(10,32,16,0.95)");
  gr.addColorStop(0.72, "rgba(10,32,16,0.5)");
  gr.addColorStop(1, "rgba(10,32,16,0)");
  c.fillStyle = gr;
  c.fillRect(0, 0, CASTLE_FRONT, MEADOW_TOP + 16);
  // dolní půlka zrcadlově
  gr = c.createLinearGradient(0, ARENA_H, 0, MEADOW_BOT - 16);
  gr.addColorStop(0, "rgba(10,32,16,0.95)");
  gr.addColorStop(0.72, "rgba(10,32,16,0.5)");
  gr.addColorStop(1, "rgba(10,32,16,0)");
  c.fillStyle = gr;
  c.fillRect(0, MEADOW_BOT - 16, CASTLE_FRONT, ARENA_H - MEADOW_BOT + 16);
  // západní hlubina lesa - odtud vyrážejí netvoři (nad loukou i pod ní)
  gr = c.createLinearGradient(0, 0, 216, 0);
  gr.addColorStop(0, "rgba(8,26,14,0.95)");
  gr.addColorStop(1, "rgba(8,26,14,0)");
  c.fillStyle = gr;
  c.fillRect(0, 0, 216, ARENA_H);
  // prosázené řady smrků od okraje mapy až k okraji louky (u louky menší)
  const fill = (yFrom: number, yTo: number, dir: number, seed: number) => {
    let i = 0;
    const span = Math.max(1, Math.abs(yTo - yFrom));
    for (let y = yFrom; dir > 0 ? y < yTo : y > yTo; y += dir * 50) {
      const depth = Math.abs(y - yFrom) / span; // 0 = u kraje, 1 = u louky
      for (let x = -40; x < CASTLE_FRONT + 40; x += 56) {
        const jx = (bgHash(seed * 31 + i * 3) - 0.5) * 30;
        const jy = (bgHash(seed * 37 + i * 7 + 1) - 0.5) * 22;
        const r = 46 - depth * 16 + bgHash(seed * 41 + i * 11 + 2) * (22 - depth * 8);
        paintTree(c, { x: x + jx, y: y + jy, r, k: 0, rn: bgHash(seed * 43 + i * 13 + 3) });
        i++;
      }
    }
  };
  fill(10, MEADOW_TOP + 6, 1, 11); // horní půlka
  fill(ARENA_H - 10, MEADOW_BOT - 6, -1, 37); // dolní půlka
  // hustý háj na západním okraji mapy - louka ale zůstává průchodná
  let i2 = 0;
  for (let y = -30; y < ARENA_H + 30; y += 50) {
    if (y > MEADOW_TOP - 26 && y < MEADOW_BOT + 26) continue; // 🛣️ louka volná
    for (let d = 0; d < 3; d++) {
      const jy = (bgHash(701 + i2 * 5) - 0.5) * 28;
      const r = 30 + bgHash(703 + i2 * 9 + d) * 20;
      paintTree(c, { x: 8 + d * 36 + (bgHash(709 + i2 * 3 + d) - 0.5) * 14, y: y + jy, r, k: 0, rn: bgHash(713 + i2 * 7 + d) });
      i2++;
    }
  }
}

// 🔥 spáleniště - celý západní konec stezky vyhořel, zbylo doutnající popel
function paintBurn(c: CanvasRenderingContext2D): void {
  const x0 = BURN_X + 700; // plynulý přechod k louce
  // čím blíž k západnímu okraji, tím černější popel (průhledný nátěr pohltil i okrajové stromy)
  const gr = c.createLinearGradient(x0, 0, 0, 0);
  gr.addColorStop(0, "rgba(26,22,12,0)");
  gr.addColorStop(0.35, "rgba(24,20,12,0.5)");
  gr.addColorStop(1, "rgba(22,17,10,0.9)");
  c.fillStyle = gr;
  c.fillRect(0, 0, x0, ARENA_H);
  // vypálené placky a plochy popela
  for (let i = 0; i < 130; i++) {
    const bx = Math.max(0, BURN_X + 400 - bgHash(i * 3 + 301) * (BURN_X + 300));
    const by = bgHash(i * 5 + 307) * ARENA_H;
    const br = 30 + bgHash(i * 7 + 313) * 90;
    c.fillStyle = i % 3 === 0 ? "rgba(16,12,8,0.5)" : "rgba(52,44,36,0.4)";
    c.beginPath();
    c.ellipse(bx, by, br, br * (0.3 + bgHash(i * 11 + 317) * 0.4), bgHash(i * 13 + 319) * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
  // spálené kmeny - některé stojí jako obelisky, jiné popadaly
  for (let i = 0; i < 46; i++) {
    const bx = Math.max(20, BURN_X + 250 - bgHash(i * 3 + 331) * (BURN_X + 150));
    const by = 60 + bgHash(i * 5 + 337) * (ARENA_H - 120);
    const hgt = 26 + bgHash(i * 7 + 341) * 46;
    const fallen = bgHash(i * 11 + 347) > 0.72;
    c.save();
    c.translate(bx, by);
    c.rotate(fallen ? bgHash(i * 13 + 349) * Math.PI * 2 : (bgHash(i * 13 + 349) - 0.5) * 0.3);
    const grT = c.createLinearGradient(0, -3, 0, 3);
    grT.addColorStop(0, "#2c241c");
    grT.addColorStop(0.5, "#191310");
    grT.addColorStop(1, "#0d0a07");
    c.fillStyle = grT;
    c.beginPath();
    c.moveTo(0, -3.2);
    c.lineTo(hgt, -2.2);
    c.lineTo(hgt, 2.2);
    c.lineTo(0, 3.2);
    c.closePath();
    c.fill();
    if (!fallen) {
      // zlomené větévky u stojícího kmene
      c.strokeStyle = "#0f0c09";
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(hgt * 0.62, -2);
      c.lineTo(hgt * 0.62 - 8, -9);
      c.moveTo(hgt * 0.8, -1);
      c.lineTo(hgt * 0.8 - 7, 8);
      c.stroke();
    }
    c.restore();
  }
  // pařezy po vypálených stromech - některá jádra ještě žhnou
  for (let i = 0; i < 40; i++) {
    const bx = Math.max(20, BURN_X + 200 - bgHash(i * 3 + 353) * (BURN_X + 100));
    const by = 40 + bgHash(i * 5 + 359) * (ARENA_H - 80);
    const sr = 5 + bgHash(i * 7 + 367) * 7;
    c.fillStyle = "#191310";
    c.beginPath();
    c.ellipse(bx, by, sr, sr * 0.55, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#332a20";
    c.beginPath();
    c.ellipse(bx, by, sr * 0.62, sr * 0.34, 0, 0, Math.PI * 2);
    c.fill();
    if (bgHash(i * 11 + 373) > 0.55) {
      const em = c.createRadialGradient(bx, by, 0, bx, by, sr * 0.5);
      em.addColorStop(0, "rgba(251,120,40,0.7)");
      em.addColorStop(1, "rgba(251,120,40,0)");
      c.fillStyle = em;
      c.beginPath();
      c.ellipse(bx, by, sr * 0.5, sr * 0.3, 0, 0, Math.PI * 2);
      c.fill();
    }
  }
  // uhlíky a žhavé iskry po celém popelu
  for (let i = 0; i < 220; i++) {
    const bx = Math.max(0, BURN_X + 350 - bgHash(i * 3 + 383) * (BURN_X + 250));
    const by = bgHash(i * 5 + 389) * ARENA_H;
    if (bgHash(i * 7 + 397) > 0.4) {
      c.fillStyle = "rgba(20,16,12,0.8)";
      c.fillRect(bx, by, 2.2, 1.6);
    } else {
      c.fillStyle = "rgba(251,130,50,0.55)";
      c.fillRect(bx, by, 1.8, 1.8);
    }
  }
  // jemné šmouhy dýmu nad spáleništěm
  for (let i = 0; i < 22; i++) {
    const bx = Math.max(0, BURN_X + 200 - bgHash(i * 3 + 401) * (BURN_X + 150));
    const by = 50 + bgHash(i * 5 + 409) * (ARENA_H - 100);
    c.fillStyle = "rgba(90,86,80,0.07)";
    c.beginPath();
    c.ellipse(bx, by, 60 + bgHash(i * 7 + 419) * 50, 16 + bgHash(i * 11 + 421) * 10, 0, 0, Math.PI * 2);
    c.fill();
  }
}

// 🚀 optimalizace: statické pozadí louky (tráva, kytičky, pruhy, mřížka) se přerenderuje
// jen jednou za run do offscreen canvasu - při hře se jen jednou blitne, místo stovek kreseb za frame
let worldBg: { cv: HTMLCanvasElement | null; stars: Star[] | null } = { cv: null, stars: null };
function getWorldBg(g: Game): HTMLCanvasElement | null {
  if (worldBg.cv && worldBg.stars === g.stars) return worldBg.cv;
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  // 🚀 poloviční rozlišení + škálování při kreslení - 6000×6000 px by žralo ~144 MB RAM,
  // v polovině žere čtvrtinu a tráva je stejně jen měkká textura
  const BG_SCALE = 0.5;
  cv.width = ARENA_W * BG_SCALE;
  cv.height = ARENA_H * BG_SCALE;
  const c = cv.getContext("2d");
  if (!c) return null;
  c.scale(BG_SCALE, BG_SCALE);
  // posekané pruhy trávníku
  const sgs = 160;
  c.fillStyle = "rgba(190,255,170,0.06)";
  for (let x = 0; x < ARENA_W; x += sgs) c.fillRect(x, 0, sgs / 2, ARENA_H);
  // mřížka
  c.strokeStyle = "rgba(10,40,10,0.22)";
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 0; x <= ARENA_W; x += 80) {
    c.moveTo(x, 0);
    c.lineTo(x, ARENA_H);
  }
  for (let y = 0; y <= ARENA_H; y += 80) {
    c.moveTo(0, y);
    c.lineTo(ARENA_W, y);
  }
  c.stroke();
  // trsy trávy a kytičky - stejné rozložení jako dřív, ale nakreslené jen jednou
  let si = 0;
  for (const s of g.stars) {
    si++;
    if (si % 11 === 0) {
      const fc = si % 33 === 0 ? "#fde68a" : si % 22 === 0 ? "#f9a8d4" : "#fca5a5";
      c.fillStyle = fc;
      for (let pet = 0; pet < 4; pet++) {
        const pa = (pet / 4) * Math.PI * 2 + s.r;
        c.beginPath();
        c.arc(s.x + Math.cos(pa) * 1.6, s.y + Math.sin(pa) * 1.6, 1.5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = "#facc15";
      c.beginPath();
      c.arc(s.x, s.y, 0.9, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = si % 2 === 0 ? "rgba(120,200,110,0.55)" : "rgba(40,100,45,0.8)";
      c.fillRect(s.x, s.y, 2, 3 + s.r * 3);
    }
  }
  // 🛣️ stezka k hradu, 🌲 zdi lesa místo plotu a 🔥 spáleniště - vše předrenderované jednou
  // 🌾 v klasice je louka čistá: bez stezky, lesů-zdí i spáleniště
  if (!g.classic) {
    paintTrail(c);
    paintForestWalls(c);
    paintBurn(c);
  }
  worldBg = { cv, stars: g.stars };
  return cv;
}

// 🚀 cache fontů letících textů - žádné skládání řetězců každý snímek
const FT_FONTS: Record<number, string> = {};

// 🎨 kreslí jeden dekorativní strom/keř do libovolného kontextu (jednou, při tvorbě sprite)
function paintTree(c: CanvasRenderingContext2D, tr: TreeDeco): void {
  const rn = tr.rn;
  const sway = 0;
  // stín
  c.fillStyle = "rgba(0,0,0,0.25)";
  c.beginPath();
  c.ellipse(tr.x + 5, tr.y + 6, tr.r * 1.05, tr.r * 0.42, 0, 0, Math.PI * 2);
  c.fill();
  if (tr.k === 0) {
    // --- 🌲 jehličnatý smrk: kmen s kořeny, přesazená patra chvojky, jehličí ---
    const cx = tr.x + sway * 0.3;
    const cy = tr.y;
    const R = tr.r;
    // stín na zemi
    c.fillStyle = "rgba(0,0,0,0.28)";
    c.beginPath();
    c.ellipse(cx + 5, cy + 4, R * 0.95, R * 0.3, 0, 0, Math.PI * 2);
    c.fill();
    // kmen s kořenovými náběhy
    const tgd = c.createLinearGradient(cx - 5, 0, cx + 5, 0);
    tgd.addColorStop(0, "#8a5a34");
    tgd.addColorStop(0.55, "#5d3a1f");
    tgd.addColorStop(1, "#3a2212");
    c.fillStyle = tgd;
    c.beginPath();
    c.moveTo(cx - 4, cy - R * 0.85);
    c.lineTo(cx + 4, cy - R * 0.85);
    c.lineTo(cx + 2.5, cy + R * 0.35);
    c.lineTo(cx - 2.5, cy + R * 0.35);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(cx - 11, cy + R * 0.35);
    c.lineTo(cx - 2.5, cy - R * 0.05);
    c.lineTo(cx - 0.5, cy + R * 0.35);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(cx + 11, cy + R * 0.35);
    c.lineTo(cx + 2.5, cy - R * 0.05);
    c.lineTo(cx + 0.5, cy + R * 0.35);
    c.closePath();
    c.fill();
    // celková silueta smrku - tmavý podklad
    c.fillStyle = "#0d2a15";
    c.beginPath();
    c.moveTo(cx, cy - R * 1.5);
    c.lineTo(cx + R * 0.92, cy + R * 0.32);
    c.lineTo(cx - R * 0.92, cy + R * 0.32);
    c.closePath();
    c.fill();
    // čtyři přesazená patra chvojky - od nejspodnějšího k špičce
    const tiers = 4;
    for (let i2 = 0; i2 < tiers; i2++) {
      const f = i2 / (tiers - 1);
      const yBase = cy + R * 0.34 - f * (R * 1.28); // báze patra
      const halfW = R * (0.95 - f * 0.62); // šířka patra
      const tip = R * 0.52; // výška hrotu patra
      const hue2 = Math.round(150 - f * 18); // vyšší patra světlejší
      c.fillStyle = `hsl(${hue2},42%,${21 + Math.round(f * 8)}%)`;
      c.beginPath();
      c.moveTo(cx - halfW, yBase);
      // zubatá spodní hrana patra - jehličí visí dolů
      const teeth = 4;
      for (let t2 = 0; t2 <= teeth; t2++) {
        const ax2 = -halfW + (halfW * 2 * t2) / teeth;
        const dip = t2 % 2 === 1 ? R * 0.12 : 0;
        c.lineTo(cx + ax2, yBase - dip);
      }
      c.lineTo(cx + halfW * 0.55, yBase - tip * 0.55);
      c.lineTo(cx, yBase - tip);
      c.lineTo(cx - halfW * 0.55, yBase - tip * 0.55);
      c.closePath();
      c.fill();
      // světlejší horní lem patra (světlo zleva shora)
      c.fillStyle = `hsla(${hue2 + 10},52%,${34 + Math.round(f * 7)}%,0.85)`;
      c.beginPath();
      c.moveTo(cx - halfW * 0.92, yBase - 2);
      c.lineTo(cx, yBase - tip);
      c.lineTo(cx - halfW * 0.5, yBase - tip * 0.5);
      c.closePath();
      c.fill();
      // tmavá spodní hrana - hluboký stín pod patrem
      c.fillStyle = "rgba(6,20,10,0.5)";
      c.fillRect(cx - halfW, yBase - 2.5, halfW * 2, 2.5);
    }
    // světelný odlesk po levé straně kmene koruny
    c.fillStyle = "rgba(190,245,175,0.22)";
    c.beginPath();
    c.moveTo(cx, cy - R * 1.45);
    c.lineTo(cx - R * 0.5, cy - R * 0.5);
    c.lineTo(cx - R * 0.16, cy - R * 0.45);
    c.closePath();
    c.fill();
    // šišky visící na spodním patru
    if (rn > 0.35) {
      for (let s2 = 0; s2 < 3; s2++) {
        const sx2 = cx + Math.cos(rn * 6.28 + s2 * 2.5) * R * 0.6;
        const sy2 = cy + R * 0.22 + Math.sin(rn * 5.1 + s2 * 1.9) * R * 0.15;
        c.fillStyle = "#5c3d1e";
        c.beginPath();
        c.ellipse(sx2, sy2, 2.1, 3.2, 0.3, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "rgba(0,0,0,0.35)";
        c.fillRect(sx2 - 0.8, sy2 - 2.2, 1.6, 1);
      }
    }
    // trs trávy u paty kmene
    c.fillStyle = "rgba(120,200,110,0.55)";
    c.fillRect(cx - 9, cy + R * 0.3, 2, 4);
    c.fillRect(cx + 7, cy + R * 0.28, 2, 4);
    c.fillStyle = "rgba(40,100,45,0.8)";
    c.fillRect(cx - 3, cy + R * 0.32, 2, 5);
  } else if (tr.k === 2) {
    // --- muchomůrka: červená kloboučka s bílými tečkami a noha ---
    const cx = tr.x + sway * 0.2;
    const capY = tr.y - tr.r * 0.55;
    // noha
    c.fillStyle = "#e7d8c3";
    c.beginPath();
    c.moveTo(cx - tr.r * 0.22, capY);
    c.lineTo(cx + tr.r * 0.22, capY);
    c.lineTo(cx + tr.r * 0.3, tr.y + tr.r * 0.6);
    c.lineTo(cx - tr.r * 0.3, tr.y + tr.r * 0.6);
    c.closePath();
    c.fill();
    // kloboučka
    c.fillStyle = "#dc2626";
    c.beginPath();
    c.ellipse(cx, capY, tr.r * 0.95, tr.r * 0.68, 0, Math.PI, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(120,10,10,0.4)";
    c.beginPath();
    c.ellipse(cx, capY, tr.r * 0.95, tr.r * 0.68, 0, Math.PI * 0.15, Math.PI * 0.85);
    c.fill();
    // bílé tečky
    c.fillStyle = "#fff";
    for (let d = 0; d < 4; d++) {
      const da = rn * 6.28 + d * 1.7;
      c.beginPath();
      c.arc(cx + Math.cos(da) * tr.r * 0.5, capY - tr.r * 0.28 + Math.sin(da) * tr.r * 0.1, 1.4, 0, Math.PI * 2);
      c.fill();
    }
    // spodní okraj kloboučky
    c.fillStyle = "#f3e8e0";
    c.fillRect(cx - tr.r * 0.85, capY - 1.5, tr.r * 1.7, 2.5);
    // trs trávy
    c.fillStyle = "rgba(120,200,110,0.6)";
    c.fillRect(tr.x - 5, tr.y + tr.r * 0.5, 2, 4);
    c.fillRect(tr.x + 3, tr.y + tr.r * 0.45, 2, 4);
  } else if (tr.k === 3) {
    // --- kámen: šedý balvan s odleskem a prasklinou ---
    const gx = tr.x + sway * 0.15;
    c.fillStyle = "#78716c";
    c.beginPath();
    c.moveTo(gx - tr.r, tr.y + tr.r * 0.5);
    c.lineTo(gx - tr.r * 0.75, tr.y - tr.r * 0.55);
    c.lineTo(gx - tr.r * 0.15, tr.y - tr.r * 0.85);
    c.lineTo(gx + tr.r * 0.6, tr.y - tr.r * 0.6);
    c.lineTo(gx + tr.r * 0.95, tr.y + tr.r * 0.1);
    c.lineTo(gx + tr.r * 0.7, tr.y + tr.r * 0.5);
    c.closePath();
    c.fill();
    // světlejší horní plocha
    c.fillStyle = "#a8a29e";
    c.beginPath();
    c.moveTo(gx - tr.r * 0.6, tr.y - tr.r * 0.4);
    c.lineTo(gx - tr.r * 0.15, tr.y - tr.r * 0.78);
    c.lineTo(gx + tr.r * 0.5, tr.y - tr.r * 0.55);
    c.lineTo(gx + tr.r * 0.3, tr.y - tr.r * 0.15);
    c.lineTo(gx - tr.r * 0.3, tr.y - tr.r * 0.1);
    c.closePath();
    c.fill();
    // odlesk
    c.fillStyle = "rgba(255,255,255,0.25)";
    c.beginPath();
    c.arc(gx - tr.r * 0.25, tr.y - tr.r * 0.45, tr.r * 0.16, 0, Math.PI * 2);
    c.fill();
    // prasklina
    c.strokeStyle = "rgba(41,37,36,0.5)";
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(gx + tr.r * 0.1, tr.y - tr.r * 0.5);
    c.lineTo(gx + tr.r * 0.2, tr.y - tr.r * 0.1);
    c.lineTo(gx + tr.r * 0.05, tr.y + tr.r * 0.3);
    c.stroke();
    // mech při patě
    c.fillStyle = "rgba(74,124,54,0.6)";
    c.beginPath();
    c.ellipse(gx - tr.r * 0.5, tr.y + tr.r * 0.3, tr.r * 0.3, tr.r * 0.14, 0, 0, Math.PI * 2);
    c.fill();
  } else if (tr.k === 4) {
    // --- bobulový keř: svěží bochánky plné modrých bobulí ---
    const bx2 = tr.x + sway * 0.5;
    c.fillStyle = "#2c5e1f";
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rn * 5;
      c.beginPath();
      c.arc(bx2 + Math.cos(ba) * tr.r * 0.35, tr.y + Math.sin(ba) * tr.r * 0.28, tr.r * 0.62, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#4d8f35";
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rn * 5 + 0.5;
      c.beginPath();
      c.arc(bx2 + Math.cos(ba) * tr.r * 0.25, tr.y - tr.r * 0.2 + Math.sin(ba) * tr.r * 0.2, tr.r * 0.48, 0, Math.PI * 2);
      c.fill();
    }
    // modrofialové bobule s leskem
    for (let f = 0; f < 6; f++) {
      const fa = rn * 9 + f * 1.15;
      const fx = bx2 + Math.cos(fa) * tr.r * 0.42;
      const fy = tr.y - tr.r * 0.15 + Math.sin(fa) * tr.r * 0.3;
      c.fillStyle = "#6d28d9";
      c.beginPath();
      c.arc(fx, fy, 1.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "rgba(216,180,254,0.7)";
      c.beginPath();
      c.arc(fx - 0.5, fy - 0.5, 0.6, 0, Math.PI * 2);
      c.fill();
    }
  } else {
    // --- keř: tři bochánky s obrysem a bobulemi ---
    const bx2 = tr.x + sway * 0.5;
    c.fillStyle = "#1c4517";
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rn * 5;
      c.beginPath();
      c.arc(bx2 + Math.cos(ba) * tr.r * 0.35, tr.y + Math.sin(ba) * tr.r * 0.28, tr.r * 0.62, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#35742a";
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rn * 5 + 0.5;
      c.beginPath();
      c.arc(bx2 + Math.cos(ba) * tr.r * 0.25, tr.y - tr.r * 0.2 + Math.sin(ba) * tr.r * 0.2, tr.r * 0.48, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "rgba(255,255,255,0.2)";
    c.beginPath();
    c.arc(bx2 - tr.r * 0.3, tr.y - tr.r * 0.35, tr.r * 0.28, 0, Math.PI * 2);
    c.fill();
    if (rn > 0.4) {
      c.fillStyle = "#b91c1c";
      for (let f = 0; f < 3; f++) {
        const fa = rn * 9 + f * 2.1;
        c.beginPath();
        c.arc(bx2 + Math.cos(fa) * tr.r * 0.4, tr.y + Math.sin(fa) * tr.r * 0.3, 1.6, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
}

// 🌳 předrenderuje strom do vlastního sprite - pak už jen drawImage (místo desítek cest každý snímek)
function makeTreeSprite(tr: TreeDeco): HTMLCanvasElement {
  const pad = Math.ceil(tr.r * 0.7) + 10;
  const size = Math.ceil(tr.r * 2 + pad * 2);
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const c = cv.getContext("2d");
  if (c) {
    c.translate(size / 2 - tr.x, size / 2 - tr.y);
    paintTree(c, tr);
  }
  tr.pad = size / 2;
  return cv;
}

function render(ctx: CanvasRenderingContext2D, g: Game, joy: Joy): void {
  const h = g.hero;
  const zoom = 1;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  // 📏 spodek HUD lišty měříme z DOM (1× za 20 snímků) - minimapa a boss bar se pod něj nikdy nedostanou
  if ((mmFC++ % 20) === 0) {
    const hudEl = document.querySelector(".ltp-hud");
    MM_Y = Math.max(58, (hudEl ? hudEl.getBoundingClientRect().bottom : 48) + 8);
  }

  // 🎨 pozadí se přechází jen při změně výšky - jeden gradient se cacheuje
  if (!bgCache || bgCache.h !== VH) {
    const b = ctx.createLinearGradient(0, 0, 0, VH);
    b.addColorStop(0, "#265231");
    b.addColorStop(1, "#12321d");
    bgCache = { g: b, h: VH };
  }
  ctx.fillStyle = bgCache.g;
  ctx.fillRect(0, 0, VW, VH);

  const sh = g.opts.shk ? g.shake : 0; // 📴 třesení lze vypnout v pauze
  const ox = sh > 0 ? (Math.random() - 0.5) * sh : 0;
  const oy = sh > 0 ? (Math.random() - 0.5) * sh : 0;

  ctx.save();
  ctx.translate(VW / 2 + ox, VH / 2 + oy);
  ctx.scale(zoom, zoom);
  ctx.translate(-h.x, -h.y);

  const halfW = VW / 2 / zoom;
  const halfH = VH / 2 / zoom;
  const inView = (x: number, y: number, pad = 60) =>
    x > h.x - halfW - pad && x < h.x + halfW + pad && y > h.y - halfH - pad && y < h.y + halfH + pad;

  if (fxCache.ctx !== ctx || fxCache.w !== VW || fxCache.h !== VH || !fxCache.n1 || !fxCache.n2 || !fxCache.vg || !fxCache.lg || !fxCache.gl) {
    const n1 = ctx.createRadialGradient(ARENA_W * 0.22, ARENA_H * 0.3, 0, ARENA_W * 0.22, ARENA_H * 0.3, 800);
    n1.addColorStop(0, "rgba(250,240,150,0.12)");
    n1.addColorStop(1, "rgba(250,240,150,0)");
    const n2 = ctx.createRadialGradient(ARENA_W * 0.6, ARENA_H * 0.7, 0, ARENA_W * 0.6, ARENA_H * 0.7, 700);
    n2.addColorStop(0, "rgba(150,230,120,0.10)");
    n2.addColorStop(1, "rgba(150,230,120,0)");
    const vg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VW * 0.7);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.5)");
    // 🩸 rudá vinětace při nízkém HP - jeden gradient pro všechny snímky
    const lg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.32, VW / 2, VH / 2, VW * 0.72);
    lg.addColorStop(0, "rgba(170,15,15,0)");
    lg.addColorStop(1, "rgba(170,15,15,1)");
    // 🥇 zlatá vinětace - beat puls ve stylu Just Dance a fever hype
    const gl = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.36, VW / 2, VH / 2, VW * 0.74);
    gl.addColorStop(0, "rgba(253,224,71,0)");
    gl.addColorStop(1, "rgba(253,224,71,1)");
    fxCache = { ctx, n1, n2, vg, lg, gl, w: VW, h: VH };
  }
  if (inView(ARENA_W * 0.22, ARENA_H * 0.3, 850)) {
    ctx.fillStyle = fxCache.n1!;
    ctx.fillRect(ARENA_W * 0.22 - 800, ARENA_H * 0.3 - 800, 1600, 1600);
  }
  if (inView(ARENA_W * 0.6, ARENA_H * 0.7, 750)) {
    ctx.fillStyle = fxCache.n2!;
    ctx.fillRect(ARENA_W * 0.6 - 700, ARENA_H * 0.7 - 700, 1400, 1400);
  }

  // travnatá podlaha - jediný blit z předrenderované cache (tráva, kytičky, pruhy, mřížka)
  const wbg = getWorldBg(g);
  if (wbg) {
    // 🚀 blit JEN výřezu kamery - kreslit celou 6000² mapu každý snímek byl hlavní žrout FPS
    const bs = 0.5;
    const sx = Math.max(0, h.x - halfW - 60);
    const sy = Math.max(0, h.y - halfH - 60);
    const sw = Math.min(ARENA_W - sx, VW + 120);
    const sh = Math.min(ARENA_H - sy, VH + 120);
    ctx.drawImage(wbg, sx * bs, sy * bs, sw * bs, sh * bs, sx, sy, sw, sh);
  }
  // 🌿 v1.27 GFX: stébla trávy se vlní ve vichru (jen výřez v dohledu kamery)
  if (GRASS_TUFTS.length === 0) {
    const gn = g.classic ? 200 : 160;
    for (let gi = 0; gi < gn; gi++) {
      GRASS_TUFTS.push({
        x: 60 + Math.random() * (ARENA_W - 120),
        y: g.classic ? 60 + Math.random() * (ARENA_H - 120) : MEADOW_TOP + 20 + Math.random() * (MEADOW_BOT - MEADOW_TOP - 40),
        h: 10 + Math.random() * 12,
      });
    }
  }
  ctx.strokeStyle = "rgba(96,190,92,0.5)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  for (const gt of GRASS_TUFTS) {
    if (!inView(gt.x, gt.y, 20)) continue;
    const swG = Math.sin(g.gtime * 1.8 + gt.x * 0.045) * 4;
    ctx.beginPath();
    ctx.moveTo(gt.x, gt.y);
    ctx.quadraticCurveTo(gt.x + swG * 0.5, gt.y - gt.h * 0.6, gt.x + swG, gt.y - gt.h);
    ctx.stroke();
  }
  // ☁️ v1.27 GFX: stíny přelétajících mraků pomalu plují přes louku
  if (CLOUD_SHADES.length === 0) {
    for (let ci = 0; ci < 6; ci++) {
      CLOUD_SHADES.push({ x: Math.random() * ARENA_W, y: Math.random() * ARENA_H, r: 170 + Math.random() * 170, v: 16 + Math.random() * 22 });
    }
  }
  if (!cloudCv) {
    cloudCv = document.createElement("canvas");
    cloudCv.width = 256;
    cloudCv.height = 256;
    const cctx = cloudCv.getContext("2d");
    if (cctx) {
      const cg = cctx.createRadialGradient(128, 128, 10, 128, 128, 128);
      cg.addColorStop(0, "rgba(4,14,8,0.16)");
      cg.addColorStop(1, "rgba(4,14,8,0)");
      cctx.fillStyle = cg;
      cctx.fillRect(0, 0, 256, 256);
    }
  }
  for (const cl of CLOUD_SHADES) {
    const cx2 = ((cl.x + g.gtime * cl.v) % (ARENA_W + 1200)) - 600;
    if (!inView(cx2, cl.y, 300)) continue;
    ctx.drawImage(cloudCv, cx2 - cl.r, cl.y - cl.r * 0.55, cl.r * 2, cl.r * 1.1);
  }
  // 🕯️ měkké světlo hrdiny - jako by nesl lampu (Survivor.io focus na postavu)
  // gradient se vytvoří jen jednou; posun kolem hrdiny řeší translate při kreslení
  if (!hlgCache) {
    hlgCache = ctx.createRadialGradient(0, 0, 0, 0, 0, 200);
    hlgCache.addColorStop(0, "rgba(255,250,200,0.11)");
    hlgCache.addColorStop(1, "rgba(255,250,200,0)");
  }
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.fillStyle = hlgCache;
  ctx.fillRect(-200, -200, 400, 400);
  ctx.restore();

  // ✨ světlušky po louce (chvilkové problikávání) - počet škáluje s mapou, ať neztratí
  const ffN = Math.min(30, Math.max(12, Math.round(ARENA_W / 280)));
  for (let i = 0; i < ffN; i++) {
    const ffx = ((i * 473) % ARENA_W) + Math.sin(g.gtime * 0.7 + i * 2.3) * 60;
    const ffy = ((i * 887) % ARENA_H) + Math.cos(g.gtime * 0.9 + i * 1.7) * 45;
    if (!inView(ffx, ffy, 12)) continue;
    const fa = 0.3 + 0.3 * Math.sin(g.gtime * 3 + i * 2.7);
    ctx.fillStyle = `rgba(253,230,138,${fa})`;
    ctx.beginPath();
    ctx.arc(ffx, ffy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 🌲 hranici arény lemuje hustý jehličnatý les (namalovaný v pozadí) - žádný plot
  ctx.strokeStyle = "rgba(16,40,20,0.5)";
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, ARENA_W, ARENA_H);

  // 🌳 stromy a keře - vrstvené koruny, kmeny s kořeny, houpející se listí
  // 🌳 stromy a keře - předrenderované sprite + lehký výkyv celého stromu (místo stovek cest každý snímek)
  for (const tr of g.trees) {
    if (!inView(tr.x, tr.y, tr.r + 42)) continue;
    if (!tr.cv) tr.cv = makeTreeSprite(tr);
    const sway = Math.sin(g.gtime * 1.3 + tr.x * 0.07 + tr.rn * 6) * 1.8;
    ctx.drawImage(tr.cv, Math.round(tr.x - (tr.pad || 0) + sway), Math.round(tr.y - (tr.pad || 0)));
  }

  // 🏰 hrdinův hrad zakrývá celou pravou stranu - zeď se kreslí, když je na dohled
  if (!g.classic && h.x + halfW > CASTLE_FRONT - 160) drawCastle(ctx, g);
  // 🗼 strážní věže podél cesty - od rozpadliny zdiva po honosnou baštu s vlajkami
  for (const tw of g.towers) {
    if (inView(tw.x, tw.y, 260)) drawTower(ctx, g, tw);
  }
  // 🗼 v1.27: odznak druhu věže (💣 minomet / ❄️ mrazák / ⚡ tesla)
  ctx.font = "13px system-ui";
  ctx.textAlign = "center";
  for (const tw of g.towers) {
    if (tw.tier <= 0 || tw.hp <= 0 || tw.kind === "guard" || !inView(tw.x, tw.y, 260)) continue;
    ctx.fillText(tw.kind === "mortar" ? "💣" : tw.kind === "frost" ? "❄️" : "⚡", tw.x, tw.y - tw.r - 26);
  }
  // 🪤 v1.27: pasti na zemi - tmavá hubice se zlatě pulzujícím ostěním
  for (const trp of g.traps) {
    if (!inView(trp.x, trp.y, 40)) continue;
    ctx.fillStyle = "rgba(20,15,10,0.75)";
    ctx.beginPath();
    ctx.arc(trp.x, trp.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(251,191,36,0.8)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(trp.x, trp.y, 13 + Math.sin(g.gtime * 4 + trp.x) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#d6d3d1";
    for (let ti = 0; ti < 4; ti++) {
      const ta = (ti * Math.PI) / 2 + 0.4;
      ctx.fillRect(trp.x + Math.cos(ta) * 6 - 1, trp.y + Math.sin(ta) * 6 - 1, 2, 2);
    }
  }

  // 🏟️ (v1.16: červený kruh boss vězení zrušený - boss je volný a táhne na hrad)

  // ⚠️ telegrafy bossů - červené zóny dopadu projektilů
  for (const tl of g.telegraphs) {
    if (!inView(tl.x, tl.y, tl.r + 20)) continue;
    const f = Math.max(0, Math.min(1, tl.t / tl.dur));
    // 💣 dynamit - rudá zóna postupně zežloutne těsně před dopadem
    if (tl.dyn) {
      const dr = Math.round(239 + 16 * f);
      const dg = Math.round(68 + 152 * f);
      const db = Math.round(68 - 30 * f);
      ctx.fillStyle = `rgba(${dr},${dg},${db},${0.14 + f * 0.26})`;
      ctx.beginPath();
      ctx.arc(tl.x, tl.y, tl.r, 0, Math.PI * 2);
      ctx.fill();
      // čárkovaný obrys dopadu
      ctx.strokeStyle = `rgba(${dr},${dg},${db},0.95)`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -g.gtime * 40;
      ctx.beginPath();
      ctx.arc(tl.x, tl.y, tl.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      // stahující se kruh = čas do výbuchu
      ctx.strokeStyle = "rgba(255,251,235,0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tl.x, tl.y, tl.r * (1 - f), 0, Math.PI * 2);
      ctx.stroke();
      // padající dynamit s prskajícím knotem
      if (f > 0.35) {
        const bf = (f - 0.35) / 0.65;
        const dy2 = tl.y - (1 - bf) * 170;
        ctx.save();
        ctx.translate(tl.x, dy2);
        ctx.rotate(g.gtime * 9);
        ctx.fillStyle = "#b91c1c";
        ctx.fillRect(-4, -8, 8, 16);
        ctx.strokeStyle = "#7f1d1d";
        ctx.lineWidth = 1;
        ctx.strokeRect(-4, -8, 8, 16);
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(0, -10, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      continue;
    }
    // zóna dopadu - červená patří netvorům, jantarová tvým bombám (náletek)
    ctx.fillStyle = tl.friendly ? `rgba(245,158,11,${0.10 + f * 0.22})` : `rgba(239,68,68,${0.10 + f * 0.22})`;
    ctx.beginPath();
    ctx.arc(tl.x, tl.y, tl.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = tl.friendly ? "rgba(253,224,71,0.9)" : "rgba(255,80,80,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tl.x, tl.y, tl.r, 0, Math.PI * 2);
    ctx.stroke();
    // stahující se kruh ukazuje čas do dopadu
    ctx.strokeStyle = "rgba(255,220,120,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tl.x, tl.y, tl.r * (1 - f), 0, Math.PI * 2);
    ctx.stroke();
    // padající projektil v závěru
    if (f > 0.45) {
      const bf = (f - 0.45) / 0.55;
      const by = tl.y - (1 - bf) * 150;
      ctx.fillStyle = tl.friendly ? "#78350f" : "#44040c";
      ctx.beginPath();
      ctx.arc(tl.x, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tl.friendly ? "#fbbf24" : "#f87171";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tl.x, by, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // orby
  for (const o of g.orbs) {
    if (!inView(o.x, o.y, 30)) continue;
    const haloR = o.r * 2.2;
    const spr = getOrbSprite(o.hue);
    ctx.drawImage(spr, o.x - haloR, o.y - haloR, haloR * 2, haloR * 2);
    if (o.pk === 1) {
      // srdíčko - kreslené, s leskem
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.moveTo(o.x, o.y + 6.5);
      ctx.bezierCurveTo(o.x + 8.5, o.y - 1, o.x + 5, o.y - 8, o.x, o.y - 3.5);
      ctx.bezierCurveTo(o.x - 5, o.y - 8, o.x - 8.5, o.y - 1, o.x, o.y + 6.5);
      ctx.fill();
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.arc(o.x - 2.4, o.y - 3.4, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.pk === 2) {
      // 💣 bomba - černá koule se šňůrou a prskající jiskrou
      ctx.fillStyle = "#1c2833";
      ctx.beginPath();
      ctx.arc(o.x, o.y + 2, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(o.x + 2, o.y - 4);
      ctx.quadraticCurveTo(o.x + 7, o.y - 9, o.x + 4, o.y - 13);
      ctx.stroke();
      ctx.fillStyle = `rgba(253,224,71,${0.6 + 0.4 * Math.sin(g.gtime * 14)})`;
      ctx.beginPath();
      ctx.arc(o.x + 4, o.y - 13, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // lesk na plechu
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(o.x - 2.8, o.y - 0.5, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.pk === 3) {
      // 🧲 magnet - rudá podkova s modrým a bílým pólem
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(o.x, o.y + 2, 6.5, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4.4;
      ctx.strokeStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(o.x - 6.5, o.y + 2);
      ctx.lineTo(o.x - 6.5, o.y + 8);
      ctx.stroke();
      ctx.strokeStyle = "#3b82f6";
      ctx.beginPath();
      ctx.moveTo(o.x + 6.5, o.y + 2);
      ctx.lineTo(o.x + 6.5, o.y + 8);
      ctx.stroke();
    }
  }

  // ⚔️ švihy meče - expandující zářivý oblouk
  for (const sl of g.slashes) {
    if (!inView(sl.x, sl.y, sl.r + 20)) continue;
    const f = sl.t / sl.dur;
    const al = 1 - f;
    // širší vnitřní záře
    ctx.strokeStyle = `rgba(165,180,252,${0.45 * al})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(sl.x, sl.y, sl.r * (0.68 + f * 0.3), sl.a - 1.15, sl.a + 1.15);
    ctx.stroke();
    // ostrá bílá čepel švihu
    ctx.strokeStyle = `rgba(241,245,249,${0.9 * al})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sl.x, sl.y, sl.r * (0.74 + f * 0.3), sl.a - 1.05 + f * 0.5, sl.a + 1.05);
    ctx.stroke();
  }

  // nepřátelé
  for (const e of g.enemies) {
    if (inView(e.x, e.y, e.r + 26)) drawEnemy(ctx, e, h.x, h.y, g.gtime);
  }
  // 🧨 pokladní skřítek nese pytel mincí - ať ho na první pohled najdeš
  ctx.font = "13px system-ui";
  ctx.textAlign = "center";
  for (const e of g.enemies) {
    if (e.kind !== 20 || e.dead || !inView(e.x, e.y, 40)) continue;
    ctx.font = `${13 + Math.sin(g.gtime * 6) * 2}px system-ui`;
    ctx.fillText("💰", e.x, e.y - e.r - 10);
  }

  // ⚙️ turetky inženýra - každý druh má vlastní model, ať na první pohled vidíš, co střílí
  ctx.font = "9px system-ui";
  ctx.textAlign = "center";
  for (const tu of g.turrets) {
    if (!inView(tu.x, tu.y, 64)) continue;
    const tdef = TURRET_TYPES[tu.type] || TURRET_TYPES.standard;
    const barrelCol = tu.type === "standard" ? (g.tcfg.flame ? "#ea580c" : g.tcfg.frost ? "#38bdf8" : "#d6d3d1") : tdef.barrel;
    // stín + železná oktagonová podstava
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(tu.x, tu.y + 9, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#44403c";
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const ka2 = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const px2 = tu.x + Math.cos(ka2) * 12;
      const py2 = tu.y + 4 + Math.sin(ka2) * 5;
      if (k === 0) ctx.moveTo(px2, py2);
      else ctx.lineTo(px2, py2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 1;
    ctx.stroke();
    // právě vystřelila - krátký záblesk na ústí hlavně
    const justFired = tu.cd > tdef.rate - Math.min(0.09, tdef.rate * 0.45);
    // rotující hlavňová část podle druhu
    ctx.save();
    ctx.translate(tu.x, tu.y - 3);
    ctx.rotate(tu.aim);
    const drawBarrel = (len: number, wid: number, col: string, yoff = 0) => {
      ctx.fillStyle = col;
      ctx.fillRect(6, -wid / 2 + yoff, len, wid);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(6, -wid / 2 + yoff, len, Math.max(1, wid * 0.26));
    };
    if (tu.type === "tesla") {
      // ⚡ teslová cívka - měděné vinutí, jiskry po výboji
      ctx.fillStyle = "#292524";
      ctx.fillRect(-6, -4.5, 11, 9);
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(6, 0, 4 + k * 2.6, -1.2, 1.2);
        ctx.stroke();
      }
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(6, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      if (justFired) {
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(13, -3);
        ctx.lineTo(15, 2);
        ctx.lineTo(20, -2);
        ctx.stroke();
      }
    } else if (tu.type === "sniper") {
      // 🎯 dlouhá tenká hlaveň, dalekohled a laserové mířidlo
      drawBarrel(21, 2, "#94a3b8");
      ctx.fillStyle = "#334155";
      ctx.fillRect(2, -5.5, 7, 3);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(9, -4.5, 2.4, 1.8);
      ctx.strokeStyle = "rgba(239,68,68,0.32)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(27, 0);
      ctx.lineTo(tdef.rng - 60, 0);
      ctx.stroke();
    } else if (tu.type === "mortar") {
      // 💣 tlustá krátká hlaveň, vzipnutý granát vidět v ústí
      ctx.fillStyle = "#1c1917";
      ctx.beginPath();
      ctx.arc(-6, 2, 6.5, 0, Math.PI * 2);
      ctx.fill();
      drawBarrel(11, 8, "#57534e");
      ctx.strokeStyle = "#78716c";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(6, -4, 11, 8);
      ctx.fillStyle = "#0a0a0a";
      ctx.beginPath();
      ctx.arc(14, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tdef.barrel;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (tu.type === "scatter") {
      // 🔱 trojhlavňová brokovnice s dřevěnou pazbou
      drawBarrel(9, 2.8, "#b45309");
      drawBarrel(9, 2.8, "#d97706", -3.6);
      drawBarrel(9, 2.8, "#8c4a06", 3.6);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-7, -4, 8, 8);
    } else if (tu.type === "laser") {
      // ☄️ červený hranol + emitor, po výstřelu zableskne paprsek
      ctx.fillStyle = "#7f1d1d";
      ctx.fillRect(-6, -5, 9, 10);
      ctx.fillStyle = "rgba(239,68,68,0.9)";
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(12, -3);
      ctx.lineTo(19, 0);
      ctx.lineTo(12, 3);
      ctx.closePath();
      ctx.fill();
      if (justFired) {
        ctx.strokeStyle = "rgba(248,113,113,0.8)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(64, 0);
        ctx.stroke();
      }
    } else if (tu.type === "plasma") {
      // 💥 plovoucí plazmová koule s prstencem a pulzující aurou
      ctx.fillStyle = `rgba(232,121,249,${0.16 + 0.08 * Math.sin(tu.t * 7)})`;
      ctx.beginPath();
      ctx.arc(0, 1, 15 + Math.sin(tu.t * 7) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#86198f";
      ctx.beginPath();
      ctx.arc(-4, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      const pg = ctx.createRadialGradient(8, 0, 0, 8, 0, 9);
      pg.addColorStop(0, "rgba(250,232,255,0.95)");
      pg.addColorStop(1, "rgba(192,38,211,0.25)");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(8, 0, 8 + Math.sin(tu.t * 5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(232,121,249,${0.6 + 0.3 * Math.sin(tu.t * 7)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(8, 0, 9, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // 🔫 standardní turetka - kulaté tělo s hlavní; plamenomet = trysek s pilotním plamínkem,
      // mrzák = ledový hrot, větrník = tři rotující lopatky
      ctx.fillStyle = g.tcfg.flame ? "#7c2d12" : g.tcfg.frost ? "#0e7490" : g.tcfg.wind ? "#1e3a5f" : "#6b6560";
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#292524";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (g.tcfg.wind) {
        for (let k = 0; k < 3; k++) {
          ctx.save();
          ctx.rotate(tu.t * 8 + (k / 3) * Math.PI * 2);
          ctx.fillStyle = "#93c5fd";
          ctx.beginPath();
          ctx.moveTo(3, 2);
          ctx.quadraticCurveTo(13, 0, 3, -2);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        drawBarrel(10, 4, g.tcfg.flame ? "#ea580c" : g.tcfg.frost ? "#38bdf8" : "#d6d3d1");
        if (g.tcfg.flame) {
          ctx.fillStyle = `rgba(251,146,60,${0.5 + 0.5 * Math.sin(tu.t * 9)})`;
          ctx.beginPath();
          ctx.arc(17, 0, 2.2 + Math.sin(tu.t * 9) * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
        if (g.tcfg.frost) {
          ctx.fillStyle = "#bae6fd";
          ctx.beginPath();
          ctx.moveTo(21, 0);
          ctx.lineTo(15.5, -3);
          ctx.lineTo(15.5, 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    // záblesk na ústí po výstřelu (kromě druhů s vlastním efektem)
    if (justFired && (tu.type === "standard" || tu.type === "scatter" || tu.type === "sniper" || tu.type === "mortar")) {
      ctx.fillStyle = "rgba(254,240,138,0.85)";
      ctx.beginPath();
      ctx.arc(tu.type === "sniper" ? 27 : 17.5, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // blikající kontrolka (modrá, když fouká vítr)
    const bl = 0.5 + 0.5 * Math.sin(tu.t * 6);
    ctx.fillStyle = g.tcfg.wind ? `rgba(147,197,253,${bl})` : `rgba(74,222,128,${bl})`;
    ctx.beginPath();
    ctx.arc(tu.x, tu.y - 11, 1.6, 0, Math.PI * 2);
    ctx.fill();
    // znak druhu nad turetkou, ať poznáš, co pokládáš
    ctx.fillText(tdef.emoji, tu.x, tu.y - 17);
    // ❤️ výdrž - pruh se ukáže, až když je turetka poškozená
    if (tu.hp < tu.maxHp) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(tu.x - 10, tu.y + 11, 20, 4);
      ctx.fillStyle = tu.hp > tu.maxHp * 0.35 ? "#4ade80" : "#f87171";
      ctx.fillRect(tu.x - 9, tu.y + 12, Math.max(0, (18 * tu.hp) / tu.maxHp), 2);
    }
  }
  ctx.textAlign = "left";
  // bedny z bosse
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const c of g.crates) {
    if (!inView(c.x, c.y, 40)) continue;
    const bob = Math.sin(c.t * 3) * 4;
    const cy = c.y + bob;
    // stín pod bednou (poletuje, takže stín zůstává na zemi)
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 14, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(250,204,21,${0.22 + 0.15 * Math.sin(c.t * 4)})`;
    ctx.beginPath();
    ctx.arc(c.x, cy, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c4a1e";
    ctx.fillRect(c.x - 12, cy - 10, 24, 20);
    ctx.fillStyle = "#9a6228";
    ctx.fillRect(c.x - 12, cy - 10, 24, 6);
    ctx.fillRect(c.x - 2, cy - 10, 4, 20);
    ctx.fillRect(c.x - 12, cy + 2, 24, 4);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.strokeRect(c.x - 12, cy - 10, 24, 20);
    ctx.fillStyle = "#fde68a";
    ctx.fillText("?", c.x, cy + 5);
  }
  ctx.textAlign = "left";

  // nepřátelské koule (šaman)
  for (const b of g.eBolts) {
    if (!inView(b.x, b.y, 20)) continue;
    // ⛏️ krumpáč: rotující rukojeť + kovová hlava (oblouk)
    if (b.boom !== undefined) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate((b.boom || 0) * 14);
      ctx.strokeStyle = "#8b5a2b";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-10, 7);
      ctx.lineTo(10, -7);
      ctx.stroke();
      ctx.strokeStyle = "#d4d4d8";
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.arc(0, 0, 12, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();
      ctx.restore();
      continue;
    }
    // ❄️ mrazivá koule ledovce - bledě modrá s ledovým závojem
    if (b.slow) {
      ctx.fillStyle = "rgba(147,197,253,0.35)";
      ctx.beginPath();
      ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#bfdbfe";
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.fillStyle = "rgba(103,232,249,0.3)";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#67e8f9";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // projektily: každá zbraň má vlastní texturu
  ctx.lineCap = "round";
  for (const a of g.arrows) {
    if (!inView(a.x, a.y, 30)) continue;
    const ang = Math.atan2(a.vy, a.vx);
    if (a.kind === 1) {
      // točená hvězdice - 4 čepele + střed
      const ra = ang + g.gtime * 16;
      ctx.strokeStyle = a.crit ? "#facc15" : "#2dd4bf";
      ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const ka = ra + k * Math.PI * 0.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + Math.cos(ka) * 9, a.y + Math.sin(ka) * 9);
        ctx.stroke();
      }
      ctx.fillStyle = a.crit ? "#fde68a" : "#99f6e4";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 2) {
      // nůž - čepel s odleskem a dřevěnou rukojetí
      ctx.strokeStyle = a.crit ? "#facc15" : "#cbd5e1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 2, a.y - Math.sin(ang) * 2);
      ctx.lineTo(a.x + Math.cos(ang) * 12, a.y + Math.sin(ang) * 12);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + Math.cos(ang + 0.15) * 10, a.y + Math.sin(ang + 0.15) * 10);
      ctx.stroke();
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 10, a.y - Math.sin(ang) * 10);
      ctx.lineTo(a.x - Math.cos(ang) * 2, a.y - Math.sin(ang) * 2);
      ctx.stroke();
    } else if (a.kind === 3) {
      // brok - plamínek s ohonem
      ctx.strokeStyle = "rgba(251,146,60,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x - a.vx * 0.014, a.y - a.vy * 0.014);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = a.crit ? "#fde68a" : "#fb923c";
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.crit ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 4) {
      // kulka - zlatý tracer s jiskrou
      ctx.strokeStyle = a.crit ? "#facc15" : "#fbbf24";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 13, a.y - Math.sin(ang) * 13);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = "#fffbeb";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 5) {
      // ohnivá koule - vrstvený plamen s ohonem
      ctx.strokeStyle = "rgba(249,115,22,0.5)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.x - a.vx * 0.02, a.y - a.vy * 0.02);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = "rgba(239,68,68,0.35)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a.crit ? "#fde68a" : "#f97316";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef3c7";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 6) {
      // ledová koule - špičatý krystal
      ctx.fillStyle = "rgba(103,232,249,0.28)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = a.crit ? "#facc15" : "#a5f3fc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ka = ang + k * (Math.PI / 3);
        const px = a.x + Math.cos(ka) * 6;
        const py = a.y + Math.sin(ka) * 6;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 7) {
      // ⚡ blesk - větvený elektrický výboj se září a bílým jádrem
      ctx.fillStyle = "rgba(196,181,253,0.22)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
      ctx.fill();
      // postranní větve výboje
      for (let br = 0; br < 2; br++) {
        const bax = a.x - Math.cos(ang) * (6 + br * 7);
        const bay = a.y - Math.sin(ang) * (6 + br * 7);
        const bja = ang + (br === 0 ? 0.75 : -0.75);
        ctx.strokeStyle = "rgba(196,181,253,0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bax, bay);
        ctx.lineTo(bax + Math.cos(bja) * 7 + Math.sin(g.gtime * 43 + br * 2) * 2.5, bay + Math.sin(bja) * 7 + Math.cos(g.gtime * 39 + br * 2) * 2.5);
        ctx.stroke();
      }
      // hlavní klikatá střela - fialový plášť + bílé jádro
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass === 0 ? (a.crit ? "#facc15" : "#a78bfa") : "#f5f3ff";
        ctx.lineWidth = pass === 0 ? 3.5 : 1.6;
        ctx.beginPath();
        const segs = 5;
        for (let k = 0; k <= segs; k++) {
          const f = k / segs;
          const mid = k > 0 && k < segs ? 1 : 0;
          const jx = Math.sin(g.gtime * 40 + a.x * 0.3 + k * 5) * 4 * mid;
          const jy = Math.cos(g.gtime * 37 + a.y * 0.3 + k * 4) * 4 * mid;
          const px = a.x - Math.cos(ang) * 20 * (1 - f) + jx;
          const py = a.y - Math.sin(ang) * 20 * (1 - f) + jy;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 8) {
      // 🔥 plamenomet - plazivý jazyk plamene, který roste a vlní se (additivní zář jako oheň)
      const fr = 4 + (0.55 - a.life) * 13;
      const w1 = Math.sin(g.gtime * 21 + a.y * 0.2) * fr * 0.3;
      const w2 = Math.cos(g.gtime * 17 + a.x * 0.2) * fr * 0.25;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // rudá additivní zář okolo plamene
      ctx.fillStyle = "rgba(239,68,68,0.22)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, fr + 5, 0, Math.PI * 2);
      ctx.fill();
      // tělo plamene - dlouhý plazivý jazyk s vlnícím se ocasem
      ctx.fillStyle = a.crit ? "rgba(253,230,138,0.92)" : "rgba(249,115,22,0.88)";
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(ang) * fr * 1.2 + w1, a.y + Math.sin(ang) * fr * 1.2 + w2);
      ctx.quadraticCurveTo(a.x + Math.cos(ang + 1.5) * fr * 0.8 - w2, a.y + Math.sin(ang + 1.5) * fr * 0.8 + w1, a.x - Math.cos(ang) * fr * 1.45 + w2, a.y - Math.sin(ang) * fr * 1.45 - w1);
      ctx.quadraticCurveTo(a.x + Math.cos(ang - 1.5) * fr * 0.8 - w1, a.y + Math.sin(ang - 1.5) * fr * 0.8 - w2, a.x + Math.cos(ang) * fr * 1.2 + w1, a.y + Math.sin(ang) * fr * 1.2 + w2);
      ctx.fill();
      // žlutý vnitřní plamen - menší kopie posunutá dopředu
      ctx.fillStyle = a.crit ? "rgba(254,249,195,0.95)" : "rgba(250,204,21,0.85)";
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(ang) * fr * 0.9 + w1 * 0.6, a.y + Math.sin(ang) * fr * 0.9 + w2 * 0.6);
      ctx.quadraticCurveTo(a.x + Math.cos(ang + 1.3) * fr * 0.5 - w2 * 0.7, a.y + Math.sin(ang + 1.3) * fr * 0.5 + w1 * 0.7, a.x - Math.cos(ang) * fr * 0.9 + w2 * 0.7, a.y - Math.sin(ang) * fr * 0.9 - w1 * 0.7);
      ctx.quadraticCurveTo(a.x + Math.cos(ang - 1.3) * fr * 0.5 - w1 * 0.7, a.y + Math.sin(ang - 1.3) * fr * 0.5 - w2 * 0.7, a.x + Math.cos(ang) * fr * 0.9 + w1 * 0.6, a.y + Math.sin(ang) * fr * 0.9 + w2 * 0.6);
      ctx.fill();
      // bělavé horké jádro - táhlé ve směru letu
      ctx.fillStyle = "rgba(255,251,235,0.95)";
      ctx.beginPath();
      ctx.ellipse(a.x + Math.cos(ang) * fr * 0.4, a.y + Math.sin(ang) * fr * 0.4, fr * 0.5, fr * 0.26, ang, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // jiskry za plamenem
      for (let sp = 0; sp < 2; sp++) {
        const sa = g.gtime * 25 + sp * 3 + a.x * 0.2;
        ctx.fillStyle = "rgba(254,240,138,0.7)";
        ctx.beginPath();
        ctx.arc(a.x - Math.cos(ang) * (6 + sp * 4) + Math.sin(sa) * 3, a.y - Math.sin(ang) * (6 + sp * 4) + Math.cos(sa) * 3, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (a.kind === 9) {
      // pistole - ocelová kulka s krátkým ocasem
      ctx.strokeStyle = "rgba(148,163,184,0.5)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 9, a.y - Math.sin(ang) * 9);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = a.crit ? "#fde68a" : "#e2e8f0";
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(a.x + Math.cos(ang) * 1.5, a.y + Math.sin(ang) * 1.5, 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 10) {
      // šuriken - rotující čtyřhrotá hvězda
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(g.gtime * 24 + a.x * 0.05);
      ctx.fillStyle = a.crit ? "#fde68a" : "#e2e8f0";
      for (let b = 0; b < 4; b++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -1.4);
        ctx.lineTo(5.5, -0.5);
        ctx.lineTo(5.5, 0.5);
        ctx.lineTo(0, 1.4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (a.kind === 14) {
      // 💥 plazmová koule - pulzující energetické jádro s fialovou aurou a ohonem
      const pr = 6 + Math.sin(g.gtime * 18) * 1.5;
      ctx.strokeStyle = "rgba(232,121,249,0.45)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(a.x - a.vx * 0.025, a.y - a.vy * 0.025);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = "rgba(192,38,211,0.28)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, pr + 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a.crit ? "#fde68a" : "#e879f9";
      ctx.beginPath();
      ctx.arc(a.x, a.y, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fdf4ff";
      ctx.beginPath();
      ctx.arc(a.x, a.y, pr * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 15) {
      // ☄️ laserový paprsek - tenká jasná čára s bílým jádrem
      ctx.strokeStyle = "rgba(239,68,68,0.35)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 18, a.y - Math.sin(ang) * 18);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.strokeStyle = a.crit ? "#fde68a" : "#ef4444";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 18, a.y - Math.sin(ang) * 18);
      ctx.lineTo(a.x + Math.cos(ang) * 4, a.y + Math.sin(ang) * 4);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(a.x + Math.cos(ang) * 4, a.y + Math.sin(ang) * 4, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.kind === 16) {
      // 🌲 dřevěné třístí - hnědá špička s listkem, rotuje v letu
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(ang + Math.sin((a.vx + a.vy) * 0.02 + a.life * 9) * 0.15);
      ctx.strokeStyle = "#8b5a2b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      ctx.strokeStyle = "#d4a76a";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      // zelený listek na konci
      ctx.fillStyle = a.crit ? "#fde047" : "#4ade80";
      ctx.beginPath();
      ctx.ellipse(7, -2, 4, 2, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // šíp - dřevěná těžiska, kovový hrot, oranžová brka
      ctx.strokeStyle = a.crit ? "#facc15" : "#d6c7a8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 16, a.y - Math.sin(ang) * 16);
      ctx.lineTo(a.x + Math.cos(ang) * 4, a.y + Math.sin(ang) * 4);
      ctx.stroke();
      ctx.fillStyle = a.crit ? "#fde68a" : "#e5e7eb";
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(ang) * 9, a.y + Math.sin(ang) * 9);
      ctx.lineTo(a.x + Math.cos(ang + 2.5) * 3, a.y + Math.sin(ang + 2.5) * 3);
      ctx.lineTo(a.x + Math.cos(ang - 2.5) * 3, a.y + Math.sin(ang - 2.5) * 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = a.crit ? "#f59e0b" : "#f97316";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 8, a.y - Math.sin(ang) * 8);
      ctx.lineTo(a.x - Math.cos(ang - 0.7) * 13, a.y - Math.sin(ang - 0.7) * 13);
      ctx.moveTo(a.x - Math.cos(ang) * 8, a.y - Math.sin(ang) * 8);
      ctx.lineTo(a.x - Math.cos(ang + 0.7) * 13, a.y - Math.sin(ang + 0.7) * 13);
      ctx.stroke();
    }
  }

  // ✈️💣☄️ létající vrstva - bombardér, padající bomby a meteor (nad hrdinou)
  for (const pl of g.planes) {
    ctx.save();
    ctx.translate(pl.x, pl.y + Math.sin(pl.t * 2.2) * 5);
    ctx.scale(Math.sign(pl.vx) || 1, 1);
    // kouřová stopa za křídly
    const tr = ctx.createLinearGradient(-170, 0, -46, 0);
    tr.addColorStop(0, "rgba(255,255,255,0)");
    tr.addColorStop(1, "rgba(255,255,255,0.25)");
    ctx.fillStyle = tr;
    ctx.beginPath();
    ctx.moveTo(-46, -4);
    ctx.lineTo(-170, -9);
    ctx.lineTo(-170, 9);
    ctx.lineTo(-46, 4);
    ctx.closePath();
    ctx.fill();
    // ocasní plochy
    ctx.fillStyle = "#3a472a";
    ctx.beginPath();
    ctx.moveTo(-42, -2);
    ctx.lineTo(-56, -20);
    ctx.lineTo(-44, -20);
    ctx.lineTo(-30, -4);
    ctx.closePath();
    ctx.fill();
    // trup
    ctx.fillStyle = "#4d5d38";
    ctx.beginPath();
    ctx.moveTo(-48, 0);
    ctx.quadraticCurveTo(-42, -9, -8, -8);
    ctx.quadraticCurveTo(30, -7, 54, -3);
    ctx.quadraticCurveTo(60, 0, 54, 3);
    ctx.quadraticCurveTo(30, 7, -8, 8);
    ctx.quadraticCurveTo(-42, 9, -48, 0);
    ctx.closePath();
    ctx.fill();
    // spodní křídlo (viděné z horní půlky)
    ctx.fillStyle = "#3a472a";
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.lineTo(12, 24);
    ctx.lineTo(26, 24);
    ctx.lineTo(8, 2);
    ctx.closePath();
    ctx.fill();
    // horní křídlo
    ctx.fillStyle = "#5c6d44";
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(6, -22);
    ctx.lineTo(20, -22);
    ctx.lineTo(6, -2);
    ctx.closePath();
    ctx.fill();
    // kokpit
    ctx.fillStyle = "#9fd6e8";
    ctx.beginPath();
    ctx.ellipse(28, -4, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // vrtule - točený blur
    const pr = Math.sin(g.gtime * 46) * 11;
    ctx.strokeStyle = "rgba(28,32,22,0.8)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(54, -pr);
    ctx.lineTo(54, pr);
    ctx.stroke();
    // blikající navigační světýlko
    ctx.fillStyle = `rgba(248,180,60,${0.45 + 0.5 * Math.sin(g.gtime * 7)})`;
    ctx.beginPath();
    ctx.arc(10, 3, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const b of g.bombs) {
    if (b.t < 0) continue;
    const dir = Math.atan2(b.ty - b.sy, b.tx - b.sx);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(dir - Math.PI / 2); // dlouhá osa bomby ve směru letu
    // šedý motion streak nad bombou
    ctx.fillStyle = "rgba(120,113,100,0.32)";
    ctx.beginPath();
    ctx.moveTo(-3.2, -9);
    ctx.lineTo(3.2, -9);
    ctx.lineTo(1.6, -36);
    ctx.lineTo(-1.6, -36);
    ctx.closePath();
    ctx.fill();
    // tělo bomby
    ctx.fillStyle = "#3f3f2e";
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.6, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // ocasní plůtky
    ctx.fillStyle = "#57533a";
    ctx.beginPath();
    ctx.moveTo(-4.2, -6.5);
    ctx.lineTo(-7.4, -13);
    ctx.lineTo(-1.4, -8);
    ctx.closePath();
    ctx.moveTo(4.2, -6.5);
    ctx.lineTo(7.4, -13);
    ctx.lineTo(1.4, -8);
    ctx.closePath();
    ctx.fill();
    // odlesk na boku
    ctx.fillStyle = "rgba(255,255,255,0.32)";
    ctx.beginPath();
    ctx.ellipse(-1.5, 2.5, 1.4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const m of g.meteors) {
    const f = Math.min(1, Math.max(0, m.t / m.dur));
    // terč na zemi - pulzující ohnivý kruh, kam meteor dopadne
    const ir = 70 + f * 30 + 3 * Math.sin(g.gtime * 9);
    ctx.fillStyle = `rgba(251,146,60,${0.1 + f * 0.2})`;
    ctx.beginPath();
    ctx.arc(m.tx, m.ty, ir, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(251,146,60,0.9)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -g.gtime * 60;
    ctx.beginPath();
    ctx.arc(m.tx, m.ty, ir, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    // letící balvan
    const dir = Math.atan2(m.ty - m.sy, m.tx - m.sx);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(dir);
    // vnější záře
    const gr = ctx.createRadialGradient(0, 0, 2, 0, 0, 36);
    gr.addColorStop(0, "rgba(255,190,80,0.85)");
    gr.addColorStop(0.5, "rgba(255,120,30,0.35)");
    gr.addColorStop(1, "rgba(255,80,10,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fill();
    // plamenová aura tryskající za balvanem
    ctx.fillStyle = "rgba(255,140,40,0.5)";
    const fl = 8 * Math.sin(g.gtime * 30);
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.quadraticCurveTo(-6, -14, -34 - fl, -4);
    ctx.quadraticCurveTo(-20, 0, -34 + fl, 5);
    ctx.quadraticCurveTo(-6, 14, 10, 0);
    ctx.closePath();
    ctx.fill();
    // kamenné tělo - nepravidelný balvan
    ctx.fillStyle = "#44302a";
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.quadraticCurveTo(10, -10, 1, -12);
    ctx.quadraticCurveTo(-8, -13, -11, -4);
    ctx.quadraticCurveTo(-13, 5, -6, 11);
    ctx.quadraticCurveTo(2, 14, 9, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#2b1d19";
    ctx.lineWidth = 2;
    ctx.stroke();
    // rozžhavené trhliny v kameni
    ctx.strokeStyle = `rgba(255,${Math.round(120 + 60 * Math.sin(g.gtime * 18))},30,0.95)`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, 4);
    ctx.lineTo(1, 0);
    ctx.lineTo(4, -7);
    ctx.moveTo(-4, 8);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-10, 5);
    ctx.stroke();
    ctx.restore();
  }

  // 👥 spoluhráči - nakreslí se se svou classou a se jménem nad hlavou
  for (const pl of g.players) {
    if (pl.local || !pl.ready || !pl.alive) continue;
    mpSwapIn(g, pl);
    drawHero(ctx, g);
    mpSwapOut(g);
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillText((pl.name || "Hráč").slice(0, 12), pl.hero.x + 1, pl.hero.y - 47);
    ctx.fillStyle = "#fbbf24";
    ctx.fillText((pl.name || "Hráč").slice(0, 12), pl.hero.x, pl.hero.y - 48);
  }
  // hrdina
  drawHero(ctx, g);

  // 🧲 magnet - pulzující kruh nasávání, dokud koule letí
  if (g.magT > 0) {
    const mp = 1 - g.magT / 2.2;
    ctx.strokeStyle = `rgba(103,232,249,${0.7 * g.magT})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 60 + Math.sin(g.gtime * 10) * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(103,232,249,${0.35 * g.magT})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 14]);
    ctx.lineDashOffset = -g.gtime * 90 * (mp > 0 ? 1 : -1);
    ctx.beginPath();
    ctx.arc(h.x, h.y, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  // částice (jen v dohledu - optimalizace)
  for (const pt of g.particles) {
    if (!inView(pt.x, pt.y, 8)) continue;
    const al = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = hsla(pt.hue, 95, 68, al);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r * (0.5 + al * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  // 💥 rázové vlny - dvojitý prstenec se vnitřní září, rychlý rozlet a pomalé doznívání
  for (const sk of g.shocks) {
    if (!inView(sk.x, sk.y, sk.maxR)) continue;
    const k = sk.t / sk.dur;
    const r = sk.maxR * Math.sqrt(k);
    const al = 1 - k;
    // vnitřní měkká záře
    ctx.fillStyle = hsla(sk.hue, 90, 62, al * sk.fill);
    ctx.beginPath();
    ctx.arc(sk.x, sk.y, r, 0, Math.PI * 2);
    ctx.fill();
    // hlavní prstenec
    ctx.strokeStyle = hsla(sk.hue, 95, 70, al);
    ctx.lineWidth = Math.max(1, sk.w * (1 - k * 0.55));
    ctx.beginPath();
    ctx.arc(sk.x, sk.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // vnitřní tenčí prstenec - pocit hloubky
    ctx.strokeStyle = hsla(sk.hue, 100, 85, al * 0.7);
    ctx.lineWidth = Math.max(1, sk.w * 0.4 * (1 - k));
    ctx.beginPath();
    ctx.arc(sk.x, sk.y, Math.max(1, r * 0.78), 0, Math.PI * 2);
    ctx.stroke();
  }

  // letící texty (jen v dohledu; font se cachuje, ať se řetězec neskládá každý snímek)
  ctx.textAlign = "center";
  for (const ft of g.texts) {
    if (!inView(ft.x, ft.y, 24)) continue;
    const al = Math.max(0, ft.life / ft.maxLife);
    ctx.font = FT_FONTS[ft.size] || (FT_FONTS[ft.size] = `bold ${ft.size}px system-ui, sans-serif`);
    ctx.fillStyle = `rgba(0,0,0,${0.6 * al})`;
    ctx.fillText(ft.text, ft.x + 1.5, ft.y + 1.5);
    ctx.fillStyle = hsla(ft.hue, 90, 70, al);
    ctx.fillText(ft.text, ft.x, ft.y);
  }

  ctx.restore();

  // vinětace - předrenderovaná do offscreen plátna při změně rozlišení, pak jen rychlý blit
  if (!vigCv.cv || vigCv.w !== VW || vigCv.h !== VH) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, VW);
    c.height = Math.max(1, VH);
    const cc = c.getContext("2d");
    if (cc) {
      const vg2 = cc.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VW * 0.7);
      vg2.addColorStop(0, "rgba(0,0,0,0)");
      vg2.addColorStop(1, "rgba(0,0,0,0.5)");
      cc.fillStyle = vg2;
      cc.fillRect(0, 0, VW, VH);
    }
    vigCv = { cv: c, w: VW, h: VH };
  }
  if (vigCv.cv) ctx.drawImage(vigCv.cv, 0, 0, VW, VH);

  // 🌙 noc - celá louka se přelije modravou tmou (přes den nic)
  if (g.night) {
    ctx.fillStyle = "rgba(12,18,52,0.42)";
    ctx.fillRect(0, 0, VW, VH);
  }
  // 🌅 svítání a soumrak - teplý oranžový nádech kolem přechodu dne a noci
  const dayPh = g.time % 600;
  if (!g.night && (dayPh > 540 || dayPh < 60)) {
    const tw = Math.min(1, (dayPh > 540 ? 600 - dayPh : dayPh) / 60);
    ctx.fillStyle = `rgba(251,146,60,${(0.15 * (1 - tw)).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  // 🌦️ počasí na obrazovce: déšť, bouřka (i záblesk blesku), vítr nese listí
  // nástup i konec počasí má ~2 s crossfade, žádné střihy nasucho
  if (g.weather === "rain" || g.weather === "storm") {
    const wf = Math.max(0, Math.min(1, (25 - g.weatherT) / 2, g.weatherT / 2));
    if (wf > 0.02) {
    ctx.fillStyle = `rgba(30,58,90,${(0.16 * wf).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
    ctx.strokeStyle = `rgba(148,197,255,${(0.5 * wf).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    const drops = g.weather === "storm" ? 70 : 46;
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const rx = (i * 127.3 + g.gtime * 340) % (VW + 60) - 30;
      const ry = (i * 83.7 + g.gtime * 640) % (VH + 40) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 3 - Math.cos(g.windA) * 5, ry + 13);
    }
    ctx.stroke();
    if (g.weather === "storm" && g.windT > 1.15) {
      ctx.fillStyle = `rgba(255,255,255,${((g.windT - 1.15) * 2.2 * wf).toFixed(3)})`;
      ctx.fillRect(0, 0, VW, VH);
    }
    }
  } else if (g.weather === "wind") {
    const wf = Math.max(0, Math.min(1, (25 - g.weatherT) / 2, g.weatherT / 2));
    if (wf > 0.02) {
    for (let i = 0; i < 16; i++) {
      const lx = (i * 211.7 + g.gtime * 160 * Math.cos(g.windA) + 800) % (VW + 80) - 40;
      const ly = (i * 137.3 + g.gtime * 160 * Math.sin(g.windA) + 800) % (VH + 80) - 40;
      ctx.fillStyle = i % 3 === 0 ? `rgba(134,239,172,${0.6 * wf})` : `rgba(253,230,138,${0.55 * wf})`;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(g.windA + Math.sin(g.gtime * 4 + i) * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, 5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    }
  }
  // 🌅 v1.27 GFX: denní cyklus - louka se pomalu prohřívá a zase chladne
  {
    const dayT = 0.5 + 0.5 * Math.sin(g.gtime * 0.021);
    ctx.fillStyle = `rgba(255,190,90,${(0.035 * dayT).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
    ctx.fillStyle = `rgba(110,150,255,${(0.035 * (1 - dayT)).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  // 🩸 krvavý měsíc - celá louka zčervená a pulzuje
  if (g.bloodMoon) {
    const bp = 0.5 + 0.5 * Math.sin(g.gtime * 3);
    ctx.fillStyle = `rgba(190,20,30,${(0.09 + 0.05 * bp).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }

  // ⚠️ nízké HP - rudá pulzující vinětace (srdce ti buší) - gradient z cache
  const hpFrac = h.hp / h.maxHp;
  if (hpFrac < 0.35) {
    // 💓 puls vinětace kopíruje skutečný tlukot srdce z hudby
    const hb = AC && g.opts.snd ? Math.max(0, 1 - (performance.now() - musThumpAt) / Math.max(240, musStepDur * 8 * 1000)) : 0;
    const pulse = 0.14 + 0.22 * (hb > 0 ? hb : 0.5 + 0.5 * Math.sin(g.gtime * 6));
    ctx.globalAlpha = pulse * (1 - hpFrac / 0.35);
    ctx.fillStyle = fxCache.lg!;
    ctx.fillRect(0, 0, VW, VH);
    ctx.globalAlpha = 1;
  }

  // 🏆 zlatý záblesk po položení bosse - přejede přes obrazovku a plynule vyprchá
  if (g.goldFlash > 0) {
    ctx.fillStyle = `rgba(253,230,138,${(0.38 * g.goldFlash).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }

  // 👹 červený záblesk při spawnu bosse - „teď už je po tobě"
  if (g.dreadFlash > 0) {
    ctx.fillStyle = `rgba(153,27,27,${(0.42 * g.dreadFlash).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }

  // 🥁 beat puls - okraje obrazovky jiskří v rytmu kopáku (jen když se to rozjede)
  const beatP = AC && g.opts.snd ? Math.max(0, 1 - (performance.now() - musKickAt) / 480) : 0;
  const songIsBoss = musSong === SONG_BOSS || musSong === SONG_FINAL;
  const hypeAmt = Math.min(1, g.combo / 12);
  if (beatP > 0 && (hypeAmt >= 0.3 || songIsBoss || g.enemies.length > 18)) {
    ctx.globalAlpha = 0.15 * beatP * Math.max(hypeAmt, songIsBoss ? 1 : 0.4);
    ctx.fillStyle = fxCache.gl!;
    ctx.fillRect(0, 0, VW, VH);
    ctx.globalAlpha = 1;
  }

  // 💨 speed lines - při vysokém kombu se rozeběhne zlatý vír čar k okrajům
  const hypeA = Math.min(1, Math.max(0, (g.combo - 8) / 12));
  if (hypeA > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(253,224,71,1)";
    ctx.lineWidth = 2;
    const cx = VW / 2;
    const cy = VH / 2;
    const mx = Math.max(VW, VH);
    for (let i = 0; i < 14; i++) {
      const a = i * 0.449 + Math.floor(g.gtime * 9) * 0.313;
      const r0 = mx * (0.36 + 0.1 * (((i * 37) + Math.floor(g.gtime * 13) * 11) % 10) / 10);
      const r1 = r0 + 60 + 90 * (((i * 53) + Math.floor(g.gtime * 17)) % 12) / 12;
      ctx.globalAlpha = hypeA * 0.22 * (0.35 + 0.65 * (((i * 7) + Math.floor(g.gtime * 15)) % 10) / 10);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 📣 toast s názvem skladby - když se track přepne, chvíli se ukáže nahoře
  const musToastAge = performance.now() - musToastAt;
  if (musToast && musToastAge < 3400 && g.running && !g.over) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (3400 - musToastAge) / 600, musToastAge / 220);
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    const tw = ctx.measureText(`🎵 ${musToast}`).width + 26;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(VW / 2 - tw / 2, 66, tw, 22);
    ctx.fillStyle = "#fde68a";
    ctx.fillText(`🎵 ${musToast}`, VW / 2, 81);
    ctx.restore();
  }

  // 📣 boss intro banner - první vteřiny se jméno bosse rozezní nad arénou
  if (g.bossIntroT > 0) {
    const bf = 1 - g.bossIntroT / 2.6;
    const bal = Math.min(1, bf * 4) * Math.min(1, g.bossIntroT / 0.6);
    const bsc = 0.8 + 0.2 * Math.min(1, bf * 3);
    const bwd = Math.min(340, VW * 0.92);
    ctx.save();
    ctx.translate(VW / 2, VH * 0.3);
    ctx.scale(bsc, bsc);
    ctx.globalAlpha = bal;
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(-bwd / 2, -26, bwd, 52);
    ctx.strokeStyle = "rgba(248,113,113,0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-bwd / 2, -26, bwd, 52);
    ctx.fillStyle = "#fecaca";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`⚠️ ${g.bossIntroName}!`, 0, 7);
    ctx.restore();
  }

  // 💀 smrt hrdiny - svět pomalu ztmavne do obrazovky konce
  if (g.over) {
    ctx.fillStyle = `rgba(0,0,0,${(0.55 * g.overT).toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }

  // 🌌 v1.19 vinjeta - jemné ztmavení rohu, louka vypadá filmověji
  if (!vigCache || vigCache.w !== VW || vigCache.h !== VH) {
    const vig = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.44, VW / 2, VH / 2, Math.hypot(VW, VH) / 2);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(5,10,7,0.42)");
    vigCache = { g: vig, w: VW, h: VH };
  }
  ctx.fillStyle = vigCache.g;
  ctx.fillRect(0, 0, VW, VH);

  // boss HP bar nahoře
  let boss: Enemy | null = null;
  for (const e of g.enemies) {
    if (!e.dead && e.boss) {
      boss = e;
      break;
    }
  }
  if (boss) {
    const bcfg = HUD_LIVE.boss || {};
    const bsc = bcfg.s || 1;
    const bw = Math.min(300, VW * 0.5) * bsc;
    const bx = bcfg.x != null ? bcfg.x * VW : (VW - bw) / 2;
    const by = bcfg.y != null ? bcfg.y * VH : MM_Y + 2;
    const bhh = 15 * bsc;
    // 🖤 placka s tmavým hlubokým lemem (v1.19: pozici a velikost řídí editor HUD)
    ctx.fillStyle = "rgba(6,10,16,0.78)";
    ctx.fillRect(bx - 10 * bsc, by - 8 * bsc, bw + 20 * bsc, bhh + 22 * bsc);
    ctx.strokeStyle = boss.final ? "rgba(248,113,113," + (0.4 + 0.3 * Math.sin(g.gtime * 6)).toFixed(2) + ")" : "rgba(250,204,21,0.5)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bx - 10 * bsc, by - 8 * bsc, bw + 20 * bsc, bhh + 22 * bsc);
    ctx.fillStyle = "#160f14";
    ctx.fillRect(bx, by, bw, bhh);
    const grB = ctx.createLinearGradient(0, by, 0, by + bhh);
    grB.addColorStop(0, hsla(boss.hue, 92, 64, 1));
    grB.addColorStop(1, hsla(boss.hue, 88, 40, 1));
    ctx.fillStyle = grB;
    ctx.fillRect(bx, by, bw * Math.max(0, boss.hp / boss.maxHp), bhh);
    if (boss.hp > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(bx, by + 1.5, bw * Math.max(0, boss.hp / boss.maxHp), Math.max(1.5, bhh * 0.2));
    }
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bhh);
    // ⚔️ dělící čárky fází - vidíš, kde aktuální fáze končí
    const nph = boss.final ? 4 : 2;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 1;
    for (let pi = 1; pi < nph; pi++) {
      const px = bx + bw * (1 - pi / nph);
      ctx.beginPath();
      ctx.moveTo(px, by);
      ctx.lineTo(px, by + bhh);
      ctx.stroke();
    }
    ctx.font = "bold " + Math.max(9, 10 * bsc) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.85)";
    ctx.fillText(boss.final ? "☠️ FINÁLNÍ BOSS" : "💀 BOSS", bx + bw / 2 + 0.8, by + bhh * 0.78);
    ctx.fillStyle = "#fff";
    ctx.fillText(boss.final ? "☠️ FINÁLNÍ BOSS" : "💀 BOSS", bx + bw / 2, by + bhh * 0.72);
    // 🗼 kam boss táhne - indikátor směru na hrad (v1.16 už žádný časový limit)
    ctx.font = "bold " + Math.max(10, 12 * bsc) + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(g.classic ? "🌾" : "🏰", bx + 4 * bsc, by + bhh + 16 * bsc);
    // ⚔️ aktuální fáze
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText("FÁZE " + boss.phase + "/" + (boss.final ? 4 : 2), bx + bw - 4 * bsc, by + bhh + 16 * bsc);
  }
  // virtuální joystick
  if (joy.id !== null && joy.active) {
    const jr = JOY_R;
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.arc(joy.ax, joy.ay, jr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joy.ax, joy.ay, jr, 0, Math.PI * 2);
    ctx.stroke();
    const jdx = joy.x - joy.ax;
    const jdy = joy.y - joy.ay;
    const jd = Math.sqrt(jdx * jdx + jdy * jdy);
    const kd = Math.min(jd, jr);
    const kx = jd > 0 ? joy.ax + (jdx / jd) * kd : joy.ax;
    const ky = jd > 0 ? joy.ay + (jdy / jd) * kd : joy.ay;
    ctx.fillStyle = "rgba(52,211,153,0.55)";
    ctx.beginPath();
    ctx.arc(kx, ky, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(kx, ky, 20, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 🧭 indikátory mimo obrazovku - šipky k bosům, bednám a mini-bossům
  {
    const cx0 = VW / 2;
    const cy0 = VH / 2;
    const mr = Math.min(VW, VH) * 0.36;
    const inds: { x: number; y: number; emoji: string; col: string; prio: number }[] = [];
    const addInd = (x: number, y: number, emoji: string, col: string, prio: number) => {
      if (Math.hypot(x - h.x, y - h.y) < mr + 60) return; // na obrazovce - nepotřebuješ šipku
      inds.push({ x, y, emoji, col, prio });
    };
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (e.boss) addInd(e.x, e.y, "☠️", "#c084fc", 0);
      else if (e.minib) addInd(e.x, e.y, "🌟", "#fbbf24", 1);
    }
    for (const c of g.crates) addInd(c.x, c.y, "📦", "#fbbf24", 2);
    // ⚠️ prioritizace: boss > mini-boss > bedna - šipek je max 6, slabší cíl se zahodí
    const show = inds.sort((a, b) => a.prio - b.prio).slice(0, 6);
    for (let ii = 0; ii < show.length; ii++) {
      const ind = show[ii];
      // šipky u stejného okraje se rozeznou od sebe, ať se nepřekrývají
      const a = Math.atan2(ind.y - h.y, ind.x - h.x) + (ii % 2 === 0 ? 1 : -1) * Math.floor((ii + 1) / 2) * 0.13;
      const ix = cx0 + Math.cos(a) * mr;
      const iy = cy0 + Math.sin(a) * mr;
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(a);
      ctx.fillStyle = "rgba(4,8,20,0.72)";
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ind.col;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.font = "11px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ind.emoji, ix, iy);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
    }
  }

  // 🗺️ minimapa - vždy pod HUD lištou, při bossovi ještě pod boss barem, ať se nikdy nic nepřekrývá
  // 🗺️ v1.19: pozici a velikost minimapy řídí editor HUD, výchozí = podstatnější dřívější
  const mcfg = HUD_LIVE.mini || {};
  const ms = Math.min(110, Math.round(VH * 0.17)) * (mcfg.s || 1);
  const mx = mcfg.x != null ? mcfg.x * VW : VW - ms - 14;
  const my = mcfg.y != null ? mcfg.y * VH : MM_Y + (boss ? 28 : 2);
  ctx.fillStyle = "rgba(4,8,20,0.75)";
  ctx.fillRect(mx, my, ms, ms);
  ctx.strokeStyle = "rgba(148,163,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, ms, ms);
  const kx = ms / ARENA_W;
  const ky = ms / ARENA_H;
  for (const e of g.enemies) {
    ctx.fillStyle = e.boss ? "#c084fc" : e.elite ? "#fde047" : e.minib ? "#fbbf24" : "rgba(248,113,113,0.9)";
    ctx.beginPath();
    ctx.arc(mx + e.x * kx, my + e.y * ky, e.boss ? 4.5 : e.elite ? 3.5 : e.minib ? 3.5 : e.big ? 3 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // 🏰 hrad na minimapě - zlatý pás přes celou pravou stranu, brána hledí na západ
  if (!g.classic) {
    ctx.fillStyle = "#fcd34d";
    ctx.fillRect(mx + CASTLE_FRONT * kx, my + 1, ARENA_W * kx - CASTLE_FRONT * kx, ms - 2);
  }
  // 🗼 strážní věže na minimapě - plná oranžová tečka, rozpadlina jen tenký obrys
  for (const tw of g.towers) {
    const tx = mx + tw.x * kx;
    const ty = my + tw.y * ky;
    if (tw.tier > 0 && tw.hp > 0) {
      ctx.fillStyle = "#fb923c";
      ctx.fillRect(tx - 2, ty - 4, 4, 8);
    } else {
      ctx.strokeStyle = "rgba(251,146,60,0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // 📦 bedny a ⚙️ turetky na minimapě
  ctx.fillStyle = "#fbbf24";
  for (const c of g.crates) {
    ctx.fillRect(mx + c.x * kx - 1.5, my + c.y * ky - 1.5, 3, 3);
  }
  ctx.fillStyle = "#7dd3fc";
  for (const tu of g.turrets) {
    ctx.fillRect(mx + tu.x * kx - 1.5, my + tu.y * ky - 1.5, 3, 3);
  }
  // 👥 spoluhráči na minimapě (žlutí živí, šedí padlí)
  for (const pl of g.players) {
    if (pl.local || !pl.ready) continue;
    ctx.fillStyle = pl.alive ? "#fbbf24" : "#666";
    ctx.beginPath();
    ctx.arc(mx + pl.hero.x * kx, my + pl.hero.y * ky, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#34d399";
  ctx.beginPath();
  ctx.arc(mx + h.x * kx, my + h.y * ky, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 🧭 směrová šipka - kam se hrdina dívá
  ctx.beginPath();
  ctx.moveTo(mx + h.x * kx + Math.cos(h.angle) * 7, my + h.y * ky + Math.sin(h.angle) * 7);
  ctx.lineTo(mx + h.x * kx + Math.cos(h.angle + 2.5) * 3.5, my + h.y * ky + Math.sin(h.angle + 2.5) * 3.5);
  ctx.lineTo(mx + h.x * kx + Math.cos(h.angle - 2.5) * 3.5, my + h.y * ky + Math.sin(h.angle - 2.5) * 3.5);
  ctx.closePath();
  ctx.fillStyle = "rgba(52,211,153,0.9)";
  ctx.fill();
  // 📷 obdélník výřezu kamery - vidíš, kolik mapy máš v zorném poli
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + (h.x - VW / 2) * kx, my + (h.y - VH / 2) * ky, VW * kx, VH * ky);
  // 🏟️ (v1.16: kruh boss-arény už se na minimapě nekreslí)
}

// karta upgradu s barevnou raritou
function UpgradeCard(props: { u: Upgrade; onPick: (u: Upgrade) => void }) {
  const u = props.u;
  const ri = RARITY_INFO[u.rarity] || RARITY_INFO[0];
  return (
    <button
      onClick={() => props.onPick(u)}
      className="ltp-ucard ltp-sheen flex flex-row items-center gap-3 rounded-2xl border-2 p-2 text-left sm:flex-col sm:items-center sm:gap-2 sm:p-4 sm:text-center"
      style={{
        borderColor: ri.color,
        boxShadow: `0 8px 26px rgba(0,0,0,.5), 0 0 20px ${ri.color}55`,
        background:
          u.rarity >= 6
            ? "linear-gradient(135deg, rgba(244,114,182,0.30), rgba(139,92,246,0.30), rgba(56,189,248,0.30), rgba(74,222,128,0.30), rgba(250,204,21,0.30))"
            : `linear-gradient(to bottom right, ${ri.color}33, rgba(255,255,255,0.04))`,
      }}
    >
      <span className="text-2xl sm:text-3xl">{u.emoji}</span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[9px] font-bold tracking-widest" style={{ color: ri.color }}>
          {u.rarity >= 5 ? `✨ ${ri.label}` : ri.label}
        </span>
        <span className="text-sm font-bold text-amber-200">{u.name}</span>
        <span className="text-xs text-white/70">{u.desc}</span>
      </span>
    </button>
  );
}

// 🧪 sandbox karta - tap = 1×, podržení = opakování; při scrollu se nic neaplikuje
function SbxCard(props: { u: Upgrade; onPick: (u: Upgrade) => void }) {
  const u = props.u;
  const ri = RARITY_INFO[u.rarity] || RARITY_INFO[0];
  const repRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const stop = () => {
    if (repRef.current) {
      clearInterval(repRef.current);
      repRef.current = null;
    }
    if (holdRef.current) {
      clearTimeout(holdRef.current);
      holdRef.current = null;
    }
  };
  useEffect(() => stop, []);
  const start = (e: React.PointerEvent) => {
    stop();
    pressRef.current = { x: e.clientX, y: e.clientY, moved: false };
    // opakování až po 170 ms podržení - krátký tah je scroll, ne použití
    holdRef.current = setTimeout(() => {
      holdRef.current = null;
      if (!pressRef.current || pressRef.current.moved) return;
      props.onPick(u);
      repRef.current = setInterval(() => props.onPick(u), 220);
    }, 170);
  };
  const move = (e: React.PointerEvent) => {
    const st = pressRef.current;
    if (!st || st.moved) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (dx * dx + dy * dy > 144) {
      st.moved = true;
      stop();
    }
  };
  const up = () => {
    const st = pressRef.current;
    const held = !!repRef.current || holdRef.current === null;
    stop();
    pressRef.current = null;
    // rychlý tap bez pohybu = jednorázové použití
    if (st && !st.moved && !held) props.onPick(u);
  };
  return (
    <button
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={up}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(ev) => ev.preventDefault()}
      className="ltp-ucard ltp-sheen flex flex-row items-center gap-3 rounded-2xl border-2 p-2 text-left sm:flex-col sm:items-center sm:gap-2 sm:p-4 sm:text-center"
      style={{
        borderColor: ri.color,
        boxShadow: `0 8px 26px rgba(0,0,0,.5), 0 0 20px ${ri.color}55`,
        background:
          u.rarity >= 6
            ? "linear-gradient(135deg, rgba(244,114,182,0.30), rgba(139,92,246,0.30), rgba(56,189,248,0.30), rgba(74,222,128,0.30), rgba(250,204,21,0.30))"
            : `linear-gradient(to bottom right, ${ri.color}33, rgba(255,255,255,0.04))`,
      }}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl sm:h-14 sm:w-14 sm:text-4xl"
        style={{
          background: `radial-gradient(circle at 35% 30%, ${ri.color}66, rgba(0,0,0,.5))`,
          boxShadow: `inset 0 0 0 1.5px ${ri.color}aa, 0 0 14px ${ri.color}55`,
        }}
      >
        {u.emoji}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[9px] font-bold tracking-widest" style={{ color: ri.color }}>
          {u.rarity >= 5 ? `✨ ${ri.label}` : ri.label}
        </span>
        <span className="text-sm font-extrabold text-amber-100 sm:text-base">{u.name}</span>
        <span className="text-xs text-white/70">{u.desc}</span>
        <span className="mt-0.5 w-fit rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-1.5 py-px text-[8px] font-bold text-fuchsia-200">
          {trk("sbx_hold")}
        </span>
      </span>
    </button>
  );
}

// 🌳 strom dovedností - vizuální strom: boxy spojené čarami, klik = koupě
// 🌳 v1.14: přerenderovaný strom - organické kmenové linky, svítící orby s pipsy,
// stavy locked/open/affordable/maxed, zlaté speciály jako karty
function SkillTree(props: { meta: Meta; onBuy: (id: string) => void }) {
  const meta = props.meta;
  const lvl = (id: string) => meta.tree?.[id] || 0;
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="ltp-glass rounded-xl border border-lime-400/40 bg-lime-500/15 px-4 py-1.5 text-sm font-bold text-lime-200 sm:text-base">
          🌱 {meta.pts} {trk("seeds")}
        </span>
        <span className="ltp-glass rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-1.5 text-sm font-bold text-amber-200 sm:text-base">
          👑 {meta.crowns || 0}
        </span>
      </div>
      <div className="ltp-tree relative mx-auto h-[640px] w-full max-w-[480px]">
        <span className="pointer-events-none absolute left-3 top-3 select-none text-2xl opacity-10">🌿</span>
        <span className="pointer-events-none absolute bottom-3 right-3 select-none text-2xl opacity-10">🍃</span>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 480 640" preserveAspectRatio="none">
          <defs>
            <linearGradient id="ltbBark" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#39271a" />
              <stop offset="0.5" stopColor="#6d4b2c" />
              <stop offset="0.78" stopColor="#7f5b34" />
              <stop offset="1" stopColor="#46311f" />
            </linearGradient>
            <linearGradient id="ltbBarkOn" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#473220" />
              <stop offset="0.5" stopColor="#906032" />
              <stop offset="0.78" stopColor="#a97039" />
              <stop offset="1" stopColor="#54381f" />
            </linearGradient>
            <radialGradient id="ltbLeafA">
              <stop offset="0" stopColor="rgba(146,229,121,0.4)" />
              <stop offset="0.55" stopColor="rgba(74,190,90,0.22)" />
              <stop offset="1" stopColor="rgba(40,120,60,0)" />
            </radialGradient>
            <radialGradient id="ltbLeafB">
              <stop offset="0" stopColor="rgba(204,251,180,0.35)" />
              <stop offset="0.6" stopColor="rgba(124,214,110,0.18)" />
              <stop offset="1" stopColor="rgba(60,140,80,0)" />
            </radialGradient>
            <radialGradient id="ltbGlow">
              <stop offset="0" stopColor="rgba(217,249,157,0.35)" />
              <stop offset="1" stopColor="rgba(217,249,157,0)" />
            </radialGradient>
            <radialGradient id="ltbDirt" cx="0.5" cy="1" r="1">
              <stop offset="0" stopColor="#2f4d27" />
              <stop offset="0.45" stopColor="#1b3120" />
              <stop offset="1" stopColor="#0c1a11" />
            </radialGradient>
            <linearGradient id="ltbSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0b1836" />
              <stop offset="0.45" stopColor="#122a46" />
              <stop offset="0.8" stopColor="#123329" />
              <stop offset="1" stopColor="#1e3c2a" />
            </linearGradient>
            <radialGradient id="ltbSun" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="rgba(198,249,140,0.55)" />
              <stop offset="1" stopColor="rgba(198,249,140,0)" />
            </radialGradient>
          </defs>
          {/* 🌌 v1.19 strom hodně dostal na krásu: noční obloha, hvězdy, hora v dáli, měsíční svit */}
          <rect x="0" y="0" width="480" height="640" fill="url(#ltbSky)" />
          <circle cx="372" cy="74" r="130" fill="url(#ltbSun)" opacity="0.55" />
          <circle cx="372" cy="74" r="17" fill="rgba(230,255,190,0.92)" />
          <circle cx="372" cy="74" r="26" fill="rgba(230,255,190,0.18)" />
          {[[38,54,1.5],[92,110,1],[150,42,1.8],[210,88,1.2],[248,60,1.5],[296,126,1],[330,38,1.6],[58,168,1.1],[412,72,1.3],[438,150,1],[124,208,0.9],[376,210,1.1],[46,268,1.2],[22,364,1],[452,258,1.4],[26,130,1.3],[300,310,1.2]].map((s, si) => (
            <circle key={"star_" + si} className="ltp-tstar" cx={s[0]} cy={s[1]} r={s[2]} style={{ animationDelay: ((si * 0.47) % 3.4).toFixed(2) + "s" }} />
          ))}
          <path d="M0 300 Q 90 216 190 284 Q 300 216 400 296 Q 452 260 480 292 L480 640 L0 640 Z" fill="#0f2417" opacity="0.72" />
          <path d="M0 372 Q 120 320 240 366 Q 360 322 480 380 L480 640 L0 640 Z" fill="#16301f" opacity="0.85" />
          <ellipse cx="240" cy="452" rx="300" ry="54" fill="rgba(148,197,164,0.10)" />
          {/* zem, tráva, kořeny, kmen */}
          <ellipse cx="240" cy="647" rx="320" ry="30" fill="url(#ltbDirt)" />
          <path d="M234 640 C226 646 213 649 198 648 C213 641 224 634 232 625 Z" fill="#4a3521" />
          <path d="M246 640 C254 646 267 649 282 648 C267 641 256 634 248 625 Z" fill="#4a3521" />
          <path d="M120 637 q3 -13 7 -15 M131 638 q-1 -11 4 -15 M345 637 q3 -12 8 -14 M357 638 q-2 -10 2 -15 M205 633 q-13 -9 -15 -22 M284 634 q13 -8 16 -19 M389 644 q2 -10 6 -12 M96 645 q-1 -9 3 -12" className="ltp-tgrass" />
          <ellipse cx="163" cy="642" rx="7" ry="3" fill="#22331f" />
          <ellipse cx="330" cy="644" rx="6" ry="2.6" fill="#22331f" />
          <ellipse cx="272" cy="646" rx="5" ry="2.2" fill="#2b3d27" />
          <path d={TREE_TRUNK} className="ltp-tbark" />
          <ellipse cx="226" cy="622" rx="9" ry="5" fill="rgba(74,120,50,0.4)" />
          <ellipse cx="252" cy="630" rx="7" ry="4" fill="rgba(74,120,50,0.3)" />
          {/* svatozář za kořenem */}
          <circle cx="240" cy="512" r="66" fill="url(#ltbGlow)" />
          <ellipse cx="240" cy="518" rx="54" ry="15" className="ltp-trune" />
          <ellipse cx="240" cy="518" rx="78" ry="21" className="ltp-trune is-outer" />
          {/* koruna - velká listná hmota + polštáře u špiček výhonků */}
          <ellipse cx="240" cy="120" rx="225" ry="110" fill="url(#ltbLeafA)" opacity="0.55" />
          <ellipse cx="140" cy="88" rx="125" ry="64" fill="url(#ltbLeafB)" opacity="0.6" />
          <ellipse cx="345" cy="100" rx="120" ry="62" fill="url(#ltbLeafB)" opacity="0.55" />
          {TREE_TOPS.map((tp, i) => (
            <ellipse key={"leaf_" + i} cx={tp.x} cy={tp.y} rx={tp.rx} ry={tp.rx * 0.76} fill={tp.g ? "url(#ltbLeafA)" : "url(#ltbLeafB)"} />
          ))}
          {/* dřevěné větve - kuželové, tloušťka podle hloubky */}
          {TREE_EDGES.map((e) => {
            const cl = lvl(e.id);
            const pb = lvl(e.pid) > 0;
            return <path key={"wd_" + e.id} d={e.wood} className={"ltp-twood" + (cl > 0 ? " is-on" : pb ? " is-ready" : " is-lock")} />;
          })}
          {/* tekoucí šťáva po odkrytých větvích */}
          {TREE_EDGES.map((e) => (lvl(e.pid) > 0 ? <path key={"sap_" + e.id} d={e.sap} className={"ltp-tsap" + (lvl(e.id) > 0 ? "" : " is-ready")} /> : null))}
          {/* rozptýlené listí a světlušky */}
          {TREE_FLECKS.map((f, i) => (
            <circle key={"fleck_" + i} cx={f[0]} cy={f[1]} r={f[2]} fill={i % 3 === 0 ? "rgba(217,249,157,0.3)" : "rgba(134,239,172,0.22)"} />
          ))}
          {TREE_FLIES.map((f, i) => (
            <circle key={"fly_" + i} className="ltp-tfly" cx={f[0]} cy={f[1]} r={2.1} style={{ animationDelay: (i * 0.55).toFixed(2) + "s" }} />
          ))}
        </svg>
        <span className="ltp-tleaf" style={{ left: "14%", animationDelay: "0s" }}>🍃</span>
        <span className="ltp-tleaf" style={{ left: "52%", animationDelay: "-3.6s" }}>🍂</span>
        <span className="ltp-tleaf" style={{ left: "81%", animationDelay: "-7.2s" }}>🍃</span>
        {TREE_NODES.map((tn) => {
          const l = lvl(tn.id);
          const maxed = l >= tn.max;
          const parOk = !tn.parent || lvl(tn.parent) > 0;
          const cost = treeCost(tn, l);
          const canBuy = parOk && !maxed && meta.pts >= cost;
          const state = maxed ? "is-max" : canBuy ? "is-buy" : parOk ? "is-open" : "is-lock";
          return (
            <div key={tn.id} className={"ltp-tnode " + state} style={{ left: `${tn.pos[0]}%`, top: `${tn.pos[1]}%` }}>
              <div className={"ltp-torb" + (tn.id === "t_str" ? " ltp-troot" : "")}>
                <span className="ltp-temoji">{maxed ? "✨" : tn.emoji}</span>
                <span className="ltp-tper">{maxed ? "MAX" : tn.per}</span>
                {!parOk && <span className="ltp-tlock">🔒</span>}
              </div>
              <div className="ltp-tpips">
                {Array.from({ length: tn.max }).map((_, i) => (
                  <i key={i} className={"ltp-tpip" + (i < l ? " is-on" : "")} />
                ))}
              </div>
              <p className="ltp-tname">{tn.name}</p>
              <button
                onClick={() => props.onBuy(tn.id)}
                disabled={!canBuy}
                className="ltp-tbuy"
              >
                {maxed ? "✓" : !parOk ? "🔒" : "🌱 " + cost}
              </button>
            </div>
          );
        })}
      </div>
      {/* ✨ speciální upgrady za 👑 koruny z finálních bossů - zlaté karty */}
      <div className="grid w-full max-w-3xl grid-cols-2 gap-2 sm:grid-cols-5">
        {TREE_SPECIALS.map((tn) => {
          const sl = lvl(tn.id);
          const smaxed = sl >= tn.max;
          const cc = tn.crownCost || 1;
          const scan = !smaxed && (meta.crowns || 0) >= cc;
          return (
            <div key={tn.id} className={"ltp-scard" + (smaxed ? " is-max" : "")}>
              <span className="text-2xl leading-none">{smaxed ? "✨" : tn.emoji}</span>
              <p className="ltp-sname">{tn.name}</p>
              <p className="ltp-sper">{tn.per}</p>
              <button
                onClick={() => props.onBuy(tn.id)}
                disabled={!scan}
                className={"ltp-sbuy" + (scan ? "" : " is-off")}
              >
                {smaxed ? trk("tree_max") : "👑 " + cc}
              </button>
            </div>
          );
        })}
      </div>
      <p className="max-w-md text-center text-[10px] leading-snug text-white/55 sm:text-[11px]">
        {trk("tree_note")}
      </p>
      <p className="max-w-md text-center text-[10px] leading-snug text-amber-200/70 sm:text-[11px]">
        {trk("specials_note")}
      </p>
    </>
  );
}

function LoukaTisicePriser() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game>(initGame());
  const keysRef = useRef<Record<string, boolean>>({});
  const dashRef = useRef(false);
  const joyRef = useRef<Joy>({ id: null, active: false, ax: 0, ay: 0, x: 0, y: 0 });

  const [ui, setUi] = useState({
    level: 1,
    xp: 0,
    need: 24,
    kills: 0,
    hp: 100,
    maxHp: 100,
    chp: 900,
    cmax: 900,
    classic: false,
    coins: 0,
    dead: 0,
    twLabel: "",
    twKind: "",
    dash: 0,
    time: 0,
    paused: false,
    weapons: "",
    dmg: 1,
    fire: 1,
    spd: 1,
    crit: 0,
    home: 0,
    arm: 0,
    ls: 0,
    ms: 0,
    bk: 0,
    night: false,
    weather: "",
    combo: 0,
    ult: 0,
    ultMax: 30,
    invuln: 0,
    slowT: 0,
    poisT: 0,
  });
  // 🎨 v1.19 EDITOR HUD - pozice a velikosti prvků rozhraní + samotný režim úprav
  const [hudCfg, setHudCfg] = useState<Record<string, HudPos>>(() => loadHud());
  const [hudEdit, setHudEdit] = useState(false);
  const [hudSel, setHudSel] = useState("bars");
  const hudDrag = useRef<{ id: string; sx: number; sy: number; bx: number; by: number } | null>(null);
  const [upgrades, setUpgrades] = useState<Upgrade[] | null>(null);
  const [crate, setCrate] = useState<Upgrade[] | null>(null);
  const [over, setOver] = useState<null | { level: number; kills: number; time: number; earned: number }>(null);
  const [started, setStarted] = useState(false);
  const [best, setBest] = useState(0);
  const [isTouch, setIsTouch] = useState(false);
  // 🖥️ v1.30: celá obrazovka - na PC i na mobilu na šířku schová lišty prohlížeče
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const sync = () => setIsFs(!!(document as any).fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFs = useCallback(() => {
    try {
      const d = document as any;
      const el = document.documentElement as any;
      if (!d.fullscreenElement && !d.webkitFullscreenElement) {
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } else if (d.exitFullscreen) d.exitFullscreen();
      else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
    } catch {}
  }, []);
  const [clsSel, setClsSel] = useState("archer");
  const [sandboxSel, setSandboxSel] = useState(false);
  const [menuTab, setMenuTab] = useState<"cls" | "mp" | "board" | "tree" | "more">("cls");
  // 🔄 restart hry - potvrzení 0..2 (třikrát kliknout) + krátké "hotovo" hlášení
  const [resetStep, setResetStep] = useState(0);
  const [resetDone, setResetDone] = useState(false);
  // 🏆 zápis do žebříčku: modal se jménem, uložená hodnota a příznak „už zapsáno"
  const [askName, setAskName] = useState(false);
  const [nameVal, setNameVal] = useState("");
  const [nameSaved, setNameSaved] = useState(false);
  const [boardClearConfirm, setBoardClearConfirm] = useState(false);
  // 💾 v1.27: import kódu postavy + hlášení po akci
  const [saveIn, setSaveIn] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  // 🥇 v1.27: filtr žebříčku ("" = vše, "c:id" = classa, "d:n" = obtížnost)
  const [boardFilter, setBoardFilter] = useState("");
  // 🌍 online žebříček - řádky ze serveru + stav (local = bez serveru, loading, online, offline)
  const [lbRows, setLbRows] = useState<ScoreEntry[] | null>(null);
  const [lbStatus, setLbStatus] = useState<"local" | "loading" | "online" | "offline">("loading");
  const [sbx, setSbx] = useState<Upgrade[] | null>(null);
  const [sbxMsg, setSbxMsg] = useState("");
  const [meta, setMeta] = useState<Meta>(() => loadMeta());
  // 👥 MULTIPLAYER: UI místnosti, kód pro připojení a callback herních zpráv
  const [mpUiState, setMpUi] = useState<{ role: string; code: string; status: string; players: { id: string; name: string; cls: string; local: boolean }[] }>({ role: "off", code: "", status: "", players: [] });
  const [mpJoinCode, setMpJoinCode] = useState("");
  const [mpCopied, setMpCopied] = useState(false);
  const mpGameCbRef = useRef<(m: any) => void>((m: any) => {});
  const [shop, setShop] = useState(false);
  // ⚖️ obtížnost, 🐾 mazlíček, 📅 denní výzva, 💰 otevřený obchod
  const [diffSel, setDiffSel] = useState(1);
  const [dailyRun, setDailyRun] = useState(false);
  // 😱 dvojité potvrzení ukončení runu (nechceme nechtěné kliky)
  const [confirmQuit, setConfirmQuit] = useState(false);
  // 🌍 jazyk rozhraní (🇨🇿/🇬🇧/🇵🇱) - perzistuje se do mety
  const [lang, setLang] = useState<string>(meta.lang || "cs");
  const changeLang = (id: string) => {
    CUR_LANG = id;
    setLang(id);
    setMeta((m) => {
      const nm = { ...m, lang: id };
      saveMeta(nm);
      return nm;
    });
  };

  const pickUpgrades = useCallback((g: Game): Upgrade[] => {
    const avail = UPGRADE_POOL.filter((u) => upgradeAllowed(g, u)).slice();
    const out: Upgrade[] = [];
    // váhový losování - vzácnější rarity se objevují méně často
    while (out.length < 3 && avail.length > 0) {
      let total = 0;
      for (const u of avail) total += RARITY_WEIGHTS[u.rarity];
      let r = Math.random() * total;
      let idx = avail.length - 1;
      for (let i = 0; i < avail.length; i++) {
        r -= RARITY_WEIGHTS[avail[i].rarity];
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      const pick = avail.splice(idx, 1)[0];
      out.push(pick.id.startsWith("w_") ? describeWeapon(g, pick.id.slice(2), pick) : pick);
    }
    return out;
  }, []);

  // bedna z bosse - 5 karet se zvýšenou šancí na vzácné rarity
  const pickCrateUpgrades = useCallback((g: Game): Upgrade[] => {
    const avail = UPGRADE_POOL.filter((u) => upgradeAllowed(g, u)).slice();
    const w = [15, 40, 60, 55, 40, 16, 6];
    const out: Upgrade[] = [];
    while (out.length < 5 && avail.length > 0) {
      let total = 0;
      for (const u of avail) total += w[u.rarity];
      let r = Math.random() * total;
      let idx = avail.length - 1;
      for (let i = 0; i < avail.length; i++) {
        r -= w[avail[i].rarity];
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      const pick = avail.splice(idx, 1)[0];
      out.push(pick.id.startsWith("w_") ? describeWeapon(g, pick.id.slice(2), pick) : pick);
    }
    return out;
  }, []);

  const applyUpgrade = (u: Upgrade) => {
    const g = gameRef.current;
    playSfx(g, "click");
    u.apply(g);
    // 👥 host aplikuje kartu lokálně (ať změnu vidí hned) a potvrdí ji hostiteli
    if (MPNET.role === "guest") mpSend({ t: "upgk", id: u.id });
    g.pending -= 1;
    if (g.pending > 0) {
      setUpgrades(pickUpgrades(g));
    } else {
      setUpgrades(null);
      g.paused = false;
    }
  };

  const applyCrate = (u: Upgrade) => {
    const g = gameRef.current;
    playSfx(g, "click");
    u.apply(g);
    setCrate(null);
    g.paused = false;
  };

  // 👥 MULTIPLAYER: přepojení síťových zpráv do React stavu
  const mpNetToCards = (list: any[]): Upgrade[] => {
    const g = gameRef.current;
    return (list || []).map((c) => {
      const base = UPGRADE_POOL.find((u) => u.id === c.id);
      if (!base) return { id: c.id, emoji: c.emoji || "❓", name: c.name || "?", desc: c.desc || "", rarity: 0, apply: () => {} };
      if (c.id.startsWith("w_")) return describeWeapon(g, c.id.slice(2), base);
      return base;
    });
  };
  const mpOnGameMsg = (m: any) => {
    if (m.t === "go") {
      // 🚀 hostitel spustil run - host si postaví zrcadlovou kopii světa
      const g0 = initGame(m.cls || clsSel, false, { ...meta, classic: !!m.classic }, m.diff || 1);
      g0.mp = true;
      g0.mpRole = "guest";
      g0.players[0].id = MPNET.mySlot || "h";
      g0.players[0].name = meta.lastName || "Hráč";
      g0.running = true;
      gameRef.current = g0;
      joyRef.current = { id: null, active: false, ax: 0, ay: 0, x: 0, y: 0 };
      setOver(null);
      setUpgrades(null);
      setCrate(null);
      setSbx(null);
      setConfirmQuit(false);
      setStarted(true);
      addText(g0, g0.hero.x, g0.hero.y - 60, "👥 Multiplayer — přežijte spolu!", 130, 18);
    } else if (m.t === "upg") {
      const g = gameRef.current;
      if (g) g.paused = true;
      setUpgrades(mpNetToCards(m.cards));
    }
  };
  mpGameCbRef.current = mpOnGameMsg;
  useEffect(() => {
    MPNET.getGame = () => gameRef.current;
    MPNET.onUi = (u: any) => setMpUi(u);
    MPNET.onGame = (m: any) => mpGameCbRef.current(m);
    MPNET.pickUpgrades = (g: Game) => pickUpgrades(g);
    MPNET.pickCrate = (g: Game) => pickCrateUpgrades(g);
  }, []);


  // ⚙️ nastavení zvuku / třesení / čísel poškození - perzistuje se do mety
  const toggleOpt = (key: "snd" | "shk" | "nums") => {
    const g = gameRef.current;
    g.opts[key] = !g.opts[key];
    setMeta((m) => {
      const nm = { ...m, opts: { ...m.opts, [key]: g.opts[key] } };
      saveMeta(nm);
      return nm;
    });
  };

  // 🧪 sandbox - plný katalog upgradů bez omezení classy a bez XP
  const buildSandbox = useCallback((g: Game): Upgrade[] => {
    const out: Upgrade[] = [];
    for (const u of UPGRADE_POOL) {
      // ⚙️ respektuje pravidla classy (inženýr nemá zbraně, nemág nemá turetky atd.)
      if (!upgradeAllowed(g, u)) continue;
      out.push(u.id.startsWith("w_") ? describeWeapon(g, u.id.slice(2), u) : u);
    }
    return out;
  }, []);

  const sbxOpen = () => {
    const g = gameRef.current;
    g.paused = true;
    setSbxMsg("");
    setSbx(buildSandbox(g));
  };

  const sbxClose = () => {
    gameRef.current.paused = false;
    setSbx(null);
  };

  const sbxApply = (u: Upgrade) => {
    const g = gameRef.current;
    playSfx(g, "click");
    u.apply(g);
    // okamžitá viditelná zpětná vazba - text i na canvasu, i v panelu
    addText(g, g.hero.x, g.hero.y - 36, `${u.emoji} ${u.name}!`, 150, 16);
    burst(g, g.hero.x, g.hero.y, 10, 150, 150);
    setSbxMsg(`${trk("applied")} ${u.emoji} ${u.name}`);
    setSbx(buildSandbox(g));
  };

  const sbxBoss = (type = -1, final = false) => {
    spawnBoss(gameRef.current, type, final);
    setSbxMsg(`👑 Naspawnován boss${final ? " (FINÁLNÍ)" : ""}!`);
  };

  const sbxMini = (type = -1) => {
    spawnMini(gameRef.current, type);
    setSbxMsg(`🌟 Naspawnován mini-boss!`);
  };

  const sbxEnemy = (k: number) => {
    const g = gameRef.current;
    spawnEnemy(g, k);
    // viditelná zpětná vazba - efekt v místě spawnu i text u hrdiny
    const last = g.enemies[g.enemies.length - 1];
    if (last && last.kind === k) {
      burst(g, last.x, last.y, 10, last.hue, 150);
      addText(g, g.hero.x, g.hero.y - 36, `Spawn: ${SBX_ENEMIES[k] ? SBX_ENEMIES[k].emoji + " " + SBX_ENEMIES[k].name : "nepřítel"}!`, 150, 16);
      addText(g, last.x, last.y - last.r - 16, `${SBX_ENEMIES[k] ? SBX_ENEMIES[k].emoji + " " + SBX_ENEMIES[k].name : "!"}`, 220, 15);
    }
    setSbxMsg(`Spawn: ${SBX_ENEMIES[k] ? SBX_ENEMIES[k].emoji + " " + SBX_ENEMIES[k].name : "nepřítel"}! (zavři panel a uvidíš ho)`);
  };

  const sbxClear = () => {
    const g = gameRef.current;
    g.enemies.length = 0;
    g.telegraphs.length = 0;
    g.arena.active = false;
    setSbxMsg(trk("sbx_cleared"));
  };

  // speciální za 👑 korunu (jen 1×); předchůdce musí mít aspoň Lv 1
  const buyTree = (id: string) => {
    const tn = TREE_ALL.find((n) => n.id === id);
    if (!tn) return;
    const l = meta.tree?.[id] || 0;
    if (l >= tn.max) return;
    if (tn.parent && (meta.tree?.[tn.parent] || 0) < 1) return;
    if (tn.special) {
      const cc = tn.crownCost || 1;
      if ((meta.crowns || 0) < cc) return;
      playSfx(gameRef.current, "buy");
      setMeta((m) => {
        const nm = { ...m, crowns: (m.crowns || 0) - cc, tree: { ...(m.tree || {}), [id]: 1 } };
        saveMeta(nm);
        return nm;
      });
      return;
    }
    const cost = treeCost(tn, l);
    if (meta.pts < cost) return;
    playSfx(gameRef.current, "buy");
    setMeta((m) => {
      const nm = { ...m, pts: m.pts - cost, tree: { ...(m.tree || {}), [id]: (m.tree?.[id] || 0) + 1 } };
      saveMeta(nm);
      return nm;
    });
  };

  // 🔄 restart upgradů - smaže semínka, strom dovedností, koruny a postavené levely.
  // Rekordy, trofeje i lokální žebříček ZŮSTÁVAJÍ. Vyžaduje 3 postupná potvrzení; po 8 s nepozornosti se zruší.
  const resetGame = () => {
    if (resetDone) return;
    if (resetStep < 2) {
      setResetStep((s) => s + 1);
      return;
    }
    playSfx(gameRef.current, "buy");
    setMeta((m) => {
      const nm: Meta = {
        pts: 0,
        lvl: {},
        ach: m.ach,
        best: m.best,
        unlock: {},
        opts: m.opts,
        vol: m.vol,
        lang: m.lang,
        daily: m.daily,
        board: m.board,
        lastName: m.lastName,
        tree: {},
        crowns: 0,
      };
      saveMeta(nm);
      return nm;
    });
    setResetStep(0);
    setResetDone(true);
    setTimeout(() => setResetDone(false), 4000);
  };

  // ⏱ potvrzení restartu vyprší, když se 8 s nedeje nic (ochrana proti rozkliknutému kroku)
  useEffect(() => {
    if (resetStep === 0 || resetDone) return;
    const t = setTimeout(() => setResetStep(0), 8000);
    return () => clearTimeout(t);
  }, [resetStep, resetDone]);

  // 🏠 návrat do základního menu (volba classy / sandbox / semínka) místo skoku do hry
  const backToMenu = () => {
    gameRef.current.running = false;
    setOver(null);
    setUpgrades(null);
    setCrate(null);
    setSbx(null);
    setShop(false);
    setConfirmQuit(false);
    setStarted(false);
    setAskName(false);
    setNameSaved(false);
  };

  // 💾 uloží skóre do žebříčku pod zvoleným jménem
  const saveScore = () => {
    const g = gameRef.current;
    if (!over) return;
    const entry: ScoreEntry = {
      name: (nameVal.trim() || trk("player_default")).slice(0, 12),
      score: over.earned,
      level: over.level,
      kills: over.kills,
      time: over.time,
      cls: g.cls,
      diff: g.diff,
      date: new Date().toISOString().slice(0, 10),
      combo: g.comboBest,
    };
    setMeta((m) => {
      const nm = pushBoard(m, entry);
      saveMeta(nm);
      return nm;
    });
    // 🌍 rekord na server - ať ho vidí ostatní i tvůj mobil; lokální zápis platí vždy
    lbSubmit(entry);
    playSfx(g, "buy");
    setNameSaved(true);
    setAskName(false);
  };

  // 🧹 smazání celého žebříčku (potvrzení na druhé kliknutí)
  const clearBoard = () => {
    if (!boardClearConfirm) {
      setBoardClearConfirm(true);
      return;
    }
    setBoardClearConfirm(false);
    setMeta((m) => {
      const nm = { ...m, board: [] };
      saveMeta(nm);
      return nm;
    });
  };

  const startRun = () => {
    // 👥 v multiplayeru bez sandboxu a denní výzvy (hostitel by je nesdílel)
    const mpHost = MPNET.role === "host";
    const daily = dailyRun && !mpHost;
    const sbx = sandboxSel && !mpHost;
    // 📅 denní výzva - obtížnost vylosovaná podle data (celý den stejná pro všechny)
    const dd = daily ? (new Date().getDate() + new Date().getMonth()) % 3 : diffSel;
    const g0 = initGame(clsSel, sbx, meta, dd, daily);
    gameRef.current = g0;
    gameRef.current.running = true;
    if (mpHost) {
      // 🚀 hostitel spustí run pro sebe i všechny připojené spoluhráče
      g0.mp = true;
      g0.mpRole = "host";
      g0.players[0].name = meta.lastName || "Hostitel";
      MPNET.started = true;
      for (const sig in MPNET.guests) {
        const gu = MPNET.guests[sig];
        const ch = MPNET.chans[gu.slot];
        if (ch && ch.readyState === "open") {
          mpAddGuest(g0, gu.slot, { name: gu.name, cls: gu.cls, load: gu.load });
          const npl = g0.players[g0.players.length - 1];
          mpSendTo(npl, { t: "go", classic: g0.classic, diff: dd, cls: gu.cls });
        }
      }
    }
    joyRef.current = { id: null, active: false, ax: 0, ay: 0, x: 0, y: 0 };
    setOver(null);
    setUpgrades(null);
    setCrate(null);
    setSbx(null);
    setConfirmQuit(false);
    setStarted(true);
    // 📣 hlásatel - úvodní pokřik nového runu
    const intro = daily
      ? "📅 DENNÍ VÝZVA! Dnešní louka je zlá…"
      : sbx
        ? "🧪 Sandbox — jen si hraj!"
        : g0.classic
          ? "🌾 Louka příšer — původní louka bez hradu!"
          : "🌾 Louka příšer — přežij ten dlouhý den!";
    addText(g0, g0.hero.x, g0.hero.y - 60, intro, 120, 18);
    if (daily) addText(g0, g0.hero.x, g0.hero.y - 84, `🎭 ${CLASSES.find((c) => c.id === clsSel)?.name ?? "?"} · ${(DIFFS[dd] || DIFFS[1]).name}`, 200, 13);
  };

  // 🌍 online žebříček - při otevření tabu stáhneme globální top ze serveru;
  // při prvním úspěšném spojení jednorázově nahrajeme staré lokální rekordy, ať se neztratí
  useEffect(() => {
    if (menuTab !== "board") return;
    let alive = true;
    (async () => {
      const rows = await lbTop();
      if (!alive) return;
      if (rows) {
        setLbRows(rows);
        setLbStatus("online");
        try {
          if (!localStorage.getItem(LB_SYNC_KEY) && (meta.board || []).length > 0) {
            for (const e of meta.board || []) await lbSubmit(e);
            localStorage.setItem(LB_SYNC_KEY, "1");
            const rows2 = await lbTop();
            if (alive && rows2) setLbRows(rows2);
          }
        } catch {
          // localStorage nedostupný - sync prostě přeskočíme
        }
      } else {
        setLbStatus("offline");
      }
    })();
    return () => {
      alive = false;
    };
  }, [menuTab, meta.board]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const hgt = Math.max(240, Math.floor(rect.height));
      VW = w;
      VH = hgt;
      const raw = Math.min(2, window.devicePixelRatio || 1);
      // 🚀 interní rozlišení se stropem 750p (1333×750) - fill-rate je zabiják FPS; DPR smí jít i pod 1, adaptivní scaler doladí
      DPR_CAP = Math.max(0.55, Math.min(raw, 1333 / w, 750 / hgt));
      DPR = DPR_CAP;
      canvas.width = Math.floor(w * DPR);
      canvas.height = Math.floor(hgt * DPR);
    };
    resize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
    }
    let raf = 0;
    let last = performance.now();
    let uiT = 0;
    let qTime = 0;
    let qFrames = 0;
    let prevOver = false;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const rawDt = (now - last) / 1000;
      const dt = Math.min(0.05, rawDt);
      last = now;
      // 📉📈 adaptivní kvalita: každou sekundu podle reálného frame time se doladí DPR (1..DPR_CAP) - plynulost před ostrostí
      qFrames++;
      qTime += rawDt;
      if (qTime >= 1) {
        const avg = qTime / qFrames;
        let nd = DPR;
        if (avg > 1 / 27 && nd > 0.55) nd = Math.max(0.55, nd - 0.25);
        else if (avg < 1 / 52 && nd < DPR_CAP) nd = Math.min(DPR_CAP, nd + 0.25);
        if (nd !== DPR) {
          DPR = nd;
          canvas.width = Math.floor(VW * DPR);
          canvas.height = Math.floor(VH * DPR);
        }
        qTime = 0;
        qFrames = 0;
      }
      const g = gameRef.current;
      // ♻️ reset příznaku smrti - bez toho by se obrazovka konce ukázala jen při první smrti za session
      if (!g.over) prevOver = false;

      // pohyb: joystick (analog) nebo klávesy
      const joy = joyRef.current;
      let move: Vec = { x: 0, y: 0 };
      if (joy.id !== null) {
        const jdx = joy.x - joy.ax;
        const jdy = joy.y - joy.ay;
        const d = Math.sqrt(jdx * jdx + jdy * jdy);
        if (d > 6) {
          const mag = Math.min(1, d / JOY_R);
          move = { x: (jdx / d) * mag, y: (jdy / d) * mag };
        }
      } else {
        const k = keysRef.current;
        const kx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
        const ky = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
        if (kx !== 0 || ky !== 0) {
          const kl = Math.sqrt(kx * kx + ky * ky);
          move = { x: kx / kl, y: ky / kl };
        }
      }
      let wantDash = false;
      if (dashRef.current) {
        wantDash = true;
        dashRef.current = false;
      }

      const blocked = g.paused || g.userPaused || g.over || !g.running;
      // ⏸ hit-stop - na zabití bosse / ult svět na zlomek vteřiny ztuhne (render běží dál)
      if (g.hitStop > 0) {
        g.hitStop -= dt;
      } else if (!blocked && MPNET.role !== "guest") {
        updateGame(g, dt, move, wantDash);
      }
      // 👥 host predikuje vlastní pohyb a posílá vstupy; hostitel rozesílá snímky světa
      if (MPNET.role === "guest" && !g.over) {
        mpGuestTick(g, dt, move, wantDash);
      }
      if (MPNET.role === "host" && g.mp) {
        mpHostTick(g, dt);
      }
      // 🏆 zlatý záblesk po bossovi plynule vyprchá
      if (g.goldFlash > 0) g.goldFlash = Math.max(0, g.goldFlash - dt * 2.2);
      // 👹 červený záblesk po spawnu bosse plynule vyprchá
      if (g.dreadFlash > 0) g.dreadFlash = Math.max(0, g.dreadFlash - dt * 1.6);
      if (!g.userPaused) updateFx(g, dt);
      render(ctx, g, joy);
      // 🎵 hudba na pozadí - klidná, u bosse intenzivní
      musicTick(g);
      // 🌦️ ambientní smyčka počasí (déšť/bouře/vítr)
      ambTick(g);

      // otevření bedny z bosse
      if (g.crateOpen) {
        g.crateOpen = false;
        g.paused = true;
        setCrate(pickCrateUpgrades(g));
      }

      // 👑 koruna za finálního bosse - hned připsaná do mety (i kdyby ses hned potom zabil)
      if (g.running && !g.over && g.crownsEarned > 0) {
        const c = g.crownsEarned;
        g.crownsEarned = 0;
        setMeta((m) => {
          const nm = { ...m, crowns: (m.crowns || 0) + c };
          saveMeta(nm);
          return nm;
        });
      }

      if (g.running && !g.over && g.pending > 0 && !g.paused && MPNET.role !== "guest") {
        g.paused = true;
        setUpgrades(pickUpgrades(g));
      }

      if (g.over && !prevOver) {
        prevOver = true;
        // 🌱 semínka za run jsou VELMI vzácná (v1.14: ~4,5× méně než dřív) - zabití, čas i levely; ⚖️ obtížnost násobí výnos
        const seedMul = (DIFFS[g.diff] || DIFFS[1]).seed;
        const earned = Math.floor((Math.floor(g.time * 0.18) + g.kills * 3 + g.level * 8) * (g.sandbox ? 0 : seedMul) * (g.seedBonus || 1));
        setOver({ level: g.level, kills: g.kills, time: g.time, earned });
        setBest((b) => Math.max(b, earned));
        // 🏆 když se skóre trefí mezi top 10, nabídne se zápis jména do žebříčku
        // (čteme čerstvou metu z localStorage - žádná zaprášená closure)
        if (!g.sandbox && boardQualifies(loadMeta(), earned)) {
          setNameVal(loadMeta().lastName || "");
          setNameSaved(false);
          setAskName(true);
        } else {
          setAskName(false);
        }
        setMeta((m) => {
          // 🏆 rekord za classu + 📅 denní výzva (rekord se resetuje s každým novým dnem)
          const dk = new Date().toISOString().slice(0, 10);
          const nm: Meta = {
            ...m,
            tut: false,
            pts: m.pts + earned,
            lvl: m.lvl,
            best: { ...(m.best || {}), [g.cls]: Math.max(m.best?.[g.cls] || 0, earned) },
            daily: g.daily
              ? {
                  key: dk,
                  best: m.daily?.key === dk ? Math.max(m.daily.best, earned) : earned,
                }
              : m.daily,
          };
          saveMeta(nm);
          return nm;
        });
      }

      uiT += dt;
      if (uiT > 0.15) {
        uiT = 0;
        setUi({
          level: g.level,
          xp: Math.floor(g.xp),
          need: g.need,
          kills: g.kills,
          hp: Math.max(0, Math.ceil(g.hero.hp)),
          maxHp: g.hero.maxHp,
          chp: Math.max(0, Math.ceil(g.castle.hp)),
          cmax: g.castle.maxHp,
          classic: g.classic,
          coins: g.coins,
          dead: g.mp ? Math.ceil(g.players[0].respawnT || 0) : 0,
          twLabel: (() => { const tg0 = towerNear(g); if (!tg0) return ""; const p0 = towerPlan(tg0); return p0 ? p0.label : ""; })(),
          twKind: (() => { const tg1 = towerNear(g); return tg1 && tg1.tier > 0 && tg1.tier < 4 ? trk("twk_" + tg1.kind) : ""; })(),
          dash: 1 - g.hero.dashCd / (HERO.dashCd * g.stats.dashMul),
          time: g.time,
          paused: g.userPaused,
          weapons: g.weapons.map((w) => `${WEAPONS[w.id].emoji}${w.ev ? "✨" : w.lvl >= 5 ? "⭐" : w.lvl > 1 ? w.lvl : ""}`).join(" "),
          dmg: g.stats.dmgMul,
          fire: g.stats.fireMul,
          spd: g.stats.speedMul,
          crit: g.stats.crit,
          home: g.stats.home,
          arm: g.stats.armor,
          ls: g.stats.lifesteal,
          ms: g.stats.multishot,
          bk: g.bossKills,
          night: g.night,
          weather: g.weather,
          combo: g.combo,
          ult: g.ultCd,
          ultMax: (ULTS[g.cls]?.cd ?? 30) * g.stats.ultCdMul,
          invuln: g.hero.invuln,
          slowT: g.hero.slowT,
          poisT: g.hero.poisT,
        });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
    };
  }, [pickUpgrades]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (e.code === "Space") {
        e.preventDefault();
        dashRef.current = true;
      }
      // ⚡ E = ultimátum třídy (až po odpočtu)
      if (e.code === "KeyE") {
        if (MPNET.role === "guest") mpGuestUlt();
        else castUlt(gameRef.current);
      }
      // 🗼 F = postavit / opravit / vylepšit strážní věž, u které stojíš
      if (e.code === "KeyF") {
        if (MPNET.role === "guest") mpGuestAct("tower");
        else towerAct(gameRef.current);
      }
      // 🪤 G = položit past · 🧱 R = opravit hrad · 🗼 V = přepnout druh věže
      if (e.code === "KeyG") {
        if (MPNET.role === "guest") mpGuestAct("trap");
        else trapAct(gameRef.current);
      }
      if (e.code === "KeyR") {
        if (MPNET.role === "guest") mpGuestAct("repair");
        else repairCastle(gameRef.current);
      }
      if (e.code === "KeyV") {
        if (MPNET.role === "guest") mpGuestAct("twkind");
        else cycleTowerSel(gameRef.current);
      }
      if (e.code === "KeyP" || e.code === "Escape") {
        const g = gameRef.current;
        if (g.running && !g.paused && !g.over) g.userPaused = !g.userPaused;
      }
      if (e.code === "KeyB") {
        const g = gameRef.current;
        if (g.running && g.sandbox && !g.over) spawnBoss(g);
      }
      if (e.code.startsWith("Arrow")) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // 🏚️ auto-pauza - zavřeš tab nebo okno a hra sama zastaví, ať tě nic nepřekvapí
  useEffect(() => {
    const pause = () => {
      const g = gameRef.current;
      if (g.running && !g.paused && !g.userPaused && !g.over) g.userPaused = true;
    };
    const vis = () => {
      if (document.hidden) pause();
    };
    window.addEventListener("visibilitychange", vis);
    window.addEventListener("blur", pause);
    return () => {
      window.removeEventListener("visibilitychange", vis);
      window.removeEventListener("blur", pause);
    };
  }, []);

  // ⌨️ klávesy 1–5 vybírají karty (level-up / bedna) - rychlejší volba bez myši
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!/^Digit[1-5]$/.test(e.code)) return;
      const n = parseInt(e.code.slice(5), 10) - 1;
      if (upgrades && n < upgrades.length) {
        e.preventDefault();
        applyUpgrade(upgrades[n]);
      } else if (crate && n < crate.length) {
        e.preventDefault();
        applyCrate(crate[n]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upgrades, crate]);

  // ⏎ v1.30: Enter v menu spustí run - na PC se dá hrát celé jen z klávesnice
  useEffect(() => {
    const onEnter = (e: KeyboardEvent) => {
      if (e.code !== "Enter" || started || over) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (upgrades || crate || shop || hudEdit || sbx) return;
      e.preventDefault();
      startRun();
    };
    window.addEventListener("keydown", onEnter);
    return () => window.removeEventListener("keydown", onEnter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, over, upgrades, crate, shop, hudEdit, sbx]);

  const toCanvasPos = (e: React.PointerEvent<HTMLCanvasElement>): Vec => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const joy = joyRef.current;
    if (e.pointerType === "touch" && joy.id === e.pointerId) {
      joy.x = toCanvasPos(e).x;
      joy.y = toCanvasPos(e).y;
      // základna se přitahuje pod prst - joystick lze vézt po celé ploše
      const jdx = joy.x - joy.ax;
      const jdy = joy.y - joy.ay;
      const jd = Math.sqrt(jdx * jdx + jdy * jdy);
      if (jd > JOY_R) {
        joy.ax += (jdx / jd) * (jd - JOY_R);
        joy.ay += (jdy / jd) * (jd - JOY_R);
      }
    }
  };

  const releaseJoy = (pointerId: number) => {
    const joy = joyRef.current;
    if (joy.id === pointerId) {
      joy.id = null;
      joy.active = false;
    }
  };

  const mm = Math.floor(ui.time / 60);
  const ss = Math.floor(ui.time % 60);

  // ===== 🎨 v1.19 EDITOR HUD: přenosy prvků, velikosti, reset, hotovo =====
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    HUD_LIVE = hudCfg; // kreslicí smyčka hned vidí nové pozice minimapy a boss baru
  }, [hudCfg]);
  const hudWrapStyle = (id: string): React.CSSProperties => {
    const cfg = hudCfg[id] || {};
    const st: React.CSSProperties = {};
    if ((cfg.s || 1) !== 1) {
      st.transform = "scale(" + (cfg.s || 1) + ")";
      st.transformOrigin = "top left";
    }
    if (cfg.x != null && cfg.y != null && id !== "chips") {
      st.position = "absolute";
      st.left = cfg.x * 100 + "%";
      st.top = cfg.y * 100 + "%";
      st.bottom = "auto";
      st.right = "auto";
      st.zIndex = 25;
    } else if (cfg.y != null && id === "chips") {
      st.top = cfg.y * 100 + "%";
    }
    return st;
  };
  // 🗼 v1.20: nákup věže z tlačítka - pointer i click s debounce (na mobilu klik sám o sobě nezabral)
  const twLastTap = useRef(0);
  const twBtnAct = () => {
    const now = Date.now();
    if (now - twLastTap.current < 350) return;
    twLastTap.current = now;
    if (MPNET.role === "guest") {
      mpGuestAct("tower");
      return;
    }
    towerAct(gameRef.current);
  };
  // 🪤🧱🗼 v1.27: mobilní tlačítka pro past, opravu hradu a druh věže
  const trapBtnAct = () => {
    if (MPNET.role === "guest") {
      mpGuestAct("trap");
      return;
    }
    trapAct(gameRef.current);
  };
  const repairBtnAct = () => {
    if (MPNET.role === "guest") {
      mpGuestAct("repair");
      return;
    }
    repairCastle(gameRef.current);
  };
  const twKindBtnAct = () => {
    if (MPNET.role === "guest") {
      mpGuestAct("twkind");
      return;
    }
    cycleTowerSel(gameRef.current);
  };
  const hudDown = (id: string) => (e: React.PointerEvent) => {
    if (!hudEdit) return;
    e.preventDefault();
    e.stopPropagation();
    setHudSel(id);
    const cfgc = hudCfg[id];
    if (!cfgc || cfgc.x == null || cfgc.y == null) {
      // první dotyk: zmrazíme aktuální pozici do procent a odteď táhneme relativně
      const R = wrapRef.current ? wrapRef.current.getBoundingClientRect() : null;
      const er = e.currentTarget as HTMLElement;
      const erR = er.getBoundingClientRect ? er.getBoundingClientRect() : null;
      if (R && erR) {
        const nx = Math.max(0, Math.min(0.98, (erR.left - R.left) / R.width));
        const ny = Math.max(0, Math.min(0.96, (erR.top - R.top) / R.height));
        setHudCfg((c) => ({ ...c, [id]: { x: id === "chips" ? 0 : nx, y: ny, s: c[id] ? c[id].s || 1 : 1 } }));
        hudDrag.current = { id, sx: e.clientX, sy: e.clientY, bx: id === "chips" ? 0 : nx, by: ny };
      }
    } else {
      hudDrag.current = { id, sx: e.clientX, sy: e.clientY, bx: cfgc.x || 0, by: cfgc.y || 0 };
    }
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // starý prohlížeč bez pointer capture - rádovo se táhne i bez něj
    }
  };
  const hudMove = (e: React.PointerEvent) => {
    const d = hudDrag.current;
    if (!d || !hudEdit) return;
    const R = wrapRef.current ? wrapRef.current.getBoundingClientRect() : null;
    if (!R) return;
    const nx = Math.max(0, Math.min(0.98, d.bx + (e.clientX - d.sx) / R.width));
    const ny = Math.max(0, Math.min(0.96, d.by + (e.clientY - d.sy) / R.height));
    setHudCfg((c) => ({ ...c, [d.id]: { x: d.id === "chips" ? c[d.id] ? c[d.id].x || 0 : 0 : nx, y: ny, s: c[d.id] ? c[d.id].s || 1 : 1 } }));
  };
  const hudUp = () => {
    if (hudDrag.current) {
      hudDrag.current = null;
      setHudCfg((c) => {
        saveHud(c); // uložíme až finální polohu, ne každý snímek tahu
        return c;
      });
    }
  };
  const hudScale = (dir: number) => {
    setHudCfg((c) => {
      const ns = Math.max(0.6, Math.min(1.9, Math.round((c[hudSel] ? c[hudSel].s || 1 : 1) * 100 + dir * 15) / 100));
      const nc = { ...c, [hudSel]: { x: c[hudSel] ? c[hudSel].x : undefined, y: c[hudSel] ? c[hudSel].y : undefined, s: ns } };
      saveHud(nc);
      return nc;
    });
  };
  const hudResetSel = () => {
    setHudCfg((c) => {
      const nc = { ...c };
      delete nc[hudSel];
      saveHud(nc);
      return nc;
    });
  };
  const hudResetAll = () => {
    const nc: Record<string, HudPos> = {};
    saveHud(nc);
    setHudCfg(nc);
  };
  const hudFinish = () => {
    setHudCfg((c) => {
      saveHud(c);
      return c;
    });
    setHudEdit(false);
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[radial-gradient(circle_at_top,#2e5c33,#08150a)] text-white">
      {/* ✨ design systém hry - aurora pozadí, lesklé karty, glow tlačítka (Survivor.io / Brotato vibe) */}
      <style>{`
        @keyframes ltpAur { 0% { transform: translate(0,0) scale(1); } 50% { transform: translate(50px,-40px) scale(1.2); } 100% { transform: translate(0,0) scale(1); } }
        @keyframes ltpFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
        @keyframes ltpPulse { 0%,100% { box-shadow: 0 0 22px rgba(52,211,153,.5), 0 10px 34px rgba(0,0,0,.5); } 50% { box-shadow: 0 0 46px rgba(52,211,153,.9), 0 10px 34px rgba(0,0,0,.5); } }
        @keyframes ltpShine { 0% { transform: translateX(-130%) skewX(-18deg); } 100% { transform: translateX(260%) skewX(-18deg); } }
        @keyframes ltpGold { 0%,100% { filter: drop-shadow(0 0 5px rgba(251,191,36,.3)); } 50% { filter: drop-shadow(0 0 13px rgba(251,191,36,.65)); } }
        @keyframes ltpTitleShine { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
        .ltp-menu { background: radial-gradient(120% 95% at 28% 0%, #17493f 0%, #0c3040 46%, #071a24 100%); }
        .ltp-orb { position: absolute; border-radius: 9999px; filter: blur(70px); opacity: .45; pointer-events: none; animation: ltpAur 13s ease-in-out infinite; }
        .ltp-title { font-size: clamp(1.7rem, 5.5vw, 2.7rem); font-weight: 900; letter-spacing: .04em; line-height: 1.05;
          background: linear-gradient(100deg, #fda4af 0%, #fde68a 28%, #6ee7b7 55%, #93c5fd 80%, #fda4af 100%);
          background-size: 200% 100%; animation: ltpTitleShine 6s linear infinite;
          -webkit-background-clip: text; background-clip: text; color: transparent;
          filter: drop-shadow(0 0 20px rgba(110,231,183,.4)) drop-shadow(0 3px 8px rgba(0,0,0,.6)); }
        .ltp-glass { background: rgba(8,22,18,.62); backdrop-filter: blur(18px) saturate(1.25); -webkit-backdrop-filter: blur(18px) saturate(1.25);
          border: 1px solid rgba(255,255,255,.15); box-shadow: 0 24px 60px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.16); }
        .ltp-card { position: relative; transition: transform .18s ease, box-shadow .18s ease, filter .18s ease; }
        .ltp-card:hover { transform: translateY(-4px) scale(1.03); filter: brightness(1.13); }
        .ltp-ucard { position: relative; overflow: hidden; transition: transform .16s ease, box-shadow .16s ease, filter .16s ease; }
        .ltp-ucard:hover { transform: translateY(-3px) scale(1.04); filter: brightness(1.18); }
        .ltp-sheen::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 36%;
          background: linear-gradient(105deg, transparent, rgba(255,255,255,.35), transparent);
          transform: translateX(-140%) skewX(-18deg); pointer-events: none; }
        .ltp-sheen:hover::after { animation: ltpShine .7s ease; }
        .ltp-btn { position: relative; overflow: hidden; animation: ltpPulse 2.6s ease-in-out infinite; letter-spacing: .07em; text-transform: uppercase; }
        .ltp-gold { animation: ltpGold 3s ease-in-out infinite; }
        /* 🎨 v1.19 editor HUD - obrysy, úchopy, proxy čtverce */
        .ltp-hud-el { pointer-events: auto !important; cursor: grab; touch-action: none; outline: 1.5px dashed rgba(255,255,255,.45); outline-offset: 3px; border-radius: 12px; user-select: none; -webkit-user-select: none; }
        .ltp-hud-el:active { cursor: grabbing; }
        .ltp-hud-el.is-sel { outline: 2px dashed #fbbf24; }
        .ltp-hud-proxy { position: absolute; z-index: 30; border: 1.5px dashed rgba(255,255,255,.45); background: rgba(251,191,36,.10); border-radius: 10px; cursor: grab; touch-action: none; }
        .ltp-hud-proxy.is-sel { border-color: #fbbf24; background: rgba(251,191,36,.18); }
        .ltp-hud span { backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
        @keyframes ltpFloaty { 0%,100% { transform: translateY(0) rotate(-6deg); opacity: .5; } 50% { transform: translateY(-16px) rotate(9deg); opacity: .95; } }
        @keyframes ltpSbxRing { 0%,100% { box-shadow: 0 0 0 0 rgba(232,121,249,.55), 0 0 18px rgba(232,121,249,.5); } 70% { box-shadow: 0 0 0 13px rgba(232,121,249,0), 0 0 28px rgba(232,121,249,.85); } }
        @keyframes ltpHdr { 0%,100% { filter: drop-shadow(0 0 10px rgba(232,121,249,.45)); } 50% { filter: drop-shadow(0 0 22px rgba(232,121,249,.9)); } }
        .ltp-sbxbtn { animation: ltpSbxRing 2.2s ease-out infinite; }
        .ltp-chip { display: inline-flex; align-items: center; gap: .3rem; border-radius: 9999px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); padding: .22rem .65rem; font-size: 10px; font-weight: 700; color: #d1fae5; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); box-shadow: 0 4px 14px rgba(0,0,0,.3); }
        @media (min-width: 640px) { .ltp-chip { font-size: 11px; } }
        .ltp-startbar { position: absolute; left: 0; right: 0; bottom: 0; z-index: 60; padding: .9rem 1rem calc(env(safe-area-inset-bottom,0px) + 12px); background: #061410; border-top: 1px solid rgba(52,211,153,.3); box-shadow: 0 -12px 32px rgba(0,0,0,.5); pointer-events: none; }
        .ltp-startbar > * { pointer-events: auto; }
        /* 📱 v1.30: na mobilu na šířku je málo výšky - dotykové ovládání a HUD se zkomprimují */
        @media (orientation: landscape) and (max-height: 500px) {
          .ltp-tbtn { height: 52px !important; width: 52px !important; font-size: 20px !important; }
          .ltp-pbtn { height: 34px !important; width: 34px !important; }
          .ltp-hud { gap: .25rem !important; }
        }
        .ltp-sbxsec { border: 1px solid rgba(255,255,255,.1); border-radius: 1rem; background: rgba(255,255,255,.04); padding: .6rem .7rem; }
        .ltp-sbxsec h4 { margin: 0 0 .5rem .2rem; font-size: 10px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: rgba(240,171,252,.8); text-align: left; }
        .ltp-spawn { border-radius: .7rem; border: 1px solid; padding: .32rem .6rem; font-size: 10px; font-weight: 700; transition: transform .12s ease, filter .12s ease; }
        .ltp-spawn:hover { filter: brightness(1.3); }
        .ltp-spawn:active { transform: scale(.92); }
        @media (min-width: 640px) { .ltp-spawn { font-size: 11px; } }
        /* 🌳 v1.18 strom dovedností - dřevěné kuželové větve, koruna, světlušky, orby v dřevěných pouzdrech */
        .ltp-tree { border-radius: 26px; border: 1px solid rgba(110,231,183,.16);
          background:
            radial-gradient(92% 60% at 50% -10%, rgba(94,182,88,.17), transparent 70%),
            radial-gradient(130% 100% at 50% 108%, #14402a 0%, #0b2818 42%, #061410 78%);
          box-shadow: inset 0 0 90px rgba(0,0,0,.55), 0 22px 50px rgba(0,0,0,.45); overflow: hidden; }
        .ltp-tbark { fill: url(#ltbBark); }
        .ltp-twood { fill: url(#ltbBark); opacity: .78; }
        .ltp-twood.is-lock { opacity: .4; filter: saturate(.4); }
        .ltp-twood.is-ready { opacity: .96; }
        .ltp-twood.is-on { fill: url(#ltbBarkOn); opacity: 1; }
        .ltp-tsap { fill: none; stroke: rgba(217,249,157,.9); stroke-width: 2.1; stroke-linecap: round; stroke-dasharray: 2 8;
          filter: drop-shadow(0 0 3px rgba(217,249,157,.7)); animation: ltpTreeFlow 1.15s linear infinite; }
        .ltp-tsap.is-ready { stroke: rgba(110,231,183,.5); stroke-width: 1.3; stroke-dasharray: 1.5 9; filter: none; animation-duration: 1.8s; }
        @keyframes ltpTreeFlow { to { stroke-dashoffset: -30; } }
        .ltp-tgrass { fill: none; stroke: rgba(110,231,183,.45); stroke-width: 1.6; stroke-linecap: round; }
        .ltp-tfly { fill: rgb(217,249,157); filter: drop-shadow(0 0 3px rgba(217,249,157,.9)); animation: ltpTreeFly 3.6s ease-in-out infinite; }
        @keyframes ltpTreeFly { 0%,100% { opacity: .08; transform: translate(0,0); } 50% { opacity: .95; transform: translate(7px,-11px); } }
        .ltp-tnode { position: absolute; width: 84px; transform: translate(-50%,-50%); display: flex; flex-direction: column; align-items: center; gap: 3px; z-index: 2; }
        .ltp-torb { position: relative; width: 60px; height: 60px; border-radius: 9999px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
          border: 1px solid rgba(255,224,178,.22);
          background: radial-gradient(circle at 36% 28%, rgba(255,244,214,.16), rgba(26,16,7,.94) 62%);
          box-shadow: 0 0 0 2px rgba(64,44,25,.92), 0 0 0 4px rgba(24,16,9,.55), inset 0 -8px 14px rgba(0,0,0,.55), inset 0 3px 7px rgba(255,236,200,.12), 0 6px 16px rgba(0,0,0,.5);
          transition: transform .16s ease, box-shadow .3s ease; }
        .ltp-tnode:hover .ltp-torb { transform: translateY(-4px) scale(1.08); }
        .ltp-temoji { font-size: 21px; line-height: 1; }
        .ltp-tper { font-size: 7px; font-weight: 700; letter-spacing: .02em; color: rgba(255,255,255,.5); max-width: 54px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
        .ltp-tlock { position: absolute; right: -4px; top: -4px; font-size: 12px; }
        .ltp-tnode.is-open .ltp-torb { border-color: rgba(110,231,183,.55); box-shadow: 0 0 0 2px rgba(48,82,44,.95), 0 0 0 4px rgba(24,16,9,.55), inset 0 -8px 14px rgba(0,0,0,.55), inset 0 3px 7px rgba(200,255,220,.14), 0 0 18px rgba(52,211,153,.3); }
        .ltp-tnode.is-open .ltp-tper { color: rgba(167,243,208,.75); }
        .ltp-tnode.is-buy .ltp-torb { border-color: rgba(253,224,71,.85); box-shadow: 0 0 0 2px rgba(88,66,24,.95), 0 0 0 4px rgba(24,16,9,.5), inset 0 -8px 14px rgba(0,0,0,.55), 0 0 20px rgba(250,204,21,.4); animation: ltpTreePulse 1.6s ease-in-out infinite; }
        @keyframes ltpTreePulse { 0%,100% { box-shadow: 0 0 0 2px rgba(88,66,24,.95), 0 0 0 4px rgba(24,16,9,.5), inset 0 -8px 14px rgba(0,0,0,.55), 0 0 12px rgba(250,204,21,.3); } 50% { box-shadow: 0 0 0 2px rgba(88,66,24,.95), 0 0 0 4px rgba(24,16,9,.5), inset 0 -8px 14px rgba(0,0,0,.55), 0 0 28px rgba(250,204,21,.6); } }
        .ltp-tnode.is-max .ltp-torb { border-color: rgba(250,204,21,.9); background: radial-gradient(circle at 38% 30%, rgba(250,204,21,.35), rgba(69,26,3,.92) 75%); box-shadow: 0 0 0 2px rgba(90,68,20,.95), 0 0 0 4px rgba(24,16,9,.55), inset 0 -8px 14px rgba(0,0,0,.5), 0 0 22px rgba(250,204,21,.5); }
        .ltp-tnode.is-lock .ltp-torb { filter: grayscale(.8); opacity: .5; }
        .ltp-troot { width: 68px; height: 68px; border-width: 2px; border-color: rgba(255,220,140,.5); box-shadow: 0 0 0 2.5px rgba(64,44,25,.95), 0 0 0 5px rgba(24,16,9,.55), inset 0 -10px 18px rgba(0,0,0,.5), inset 0 4px 9px rgba(255,236,200,.16), 0 0 30px rgba(217,249,157,.35); }
        .ltp-tnode.is-lock .ltp-troot { filter: none; opacity: 1; }
        .ltp-tpips { display: flex; gap: 3px; }
        .ltp-tpip { width: 6px; height: 6px; border-radius: 9999px; background: rgba(255,255,255,.22); box-shadow: 0 0 2px rgba(0,0,0,.6); }
        .ltp-tpip.is-on { background: #facc15; box-shadow: 0 0 6px rgba(250,204,21,.9); }
        .ltp-tnode.is-open .ltp-tpip.is-on, .ltp-tnode.is-buy .ltp-tpip.is-on { background: #6ee7b7; box-shadow: 0 0 6px rgba(110,231,183,.9); }
        .ltp-tnode.is-max .ltp-tpip { background: #fde047; }
        .ltp-tname { font-size: 8px; font-weight: 800; line-height: 1; color: rgba(255,255,255,.92); letter-spacing: .02em; white-space: nowrap; background: rgba(8,16,10,.66); padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(255,255,255,.07); }
        .ltp-tnode.is-max .ltp-tname { color: #fde68a; }
        .ltp-tnode.is-lock .ltp-tname { color: rgba(255,255,255,.4); }
        .ltp-tbuy { font-size: 8px; font-weight: 800; padding: 2px 8px; border-radius: 8px; border: 1px solid rgba(110,231,183,.5); background: linear-gradient(180deg, rgba(52,211,153,.34), rgba(6,78,59,.6)); color: #d1fae5; letter-spacing: .03em; transition: transform .12s ease, filter .15s ease; }
        .ltp-tbuy:hover { filter: brightness(1.2); }
        .ltp-tbuy:active { transform: scale(.92); }
        .ltp-tbuy:disabled { border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.05); color: rgba(255,255,255,.3); }
        .ltp-tnode.is-buy .ltp-tbuy { border-color: rgba(253,224,71,.75); background: linear-gradient(180deg, rgba(250,204,21,.3), rgba(120,53,15,.5)); color: #fef9c3; }
        .ltp-tnode.is-max .ltp-tbuy { border-color: rgba(250,204,21,.55); background: rgba(250,204,21,.15); color: #fde68a; }
        .ltp-tbuy:disabled, .ltp-tbuy { cursor: pointer; }
        .ltp-tbuy:disabled { cursor: default; }
        @media (max-width: 480px) {
          .ltp-torb { width: 46px; height: 46px; }
          .ltp-troot { width: 54px; height: 54px; }
          .ltp-tnode { width: 66px; }
          .ltp-temoji { font-size: 17px; }
          .ltp-tper { font-size: 6px; max-width: 44px; }
          .ltp-tname { font-size: 7px; padding: 1.5px 6px; }
          .ltp-tbuy { font-size: 7px; padding: 2px 6px; }
          .ltp-tpip { width: 5px; height: 5px; }
        }
        .ltp-scard { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: .55rem .4rem; border-radius: 16px; text-align: center;
          border: 1px solid rgba(251,191,36,.35); background: linear-gradient(180deg, rgba(251,191,36,.14), rgba(120,53,15,.16)); box-shadow: 0 6px 18px rgba(0,0,0,.35); animation: ltpGold 3.2s ease-in-out infinite; }
        .ltp-scard.is-max { border-color: rgba(250,204,21,.8); background: linear-gradient(180deg, rgba(250,204,21,.22), rgba(120,53,15,.3)); }
        .ltp-sname { font-size: 10px; font-weight: 800; color: rgba(255,255,255,.92); line-height: 1.1; }
        .ltp-sper { font-size: 8.5px; color: rgba(255,255,255,.55); line-height: 1.15; margin: 0 0 2px; }
        .ltp-sbuy { font-size: 10px; font-weight: 800; padding: 3px 10px; border-radius: 10px; border: 1px solid rgba(253,224,71,.7); background: rgba(250,204,21,.2); color: #fef9c3; }
        .ltp-sbuy.is-off { border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.05); color: rgba(255,255,255,.3); }
        /* 🌌 v1.19 strom hodně dostal: hvězdy, padající listí, magická kružba pod kořenem */
        @keyframes ltpTw { 0%,100% { opacity: .12; } 50% { opacity: .95; } }
        .ltp-tstar { fill: #eaf9ff; animation: ltpTw 3.4s ease-in-out infinite; }
        @keyframes ltpLeafFall { 0% { transform: translate(0,0) rotate(0deg); opacity: 0; } 10% { opacity: .95; } 85% { opacity: .7; } 100% { transform: translate(38px, 690px) rotate(310deg); opacity: 0; } }
        .ltp-tleaf { position: absolute; top: -5%; font-size: 14px; pointer-events: none; opacity: 0; animation: ltpLeafFall 11s linear infinite; filter: drop-shadow(0 2px 3px rgba(0,0,0,.45)); }
        @keyframes ltpRune { 0%,100% { opacity: .2; } 50% { opacity: .85; } }
        .ltp-trune { fill: none; stroke: rgba(250,204,21,.5); stroke-width: 2; stroke-dasharray: 11 8; animation: ltpRune 5.5s ease-in-out infinite; }
        .ltp-trune.is-outer { stroke: rgba(110,231,183,.35); stroke-dasharray: 3 9; animation-duration: 7.5s; }
      `}</style>
      <div ref={wrapRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerDown={(e) => {
            e.preventDefault();
            if (hudEdit) return; // 🎨 v editoru HUD se canvas netouchuje - táhne se prvky
            if (e.pointerType === "touch") {
              setIsTouch(true);
              const pos = toCanvasPos(e);
              const joy = joyRef.current;
              if (joy.id === null) {
                joy.id = e.pointerId;
                joy.active = true;
                joy.ax = pos.x;
                joy.ay = pos.y;
                joy.x = pos.x;
                joy.y = pos.y;
              }
            }
          }}
          onPointerUp={(e) => releaseJoy(e.pointerId)}
          onPointerCancel={(e) => releaseJoy(e.pointerId)}
          onPointerLeave={(e) => releaseJoy(e.pointerId)}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* 🧭 HUD - horní lišta přes celou šířku: vlevo statistiky (na mobilu se oříznou), vpravo čas + rekord + pauza */}
        <div
          className={"ltp-hud pointer-events-none absolute left-[calc(env(safe-area-inset-left,0px)+8px)] right-[calc(env(safe-area-inset-right,0px)+8px)] top-[calc(env(safe-area-inset-top,0px)+8px)] flex select-none items-center gap-1.5 text-[10px] font-semibold sm:gap-2 sm:text-xs" + (hudEdit ? " ltp-hud-el" + (hudSel === "chips" ? " is-sel" : "") : "")}
          style={hudWrapStyle("chips")}
          onPointerDown={hudDown("chips")}
          onPointerMove={hudMove}
          onPointerUp={hudUp}
          onPointerCancel={hudUp}
        >
          <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-hidden">
          <span className="hidden rounded-lg border border-white/15 bg-black/40 px-2 py-1 font-bold text-white/90 lg:inline-block sm:px-3">
            🌾 {trk("title")}
          </span>
          <span className="rounded-lg border border-indigo-400/30 bg-indigo-500/25 px-2 py-1 text-indigo-200 sm:px-3">
            {trk("lv")} {ui.level}
          </span>
          <span className="rounded-lg border border-red-400/30 bg-red-500/25 px-2 py-1 text-red-300 sm:px-3">
            💀 {ui.kills}
          </span>
          {!ui.classic && (
            <>
              <span
                className={`rounded-lg border px-2 py-1 sm:px-3 ${
                  ui.chp / ui.cmax > 0.35 ? "border-amber-400/30 bg-amber-500/25 text-amber-200" : "border-red-300/70 bg-red-500/45 text-red-100 animate-pulse"
                }`}
              >
                🏰 {ui.chp}
              </span>
              <span className="rounded-lg border border-yellow-300/40 bg-yellow-500/25 px-2 py-1 text-yellow-100 sm:px-3">
                🪙 {ui.coins}
              </span>
            </>
          )}
          <span
            className={`rounded-lg border px-2 py-1 sm:px-3 ${
              ui.night ? "border-indigo-300/50 bg-indigo-900/60 text-indigo-100" : "border-amber-400/30 bg-amber-500/25 text-amber-200"
            }`}
          >
            {ui.night ? trk("night") : trk("day")}
          </span>
          {ui.weather && (
            <span className="rounded-lg border border-sky-300/40 bg-sky-900/50 px-2 py-1 text-sky-100 sm:px-3">
              {WEATHERS[ui.weather].emoji} {trk("w_" + ui.weather)}
            </span>
          )}
          {ui.combo >= 5 && (
            <span className="rounded-lg border border-orange-400/40 bg-orange-500/25 px-2 py-1 text-orange-200 sm:px-3">
              🔥 {ui.combo}
            </span>
          )}
          {ui.invuln >= 1 && (
            <span className="rounded-lg border border-yellow-300/50 bg-yellow-400/25 px-2 py-1 text-yellow-100 sm:px-3">
              ✨ {Math.ceil(ui.invuln)}s
            </span>
          )}
          {ui.slowT >= 1 && (
            <span className="rounded-lg border border-sky-300/50 bg-sky-400/25 px-2 py-1 text-sky-100 sm:px-3">
              🐌 {Math.ceil(ui.slowT)}s
            </span>
          )}
          {ui.poisT >= 1 && (
            <span className="rounded-lg border border-lime-300/50 bg-lime-400/25 px-2 py-1 text-lime-100 sm:px-3">
              ☠️ {Math.ceil(ui.poisT)}s
            </span>
          )}
          {ui.weapons && (
            <span className="rounded-lg border border-sky-400/30 bg-sky-500/20 px-2 py-1 text-sky-200 sm:px-3">
              {ui.weapons}
            </span>
          )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-white/70 sm:px-3">
            {mm}:{ss.toString().padStart(2, "0")}
          </span>
          {best > 0 && (
            <span className="hidden rounded-lg border border-amber-400/30 bg-amber-500/25 px-2 py-1 text-amber-200 md:inline-block sm:px-3">
              🏆 {best}
            </span>
          )}
          {meta.pts > 0 && (
            <span className="hidden rounded-lg border border-lime-400/30 bg-lime-500/25 px-2 py-1 text-lime-200 md:inline-block sm:px-3">
              🌱 {meta.pts}
            </span>
          )}
          {isTouch && started && !over && !upgrades && !crate && !sbx && (
            <button
              aria-label="Pauza"
              className="ltp-pbtn pointer-events-auto flex h-9 w-9 touch-none select-none items-center justify-center rounded-full border border-white/25 bg-black/50 text-xs active:bg-white/25 sm:h-10 sm:w-10 sm:text-sm"
              onClick={() => {
                if (hudEdit) return; // 🎨 v editoru HUD tlačítko nereaguje
                const g = gameRef.current;
                if (g.running && !g.paused && !g.over) g.userPaused = !g.userPaused;
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              ⏸
            </button>
          )}
          </div>
        </div>

        {/* ❤️📊 LEVÝ DOLNÍ ROH - jeden sloupec: HP bar, pak cooldown bary (desktop) nebo tlačítka 💨⚡ (mobil) */}
        <div
          className={"absolute bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] left-[calc(env(safe-area-inset-left,0px)+12px)] flex w-40 select-none flex-col gap-2 sm:w-52" + (hudEdit ? " ltp-hud-el" + (hudSel === "bars" ? " is-sel" : "") : "")}
          style={hudWrapStyle("bars")}
          onPointerDown={hudDown("bars")}
          onPointerMove={hudMove}
          onPointerUp={hudUp}
          onPointerCancel={hudUp}
        >
          {!ui.classic && (
            <div className="pointer-events-none flex items-center gap-2 text-[10px] font-semibold text-white/80 sm:text-xs">
              <span>🏰</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full border border-white/15 bg-black/60 sm:h-2.5">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${(ui.chp / ui.cmax) * 100}%`,
                    background: ui.chp / ui.cmax > 0.35 ? "linear-gradient(90deg,#fbbf24,#d97706)" : "linear-gradient(90deg,#f87171,#dc2626)",
                  }}
                />
              </div>
            </div>
          )}
          <div className="pointer-events-none flex items-center gap-2 text-[10px] font-semibold text-white/80 sm:text-xs">
            <span>❤️</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full border border-white/15 bg-black/60 sm:h-3">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${(ui.hp / ui.maxHp) * 100}%`,
                  background: ui.hp / ui.maxHp > 0.4 ? "linear-gradient(90deg,#f87171,#fb923c)" : "#ef4444",
                }}
              />
            </div>
            <span>
              {ui.hp}/{ui.maxHp}
            </span>
          </div>
          {!isTouch && started && !over && (
            <div className="pointer-events-none flex flex-col gap-1 text-[9px] font-semibold text-white/70 sm:text-[10px]">
              <div className="flex items-center gap-1.5">
                <span>⚡</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-white/10 bg-black/60">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-400"
                    style={{ width: `${Math.min(100, (1 - ui.ult / ui.ultMax) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span>💨</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-white/10 bg-black/60">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300"
                    style={{ width: `${ui.dash * 100}%` }}
                  />
                </div>
              </div>
            </div>
          )}
          {((isTouch && started && !over && !upgrades && !crate && !sbx) || hudEdit) && (
            <div
              className={"flex select-none items-end gap-2" + (!hudEdit ? "" : " ltp-hud-el" + (hudSel === "abils" ? " is-sel" : ""))}
              style={hudWrapStyle("abils")}
              onPointerDown={hudDown("abils")}
              onPointerMove={hudMove}
              onPointerUp={hudUp}
              onPointerCancel={hudUp}
            >
              <button
                aria-label="Úhyb"
                className="ltp-tbtn relative flex h-16 w-16 touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/60 text-2xl transition active:scale-95 active:bg-sky-400/70 sm:h-20 sm:w-20 sm:text-3xl"
                style={{
                  background: ui.dash >= 1 ? "rgba(56,189,248,0.35)" : "rgba(30,41,59,0.6)",
                  opacity: ui.dash >= 1 ? 1 : 0.55,
                }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hudEdit) dashRef.current = true;
                }}
                onTouchStart={() => {
                  if (!hudEdit) dashRef.current = true;
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                💨
                <span className="absolute bottom-1 left-2 right-2 h-1 overflow-hidden rounded-full bg-black/50">
                  <span className="block h-full rounded-full bg-sky-300" style={{ width: `${Math.min(100, ui.dash * 100)}%` }} />
                </span>
              </button>
              <button
                aria-label="Ultimátum"
                className="ltp-tbtn relative flex h-14 w-14 touch-none select-none items-center justify-center rounded-full border-2 border-fuchsia-300/60 text-xl transition active:scale-95 sm:h-16 sm:w-16 sm:text-2xl"
                style={{
                  background: ui.ult <= 0 ? "rgba(217,70,239,0.45)" : "rgba(30,41,59,0.6)",
                  opacity: ui.ult <= 0 ? 1 : 0.6,
                }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hudEdit) {
                    if (MPNET.role === "guest") mpGuestUlt();
                    else castUlt(gameRef.current);
                  }
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                {ui.ult > 0 ? `⏳${Math.ceil(ui.ult)}` : ULTS[gameRef.current.cls]?.emoji || "⚡"}
                <span className="absolute bottom-1 left-2 right-2 h-1 overflow-hidden rounded-full bg-black/50">
                  <span className="block h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-400" style={{ width: `${Math.min(100, (1 - ui.ult / ui.ultMax) * 100)}%` }} />
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 🧪📈 PRAVÝ DOLNÍ ROH - jeden sloupec: sandbox tlačítko nad XP barem */}
        <div
          className={"absolute bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] right-[calc(env(safe-area-inset-right,0px)+12px)] flex w-[46%] max-w-[280px] select-none flex-col items-end gap-2" + (hudEdit ? " ltp-hud-el" + (hudSel === "xp" ? " is-sel" : "") : "")}
          style={hudWrapStyle("xp")}
          onPointerDown={hudDown("xp")}
          onPointerMove={hudMove}
          onPointerUp={hudUp}
          onPointerCancel={hudUp}
        >
          {started && !over && !upgrades && !crate && !sbx && gameRef.current.sandbox && (
            <button
              aria-label="Sandbox"
              className="ltp-sbxbtn pointer-events-auto flex h-11 w-11 touch-none select-none items-center justify-center rounded-full border-2 border-fuchsia-300/70 bg-fuchsia-500/35 text-xl transition active:scale-95"
              onClick={hudEdit ? undefined : sbxOpen}
              onContextMenu={(e) => e.preventDefault()}
            >
              🧪
            </button>
          )}
          <div className="pointer-events-none flex w-full items-center gap-2 text-[10px] text-white/70 sm:text-xs">
            <span className="font-semibold text-white/85">XP</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full border border-white/10 bg-black/60 sm:h-2.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-teal-300 to-emerald-400 transition-all"
                style={{ width: `${Math.min(100, (ui.xp / ui.need) * 100)}%` }}
              />
            </div>
            <span>
              {ui.xp}/{ui.need}
            </span>
          </div>
        </div>

        {/* 🎨 v1.19 pánvek nástrojů editoru HUD */}
        {hudEdit && (
          <div className="pointer-events-auto absolute left-1/2 top-16 z-40 w-[92%] max-w-[340px] -translate-x-1/2 rounded-2xl border border-amber-300/40 bg-[#101d14]/90 p-2.5 text-center shadow-2xl backdrop-blur-lg">
            <div className="text-xs font-black tracking-wide text-amber-200">{trk("hud_title")}</div>
            <p className="mt-0.5 text-[9px] leading-snug text-white/60">{trk("hud_hint")}</p>
            <div className="mt-1.5 text-[10px] font-bold text-emerald-200">{trk("hud_n_" + hudSel)}</div>
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              <button onClick={() => hudScale(-1)} className="rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold active:scale-90">➖</button>
              <button onClick={() => hudScale(1)} className="rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold active:scale-90">➕</button>
              <button onClick={hudResetSel} className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-bold active:scale-90">{trk("hud_reset")}</button>
              <button onClick={hudResetAll} className="rounded-lg border border-red-300/30 bg-red-500/15 px-2 py-1 text-[10px] font-bold text-red-100 active:scale-90">{trk("hud_reset_all")}</button>
              <button onClick={hudFinish} className="rounded-lg border border-emerald-300/50 bg-emerald-500/25 px-3 py-1 text-[10px] font-extrabold text-emerald-100 active:scale-90">✅ {trk("hud_done")}</button>
            </div>
          </div>
        )}
        {/* drag-proxy pro prvky kreslené na canvasu - minimapa a boss bar */}
        {hudEdit &&
          (() => {
            const m = hudCfg.mini || {};
            const msc = m.s || 1;
            const ms2 = Math.min(110, Math.round(VH * 0.17)) * msc;
            const mx2 = m.x != null ? m.x * VW : VW - ms2 - 14;
            const my2 = m.y != null ? m.y * VH : MM_Y + 2;
            const b = hudCfg.boss || {};
            const bsc = b.s || 1;
            const bw2 = Math.min(300, VW * 0.5) * bsc;
            const bx2 = b.x != null ? b.x * VW : (VW - bw2) / 2;
            const by2 = b.y != null ? b.y * VH : MM_Y + 2;
            const proxyProps = (id: string) => ({
              className: "ltp-hud-proxy" + (hudSel === id ? " is-sel" : ""),
              onPointerDown: hudDown(id),
              onPointerMove: hudMove,
              onPointerUp: hudUp,
              onPointerCancel: hudUp,
            });
            return (
              <>
                <div {...proxyProps("mini")} style={{ left: mx2, top: my2, width: ms2, height: ms2 }} />
                <div {...proxyProps("boss")} style={{ left: bx2, top: by2, width: bw2, height: 22 * bsc }} />
              </>
            );
          })()}

        {!started && !over && !hudEdit && (
          <div className="ltp-menu absolute inset-0 flex flex-col items-center overflow-hidden text-center">
            {/* 🌌 aurora koule - plovoucí světla za menu (Survivor.io lobbystický vibe) */}
            <div className="ltp-orb" style={{ background: "#34d399", width: 340, height: 340, top: "-8%", left: "-6%" }} />
            <div className="ltp-orb" style={{ background: "#8b5cf6", width: 300, height: 300, top: "28%", right: "-8%", animationDelay: "-4.5s" }} />
            <div className="ltp-orb" style={{ background: "#f59e0b", width: 260, height: 260, bottom: "-10%", left: "18%", animationDelay: "-9s" }} />
            {/* 📜 scrollovatelný obsah menu - start bar je mimo něj, takže nikdy nezjede ani se nepřekryje */}
            <div className="relative z-10 flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto overscroll-contain p-3 pb-8 sm:gap-3 sm:p-6 sm:pb-10">
            <div className="relative flex shrink-0 flex-col items-center gap-1 pt-1">
              <h2 className="ltp-title">
                🌾 {trk("title")}
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold tracking-wide text-white/40">v{GAME_VERSION} · {GAME_BUILD}</span>
                <button
                  aria-label="Fullscreen"
                  onClick={toggleFs}
                  className="rounded-lg border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/60 transition active:scale-95 hover:bg-white/15"
                >
                  {isFs ? "🗗" : "🖥️"}
                </button>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                <span className="ltp-chip">🏆 {trk("menu_best")}: 🌱{Math.max(best, ...Object.values(meta.best || {}))}</span>
                <span className="ltp-chip">🌱 {meta.pts} {trk("seeds")}</span>
                {(meta.board || [])[0] && <span className="ltp-chip border-amber-300/40 bg-amber-400/15 text-amber-200">🥇 {(meta.board || [])[0].name} · 🌱{(meta.board || [])[0].score}</span>}
              </div>
            </div>
            {/* taby: hráč / ko-op / strom / žebříček / více */}
            <div className="ltp-glass relative z-10 flex w-full max-w-2xl shrink-0 items-center justify-center gap-1.5 rounded-2xl p-1.5">
              {(
                [
                  { id: "cls", emoji: "🎭", label: "Hráč" },
                  { id: "mp", emoji: "👥", label: "Ko-op" },
                  { id: "tree", emoji: "🌳", label: "Strom" },
                  { id: "board", emoji: "🥇", label: "Žebříček" },
                  { id: "more", emoji: "⚙️", label: "Více" },
                ] as const
              ).map((tb) => (
                <button
                  key={tb.id}
                  onClick={() => setMenuTab(tb.id)}
                  className={`ltp-card flex-1 rounded-xl border-2 px-2 py-2 text-[10px] font-bold active:scale-95 sm:px-3 sm:text-sm ${
                    menuTab === tb.id
                      ? "border-emerald-300/80 bg-gradient-to-b from-emerald-400/30 to-teal-500/15 text-emerald-100 shadow-[0_0_18px_rgba(52,211,153,.4)]"
                      : "border-white/10 bg-white/5 text-white/55"
                  }`}
                >
                  {tb.emoji} {trk("tab_" + tb.id)}
                </button>
              ))}
            </div>

            <div className="flex w-full flex-1 flex-col items-center justify-center gap-2 sm:gap-3">
              {menuTab === "cls" && (
                <>
                  <div className="grid w-full max-w-2xl grid-cols-2 gap-2 sm:grid-cols-4">
                    {CLASSES.map((c) => {
                      const open = clsUnlocked(meta, c.id) || sandboxSel;
                      const sel = clsSel === c.id;
                      return (
                        <button
                          key={c.id}
                          onClick={() => {
                            if (open) {
                              setClsSel(c.id);
                              // 👥 host si může classu přepnout i po připojení - hostitele to notifikuje
                              if (MPNET.role === "guest") {
                                MPNET.myCls = c.id;
                                mpPublish(MPNET.code, { k: "cls", f: MPNET.myId, cls: c.id });
                                mpSend({ t: "join2", name: MPNET.myName, cls: c.id, load: mpMyLoadout() });
                              }
                            } else if (meta.pts >= CLS_UNLOCK_COST) {
                              setMeta((m) => {
                                const nm = { ...m, pts: m.pts - CLS_UNLOCK_COST, unlock: { ...m.unlock, [c.id]: true } };
                                saveMeta(nm);
                                return nm;
                              });
                              setClsSel(c.id);
                            }
                          }}
                          className={`ltp-card ltp-sheen relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 active:scale-95 sm:p-3 ${open ? "" : "opacity-60"}`}
                          style={{
                            borderColor: sel ? c.color : "rgba(255,255,255,0.12)",
                            background: sel
                              ? `linear-gradient(to bottom right, ${c.color}38, rgba(255,255,255,0.04))`
                              : "rgba(255,255,255,0.04)",
                            boxShadow: sel ? `0 0 24px ${c.color}55, 0 10px 30px rgba(0,0,0,.45)` : "0 6px 20px rgba(0,0,0,.35)",
                          }}
                        >
                          <span
                            className="flex h-11 w-11 items-center justify-center rounded-full text-2xl sm:h-12 sm:w-12 sm:text-3xl"
                            style={{
                              background: `radial-gradient(circle at 35% 30%, ${c.color}66, rgba(0,0,0,0.4))`,
                              boxShadow: `inset 0 0 0 1.5px ${c.color}aa`,
                              filter: sel ? `drop-shadow(0 0 10px ${c.color}cc)` : undefined,
                            }}
                          >
                            {c.emoji}
                          </span>
                          <span className="text-xs font-extrabold sm:text-sm" style={{ color: sel ? c.color : "#e2e8f0" }}>
                            {trk("cls_" + c.id)}
                          </span>
                          <span className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[9px] font-semibold text-white/70">
                            {WEAPONS[c.weapon].emoji} {trk("wpn_" + c.weapon)}
                          </span>
                          <span className="text-[8px] leading-tight text-white/50">
                            {trk("dsc_" + c.id)}
                          </span>
                          <span className="rounded-full border border-red-400/25 bg-red-500/15 px-2 py-0.5 text-[9px] font-bold text-red-200">❤️ {c.hp}</span>
                          {!open && (
                            <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-lg bg-black/75 px-1 py-1 text-[9px] font-bold text-amber-300">
                              🔒 🌱{CLS_UNLOCK_COST}
                            </span>
                          )}
                          {!open && meta.pts < CLS_UNLOCK_COST && (
                            <span className="absolute inset-x-0 bottom-1 text-center text-[8px] text-white/40">
                              {trk("locked")}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {/* ⚖️ obtížnost + 📅 denní výzva */}
                  <div className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-1.5">
                    {DIFFS.map((d, i) => (
                      <button
                        key={d.name}
                        onClick={() => setDiffSel(i)}
                        className={`ltp-card rounded-xl border-2 px-3 py-1.5 text-[11px] font-bold active:scale-95 ${
                          diffSel === i
                            ? "border-amber-300/80 bg-gradient-to-b from-amber-400/30 to-orange-500/20 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,.4)]"
                            : "border-white/12 bg-white/5 text-white/55"
                        }`}
                      >
                        {d.emoji} {trk("diff_" + i)} {d.seed !== 1 ? `(🌱×${d.seed})` : ""}
                      </button>
                    ))}
                    <button
                      onClick={() => setDailyRun((v) => !v)}
                      className={`ltp-card rounded-xl border-2 px-3 py-1.5 text-[11px] font-bold active:scale-95 ${
                        dailyRun
                          ? "border-fuchsia-300/80 bg-gradient-to-b from-fuchsia-400/30 to-violet-500/20 text-fuchsia-100 shadow-[0_0_16px_rgba(232,121,249,.45)]"
                          : "border-white/12 bg-white/5 text-white/55"
                      }`}
                    >
                      {trk("daily_btn")} {dailyRun ? trk("daily_on") : ""}
                    </button>
                  </div>
                  {dailyRun && (() => {
                    const dd = (new Date().getDate() + new Date().getMonth()) % 3;
                    const d = DIFFS[dd] || DIFFS[1];
                    return (
                      <p className="max-w-md rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-2 text-[10px] text-fuchsia-200">
                        {trk("daily_note").replace("{d}", `${d.emoji} ${trk("diff_" + dd)}`)}
                      </p>
                    );
                  })()}
                  <p className="max-w-md text-[10px] text-white/60 sm:text-[11px]">
                    {isTouch ? trk("hint_touch") : trk("hint_kbd")}
                  </p>
                  <p className="max-w-md rounded-xl border border-white/15 bg-white/5 p-2 text-[10px] leading-relaxed text-white/70 sm:text-[11px]">
                    {trk("legend")}
                  </p>
                </>
              )}
              {menuTab === "mp" && (
                <div className="flex w-full max-w-2xl flex-col items-center gap-2.5">
                  {mpUiState.role === "off" && (
                    <>
                      <div className="grid w-full gap-2 sm:grid-cols-2">
                        {/* 👪 hostitel - založí místnost a rozešle kód */}
                        <div className="ltp-glass flex flex-col items-center gap-2 rounded-2xl border border-emerald-300/25 p-4 text-center">
                          <span className="text-4xl drop-shadow-[0_0_10px_rgba(52,211,153,.5)]">👪</span>
                          <span className="text-sm font-extrabold text-emerald-100">{trk("mp_create")}</span>
                          <span className="text-[10px] leading-relaxed text-white/55">{trk("mp_host_desc")}</span>
                          <button
                            onClick={() => mpHostCreate(meta.lastName || "Hostitel", clsSel)}
                            className="ltp-btn mt-auto w-full rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-6 py-2.5 text-sm font-extrabold text-emerald-950 transition hover:brightness-110 active:scale-95"
                          >
                            ▶ {trk("mp_create")}
                          </button>
                        </div>
                        {/* 🔑 host - zadá kód od hostitele */}
                        <div className="ltp-glass flex flex-col items-center gap-2 rounded-2xl border border-amber-300/25 p-4 text-center">
                          <span className="text-4xl drop-shadow-[0_0_10px_rgba(251,191,36,.5)]">🔑</span>
                          <span className="text-sm font-extrabold text-amber-100">{trk("mp_join")}</span>
                          <span className="text-[10px] leading-relaxed text-white/55">{trk("mp_guest_desc")}</span>
                          <div className="mt-auto flex w-full items-center gap-2">
                            <input
                              value={mpJoinCode}
                              onChange={(e) => setMpJoinCode(e.target.value.toUpperCase())}
                              placeholder={trk("mp_code_ph")}
                              maxLength={5}
                              className="w-full rounded-2xl border-2 border-white/15 bg-black/30 px-3 py-2 text-center text-lg font-black tracking-[0.3em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-normal placeholder:text-white/35"
                            />
                            <button
                              onClick={() => {
                                if (mpJoinCode.trim().length >= 4) mpGuestJoin(mpJoinCode.trim(), meta.lastName || "Hráč", clsSel);
                              }}
                              className="ltp-btn shrink-0 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-300 px-4 py-2 text-lg font-extrabold text-amber-950 transition hover:brightness-110 active:scale-95"
                            >
                              🔑
                            </button>
                          </div>
                        </div>
                      </div>
                      <p className="max-w-md rounded-xl border border-white/15 bg-white/5 p-2 text-[10px] leading-relaxed text-white/70 sm:text-[11px]">
                        {trk("mp_note")}
                      </p>
                    </>
                  )}
                  {mpUiState.role !== "off" && (
                    <div className="flex w-full max-w-sm flex-col items-center gap-2.5">
                      {mpUiState.role === "host" ? (
                        <div className="ltp-glass flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-emerald-300/40 px-6 py-3">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200/70">{trk("mp_code_lbl")}</span>
                          <span className="text-3xl font-black tracking-[0.35em] text-emerald-100 drop-shadow-[0_0_12px_rgba(52,211,153,.45)]">{mpUiState.code}</span>
                        </div>
                      ) : (
                        <div
                          className={
                            "ltp-glass w-full rounded-2xl border-2 px-6 py-2.5 text-center text-xs font-bold " +
                            (mpUiState.status === "connected" ? "border-emerald-300/40 text-emerald-100" : "border-white/15 text-white/75")
                          }
                        >
                          {mpUiState.status === "connected"
                            ? "✅ " + trk("mp_waiting")
                            : mpUiState.status === "clsTaken"
                              ? "⚠️ " + trk("mp_cls_taken")
                              : mpUiState.status === "full"
                                ? "🚫 " + trk("mp_full")
                                : mpUiState.status === "lost" || mpUiState.status === "fail"
                                  ? "💔 " + trk("mp_disc")
                                  : "⏳ " + trk("mp_joining") + "…"}
                        </div>
                      )}
                      {mpUiState.role === "host" && (
                        <button
                          onClick={() => {
                            try {
                              navigator.clipboard.writeText(mpUiState.code);
                            } catch {}
                            setMpCopied(true);
                            setTimeout(() => setMpCopied(false), 1500);
                          }}
                          className="ltp-btn rounded-xl border border-white/15 bg-white/10 px-4 py-1.5 text-[11px] font-bold text-white/80 active:scale-95"
                        >
                          {mpCopied ? "✅ " + trk("mp_copied") : "📋 " + trk("mp_copy")}
                        </button>
                      )}
                      {/* 🪑 sloty hráčů - obsazené i prázdné, ať je vidět kapacita místnosti */}
                      <div className="ltp-glass flex w-full flex-col gap-1.5 rounded-2xl border border-white/12 bg-black/25 p-3">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{trk("mp_players")}</span>
                        {[0, 1, 2].map((slot) => {
                          const p = (mpUiState.players || [])[slot];
                          const pc = p ? CLASSES.find((c) => c.id === p.cls) : null;
                          return p ? (
                            <div
                              key={p.id}
                              className="flex items-center gap-2.5 rounded-xl border border-emerald-300/25 bg-gradient-to-r from-emerald-400/10 to-transparent px-3 py-2 text-xs font-bold text-white/90"
                            >
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-full text-lg"
                                style={{ background: pc ? `radial-gradient(circle at 35% 30%, ${pc.color}55, rgba(0,0,0,.4))` : "rgba(255,255,255,.06)" }}
                              >
                                {pc ? pc.emoji : "❓"}
                              </span>
                              <span className="flex flex-col leading-tight">
                                <span>
                                  {p.name || "Hráč"} {p.local && <span className="text-emerald-300">· {trk("mp_you")}</span>}
                                </span>
                                <span className="text-[10px] font-semibold text-white/45">{pc ? trk("cls_" + p.cls) : ""}</span>
                              </span>
                            </div>
                          ) : (
                            <div
                              key={"slot" + slot}
                              className="flex items-center gap-2.5 rounded-xl border border-dashed border-white/15 bg-white/[.02] px-3 py-2 text-[11px] font-semibold text-white/35"
                            >
                              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-white/15 text-white/25">+</span>
                              {trk("mp_slot_empty")}
                            </div>
                          );
                        })}
                      </div>
                      <p className="max-w-md text-[10px] leading-relaxed text-white/60 sm:text-[11px]">
                        {mpUiState.role === "host" ? trk("mp_host_hint") : trk("mp_guest_hint")}
                      </p>
                      <button
                        onClick={() => {
                          mpTeardown();
                          setMpUi({ role: "off", code: "", status: "", players: [] });
                        }}
                        className="ltp-btn rounded-xl border border-red-300/30 bg-red-500/15 px-4 py-1.5 text-[11px] font-bold text-red-200 active:scale-95"
                      >
                        {trk("mp_leave")}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 🥇 žebříček nejlepších runů - arcade tabule se zlatými medailemi */}
              {menuTab === "board" && (
                <div className="ltp-glass flex w-full max-w-2xl flex-col gap-2 rounded-2xl p-3">
                  <h3 className="bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 bg-clip-text text-sm font-black text-transparent sm:text-base">
                    🥇 {trk("board_title")}
                  </h3>
                  {/* 🌍 stav spojení se serverovým žebříčkem */}
                  <div className="text-center text-[10px] font-bold sm:text-[11px]">
                    {lbStatus === "online" ? (
                      <span className="text-emerald-300">🌍 {trk("board_global")}</span>
                    ) : lbStatus === "loading" ? (
                      <span className="text-white/50">⏳ {trk("board_loading")}</span>
                    ) : lbStatus === "offline" ? (
                      <span className="text-amber-200/80">📰 {trk("board_offline")}</span>
                    ) : (
                      <span className="text-white/40">💾 {trk("board_note")}</span>
                    )}
                  </div>
                  {/* 🎭 v1.27: filtr žebříčku podle classy a obtížnosti */}
                  <div className="flex flex-wrap justify-center gap-1">
                    {[
                      { id: "", label: "🌍" },
                      ...CLASSES.map((c) => ({ id: "c:" + c.id, label: c.emoji })),
                      { id: "d:0", label: "🌿" },
                      { id: "d:1", label: "⚔️" },
                      { id: "d:2", label: "😈" },
                    ].map((flt) => (
                      <button
                        key={flt.id}
                        onClick={() => setBoardFilter(flt.id)}
                        className={`rounded-lg border px-2 py-0.5 text-[12px] transition active:scale-95 ${
                          boardFilter === flt.id
                            ? "border-amber-300/70 bg-amber-400/25 shadow-[0_0_10px_rgba(251,191,36,.4)]"
                            : "border-white/10 bg-white/5 opacity-50 hover:opacity-90"
                        }`}
                      >
                        {flt.label}
                      </button>
                    ))}
                  </div>
                  {(() => {
                    // 🌍 online = globální rekordy všech hráčů, jinak lokální top 10 z prohlížeče
                    const show: ScoreEntry[] =
                      (lbStatus === "online" && lbRows ? lbRows.slice(0, LB_SHOW) : (meta.board || []).slice(0, BOARD_MAX)).filter((en) =>
                        !boardFilter || (boardFilter.startsWith("c:") ? en.cls === boardFilter.slice(2) : en.diff === +boardFilter.slice(2)));
                    return show.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-white/55 sm:text-sm">
                      {trk("board_empty")}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {show.map((en, i) => {
                        const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
                        const c = CLASSES.find((x) => x.id === en.cls);
                        return (
                          <div
                            key={i}
                            className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] sm:text-xs ${
                              i === 0
                                ? "border-amber-300/60 bg-gradient-to-r from-amber-400/20 via-amber-300/10 to-transparent shadow-[0_0_16px_rgba(251,191,36,.25)]"
                                : i < 3
                                  ? "border-amber-300/30 bg-amber-400/10"
                                  : "border-white/10 bg-white/5"
                            }`}
                          >
                            <span className="w-8 shrink-0 text-left font-black text-amber-200">{medal}</span>
                            <span className="flex-1 truncate text-left font-bold text-white/90">{en.name}</span>
                            <span title={trk("cls_" + en.cls)}>{c ? c.emoji : "❔"}</span>
                            <span className="shrink-0 font-bold text-lime-200">🌱{en.score}</span>
                            <span className="hidden shrink-0 text-white/55 sm:inline">Lv {en.level}</span>
                            <span className="hidden shrink-0 text-white/55 sm:inline">☠️{en.kills}</span>
                            <span className="hidden shrink-0 text-white/55 md:inline">
                              {Math.floor(en.time / 60)}:{Math.floor(en.time % 60).toString().padStart(2, "0")}
                            </span>
                            <span className="hidden shrink-0 text-white/40 lg:inline">{en.date}</span>
                          </div>
                        );
                      })}
                      {lbStatus !== "online" && (
                      <button
                        onClick={clearBoard}
                        className={`mt-1 self-center rounded-xl border-2 px-4 py-1.5 text-[11px] font-bold transition active:scale-95 sm:text-xs ${
                          boardClearConfirm
                            ? "border-red-400/70 bg-red-500/30 text-red-100"
                            : "border-white/15 bg-white/5 text-white/50 hover:bg-white/10"
                        }`}
                      >
                        {boardClearConfirm ? `😱 ${trk("board_confirm")}` : trk("board_clear")}
                      </button>
                      )}
                    </div>
                  );
                  })()}
                  <p className="text-center text-[10px] text-white/40">
                    {lbStatus === "online" ? trk("board_global_note") : trk("board_note")}
                  </p>
                  {/* 🏅 rekordy za classy + denní rekord (dříve v tabu Trofeje) */}
                  {Object.keys(meta.best || {}).length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-2">
                      <p className="mb-1 text-[10px] font-bold text-white/70">{trk("records")}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(meta.best || {}).map(([cid, sc]) => {
                          const c = CLASSES.find((x) => x.id === cid);
                          return (
                            <span key={cid} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-[10px] text-white/70">
                              {c ? `${c.emoji} ${trk("cls_" + cid)}` : cid}: 🌱{sc}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {meta.daily?.best ? (
                    <div className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-2 text-center text-[11px] text-fuchsia-200">
                      📅 {trk("daily_best").replace("📅 ", "")} 🌱{meta.daily.best}
                    </div>
                  ) : null}
                </div>
              )}
              {menuTab === "more" && (
                <div className="flex w-full max-w-2xl flex-col items-center gap-2.5">
                  {/* 🌍 jazyk + 🎨 editor HUD (dříve v horní liště menu) */}
                  <div className="ltp-glass flex w-full flex-col gap-2 rounded-2xl p-3">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{trk("more_lang")}</span>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {LANGS.map((lg) => (
                        <button
                          key={lg.id}
                          onClick={() => changeLang(lg.id)}
                          className={`rounded-xl border-2 px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                            lang === lg.id ? "border-sky-400/70 bg-sky-500/25 text-sky-100" : "border-white/10 bg-white/5 text-white/55"
                          }`}
                        >
                          {lg.flag} {lg.label}
                        </button>
                      ))}
                      {/* 🎨 v1.19 editor HUD - rozházej si minimapu, životy a abilitky po obrazovce dle libosti */}
                      <button
                        aria-label="Editor HUD"
                        onClick={() => {
                          setHudSel("bars");
                          setHudEdit(true);
                        }}
                        className="rounded-xl border-2 border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-[11px] font-bold text-sky-100 transition active:scale-95"
                      >
                        {trk("hud_edit")}
                      </button>
                    </div>
                  </div>
                  {/* 🧪 sandbox - experimenty a režim mapy */}
                  <div className="ltp-glass flex w-full flex-col gap-2 rounded-2xl p-3">
                    <button
                      onClick={() => setSandboxSel((s) => !s)}
                      className={`ltp-card ltp-sheen w-full rounded-2xl border-2 p-3 active:scale-95 ${
                        sandboxSel
                          ? "border-fuchsia-300/80 bg-gradient-to-br from-fuchsia-500/30 to-violet-600/25 text-fuchsia-100 shadow-[0_0_26px_rgba(232,121,249,.5)]"
                          : "border-white/15 bg-white/5 text-white/60"
                      }`}
                    >
                      <p className="text-sm font-bold">{sandboxSel ? trk("sbx_on") : trk("sbx_off")}</p>
                      <p className="text-[10px] opacity-70">{sandboxSel ? trk("sbx_click_on") : trk("sbx_click_off")}</p>
                    </button>
                    {/* 🔄 přepínač režimu mapy - 🏰 hradová stezka, nebo 🌾 klasická louka bez hradu (platí od dalšího runu) */}
                    <button
                      aria-label={meta.classic ? trk("mode_classic") : trk("mode_castle")}
                      onClick={() => {
                        setMeta((m) => {
                          const nm = { ...m, classic: !m.classic };
                          saveMeta(nm);
                          return nm;
                        });
                      }}
                      className={`ltp-card w-full rounded-2xl border-2 px-3 py-2 text-[11px] font-bold active:scale-95 ${
                        meta.classic
                          ? "border-lime-300/80 bg-gradient-to-b from-lime-400/30 to-emerald-500/20 text-lime-100 shadow-[0_0_16px_rgba(163,230,53,.45)]"
                          : "border-amber-300/80 bg-gradient-to-b from-amber-400/30 to-orange-500/20 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,.4)]"
                      }`}
                    >
                      {meta.classic ? trk("mode_classic") : trk("mode_castle")}
                    </button>
                    <p className="w-full rounded-xl border border-white/15 bg-white/5 p-2 text-[10px] leading-relaxed text-white/70">
                      {trk("mode_note")}
                    </p>
                    <ul className="w-full space-y-1.5 rounded-xl border border-white/15 bg-white/5 p-3 text-left text-[11px] text-white/70 sm:text-xs">
                      <li>{trk("sbx_1")}</li>
                      <li>{trk("sbx_2")}</li>
                      <li>{trk("sbx_3")}</li>
                      <li>{trk("sbx_4")}</li>
                    </ul>
                    <p className="text-[10px] text-white/45">{trk("sbx_note")}</p>
                  </div>
                  {/* 💾 přenos postavy mezi zařízeními */}
                  <div className="ltp-glass flex w-full flex-col gap-2 rounded-2xl p-3">
                    <h3 className="bg-gradient-to-r from-sky-300 via-cyan-200 to-sky-300 bg-clip-text text-sm font-black text-transparent sm:text-base">
                      {trk("save_title")}
                    </h3>
                    <p className="text-left text-[10px] leading-relaxed text-white/60 sm:text-[11px]">{trk("save_note")}</p>
                    <textarea
                      readOnly
                      onFocus={(e) => e.currentTarget.select()}
                      value={(() => {
                        try {
                          return btoa(encodeURIComponent(JSON.stringify(meta)));
                        } catch {
                          return "";
                        }
                      })()}
                      className="h-20 w-full resize-none rounded-xl border border-white/15 bg-black/40 p-2 font-mono text-[10px] text-lime-200"
                    />
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        onClick={() => {
                          try {
                            navigator.clipboard.writeText(btoa(encodeURIComponent(JSON.stringify(meta))));
                            setSaveMsg(trk("save_copied"));
                          } catch {
                            setSaveMsg(trk("save_bad"));
                          }
                        }}
                        className="rounded-xl border-2 border-sky-400/50 bg-sky-500/20 px-4 py-1.5 text-[11px] font-bold text-sky-100 transition active:scale-95 sm:text-xs"
                      >
                        {trk("save_copy")}
                      </button>
                    </div>
                    <textarea
                      value={saveIn}
                      onChange={(e) => setSaveIn(e.target.value)}
                      placeholder={trk("save_ph")}
                      className="h-16 w-full resize-none rounded-xl border border-white/15 bg-black/40 p-2 font-mono text-[10px] text-amber-200"
                    />
                    <button
                      onClick={() => {
                        try {
                          const p2 = JSON.parse(decodeURIComponent(atob(saveIn.trim())));
                          if (p2 && typeof p2.pts === "number" && p2.lvl) {
                            const nm2: Meta = { ...loadMeta(), ...p2 };
                            saveMeta(nm2);
                            setMeta(nm2);
                            setSaveMsg(trk("save_imported"));
                          } else {
                            setSaveMsg(trk("save_bad"));
                          }
                        } catch {
                          setSaveMsg(trk("save_bad"));
                        }
                      }}
                      className="rounded-xl border-2 border-amber-400/50 bg-amber-500/20 px-4 py-1.5 text-[11px] font-bold text-amber-100 transition active:scale-95 sm:text-xs"
                    >
                      {trk("save_paste")}
                    </button>
                    {saveMsg && <p className="text-center text-[11px] font-bold text-white/80">{saveMsg}</p>}
                  </div>
                </div>
              )}
              {menuTab === "tree" && (
                <>
                  <SkillTree meta={meta} onBuy={buyTree} />
                  {/* 🔄 restart hry - smaže upgrady a měny; vyžaduje 3 potvrzení, ať to nikdo nezmáčkne omylem */}
                  <button
                    onClick={resetGame}
                    className={`rounded-xl border-2 px-4 py-1.5 text-[11px] font-bold transition active:scale-95 sm:text-xs ${
                      resetStep === 0
                        ? "border-red-400/40 bg-red-500/10 text-red-300/80 hover:bg-red-500/20"
                        : resetStep === 1
                          ? "border-red-400/70 bg-red-500/30 text-red-200 hover:bg-red-500/40"
                          : "animate-pulse border-red-300 bg-red-500/60 text-white"
                    }`}
                  >
                    {resetDone ? trk("reset_done") : resetStep === 0 ? trk("reset_btn") : resetStep === 1 ? trk("reset_w1") : trk("reset_w2")}
                  </button>
                </>
              )}
            </div>

            {sandboxSel && menuTab !== "more" && (
              <span className="rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[10px] font-bold text-fuchsia-200 sm:text-[11px]">
                🧪 {trk("sbx_badge").replace("🧪 ", "")}
              </span>
            )}
            </div>
            {/* 📌 rezerva místa pro start bar - sám žije JINDE (vlastní vrstva pod rootem) */}
            <div className="w-full shrink-0" style={{ height: "132px" }} />
          </div>
        )}

        {upgrades && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto bg-black/80 p-3 backdrop-blur-md sm:gap-4 sm:p-6">
            <h2 className="bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-200 bg-clip-text text-2xl font-black text-transparent drop-shadow-[0_0_14px_rgba(251,191,36,.5)] sm:text-3xl">
              {trk("lvlup")}
            </h2>
            <div className="flex w-full max-w-2xl flex-1 flex-col justify-center gap-2 sm:grid sm:grid-cols-3 sm:gap-3">
              {upgrades.map((u) => (
                <UpgradeCard key={u.id} u={u} onPick={applyUpgrade} />
              ))}
            </div>
            <p className="text-[10px] text-white/45">
              {!isTouch ? trk("keys_pick") : ""}
            </p>
          </div>
        )}

        {crate && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto bg-black/85 p-3 backdrop-blur-md sm:gap-4 sm:p-6">
            <h2 className="bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-200 bg-clip-text text-2xl font-black text-transparent drop-shadow-[0_0_14px_rgba(251,191,36,.5)] sm:text-3xl">
              {trk("crate")}
            </h2>
            <div className="flex w-full max-w-3xl flex-1 flex-col justify-center gap-2 overflow-y-auto sm:grid sm:grid-cols-3 sm:gap-3">
              {crate.map((u) => (
                <UpgradeCard key={u.id} u={u} onPick={applyCrate} />
              ))}
            </div>
            {!isTouch && <p className="text-[10px] text-white/45">{trk("crate_keys")}</p>}
          </div>
        )}
        {sbx && (
          <div className="absolute inset-0 z-40 flex flex-col overflow-hidden backdrop-blur-md" style={{ background: "radial-gradient(120% 90% at 50% 0%, rgba(76,29,149,.55) 0%, rgba(13,6,24,.94) 55%, rgba(5,2,10,.97) 100%)" }}>
            {/* 🔝 sticky hlavička */}
            <div className="shrink-0 border-b border-fuchsia-400/25 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top,0px)+12px)]" style={{ background: "rgba(13,6,24,.85)" }}>
              <h2 className="bg-gradient-to-r from-fuchsia-300 via-violet-300 to-fuchsia-300 bg-clip-text text-center text-2xl font-black text-transparent sm:text-3xl" style={{ animation: "ltpHdr 2.8s ease-in-out infinite" }}>
                {trk("sbx_title")}
              </h2>
            {sbxMsg && (
              <p className="mx-auto mt-1.5 w-fit max-w-full rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-center text-xs font-bold text-emerald-200 sm:text-sm">
                {sbxMsg}
              </p>
            )}
            {/* live staty - okamžitá kontrola, že upgrady fungují */}
            <p className="mt-2 text-center text-[10px] font-extrabold uppercase tracking-[.16em] text-fuchsia-200/70">{trk("sbx_live")}</p>
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              <span className="ltp-chip border-red-400/40 bg-red-500/20 text-red-200">❤️ {Math.ceil(gameRef.current.hero.hp)}/{gameRef.current.hero.maxHp}</span>
              <span className="ltp-chip border-amber-400/40 bg-amber-500/20 text-amber-200">💪 +{Math.round(gameRef.current.stats.dmgMul * 100)}% {trk("dmg")}</span>
              <span className="ltp-chip border-yellow-400/40 bg-yellow-500/20 text-yellow-200">⚡ +{Math.round(gameRef.current.stats.fireMul * 100)}% {trk("kadence")}</span>
              <span className="ltp-chip border-emerald-400/40 bg-emerald-500/20 text-emerald-200">👟 +{Math.round(gameRef.current.stats.speedMul * 100)}% {trk("rychlost")}</span>
              <span className="ltp-chip border-orange-400/40 bg-orange-500/20 text-orange-200">🎯 {Math.round(gameRef.current.stats.crit * 100)}% {trk("crit")}</span>
              <span className="ltp-chip border-fuchsia-400/40 bg-fuchsia-500/20 text-fuchsia-200">🧿 {Math.round(gameRef.current.stats.home * 100)}% {trk("navad")}</span>
              <span className="ltp-chip border-sky-400/40 bg-sky-500/20 text-sky-200">🛡️ {Math.round(gameRef.current.stats.armor * 100)}% {trk("zbroj")}</span>
              <span className="ltp-chip border-violet-400/40 bg-violet-500/20 text-violet-200">🏹 {Math.round(gameRef.current.stats.multishot)}× {trk("projektil")}</span>
            </div>
            </div>
            {/* 📜 scrollovatelný obsah */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-5">
            {/* ⚡ akce */}
            <div className="ltp-sbxsec mx-auto w-full max-w-3xl">
              <h4>{trk("sbx_sec_actions")}</h4>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button onClick={() => sbxClear()} className="ltp-spawn border-sky-400/60 bg-sky-500/25 text-sky-200">{trk("sbx_clear")}</button>
                <button onClick={() => sbxBoss(-1, true)} className="ltp-spawn border-red-400/60 bg-red-500/25 text-red-200">{trk("sbx_final")}</button>
              </div>
            </div>
            {/* 👑 bossové */}
            <div className="ltp-sbxsec mx-auto mt-3 w-full max-w-3xl">
              <h4>{trk("sbx_sec_boss")}</h4>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {BOSS_TYPES.map((bt, i) => (
                  <button key={bt.name} onClick={() => sbxBoss(i)} className="ltp-spawn border-red-400/40 bg-red-500/15 text-red-100">
                    👑 {bt.name}
                  </button>
                ))}
                {BOSS_TYPES.map((bt, i) => (
                  <button key={`fin-${bt.name}`} onClick={() => sbxBoss(i, true)} className="ltp-spawn border-rose-500/50 bg-rose-600/20 text-rose-100">
                    ☠️ {bt.name} FINÁL
                  </button>
                ))}
              </div>
            </div>
            {/* 🌟 mini-bossové */}
            <div className="ltp-sbxsec mx-auto mt-3 w-full max-w-3xl">
              <h4>{trk("sbx_sec_mini")}</h4>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {MINI_TYPES.map((mt, i) => (
                  <button key={mt.name} onClick={() => sbxMini(i)} className="ltp-spawn border-amber-400/40 bg-amber-500/15 text-amber-100">
                    🌟 {mt.name}
                  </button>
                ))}
              </div>
            </div>
            {/* 👾 nepřátelé */}
            <div className="ltp-sbxsec mx-auto mt-3 w-full max-w-3xl">
              <h4>{trk("sbx_sec_enemies")}</h4>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {SBX_ENEMIES.map((se) => (
                  <button key={se.k} onClick={() => sbxEnemy(se.k)} className="ltp-spawn border-emerald-400/40 bg-emerald-500/15 text-emerald-100">
                    {se.emoji} {se.name}
                  </button>
                ))}
              </div>
            </div>
            <p className="mx-auto mt-3 w-full max-w-3xl text-center text-[10px] text-fuchsia-100/50 sm:text-xs">
              {trk("sbx_hint")}
            </p>
            <div className="mx-auto mt-3 grid w-full max-w-4xl grid-cols-1 gap-2 pb-2 sm:grid-cols-3 sm:gap-3">
              {sbx.map((u) => (
                <SbxCard key={u.id} u={u} onPick={sbxApply} />
              ))}
            </div>
            </div>
            {/* 🔻 sticky patička */}
            <div className="shrink-0 border-t border-fuchsia-400/25 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] pt-2.5" style={{ background: "rgba(13,6,24,.88)" }}>
              <button
                onClick={sbxClose}
                className="mx-auto block w-full max-w-md rounded-2xl bg-gradient-to-r from-fuchsia-400 via-violet-400 to-fuchsia-400 px-8 py-3 text-base font-extrabold text-fuchsia-950 transition hover:brightness-110 active:scale-95"
              >
                {trk("sbx_close")}
              </button>
            </div>
          </div>
        )}

        {ui.paused && !upgrades && !crate && !over && started && !hudEdit && (
          <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-black/60 p-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] text-center backdrop-blur-lg">
            <div className="mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center gap-3">
            <h2 className="bg-gradient-to-r from-emerald-200 via-teal-200 to-emerald-200 bg-clip-text text-2xl font-black text-transparent drop-shadow-[0_0_14px_rgba(52,211,153,.5)] sm:text-3xl">
              {trk("pause")}
            </h2>
            <div className="grid w-full max-w-md grid-cols-3 gap-1.5">
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">⏱ {mm}:{String(ss).padStart(2, "0")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">⭐ {trk("level")} {ui.level}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">💀 {ui.kills} {trk("kills")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">☠️ {ui.bk} {trk("bosses")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">❤️ {ui.hp}/{ui.maxHp}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🗡️ +{Math.round((ui.dmg - 1) * 100)} % {trk("dmg")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🌀 +{Math.round((ui.fire - 1) * 100)} % {trk("kadence")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">👟 +{Math.round((ui.spd - 1) * 100)} % {trk("rychlost")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🎯 {Math.round(ui.crit * 100)} % {trk("crit")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🧿 {Math.round(ui.home * 100)} % {trk("navad")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🛡️ {Math.round(ui.arm * 100)} % {trk("zbroj")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🩸 {ui.ls} {trk("hp_kill")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">✳️ +{Math.round(ui.ms)} {trk("projektil")}</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">🔥 {trk("kombo")} {ui.combo} (max {gameRef.current.comboBest})</div>
              <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">{trk("boss_in").replace("{n}", String(Math.max(0, Math.ceil(gameRef.current.nextBoss - gameRef.current.time))))}</div>
              {(() => {
                const cyc = gameRef.current.time % 600;
                return (
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-[10px] text-white/80 sm:text-xs">
                    {cyc < 300 ? trk("night_in").replace("{n}", String(Math.ceil(300 - cyc))) : trk("day_in").replace("{n}", String(Math.ceil(600 - cyc)))}
                  </div>
                );
              })()}
            </div>
            {/* ⚙️ nastavení - zvuk, třesení, sčítaná čísla poškození */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {(
                [
                  { key: "snd" },
                  { key: "shk" },
                  { key: "nums" },
                ] as const
              ).map((ob) => (
                <button
                  key={ob.key}
                  onClick={() => toggleOpt(ob.key)}
                  className={`rounded-xl border-2 px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                    gameRef.current.opts[ob.key]
                      ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                      : "border-white/15 bg-white/5 text-white/45"
                  }`}
                >
                  {gameRef.current.opts[ob.key] ? trk(ob.key) : trk(ob.key + "_off")}
                </button>
              ))}
              {/* 🎚 hlasitost - master kanál, perzistuje se do mety */}
              <div className="flex items-center gap-2 rounded-xl border-2 border-white/15 bg-white/5 px-3 py-1.5">
                <span className="text-[11px] font-bold text-white/60">🔊</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={meta.vol ?? 100}
                  onChange={(ev) => {
                    const v = Number(ev.target.value);
                    setMasterVol(v / 100);
                    setMeta((m) => {
                      const nm = { ...m, vol: v };
                      saveMeta(nm);
                      return nm;
                    });
                  }}
                  className="h-1.5 w-28 accent-lime-400"
                />
                <span className="text-[11px] font-bold text-white/60">{meta.vol ?? 100} %</span>
              </div>
              {/* 🎨 v1.19 editor HUD - otevře se přes pauzu, hra se mezitím nijak nehýbe */}
              <button
                onClick={() => setHudEdit(true)}
                className="rounded-xl border-2 border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-[11px] font-bold text-sky-100 transition active:scale-95"
              >
                {trk("hud_edit")}
              </button>
              {/* 🖥️ v1.30: celá obrazovka přímo z pauzy */}
              <button
                onClick={toggleFs}
                className="rounded-xl border-2 border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white/80 transition active:scale-95"
              >
                {isFs ? trk("fs_exit") : trk("fs_full")}
              </button>
            </div>
            {/* 📊 rozpad poškození podle zdrojů (top 5) */}
            {(() => {
              const src = Object.entries(gameRef.current.dmgSrc).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 5);
              const total = src.reduce((s, [, v]) => s + (v as number), 0) || 1;
              if (src.length === 0) return null;
              return (
                <div className="w-full max-w-xs rounded-xl border border-white/10 bg-white/5 p-2">
                  <p className="mb-1 text-[10px] font-bold text-white/70">{trk("src_title")}</p>
                  {src.map(([k, v]) => {
                    const wd = WEAPONS[k];
                    const lbl = wd ? `${wd.emoji} ${trk("wpn_" + k)}` : k === "turret" ? trk("src_turret") : k === "ult" ? trk("src_ult") : `${trk("src_other")} ${k}`;
                    return (
                      <div key={k} className="flex items-center gap-1.5 text-[10px] text-white/60">
                        <span className="w-24 truncate text-right">{lbl}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/50">
                          <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-orange-300" style={{ width: `${((v as number) / total) * 100}%` }} />
                        </div>
                        <span>{Math.round(v as number)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <p className="max-w-xs text-[10px] leading-snug text-white/45 sm:text-[11px]">
              {trk("pacts")}
            </p>
            {/* ⚙️ inženýr - přehled typu turetek, které padají z upgradů */}
            {gameRef.current.cls === "engineer" && (
              <p className="max-w-xs text-[10px] leading-snug text-white/45 sm:text-[11px]">
                ⚙️ {trk("turret_kinds")} {Object.values(TURRET_TYPES).map((t) => t.emoji).join(" ")}
              </p>
            )}
            {/* 🌟 speciální schopnost aktuální classy */}
            {["knight", "ninja"].indexOf(gameRef.current.cls) >= 0 && (
              <p className="max-w-xs text-[10px] leading-snug text-white/45 sm:text-[11px]">
                {trk("spec_" + gameRef.current.cls)}
              </p>
            )}
            <p className="max-w-xs text-[10px] text-white/35">
              {trk("autopause")}
            </p>
            <div className="flex flex-col items-center gap-2">
              <button
                onClick={() => {
                  gameRef.current.userPaused = false;
                  setConfirmQuit(false);
                }}
                className="ltp-btn ltp-sheen rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 px-8 py-3 font-extrabold text-emerald-950 transition hover:brightness-110 active:scale-95"
              >
                {trk("resume")}
              </button>
              <button
                onClick={() => {
                  if (!confirmQuit) {
                    setConfirmQuit(true);
                    return;
                  }
                  const g = gameRef.current;
                  g.userPaused = false;
                  g.over = true; // ukončit run - spustí obrazovku konce se semínky
                }}
                className={`rounded-xl border-2 px-8 py-2.5 text-sm font-bold transition active:scale-95 ${
                  confirmQuit
                    ? "border-red-300 bg-red-500/60 text-white"
                    : "border-red-400/50 bg-red-500/20 text-red-200 hover:bg-red-500/30"
                }`}
              >
                {confirmQuit ? trk("quit_confirm") : trk("quit")}
              </button>
            </div>
            <p className="text-[11px] text-white/50">
              {isTouch ? trk("pause_hint_touch") : trk("pause_hint_kbd")}
            </p>
            </div>
          </div>
        )}

        {over && (
          <div className="absolute inset-0 z-30 overflow-y-auto overscroll-contain bg-black/75 p-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] text-center backdrop-blur-md">
            <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center gap-2 sm:gap-3">
            <h2 className="bg-gradient-to-r from-red-400 via-orange-300 to-amber-300 bg-clip-text text-3xl font-black text-transparent drop-shadow-[0_0_18px_rgba(248,113,113,.6)] sm:text-4xl">
              {trk("over")}
            </h2>
            <div className="flex flex-wrap justify-center gap-2 text-xs sm:text-sm">
              <span className="rounded-lg border border-indigo-400/30 bg-indigo-500/25 px-3 py-1">
                {trk("over_level")} {over.level}
              </span>
              <span className="rounded-lg border border-red-400/30 bg-red-500/25 px-3 py-1">
                {trk("over_kills")} {over.kills}
              </span>
              <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-1">
                {trk("over_time")} {Math.floor(over.time / 60)}:
                {Math.floor(over.time % 60).toString().padStart(2, "0")}
              </span>
              <span className="rounded-lg border border-amber-400/30 bg-amber-500/25 px-3 py-1 text-amber-200">
                {trk("over_best")} 🌱{Math.max(best, meta.best?.[gameRef.current.cls] || 0)}
              </span>
              <span className="rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/25 px-3 py-1 text-fuchsia-200">
                🏅 {trk("over_rank")} #{1 + (meta.board || []).filter((en) => en.score > over.earned).length}
              </span>
              <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/25 px-3 py-1 text-emerald-200">
                {(DIFFS[gameRef.current.diff] || DIFFS[1]).emoji} {trk("diff_" + gameRef.current.diff)}
              </span>
              <span className="rounded-lg border border-violet-400/30 bg-violet-500/25 px-3 py-1 text-violet-200">
                {(() => {
                  const c = CLASSES.find((x) => x.id === gameRef.current.cls);
                  return `${c ? c.emoji + " " + trk("cls_" + c.id) : "?"} ${trk("over_clsrec")} 🌱${Math.max(meta.best?.[gameRef.current.cls] || 0, over.earned)}`;
                })()}
              </span>
              {gameRef.current.comboBest > 0 && (
                <span className="rounded-lg border border-orange-400/30 bg-orange-500/25 px-3 py-1 text-orange-200">
                  🔥 {trk("over_combo")} {gameRef.current.comboBest}
                </span>
              )}
              {(() => {
                const nights = Math.max(0, Math.floor((over.time - 300) / 600));
                return nights > 0 ? (
                  <span className="rounded-lg border border-indigo-400/30 bg-indigo-500/25 px-3 py-1 text-indigo-200">
                    {trk("over_nights")} {nights}
                  </span>
                ) : null;
              })()}
              {gameRef.current.minibKills > 0 && (
                <span className="rounded-lg border border-amber-400/30 bg-amber-500/25 px-3 py-1 text-amber-200">
                  {trk("over_minib")} {gameRef.current.minibKills}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm">
              <span className="rounded-lg border border-lime-400/30 bg-lime-500/25 px-3 py-1 font-bold text-lime-200">
                🌱 {trk("seeds_got")} {over.earned} {trk("seeds")} ({trk("seeds_total")} {meta.pts})
              </span>
              {gameRef.current.daily && meta.daily && meta.daily.key === new Date().toISOString().slice(0, 10) && over.earned >= meta.daily.best && (
                <span className="animate-pulse rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/25 px-3 py-1 font-bold text-fuchsia-200">
                  {trk("daily_record")}
                </span>
              )}
            </div>
            {/* 🏆 zápis do žebříčku - skóre se trefilo do top 10, vyber si jméno */}
            {over.earned > 0 && askName && !nameSaved && (
              <div className="ltp-glass flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border-2 border-amber-300/50 bg-amber-400/10 p-3">
                <div className="text-sm font-bold text-amber-200 sm:text-base">
                  🏆 {trk("ask_name")} <span className="text-lime-200">🌱{over.earned}</span>
                </div>
                <div className="flex w-full flex-col items-center gap-2 sm:flex-row">
                  <input
                    value={nameVal}
                    onChange={(e) => setNameVal(e.target.value.slice(0, 12))}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") saveScore();
                    }}
                    placeholder={trk("name_ph")}
                    maxLength={12}
                    autoCapitalize="off"
                    autoCorrect="off"
                    className="w-full rounded-xl border-2 border-white/20 bg-black/40 px-3 py-2 text-center text-sm font-bold text-amber-100 outline-none placeholder:text-white/30 focus:border-amber-300/70 sm:text-base"
                  />
                  <button
                    onClick={saveScore}
                    className="ltp-sheen w-full shrink-0 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 px-5 py-2 text-sm font-extrabold text-amber-950 transition hover:brightness-110 active:scale-95 sm:w-auto"
                  >
                    💾 {trk("save_score")}
                  </button>
                </div>
                <div className="text-[10px] text-white/45">{trk("board_note")}</div>
              </div>
            )}
            {nameSaved && (
              <span className="animate-pulse rounded-lg border border-amber-300/50 bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-100">
                ✅ {trk("saved_board")}
              </span>
            )}
            <button
              onClick={() => setShop(true)}
              className="rounded-xl border-2 border-lime-400/50 bg-lime-500/15 px-6 py-2 text-sm font-bold text-lime-200 transition hover:bg-lime-500/25 active:scale-95"
            >
              {trk("shop_btn")}
            </button>
            <button
              onClick={backToMenu}
              className="ltp-btn ltp-sheen rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 px-8 py-3 font-extrabold text-emerald-950 transition hover:brightness-110 active:scale-95"
            >
              {trk("again")}
            </button>
            </div>
          </div>
        )}

        {/* 🌳 strom dovedností - jediné trvalé upgrady ve hře */}
        {shop && (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 overflow-y-auto bg-black/80 p-3 backdrop-blur-md sm:gap-3 sm:p-6">
            <h2 className="bg-gradient-to-r from-lime-300 to-emerald-300 bg-clip-text text-lg font-bold text-transparent sm:text-2xl">
              {trk("shop_title")}
            </h2>
            <SkillTree meta={meta} onBuy={buyTree} />
            <button
              onClick={() => setShop(false)}
              className="ltp-sheen relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 px-6 py-2.5 font-extrabold text-emerald-950 transition hover:brightness-110 active:scale-95"
            >
              {trk("shop_close")}
            </button>
          </div>
        )}
      </div>

      {/* 🗼 v1.27 akční panel hradového režimu: 🪤 past (G), 🧱 oprava hradu (R), druh věže (V), nákup věže (F) */}
      {started && !over && !ui.classic && (
        <div style={{ position: "absolute", zIndex: 40 }} className="bottom-[calc(env(safe-area-inset-bottom,0px)+108px)] left-1/2 flex -translate-x-1/2 gap-2">
          <button
            onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); trapBtnAct(); }}
            onClick={trapBtnAct}
            className="rounded-2xl border border-orange-300/60 bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2.5 text-sm font-extrabold text-orange-950 shadow-lg shadow-orange-500/40 transition hover:brightness-110 active:scale-95"
          >
            🪤 <span className="opacity-70">(G)</span>
          </button>
          {ui.chp < ui.cmax && (
            <button
              onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); repairBtnAct(); }}
              onClick={repairBtnAct}
              className="rounded-2xl border border-stone-300/60 bg-gradient-to-r from-stone-500 to-stone-400 px-3.5 py-2.5 text-sm font-extrabold text-stone-950 shadow-lg shadow-stone-500/40 transition hover:brightness-110 active:scale-95"
            >
              🧱 <span className="opacity-70">(R)</span>
            </button>
          )}
          {ui.dead > 0 && (
            <div style={{ position: "absolute", left: "50%", bottom: "46%", transform: "translateX(-50%)", zIndex: 30 }} className="pointer-events-none rounded-2xl border border-white/15 bg-black/70 px-6 py-3 text-center">
              <div className="text-2xl">👻</div>
              <div className="text-xs font-extrabold text-white/85">{trk("mp_respawn").replace("{n}", String(ui.dead))}</div>
            </div>
          )}
          {ui.twKind && (
            <button
              onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); twKindBtnAct(); }}
              onClick={twKindBtnAct}
              className="rounded-2xl border border-sky-300/60 bg-gradient-to-r from-sky-500 to-cyan-400 px-3.5 py-2.5 text-sm font-extrabold text-sky-950 shadow-lg shadow-sky-500/40 transition hover:brightness-110 active:scale-95"
            >
              {ui.twKind} <span className="opacity-70">(V)</span>
            </button>
          )}
          {ui.twLabel && (
            <button
              onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); twBtnAct(); }}
              onClick={twBtnAct}
              className="ltp-btn rounded-2xl border border-yellow-300/60 bg-gradient-to-r from-yellow-500 to-amber-400 px-5 py-2.5 text-sm font-extrabold text-yellow-950 shadow-lg shadow-amber-500/40 transition hover:brightness-110 active:scale-95"
            >
              {ui.twLabel} <span className="opacity-70">(F)</span>
            </button>
          )}
        </div>
      )}
      {/* ⌨️ v1.30: na PC si první vteřiny runu připomeneš ovládání */}
      {!isTouch && started && !over && !upgrades && !crate && !sbx && ui.time < 12 && (
        <div className="pointer-events-none absolute bottom-[calc(env(safe-area-inset-bottom,0px)+64px)] left-1/2 z-20 max-w-[92%] -translate-x-1/2 rounded-full border border-white/10 bg-black/50 px-3 py-1 text-center text-[10px] font-semibold text-white/60 backdrop-blur-sm">
          {trk("hint_kbd")}
        </div>
      )}
      {/* 📌 Spustit run - vlastní vrstva mimo herní scénu, přilepená ke spodku fixního rootu:
          není součástí menu, takže se nemůže hýbat se scrolluje a nic ji nemůže zakrýt */}
      {!started && !over && (
        <div className="ltp-startbar">
          <button
            onClick={startRun}
            className="ltp-btn ltp-sheen mx-auto block w-full max-w-md rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 px-10 py-3.5 text-base font-extrabold text-emerald-950 transition hover:brightness-110 active:scale-95 sm:px-14 sm:text-lg"
          >
            {trk("start")} {sandboxSel ? "🧪" : "▶"}
          </button>
        </div>
      )}
    </div>
  );
}













