import React, { useCallback, useEffect, useRef, useState } from "react";

// 🗺️ 🏰 HRADOVÝ REŽIM (výchozí): louka je široká stezka lesem 8000 × 2000 -
// netvoři vyrážejí zcela zleva ze spáleného západu, hrdina startuje před hradbou.
// 🌾 KLASICKÝ REŽIM (v1.24): původní čtvercová louka 6000 × 6000 bez hradu -
// rozměry mapy se přepínají podle režimu, který vybereš v menu
// 🪙 v1.31: peníze, věže, pasti i oprava hradu jsou pryž - hra je čistě akční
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
const GAME_VERSION = "1.34.0";
const GAME_BUILD = "31. 12. 2026";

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
type Meteor = { sx: number; sy: number; x: number; y: number; tx: number; ty: number; t: number; dur: number; dmg: number; hostile?: boolean };
type Plane = { x: number; y: number; vx: number; t: number; dur: number };
type Bomb = { sx: number; sy: number; x: number; y: number; tx: number; ty: number; t: number; dur: number };
type Crate = { x: number; y: number; t: number };
type Telegraph = { x: number; y: number; r: number; t: number; dur: number; dmg: number; dyn?: boolean; friendly?: boolean; castle?: boolean; burn?: boolean };
type Arena = { x: number; y: number; r: number; active: boolean };
type Castle = { x: number; y: number; r: number; hp: number; maxHp: number; walls: number; bows: number; keep: boolean; regen: number; flash: number; hitT: number; cd: number };

// 🎨 v1.27 GFX: stébla vlnící se trávy (lazy, kreslí se jen výřez v dohledu)
let GRASS_TUFTS: { x: number; y: number; h: number }[] = [];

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
  stillT: number;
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
  tKinds: string[];
  allWeapons: boolean;
  weaponBonus: number;
  alive: boolean;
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
  // 🎭 v1.33: modifikátory denní výzvy / sandboxu
  mods: string[];
  modSpd: number;
  modHp: number;
  modDmg: number;
  modSpawn: number;
  modXp: number;
  modSeed: number;
  timeScale: number;
  tornado: { x: number; y: number; t: number; seed: number } | null;
  tornadoT: number;
  meteorT: number;
  quakeT: number;
  fireT: number;
  enemySpdMul: number;
  bossHpMul: number;
  crateBonus: number;
  dmgSrc: Record<string, number>;
  opts: { snd: boolean; shk: boolean; nums: boolean };
  lastBoomSfx?: number;
  // ✨ v1.27: eventy, evoluce (v1.31: pasti, věže i peníze jsou pryč)
  bloodMoon: boolean;
  bloodT: number;
  eventT: number;
  heartT: number;
  tut: boolean;
  bloodMoons: number;
  evolvedN: number;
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

let fxCache: { ctx?: CanvasRenderingContext2D; n1?: CanvasGradient; n2?: CanvasGradient; w?: number; h?: number } = {};
// 🎨 cache gradientů, které se nemění mezi snímky (pozadí podle výšky)
let bgCache: { g: CanvasGradient; h: number } | null = null;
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
    const gateMs: Record<string, number> = { shoot: 70, hit: 70, crit: 90, swing: 110, freeze: 130, boom: 190, elite: 260, orb: 60, hurt: 90, whistle: 110, plane: 500, meteor: 250, meteor_hit: 220, castle: 220, heart: 900, moon: 500 };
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
      case "heart": tone("sine", 62, 40, 0.1, 0, 0.17); tone("sine", 55, 38, 0.09, 0.15, 0.13); break;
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
      case "weather": tone("sine", 233, 466, 0.4, 0, 0.08); break;
      case "dash": noise(0.14, 0.07, 1400); tone("sine", 300, 700, 0.1, 0, 0.05); break;
      case "orb": tone("sine", 740, 988, 0.07, 0, 0.045); break;
      case "crate": tone("triangle", 392, 392, 0.12, 0, 0.1); tone("triangle", 523, 523, 0.12, 0.1, 0.1); tone("triangle", 659, 659, 0.18, 0.2, 0.11); break;
      case "elite": tone("sawtooth", 90, 60, 0.4, 0, 0.12); tone("sawtooth", 135, 90, 0.4, 0.05, 0.08); break;
      case "freeze": tone("sine", 1200, 400, 0.18, 0, 0.07); break;
      case "glass": tone("square", 1800, 600, 0.12, 0, 0.08); noise(0.16, 0.06, 2600); break;
      case "click": tone("square", 700, 500, 0.04, 0, 0.05); break;
      case "buy": tone("sine", 784, 784, 0.08, 0, 0.08); tone("sine", 1175, 1175, 0.14, 0.07, 0.08); break;
      // 🚀 riser - nájezd před tím, než vypadne boss track (sweep nahoru + šum)
      case "riser": noise(0.75, 0.1, 3200); tone("sawtooth", 90, 720, 0.75, 0, 0.09); tone("sine", 55, 110, 0.75, 0, 0.07); break;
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
// 💀 příznak děsivého stingu při pádu pod kritické HP
let musDangerSting = false;
// 🎚 v1.32 INTENZITA CELE HUDBY: globální násobec hlasitosti všech hudebních hlasů
// (noty, bubínky, tympany i tlukoucí srdce) - základ 1×, u bosse se všechno škáluje 3×
let musIvol = 1;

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
  // 🎚 v1.32: každá nota se násobí globální intenzitou (boss = 3×), se stropem proti zkreslení
  gg.gain.linearRampToValueAtTime(Math.min(peak * musIvol, 0.38), t + 0.01);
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
  // 🎚 v1.32: bubínky taky škálují s intenzitou (boss = 3×)
  gg.gain.setValueAtTime(Math.min(peak * musIvol, 0.4), t);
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
  // 🎚 v1.32: tympan i tlukoucí srdce bijí s intenzitou (boss = 3×)
  gg.gain.setValueAtTime(Math.min(peak * musIvol, 0.4), t);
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
    // 🎚 v1.32 INTENZITA: celá hudba se škáluje jedním číslem - základ 1×, boss 3× naplno
    // (hlasitost každé noty i bubínku, tempo navíc zrychlí, vrstvy přibydou níže v patternu)
    const inten = bossOn ? 3 : 1;
    musIvol = inten;
    // finální fáze bosse (3+) ještě zrychlí tempo - hra se zní jako smršť; dav 40+ přidá spěch
    // 👹 v1.32: od příchodu bosse tempo zrychlí o ~9 % - celý orchestr se rozjede
    const stepDur = song === SONG_BOSS && bossPhase >= 3 ? song.step * 0.88 : song.step * (bossOn ? 0.91 : fury >= 3 && !bossOn ? 0.94 : 1);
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
        // ✨ v1.32: bitevní téma má oktávové zdvojení leadu od začátku - zní jako celá armáda
        if (fury >= 2 || epic) musicNote(song.leadWave, l * 2 * detune, t, stepDur * 0.9, 0.013);
        if (fury >= 3) musicNote(song.leadWave, l * 1.008 * detune, t, stepDur * 0.9, 0.014);
      }
      // 🎺 EPICKÁ VRSTVA: brass fanfáry (power akord root+kvinta+oktáva), timpani pod kopákem, crash na takt
      if (epic) {
        if (song.fanfare && song.fanfare.includes(s)) {
          const f0 = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
          // ✨ v1.32: fanfáry posílila oktávová basová trumpeta - zní jako celá brass sekce
          musicNote("sawtooth", f0 / 2, t, stepDur * 1.6, 0.032);
          musicNote("sawtooth", f0, t, stepDur * 1.6, 0.036);
          musicNote("sawtooth", f0 * 1.5, t, stepDur * 1.6, 0.03);
          musicNote("sawtooth", f0 * 2, t, stepDur * 1.6, 0.026);
        }
        // 🥁 timpani - válečný buben zahouká s každým kopákem
        if (song.kick.includes(s)) musicThump(t, 0.075);
        // 🥁 orchestrální crash na začátku každého taktu
        if (s === 0) musicDrum(t, 0.6, 0.02, 7000);
        // ✨ v1.32: půlkový crash v půlce patternu - vlna orchestru se převaluje dál
        if (s === 8) musicDrum(t, 0.5, 0.014, 7000);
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
        // ✨ v1.32 ANDĚLSKÝ SBOR - nad harmonií se rozezní "ááá", bitevní téma zní
        // od prvního taktu jako finále velkého filmu
        if (epic) {
          musicNote("triangle", ch * 2 * detune, t, stepDur * 7.5, 0.011);
          musicNote("triangle", ch * 2 * 1.004 * detune, t, stepDur * 7.5, 0.009);
          musicNote("sine", ch * 3 * detune, t, stepDur * 7.5, 0.006);
          musicNote("sine", ch * 4 * detune, t, stepDur * 7.5, 0.004);
        }
      }
      // 🎺 BITEVNÍ STABY - od davu 10+ zahouká brass power akord (root+kvinta+oktáva) každý takt
      // ✨ v1.32: bitevní téma má brass staby od začátku - jízda do útoku zní pořád
      if (fury >= 1 || epic) {
        const st = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
        if (s % 4 === 0) {
          musicNote("sawtooth", st, t, stepDur * 0.9, 0.02);
          musicNote("sawtooth", st * 1.5, t, stepDur * 0.9, 0.016);
          musicNote("sawtooth", st * 2, t, stepDur * 0.9, 0.012);
        }
        // 🥁 VOJENSKÝ MARŠ - od davu 20+ bije bojový buben v osminách, jízda se řítí do útoku
        // ✨ v1.32: bitevní téma maršuje v osminách od začátku - válečný pochod neutichá
        if ((fury >= 2 || epic) && s % 2 === 0 && !song.kick.includes(s)) musicDrum(t, 0.02, 0.05, 1800);
      }
      // 👹 BOSS ULTRA - válečné tomy, orchestrální crash a brass war staby navíc, boss = pořádná vřava
      if (bossOn) {
        if (s % 4 === 2) musicThump(t, 0.05);
        if (s % 4 === 3) musicThump(t, 0.035);
        if (s === 8) musicDrum(t, 0.018, 0.5, 7000);
        // 👑 v1.32 BOSS 3×: dvojité crashy, sbor zatracených a válečné rohy - vřava naplno
        if (s === 0) musicDrum(t, 0.6, 0.03, 7000);
        if (s % 8 === 0) {
          const bch = song.chords[(musStep >> 3) % song.chords.length] * detune;
          musicNote("sawtooth", bch * 2, t, stepDur * 7.5, 0.02);
          musicNote("sawtooth", bch * 2 * 1.007, t, stepDur * 7.5, 0.02);
          musicNote("triangle", bch * 3, t, stepDur * 7.5, 0.012);
          musicNote("sawtooth", bch / 2, t, stepDur * 3.2, 0.03);
          musicNote("sawtooth", bch / 2 * 1.007, t, stepDur * 3.2, 0.024);
        }
        if (s % 8 === 4) {
          const wch = song.chords[(musStep >> 3) % song.chords.length] * 2 * detune;
          musicNote("sawtooth", wch, t, stepDur * 1.2, 0.026);
          musicNote("sawtooth", wch * 1.5, t, stepDur * 1.2, 0.02);
          musicNote("sawtooth", wch * 2, t, stepDur * 1.2, 0.016);
        }
      }
      // 🎸 arp vrstva - u rave a finálního bosse vždy, u bosse ve fázi 3 taky
      const ar = song.arp[s];
      if (ar && (song.arpAlways || bossPhase >= 3)) musicNote("square", ar * detune, t, stepDur * 0.55, 0.014);
      // ✨ v1.32: zvonkový třpyt - arp o dvě oktávy výš jako zlatý cinkot nad orchestrem
      if (ar && epic) musicNote("sine", ar * 4 * detune, t, stepDur * 0.5, 0.006);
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
      if (song.hat.includes(s) || (((horde || bossPhase >= 3) && song !== SONG_CALM && s % 2 === 1))) musicDrum(t, 0.04, 0.016, 6000);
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
  // 💪 v1.32: nepřátelé začínají o dalších 25 % slabší (×1,8 místo ×2,4), ALE každých
