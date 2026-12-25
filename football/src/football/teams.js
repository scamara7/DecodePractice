// The league's identity table: original franchises, no NFL marks, names or likenesses.
// Colours are chosen so any home kit reads clearly against any away kit on green under lights.
//
// uniform = {
//   helmet: { shell, finish: 'gloss'|'satin'|'matte'|'metallic', stripes: [[color, width 0..1], ...] centre outward, mask },
//   jersey: { base, yoke (shoulder colour or null), number, outline, sleeve: [stripe colours top to bottom], collar },
//   pants:  { base, stripe: [colours, outer to inner] },
//   socks:  { base, bands: [colours] }, shoes, gloves, under (undershirt / arm sleeves)
// }

export const TEAMS = [
  {
    id: 'POR', city: 'Portland', nick: 'Sawyers', abbr: 'POR', stadium: 'Sawmill Field',
    colors: { primary: '#0E4A3B', secondary: '#F2E8D0', accent: '#E4502E', dark: '#07261F', onPrimary: '#F2E8D0' },
    style: 'West Coast timing game, wide zone runs, quarters defense',
    uniforms: {
      home: {
        helmet: { shell: '#0E4A3B', finish: 'gloss', stripes: [['#F2E8D0', 0.5], ['#E4502E', 0.22]], mask: '#F2E8D0' },
        jersey: { base: '#0E4A3B', yoke: null, number: '#F2E8D0', outline: '#E4502E', sleeve: ['#F2E8D0', '#E4502E', '#F2E8D0'], collar: '#F2E8D0' },
        pants: { base: '#F2E8D0', stripe: ['#0E4A3B', '#E4502E', '#0E4A3B'] },
        socks: { base: '#0E4A3B', bands: ['#F2E8D0'] }, shoes: '#F4F1E8', gloves: '#F2E8D0', under: '#07261F',
      },
      away: {
        helmet: { shell: '#0E4A3B', finish: 'gloss', stripes: [['#F2E8D0', 0.5], ['#E4502E', 0.22]], mask: '#F2E8D0' },
        jersey: { base: '#F7F2E4', yoke: null, number: '#0E4A3B', outline: '#E4502E', sleeve: ['#0E4A3B', '#E4502E', '#0E4A3B'], collar: '#0E4A3B' },
        pants: { base: '#0E4A3B', stripe: ['#F2E8D0', '#E4502E', '#F2E8D0'] },
        socks: { base: '#F2E8D0', bands: ['#0E4A3B'] }, shoes: '#F4F1E8', gloves: '#0E4A3B', under: '#F7F2E4',
      },
    },
  },
  {
    id: 'ORL', city: 'Orlando', nick: 'Thunderheads', abbr: 'ORL', stadium: 'Stormfront Stadium',
    colors: { primary: '#4A2A8C', secondary: '#D6F24A', accent: '#A9B4C6', dark: '#1D1038', onPrimary: '#D6F24A' },
    style: 'Vertical passing, speed everywhere, man coverage and pressure',
    uniforms: {
      home: {
        helmet: { shell: '#2A1656', finish: 'metallic', stripes: [['#D6F24A', 0.3]], mask: '#D6F24A' },
        jersey: { base: '#4A2A8C', yoke: '#2A1656', number: '#D6F24A', outline: '#1D1038', sleeve: ['#D6F24A'], collar: '#D6F24A' },
        pants: { base: '#2A1656', stripe: ['#D6F24A'] },
        socks: { base: '#4A2A8C', bands: ['#D6F24A'] }, shoes: '#D6F24A', gloves: '#D6F24A', under: '#1D1038',
      },
      away: {
        helmet: { shell: '#2A1656', finish: 'metallic', stripes: [['#D6F24A', 0.3]], mask: '#D6F24A' },
        jersey: { base: '#F5F6FA', yoke: null, number: '#4A2A8C', outline: '#D6F24A', sleeve: ['#4A2A8C', '#D6F24A'], collar: '#4A2A8C' },
        pants: { base: '#F5F6FA', stripe: ['#4A2A8C', '#D6F24A'] },
        socks: { base: '#4A2A8C', bands: ['#F5F6FA'] }, shoes: '#F5F6FA', gloves: '#4A2A8C', under: '#F5F6FA',
      },
    },
  },
  {
    id: 'SAT', city: 'San Antonio', nick: 'Drovers', abbr: 'SAT', stadium: 'The Stockyard',
    colors: { primary: '#8C2F1B', secondary: '#E8CFA6', accent: '#1C9E97', dark: '#3A120A', onPrimary: '#E8CFA6' },
    style: 'Downhill power running, play action, a front that eats blocks',
    uniforms: {
      home: {
        helmet: { shell: '#E8CFA6', finish: 'satin', stripes: [['#8C2F1B', 0.5], ['#1C9E97', 0.2]], mask: '#8C2F1B' },
        jersey: { base: '#8C2F1B', yoke: null, number: '#F6E9CF', outline: '#1C9E97', sleeve: ['#E8CFA6', '#1C9E97', '#E8CFA6'], collar: '#E8CFA6' },
        pants: { base: '#E8CFA6', stripe: ['#8C2F1B', '#1C9E97', '#8C2F1B'] },
        socks: { base: '#8C2F1B', bands: ['#E8CFA6', '#1C9E97'] }, shoes: '#2A1A14', gloves: '#1C9E97', under: '#3A120A',
      },
      away: {
        helmet: { shell: '#E8CFA6', finish: 'satin', stripes: [['#8C2F1B', 0.5], ['#1C9E97', 0.2]], mask: '#8C2F1B' },
        jersey: { base: '#FBF5E9', yoke: null, number: '#8C2F1B', outline: '#1C9E97', sleeve: ['#8C2F1B', '#1C9E97', '#8C2F1B'], collar: '#8C2F1B' },
        pants: { base: '#8C2F1B', stripe: ['#E8CFA6', '#1C9E97', '#E8CFA6'] },
        socks: { base: '#FBF5E9', bands: ['#8C2F1B'] }, shoes: '#2A1A14', gloves: '#8C2F1B', under: '#FBF5E9',
      },
    },
  },
  {
    id: 'SLC', city: 'Salt Lake', nick: 'Ridgebacks', abbr: 'SLC', stadium: 'Granite Bowl',
    colors: { primary: '#2B3038', secondary: '#8FCBEA', accent: '#FFFFFF', dark: '#14171B', onPrimary: '#8FCBEA' },
    style: 'Spread, tempo and RPO, two-high shells that rotate late',
    uniforms: {
      home: {
        helmet: { shell: '#2B3038', finish: 'matte', stripes: [['#8FCBEA', 0.35]], mask: '#14171B' },
        jersey: { base: '#2B3038', yoke: null, number: '#8FCBEA', outline: '#FFFFFF', sleeve: ['#8FCBEA', '#FFFFFF'], collar: '#8FCBEA' },
        pants: { base: '#8FCBEA', stripe: ['#2B3038', '#FFFFFF'] },
        socks: { base: '#2B3038', bands: ['#8FCBEA'] }, shoes: '#FFFFFF', gloves: '#8FCBEA', under: '#14171B',
      },
      away: {
        helmet: { shell: '#2B3038', finish: 'matte', stripes: [['#8FCBEA', 0.35]], mask: '#14171B' },
        jersey: { base: '#FFFFFF', yoke: '#8FCBEA', number: '#2B3038', outline: '#8FCBEA', sleeve: ['#2B3038'], collar: '#2B3038' },
        pants: { base: '#2B3038', stripe: ['#8FCBEA'] },
        socks: { base: '#8FCBEA', bands: ['#2B3038'] }, shoes: '#FFFFFF', gloves: '#2B3038', under: '#FFFFFF',
      },
    },
  },
  {
    id: 'STL', city: 'St. Louis', nick: 'Rivermen', abbr: 'STL', stadium: 'Confluence Park',
    colors: { primary: '#0C3B57', secondary: '#C9963C', accent: '#DCE6EA', dark: '#061E2D', onPrimary: '#F0E2C4' },
    style: 'Balanced and patient, option routes, Cover 3 with a heavy box',
    uniforms: {
      home: {
        helmet: { shell: '#C9963C', finish: 'metallic', stripes: [['#0C3B57', 0.55], ['#DCE6EA', 0.2]], mask: '#0C3B57' },
        jersey: { base: '#0C3B57', yoke: null, number: '#F0E2C4', outline: '#C9963C', sleeve: ['#C9963C', '#DCE6EA', '#C9963C'], collar: '#C9963C' },
        pants: { base: '#C9963C', stripe: ['#0C3B57', '#DCE6EA', '#0C3B57'] },
        socks: { base: '#0C3B57', bands: ['#C9963C'] }, shoes: '#10161A', gloves: '#C9963C', under: '#061E2D',
      },
      away: {
        helmet: { shell: '#C9963C', finish: 'metallic', stripes: [['#0C3B57', 0.55], ['#DCE6EA', 0.2]], mask: '#0C3B57' },
        jersey: { base: '#F4F7F8', yoke: null, number: '#0C3B57', outline: '#C9963C', sleeve: ['#0C3B57', '#C9963C', '#0C3B57'], collar: '#0C3B57' },
        pants: { base: '#0C3B57', stripe: ['#C9963C'] },
        socks: { base: '#F4F7F8', bands: ['#0C3B57', '#C9963C'] }, shoes: '#10161A', gloves: '#0C3B57', under: '#F4F7F8',
      },
    },
  },
  {
    id: 'COL', city: 'Columbus', nick: 'Ironclads', abbr: 'COL', stadium: 'Foundry Stadium',
    colors: { primary: '#D8381C', secondary: '#9BA5AD', accent: '#1E2124', dark: '#1E2124', onPrimary: '#FFFFFF' },
    style: 'Heavy personnel, duo and counter, simulated pressures',
    uniforms: {
      home: {
        helmet: { shell: '#9BA5AD', finish: 'metallic', stripes: [['#D8381C', 0.45], ['#1E2124', 0.3]], mask: '#1E2124' },
        jersey: { base: '#D8381C', yoke: null, number: '#FFFFFF', outline: '#1E2124', sleeve: ['#1E2124', '#9BA5AD', '#1E2124'], collar: '#1E2124' },
        pants: { base: '#9BA5AD', stripe: ['#1E2124', '#D8381C', '#1E2124'] },
        socks: { base: '#1E2124', bands: ['#D8381C'] }, shoes: '#1E2124', gloves: '#1E2124', under: '#1E2124',
      },
      away: {
        helmet: { shell: '#9BA5AD', finish: 'metallic', stripes: [['#D8381C', 0.45], ['#1E2124', 0.3]], mask: '#1E2124' },
        jersey: { base: '#F6F7F8', yoke: null, number: '#D8381C', outline: '#1E2124', sleeve: ['#D8381C', '#1E2124', '#D8381C'], collar: '#D8381C' },
        pants: { base: '#9BA5AD', stripe: ['#D8381C', '#1E2124', '#D8381C'] },
        socks: { base: '#D8381C', bands: ['#1E2124'] }, shoes: '#1E2124', gloves: '#D8381C', under: '#F6F7F8',
      },
    },
  },
  {
    id: 'MEM', city: 'Memphis', nick: 'Monarchs', abbr: 'MEM', stadium: 'Beale Coliseum',
    colors: { primary: '#6A1036', secondary: '#E9BBA6', accent: '#F7EDE8', dark: '#2C0616', onPrimary: '#F2CDBB' },
    style: 'Movement passing, screens and motion, disguised zone',
    uniforms: {
      home: {
        helmet: { shell: '#6A1036', finish: 'metallic', stripes: [['#E9BBA6', 0.4]], mask: '#E9BBA6' },
        jersey: { base: '#6A1036', yoke: null, number: '#F2CDBB', outline: '#2C0616', sleeve: ['#E9BBA6', '#2C0616', '#E9BBA6'], collar: '#E9BBA6' },
        pants: { base: '#F7EDE8', stripe: ['#6A1036', '#E9BBA6', '#6A1036'] },
        socks: { base: '#6A1036', bands: ['#E9BBA6'] }, shoes: '#F7EDE8', gloves: '#E9BBA6', under: '#2C0616',
      },
      away: {
        helmet: { shell: '#6A1036', finish: 'metallic', stripes: [['#E9BBA6', 0.4]], mask: '#E9BBA6' },
        jersey: { base: '#FBF4F0', yoke: null, number: '#6A1036', outline: '#E9BBA6', sleeve: ['#6A1036', '#E9BBA6', '#6A1036'], collar: '#6A1036' },
        pants: { base: '#6A1036', stripe: ['#E9BBA6'] },
        socks: { base: '#E9BBA6', bands: ['#6A1036'] }, shoes: '#F7EDE8', gloves: '#6A1036', under: '#FBF4F0',
      },
    },
  },
  {
    id: 'SAC', city: 'Sacramento', nick: 'Prospectors', abbr: 'SAC', stadium: 'Goldfield Park',
    colors: { primary: '#EE8A00', secondary: '#24436B', accent: '#FFF4DF', dark: '#13253D', onPrimary: '#13253D' },
    style: 'Air raid spacing, hurry-up, bend-but-do-not-break Tampa 2',
    uniforms: {
      home: {
        helmet: { shell: '#24436B', finish: 'gloss', stripes: [['#EE8A00', 0.45], ['#FFF4DF', 0.2]], mask: '#EE8A00' },
        jersey: { base: '#EE8A00', yoke: null, number: '#13253D', outline: '#FFF4DF', sleeve: ['#24436B', '#FFF4DF', '#24436B'], collar: '#24436B' },
        pants: { base: '#24436B', stripe: ['#EE8A00', '#FFF4DF', '#EE8A00'] },
        socks: { base: '#EE8A00', bands: ['#24436B'] }, shoes: '#FFF4DF', gloves: '#24436B', under: '#13253D',
      },
      away: {
        helmet: { shell: '#24436B', finish: 'gloss', stripes: [['#EE8A00', 0.45], ['#FFF4DF', 0.2]], mask: '#EE8A00' },
        jersey: { base: '#FFFBF2', yoke: null, number: '#24436B', outline: '#EE8A00', sleeve: ['#EE8A00', '#24436B', '#EE8A00'], collar: '#24436B' },
        pants: { base: '#24436B', stripe: ['#EE8A00'] },
        socks: { base: '#24436B', bands: ['#EE8A00'] }, shoes: '#FFF4DF', gloves: '#EE8A00', under: '#FFFBF2',
      },
    },
  },
];

export const TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, t]));
export const DEFAULT_HOME = 'POR';
export const DEFAULT_AWAY = 'ORL';
