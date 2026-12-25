// The league's identity table: original franchises, no NFL marks, names or likenesses.
//
// Every team has a stripe system of its own (how wide, how many, where they sit) that runs through helmet, sleeves, pants and
// socks, and three uniforms: a dark one for home, a light one for the road and an alternate with a name.
// uniforms.js picks the pair for a game so that the two teams can always be told apart.
//
// uniform = {
//   name:   what the team calls it
//   helmet: { shell, finish: 'gloss'|'satin'|'matte'|'metallic', stripes: [[color, width], ...] centre outward, mask },
//           width 1 = 6 cm for the centre stripe, 3 cm for each of the outer pair; a wide pair makes a two-tone helmet
//   jersey: { base, yoke (shoulder colour or null), number, outline, sleeve: [stripe colours top to bottom], collar },
//   pants:  { base, stripe: [colours, outer to inner] },
//   socks:  { base, bands: [colours] }, shoes, gloves, under (undershirt / arm sleeves)
// }
const kit = (name, [shell, finish, mask, ...stripes], [base, yoke, number, outline, collar, ...sleeve], [pants, ...stripe], [sock, ...bands], [shoes, gloves, under]) => ({
  name, helmet: { shell, finish, stripes, mask }, jersey: { base, yoke, number, outline, sleeve, collar }, pants: { base: pants, stripe }, socks: { base: sock, bands }, shoes, gloves, under,
});

// ---- Portland: the classic of the league. Three even stripes, cream, red, cream, on everything.
const FIR = '#0E4A3B', CREAM = '#F2E8D0', DAWN = '#E4502E', NIGHT_FIR = '#07261F', MILK = '#F7F2E4';
const POR = {
  id: 'POR', city: 'Portland', nick: 'Sawyers', abbr: 'POR', stadium: 'Sawmill Field',
  colors: { primary: FIR, secondary: CREAM, accent: DAWN, dark: NIGHT_FIR, onPrimary: CREAM },
  style: 'West Coast timing game, wide zone runs, quarters defense',
  uniforms: {
    home: kit('Fir green', [FIR, 'gloss', CREAM, [DAWN, 0.42], [CREAM, 0.62]], [FIR, null, CREAM, DAWN, CREAM, CREAM, DAWN, CREAM], [CREAM, FIR, DAWN, FIR], [FIR, CREAM, DAWN], [MILK, CREAM, NIGHT_FIR]),
    away: kit('Sawdust', [FIR, 'gloss', CREAM, [DAWN, 0.42], [CREAM, 0.62]], [MILK, null, FIR, DAWN, FIR, FIR, DAWN, FIR], [FIR, CREAM, DAWN, CREAM], [MILK, FIR, DAWN], [MILK, FIR, MILK]),
    alt: kit('Red sun', [CREAM, 'satin', FIR, [DAWN, 0.42], [FIR, 0.62]], [DAWN, null, CREAM, NIGHT_FIR, CREAM, CREAM, NIGHT_FIR, CREAM], [CREAM, DAWN, NIGHT_FIR, DAWN], [NIGHT_FIR, CREAM, DAWN], [NIGHT_FIR, NIGHT_FIR, NIGHT_FIR]),
  },
};

// ---- Orlando: one thin bolt on a two-tone shell. Nothing else, so that it looks fast.
const STORM = '#4A2A8C', BOLT = '#D6F24A', DEEP = '#2A1656', INK = '#1D1038', CLOUD = '#F5F6FA', MIST = '#A9B4C6';
const ORL = {
  id: 'ORL', city: 'Orlando', nick: 'Thunderheads', abbr: 'ORL', stadium: 'Stormfront Stadium', numerals: 'plain',
  colors: { primary: STORM, secondary: BOLT, accent: MIST, dark: INK, onPrimary: BOLT },
  style: 'Vertical passing, speed everywhere, man coverage and pressure',
  uniforms: {
    home: kit('Storm front', [DEEP, 'metallic', BOLT, [BOLT, 0.22], [STORM, 1.5]], [STORM, DEEP, BOLT, INK, BOLT, BOLT], [DEEP, BOLT], [DEEP, BOLT], [BOLT, BOLT, INK]),
    away: kit('Cloud', [DEEP, 'metallic', BOLT, [BOLT, 0.22], [STORM, 1.5]], [CLOUD, null, STORM, BOLT, STORM, STORM, BOLT], [CLOUD, STORM, BOLT], [STORM, CLOUD], [CLOUD, STORM, CLOUD]),
    alt: kit('Lightning', [DEEP, 'metallic', INK, [BOLT, 0.7], [INK, 0.3]], [BOLT, null, DEEP, CLOUD, DEEP, DEEP], [DEEP, BOLT], [BOLT, DEEP], [INK, DEEP, INK]),
  },
};

// ---- San Antonio: a wide blanket stripe, teal inside sand, like the edge of a saddle blanket.
const HIDE = '#8C2F1B', SAND = '#E8CFA6', TEAL = '#1C9E97', SADDLE = '#3A120A', LINEN = '#FBF5E9';
const SAT = {
  id: 'SAT', city: 'San Antonio', nick: 'Drovers', abbr: 'SAT', stadium: 'The Stockyard',
  colors: { primary: HIDE, secondary: SAND, accent: TEAL, dark: SADDLE, onPrimary: SAND },
  style: 'Downhill power running, play action, a front that eats blocks',
  uniforms: {
    home: kit('Red dirt', [LINEN, 'satin', SADDLE, [TEAL, 0.5], [HIDE, 0.75]], [HIDE, null, LINEN, SADDLE, SAND, SAND, TEAL, SAND], [SADDLE, SAND, TEAL, SAND], [HIDE, SAND, TEAL], [SADDLE, SADDLE, SADDLE]),
    away: kit('Linen', [LINEN, 'satin', SADDLE, [TEAL, 0.5], [HIDE, 0.75]], [LINEN, null, HIDE, SAND, HIDE, HIDE, TEAL, HIDE], [HIDE, SAND, TEAL, SAND], [LINEN, HIDE, TEAL], [SADDLE, HIDE, LINEN]),
    alt: kit('Turquoise', [SADDLE, 'satin', LINEN, [TEAL, 0.5], [SAND, 0.75]], [TEAL, null, LINEN, SADDLE, SADDLE, SADDLE, SAND, SADDLE], [LINEN, SADDLE, TEAL, SADDLE], [SADDLE, TEAL, SAND], [SADDLE, SADDLE, SADDLE]),
  },
};

// ---- Salt Lake: the shoulders are a second colour, like the snow line on a range. One narrow stripe under it.
const SLATE = '#2C3336', AURORA = '#7FE0BD', SALT = '#FFFFFF', PITCH = '#14181A';
const SLC = {
  id: 'SLC', city: 'Salt Lake', nick: 'Ridgebacks', abbr: 'SLC', stadium: 'Granite Bowl', numerals: 'plain',
  colors: { primary: SLATE, secondary: AURORA, accent: SALT, dark: PITCH, onPrimary: AURORA },
  style: 'Spread, tempo and RPO, two-high shells that rotate late',
  uniforms: {
    home: kit('Granite', [SLATE, 'matte', PITCH, [PITCH, 0.9], [AURORA, 0.35]], [SLATE, PITCH, AURORA, PITCH, AURORA, AURORA], [SLATE, AURORA, PITCH], [PITCH, AURORA], [SALT, AURORA, PITCH]),
    away: kit('Snow line', [SLATE, 'matte', PITCH, [PITCH, 0.9], [AURORA, 0.35]], [SALT, AURORA, SLATE, SALT, SLATE, SLATE], [SALT, SLATE, AURORA], [AURORA, SLATE], [SALT, SLATE, SALT]),
    alt: kit('Glacier', [SALT, 'gloss', SLATE, [AURORA, 0.9], [SLATE, 0.35]], [AURORA, null, SLATE, SALT, SLATE, SLATE], [SLATE, AURORA], [SLATE, AURORA], [SALT, SLATE, SLATE]),
  },
};

// ---- St. Louis: a white shell with a broad river down the middle and one amber line on each bank.
const RIVER = '#155A7A', FOAM = '#DFE9ED', AMBER = '#DFA23C', DELTA = '#061E2D', SAIL = '#F6FAFB';
const STL = {
  id: 'STL', city: 'St. Louis', nick: 'Rivermen', abbr: 'STL', stadium: 'Confluence Park',
  colors: { primary: RIVER, secondary: FOAM, accent: AMBER, dark: DELTA, onPrimary: SAIL },
  style: 'Balanced and patient, option routes, Cover 3 with a heavy box',
  uniforms: {
    home: kit('River blue', [SAIL, 'gloss', RIVER, [RIVER, 1.1], [AMBER, 0.24]], [RIVER, null, SAIL, DELTA, FOAM, FOAM, AMBER], [FOAM, RIVER, AMBER], [RIVER, FOAM, AMBER], [SAIL, FOAM, DELTA]),
    away: kit('Sail', [SAIL, 'gloss', RIVER, [RIVER, 1.1], [AMBER, 0.24]], [SAIL, null, RIVER, AMBER, RIVER, RIVER, AMBER], [RIVER, FOAM, AMBER], [SAIL, RIVER, AMBER], [SAIL, RIVER, SAIL]),
    alt: kit('Delta', [DELTA, 'metallic', FOAM, [RIVER, 1.1], [AMBER, 0.24]], [DELTA, RIVER, FOAM, RIVER, AMBER, AMBER, RIVER], [DELTA, AMBER, RIVER], [RIVER, AMBER], [DELTA, RIVER, DELTA]),
  },
};

// ---- Columbus: black iron, with the glow showing through one seam.
const MOLTEN = '#E0421C', IRON = '#1E2124', STEEL = '#9BA5AD', ASH = '#F3F4F5';
const COL = {
  id: 'COL', city: 'Columbus', nick: 'Ironclads', abbr: 'COL', stadium: 'Foundry Stadium', numerals: 'plain',
  colors: { primary: MOLTEN, secondary: IRON, accent: STEEL, dark: IRON, onPrimary: '#FFFFFF' },
  style: 'Heavy personnel, duo and counter, simulated pressures',
  uniforms: {
    home: kit('Molten', [IRON, 'matte', IRON, [MOLTEN, 0.34], [STEEL, 0.34]], [MOLTEN, IRON, '#FFFFFF', IRON, IRON, IRON, STEEL], [IRON, MOLTEN], [IRON, MOLTEN], [IRON, IRON, IRON]),
    away: kit('Ash', [IRON, 'matte', IRON, [MOLTEN, 0.34], [STEEL, 0.34]], [ASH, null, IRON, MOLTEN, IRON, IRON, MOLTEN], [IRON, ASH, MOLTEN], [ASH, IRON, MOLTEN], [IRON, IRON, ASH]),
    alt: kit('Night shift', [IRON, 'matte', MOLTEN, [MOLTEN, 0.34], [STEEL, 0.34]], [IRON, null, MOLTEN, ASH, MOLTEN, MOLTEN], [IRON, MOLTEN], [MOLTEN, IRON], [IRON, MOLTEN, IRON]),
  },
};

// ---- Memphis: rose piping on burgundy, always in pairs, like a tailored jacket.
const VELVET = '#6A1036', ROSE = '#E9BBA6', PEARL = '#F7EDE8', WINE = '#2C0616', IVORY = '#FBF4F0';
const MEM = {
  id: 'MEM', city: 'Memphis', nick: 'Monarchs', abbr: 'MEM', stadium: 'Beale Coliseum',
  colors: { primary: VELVET, secondary: ROSE, accent: PEARL, dark: WINE, onPrimary: '#F2CDBB' },
  style: 'Movement passing, screens and motion, disguised zone',
  uniforms: {
    home: kit('Velvet', [VELVET, 'metallic', ROSE, [WINE, 0.6], [ROSE, 0.3]], [VELVET, null, PEARL, WINE, ROSE, ROSE, WINE, ROSE], [PEARL, ROSE, VELVET, ROSE], [VELVET, ROSE, PEARL], [PEARL, ROSE, WINE]),
    away: kit('Pearl', [VELVET, 'metallic', ROSE, [WINE, 0.6], [ROSE, 0.3]], [IVORY, null, VELVET, ROSE, VELVET, VELVET, ROSE, VELVET], [VELVET, ROSE, WINE, ROSE], [ROSE, VELVET], [PEARL, VELVET, IVORY]),
    alt: kit('Rose', [PEARL, 'metallic', VELVET, [VELVET, 0.6], [ROSE, 0.3]], [ROSE, null, VELVET, PEARL, VELVET, VELVET, PEARL, VELVET], [VELVET, ROSE], [VELVET, ROSE], [WINE, VELVET, WINE]),
  },
};

// ---- Sacramento: denim and gold leaf. Hoops on the socks, a two-tone cap of gold over a denim shell.
const GOLD = '#F2A01E', DENIM = '#24436B', COAL = '#13253D', PAPER = '#FFF4DF', COTTON = '#FFFBF2';
const SAC = {
  id: 'SAC', city: 'Sacramento', nick: 'Prospectors', abbr: 'SAC', stadium: 'Goldfield Park',
  colors: { primary: GOLD, secondary: DENIM, accent: PAPER, dark: COAL, onPrimary: COAL },
  style: 'Air raid spacing, hurry-up, bend-but-do-not-break Tampa 2',
  uniforms: {
    home: kit('Gold leaf', [DENIM, 'gloss', PAPER, [PAPER, 0.26], [GOLD, 1.3]], [GOLD, null, COAL, PAPER, DENIM, DENIM, PAPER, DENIM], [PAPER, DENIM, GOLD], [DENIM, GOLD, PAPER], [PAPER, DENIM, COAL]),
    away: kit('Canvas', [DENIM, 'gloss', PAPER, [PAPER, 0.26], [GOLD, 1.3]], [COTTON, null, DENIM, GOLD, DENIM, GOLD, DENIM, GOLD], [DENIM, GOLD, PAPER], [DENIM, GOLD, PAPER], [PAPER, GOLD, COTTON]),
    alt: kit('Denim', [PAPER, 'satin', DENIM, [DENIM, 0.26], [GOLD, 1.3]], [DENIM, null, GOLD, COAL, PAPER, PAPER, GOLD, PAPER], [PAPER, DENIM, GOLD], [GOLD, DENIM, PAPER], [PAPER, GOLD, COAL]),
  },
};

export const TEAMS = [POR, ORL, SAT, SLC, STL, COL, MEM, SAC];
export const TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, t]));
export const DEFAULT_HOME = 'POR';
export const DEFAULT_AWAY = 'ORL';
