// The league's identity table: original franchises, no NFL marks, names or likenesses.
//
// Every team has a stripe system of its own (how wide, how many, where they sit) that runs through helmet, sleeves, pants and
// socks, and three uniforms: a dark one for home, a light one for the road and an alternate with a name.
// uniforms.js picks the pair for a game so that the two teams can always be told apart.
// The dark colours are those of cloth in bright light: under lamps and seen from sixty metres they lose half of it, and a jersey must stay a colour, not a black spot on the grass.
//
// uniform = {
//   name:   what the team calls it
//   helmet: { shell, finish: 'gloss'|'satin'|'matte'|'metallic'|'pearl'|'chrome', stripes: [[color, width], ...] centre outward, mask },
//           width 1 = 6 cm for the centre stripe, 3 cm for each of the outer pair; a wide pair makes a two-tone helmet
//   jersey: { base, yoke (shoulder colour or null), number, outline, sleeve: [stripe colours top to bottom], collar,
//             cut, trim, shade (third colour of the numbers or null), weave },
//   pants:  { base, stripe: [colours, outer to inner], cut },
//   socks:  { base, bands: [colours] }, shoes, gloves, under (undershirt / arm sleeves)
// }
// What a team looks like from sixty metres is one idea, cut into everything it wears:
//   cut   the shoulders: 'bands' sleeve stripes, 'bolt' a lightning edge, 'blanket' a woven border, 'ridge' a mountain line,
//         'wave' flowing sleeve stripes, 'plates' riveted sleeves, 'fan' a deco sunburst, 'western' a stitched pointed yoke,
//         'check' a lumberjack's sleeves
//   trim  the numbers: 'outline', 'double', 'shade' (a dropped second layer), 'inline' (a line inside the stroke), 'plain'
//   weave what shows in the cloth from close up: 'grain', 'storm', 'blanket', 'contour', 'water', 'forged', 'deco', 'denim'
//   pants the outer seam: 'stripe', 'bolt', 'blanket', 'wedge', 'wave', 'seam', 'pair', 'stitched'
const kit = (name, [shell, finish, mask, ...stripes], [base, yoke, number, outline, collar, ...sleeve], [pants, ...stripe], [sock, ...bands], [shoes, gloves, under], { cut = 'bands', trim = 'outline', weave = 'none', pants: seam = 'stripe', shade = null }) => ({
  name, helmet: { shell, finish, stripes, mask }, jersey: { base, yoke, number, outline, sleeve, collar, cut, trim, shade, weave }, pants: { base: pants, stripe, cut: seam }, socks: { base: sock, bands }, shoes, gloves, under,
});

// ---- Portland: the classic of the league. Three even stripes, cream, red, cream, on everything; the third uniform is a lumber jacket.
const FIR = '#14634A', CREAM = '#F2E8D0', DAWN = '#D9482A', NIGHT_FIR = '#07261F', MILK = '#F4EFE0', FLANNEL = '#A92C1E', PINE = { cut: 'bands', trim: 'shade', weave: 'grain' };
const POR = {
  id: 'POR', city: 'Portland', nick: 'Sawyers', abbr: 'POR', stadium: 'Sawmill Field',
  colors: { primary: FIR, secondary: CREAM, accent: DAWN, dark: NIGHT_FIR, onPrimary: CREAM },
  style: 'West Coast timing game, wide zone runs, quarters defense',
  uniforms: {
    home: kit('Fir green', [FIR, 'gloss', CREAM, [DAWN, 0.42], [CREAM, 0.62]], [FIR, null, CREAM, DAWN, CREAM, CREAM, DAWN, CREAM], [CREAM, FIR, DAWN, FIR], [FIR, CREAM, DAWN], [NIGHT_FIR, CREAM, NIGHT_FIR], PINE),
    away: kit('Sawdust', [FIR, 'gloss', CREAM, [DAWN, 0.42], [CREAM, 0.62]], [MILK, null, FIR, DAWN, FIR, FIR, DAWN, FIR], [FIR, CREAM, DAWN, CREAM], [MILK, FIR, DAWN], [NIGHT_FIR, FIR, MILK], PINE),
    alt: kit('Flannel', [CREAM, 'satin', FIR, [FLANNEL, 0.42], [NIGHT_FIR, 0.62]], [FLANNEL, NIGHT_FIR, CREAM, NIGHT_FIR, NIGHT_FIR, NIGHT_FIR], [CREAM, NIGHT_FIR, FLANNEL, NIGHT_FIR], [NIGHT_FIR, FLANNEL, CREAM], [NIGHT_FIR, NIGHT_FIR, NIGHT_FIR], { ...PINE, cut: 'check' }),
  },
};

// ---- Orlando: a storm. One lightning bolt breaks over the shoulders and runs down the leg, and nothing else moves.
const STORM = '#5230A6', BOLT = '#D6F24A', DEEP = '#241150', INK = '#150C2B', CLOUD = '#F2F3F8', MIST = '#A9B4C6', STRIKE = { cut: 'bolt', trim: 'outline', weave: 'storm', pants: 'bolt' };
const ORL = {
  id: 'ORL', city: 'Orlando', nick: 'Thunderheads', abbr: 'ORL', stadium: 'Stormfront Stadium',
  colors: { primary: STORM, secondary: BOLT, accent: MIST, dark: INK, onPrimary: BOLT },
  style: 'Vertical passing, speed everywhere, man coverage and pressure',
  uniforms: {
    home: kit('Storm front', [DEEP, 'metallic', BOLT, [BOLT, 0.22], [STORM, 1.5]], [STORM, DEEP, CLOUD, BOLT, DEEP, BOLT], [DEEP, BOLT], [DEEP, BOLT], [CLOUD, BOLT, INK], STRIKE),
    away: kit('Cloud', [DEEP, 'metallic', BOLT, [BOLT, 0.22], [STORM, 1.5]], [CLOUD, STORM, STORM, BOLT, STORM, BOLT], [CLOUD, STORM], [STORM, BOLT], [CLOUD, STORM, CLOUD], STRIKE),
    alt: kit('Midnight strike', [INK, 'matte', BOLT, [BOLT, 0.3]], [INK, DEEP, BOLT, DEEP, INK, BOLT], [INK, BOLT], [INK, BOLT], [INK, BOLT, INK], { ...STRIKE, trim: 'plain' }),
  },
};

// ---- San Antonio: the border of a saddle blanket, stepped diamonds in teal and sand, around the sleeve and down the leg.
const HIDE = '#93301B', SAND = '#E3C795', TEAL = '#1A8F88', SADDLE = '#33110A', LINEN = '#F6EFE0', WOVEN = { cut: 'blanket', trim: 'outline', weave: 'blanket', pants: 'blanket' };
const SAT = {
  id: 'SAT', city: 'San Antonio', nick: 'Drovers', abbr: 'SAT', stadium: 'The Stockyard',
  colors: { primary: HIDE, secondary: SAND, accent: TEAL, dark: SADDLE, onPrimary: SAND },
  style: 'Downhill power running, play action, a front that eats blocks',
  uniforms: {
    home: kit('Red dirt', [LINEN, 'satin', SADDLE, [TEAL, 0.5], [HIDE, 0.75]], [HIDE, null, LINEN, SADDLE, SADDLE, SAND, TEAL, SADDLE], [SAND, HIDE, TEAL, SADDLE], [HIDE, SAND, TEAL], [SADDLE, SADDLE, SADDLE], WOVEN),
    away: kit('Linen', [LINEN, 'satin', SADDLE, [TEAL, 0.5], [HIDE, 0.75]], [LINEN, null, HIDE, SADDLE, HIDE, HIDE, SAND, TEAL], [HIDE, SAND, TEAL, SADDLE], [LINEN, HIDE, TEAL], [SADDLE, HIDE, LINEN], WOVEN),
    alt: kit('Turquoise', [SADDLE, 'satin', SAND, [TEAL, 0.5], [SAND, 0.75]], [TEAL, null, LINEN, SADDLE, SADDLE, SADDLE, SAND, HIDE], [LINEN, SADDLE, TEAL, SAND], [SADDLE, TEAL, SAND], [SADDLE, SADDLE, SADDLE], WOVEN),
  },
};

// ---- Salt Lake: a range across the shoulders, the sky above it in a second colour, the light catching the crest.
const SLATE = '#3B484F', AURORA = '#79D9B8', SALT = '#F4F7F7', PITCH = '#12171A', ALPINE = { cut: 'ridge', trim: 'plain', weave: 'contour', pants: 'wedge' };
const SLC = {
  id: 'SLC', city: 'Salt Lake', nick: 'Ridgebacks', abbr: 'SLC', stadium: 'Granite Bowl',
  colors: { primary: SLATE, secondary: AURORA, accent: SALT, dark: PITCH, onPrimary: AURORA },
  style: 'Spread, tempo and RPO, two-high shells that rotate late',
  uniforms: {
    home: kit('Granite', [SLATE, 'matte', PITCH, [PITCH, 0.9], [AURORA, 0.35]], [SLATE, PITCH, AURORA, PITCH, PITCH, AURORA], [SLATE, AURORA], [PITCH, AURORA], [SALT, AURORA, PITCH], ALPINE),
    away: kit('Snow line', [SLATE, 'matte', PITCH, [PITCH, 0.9], [AURORA, 0.35]], [SALT, AURORA, SLATE, AURORA, SLATE, SLATE], [SLATE, AURORA], [SALT, AURORA], [SALT, SLATE, SALT], ALPINE),
    alt: kit('Glacier', [SALT, 'gloss', SLATE, [AURORA, 0.9], [SLATE, 0.35]], [AURORA, SALT, SLATE, SALT, SLATE, SLATE], [SALT, SLATE], [SLATE, AURORA], [SALT, SLATE, SLATE], ALPINE),
  },
};

// ---- St. Louis: two rivers that run side by side, a broad one and an amber one, in every stripe.
const RIVER = '#17668E', FOAM = '#D8E5EA', AMBER = '#DD9A2E', DELTA = '#071C2A', SAIL = '#F3F7F8', CURRENT = { cut: 'wave', trim: 'outline', weave: 'water', pants: 'wave' };
const STL = {
  id: 'STL', city: 'St. Louis', nick: 'Rivermen', abbr: 'STL', stadium: 'Confluence Park',
  colors: { primary: RIVER, secondary: FOAM, accent: AMBER, dark: DELTA, onPrimary: SAIL },
  style: 'Balanced and patient, option routes, Cover 3 with a heavy box',
  uniforms: {
    home: kit('River blue', [SAIL, 'gloss', RIVER, [RIVER, 1.1], [AMBER, 0.24]], [RIVER, null, SAIL, AMBER, DELTA, FOAM, AMBER], [SAIL, RIVER, AMBER], [RIVER, FOAM, AMBER], [SAIL, SAIL, DELTA], CURRENT),
    away: kit('Sail', [SAIL, 'gloss', RIVER, [RIVER, 1.1], [AMBER, 0.24]], [SAIL, null, RIVER, AMBER, RIVER, RIVER, AMBER], [RIVER, FOAM, AMBER], [SAIL, RIVER, AMBER], [SAIL, RIVER, SAIL], CURRENT),
    alt: kit('Delta', [DELTA, 'metallic', FOAM, [RIVER, 1.1], [AMBER, 0.24]], [DELTA, null, AMBER, RIVER, RIVER, RIVER, AMBER], [DELTA, RIVER, AMBER], [DELTA, AMBER], [DELTA, RIVER, DELTA], CURRENT),
  },
};

// ---- Columbus: iron plates for sleeves, riveted on, and the glow of the furnace through one seam of the leg.
const MOLTEN = '#D63C17', IRON = '#1B1E21', STEEL = '#A2ABB1', ASH = '#EEF0F1', PLATED = { cut: 'plates', trim: 'outline', weave: 'forged', pants: 'seam' };
const COL = {
  id: 'COL', city: 'Columbus', nick: 'Ironclads', abbr: 'COL', stadium: 'Foundry Stadium',
  colors: { primary: MOLTEN, secondary: IRON, accent: STEEL, dark: IRON, onPrimary: '#FFFFFF' },
  style: 'Heavy personnel, duo and counter, simulated pressures',
  uniforms: {
    home: kit('Molten', [IRON, 'matte', IRON, [MOLTEN, 0.34], [STEEL, 0.34]], [MOLTEN, IRON, ASH, IRON, IRON, STEEL], [IRON, MOLTEN, STEEL], [IRON, MOLTEN], [IRON, IRON, IRON], PLATED),
    away: kit('Ash', [IRON, 'matte', IRON, [MOLTEN, 0.34], [STEEL, 0.34]], [ASH, IRON, IRON, MOLTEN, IRON, STEEL], [STEEL, IRON, MOLTEN], [IRON, MOLTEN], [IRON, IRON, IRON], PLATED),
    alt: kit('Night shift', [IRON, 'matte', MOLTEN, [MOLTEN, 0.34]], [IRON, IRON, '#F2571F', IRON, IRON, MOLTEN], [IRON, MOLTEN, STEEL], [IRON, MOLTEN], [IRON, MOLTEN, IRON], { ...PLATED, trim: 'inline' }),
  },
};

// ---- Memphis: an evening jacket. A sunburst of the thirties on the shoulders, rose piping always in pairs.
const VELVET = '#7D1442', ROSE = '#DDA88E', PEARL = '#F3E9E4', WINE = '#260513', IVORY = '#F7F0EC', TAILORED = { cut: 'fan', trim: 'outline', weave: 'deco', pants: 'pair' };
const MEM = {
  id: 'MEM', city: 'Memphis', nick: 'Monarchs', abbr: 'MEM', stadium: 'Beale Coliseum',
  colors: { primary: VELVET, secondary: ROSE, accent: PEARL, dark: WINE, onPrimary: '#F2CDBB' },
  style: 'Movement passing, screens and motion, disguised zone',
  uniforms: {
    home: kit('Velvet', [VELVET, 'metallic', ROSE, [WINE, 0.6], [ROSE, 0.3]], [VELVET, WINE, PEARL, ROSE, WINE, ROSE, '#4E0B28'], [PEARL, VELVET], [VELVET, ROSE], [PEARL, WINE, WINE], TAILORED),
    away: kit('Pearl', [VELVET, 'metallic', ROSE, [WINE, 0.6], [ROSE, 0.3]], [IVORY, VELVET, VELVET, ROSE, VELVET, ROSE, '#3A0722'], [VELVET, ROSE], [VELVET, ROSE], [PEARL, VELVET, IVORY], TAILORED),
    alt: kit('Black tie', [WINE, 'metallic', ROSE, [ROSE, 0.2], [VELVET, 0.5]], [WINE, VELVET, ROSE, WINE, ROSE, ROSE, WINE], [WINE, ROSE], [WINE, ROSE], [WINE, WINE, WINE], { ...TAILORED, trim: 'inline' }),
  },
};

// ---- Sacramento: work clothes. The pointed yoke of a denim jacket with a double row of gold stitching, under a shell of gold leaf.
const GOLD = '#E99A1C', DENIM = '#23416A', COAL = '#13253D', PAPER = '#F8ECD4', COTTON = '#F8F3E8', STITCHED = { cut: 'western', trim: 'outline', weave: 'denim', pants: 'stitched' };
const SAC = {
  id: 'SAC', city: 'Sacramento', nick: 'Prospectors', abbr: 'SAC', stadium: 'Goldfield Park',
  colors: { primary: GOLD, secondary: DENIM, accent: PAPER, dark: COAL, onPrimary: COAL },
  style: 'Air raid spacing, hurry-up, bend-but-do-not-break Tampa 2',
  uniforms: {
    home: kit('Gold leaf', [GOLD, 'metallic', DENIM, [DENIM, 0.6], [PAPER, 0.3]], [GOLD, DENIM, COAL, PAPER, DENIM, PAPER], [PAPER, DENIM, GOLD], [DENIM, GOLD, PAPER], [PAPER, DENIM, COAL], STITCHED),
    away: kit('Canvas', [GOLD, 'metallic', DENIM, [DENIM, 0.6], [PAPER, 0.3]], [COTTON, DENIM, DENIM, GOLD, DENIM, GOLD], [GOLD, DENIM, PAPER], [DENIM, GOLD, PAPER], [PAPER, DENIM, COTTON], STITCHED),
    alt: kit('Selvedge', [PAPER, 'satin', DENIM, [DENIM, 0.6], [GOLD, 0.3]], [DENIM, DENIM, PAPER, GOLD, COAL, GOLD], [DENIM, GOLD, COAL], [COAL, GOLD, PAPER], [PAPER, DENIM, COAL], STITCHED),
  },
};

// ---- four more for everybody, in his own cut. Nobody is given them: they are earned by playing (goals.js, uniforms.js EARNED).
const BLACK = '#0E0F12', PITCHBLACK = '#0A0B0D', ICE = '#F6F6F3', WOOL = '#EFE3C8', LEATHER = '#7B4B27', CANVAS = '#B89766', GILT = '#DDB33A';
const earn = (t, style, glow, deep) => Object.assign(t.uniforms, {
  dark: kit('Lights out', [PITCHBLACK, 'matte', glow, [glow, 0.3]], [BLACK, null, glow, BLACK, BLACK, glow, PITCHBLACK], [BLACK, glow], [BLACK, glow], [BLACK, glow, BLACK], { ...style, trim: 'plain' }),
  white: kit('Whiteout', [ICE, 'gloss', deep, [deep, 0.3]], [ICE, null, deep, glow, ICE, deep, glow], [ICE, deep, glow], [ICE, deep], [ICE, ICE, ICE], style),
  old: kit('Leather days', [LEATHER, 'satin', '#2A1A10'], [deep, null, WOOL, WOOL, deep, WOOL, deep, WOOL], [CANVAS], [deep, WOOL], ['#2A1A10', LEATHER, WOOL], { cut: 'bands', trim: 'plain', weave: 'grain' }),
  gold: kit('Champions', [GILT, 'chrome', BLACK, [BLACK, 0.3]], [GILT, null, BLACK, '#FFF1C2', BLACK, BLACK, '#FFF1C2'], [BLACK, GILT], [BLACK, GILT], [BLACK, GILT, BLACK], style),
});
earn(POR, PINE, '#E4583A', FIR); earn(ORL, STRIKE, BOLT, STORM); earn(SAT, WOVEN, '#2CB5AC', HIDE); earn(SLC, ALPINE, AURORA, SLATE); earn(STL, CURRENT, '#4FB2DC', RIVER); earn(COL, PLATED, '#F2571F', IRON); earn(MEM, TAILORED, ROSE, VELVET); earn(SAC, STITCHED, GOLD, DENIM);

export const TEAMS = [POR, ORL, SAT, SLC, STL, COL, MEM, SAC];
export const TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, t]));
export const DEFAULT_HOME = 'POR';
export const DEFAULT_AWAY = 'ORL';
