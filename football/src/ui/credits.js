// Who made what the game is built with. The page in Settings shows this; docs/credits/*.md has the whole record, file by file,
// and tests/identity.test.mjs checks that nobody who has to be named is missing here.
export const BY = { '3.0': 'https://creativecommons.org/licenses/by/3.0/', '4.0': 'https://creativecommons.org/licenses/by/4.0/' };

/** Recordings that ask for a credit: [name, by, number on freesound.org, version of CC BY]. */
export const SOUNDS = [
  ['defense', 'LS', 11537, '3.0'],
  ['cyclonesbaseballgamegeneralcrowdnoisefaintannouncements', 'edbles', 112266, '3.0'],
  ['whoooclapclap', 'edbles', 112285, '3.0'],
  ['WALLA Ballpark Applause Short 04', 'AshFox', 191911, '3.0'],
  ['WALLA Ballpark Applause Short 01', 'AshFox', 191914, '3.0'],
  ['Syracuse Dome Cheering', 'jjhouse4', 201203, '3.0'],
  ['big clap', 'kellieskitchen', 209991, '3.0'],
  ['08 Football - Kicks', '14GPanskaValaChristoffer', 420163, '4.0'],
  ['Marching Hand Cymbal Pair Volume 17', 'pjcohen', 490148, '4.0'],
  ['Marching Hand Cymbal Pair Volume 12', 'pjcohen', 490153, '4.0'],
  ['Marching Hand Cymbal Pair Volume 25', 'pjcohen', 490159, '4.0'],
  ['coach whistle 04 short', 'kirkpatrick.live', 495332, '3.0'],
  ['coach whistle 01 hard', 'kirkpatrick.live', 495335, '3.0'],
  ['coach whistle 08 long', 'kirkpatrick.live', 495336, '3.0'],
  ['coach whistle 07 rise stop short', 'kirkpatrick.live', 495337, '3.0'],
  ['coach whistle 09 three short', 'kirkpatrick.live', 495341, '3.0'],
  ['coach whistle 13 flutter', 'kirkpatrick.live', 495353, '3.0'],
  ['Pillow hit Single Hit punch whack 002', 'MattRuthSound', 562041, '4.0'],
];
/** People whose recordings are free of any condition, named all the same. */
export const THANKS = ['qubodup', 'Veridiansunrise', 'enmiller2', 'blaukreuz', 'scottfromscott', 'phillyfan972', 'timmyg62', 'Samulis', 'Douglas711', 'TOMPARSONS', 'toddcircle', 'craigsmith', 'Sandermotions', 'Kinoton', 'leonelmail', 'Fission9', 'D.jones', 'adr1911', 'Julien Matthey', 'MWsfx', 'TRP', 'BenjaminNelan', 'mincedbeats', 'unfa', 'felix.blume', 'WelvynZPorterSamples', 'Flem0527', 'producerdan', 'NeoSpica', 'aonntc', 'izzytherobloxgamer09', '1skyland', 'Alexamin', 'EvanSki', 'jbledger1984', 'mrrap4food', 'Guialgarve', 'el_boss'];

/** [heading, [[name, text], ...]] */
export const SECTIONS = [
  ['Motion', [
    ['The 100STYLE Dataset, Ian Mason', `https://www.ianxmason.com/100style/, CC BY 4.0, ${BY['4.0']}. Used for the walk. Changed: cut to one cycle, retargeted, reshaped.`],
    ['CMU Graphics Lab Motion Capture Database', 'Used for the jog, the runs and for getting up from the grass. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'],
  ]],
  ['Players', [
    ['MakeHuman community', 'Body shape and bone weights of the players, CC0 1.0.'],
    ['mindfront', 'Skin of the faces, from the MakeHuman asset pack skins02, CC0 1.0.'],
  ]],
  ['Sky', [['Poly Haven', 'Kloofendal 48d Partly Cloudy, Kloppenheim 06, Kloppenheim 07 and Overcast Soil, CC0 1.0.']]],
  ['Type', [
    ['Archivo, Omnibus-Type', 'The letters of every menu and the names on the shirts.'],
    ['Alfa Slab One, Bevan, Racing Sans One, Sancreek, Teko, Abril Fatface, Black Ops One, Limelight, Holtwood One SC, Squada One, Quantico, Exo 2, Saira Stencil One, Righteous, Anton', 'Numbers on the shirts and the end zones. All typefaces here are under the SIL Open Font License 1.1.'],
  ]],
  ['Voices', [['Nobody real speaks here', 'The two announcers, the referee, the man on the stadium speakers and the shouts on the field were made by a computer from written descriptions. No real person was copied.']]],
  ['Music', [['Versilian Studios Chamber Orchestra 2, Community Edition', 'Single notes of brass, low strings and timpani, CC0. The tunes were written for this game.']]],
  ['Code', [['three.js', 'Draws the picture. MIT License.']]],
];
