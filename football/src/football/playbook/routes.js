// The route tree. A route is a list of legs in YARDS measured from where the receiver lines up:
//   [inside, depth, how]   inside + = toward the ball, - = toward his sideline; depth is from his alignment
//   how: 'run'  pass through at speed        'cut' plant and break here
//        'sit'  stop here and show the quarterback his numbers     'ease'  drift there, in no hurry
// `open` is the leg that ends the stem: the ball should arrive soon after it. `wait` = seconds he blocks before he goes.
// `option` = he decides at the break, by where the nearest man plays him (see ai/receivers.js). `flat` = he runs it flatter under a deep man. `line` = depths are from the
// line of scrimmage: a back's outlet belongs a step past the line, however deep he lined up.
export const ROUTES = {
  go:       { legs: [[-0.8, 6, 'run'], [-1.4, 48, 'run']], open: 0, kind: 'deep' },
  fade:     { legs: [[-2.5, 6, 'run'], [-3.5, 48, 'run']], open: 0, kind: 'deep' },
  seam:     { legs: [[0, 8, 'run'], [0.6, 48, 'run']], open: 0, kind: 'deep' },
  bender:   { legs: [[0, 9, 'run'], [6, 20, 'run'], [9, 46, 'run']], open: 0, kind: 'deep' },
  post:     { legs: [[0, 12, 'cut'], [11, 36, 'run'], [16, 50, 'run']], open: 0, kind: 'deep' },
  skinny:   { legs: [[0, 9, 'cut'], [4, 24, 'run'], [7, 45, 'run']], open: 0, kind: 'deep' },
  corner:   { legs: [[1, 11, 'cut'], [-9, 21.5, 'run'], [-16, 29, 'run']], open: 0, kind: 'deep', flat: true },
  sluggo:   { legs: [[0, 3.4, 'cut'], [3.2, 6.4, 'cut'], [2.2, 14, 'run'], [1, 48, 'run']], open: 1, kind: 'deep' },
  slotWheel:{ legs: [[-4, 2.4, 'run'], [-7.5, 7, 'run'], [-8, 48, 'run']], open: 1, kind: 'deep' },
  slant:    { legs: [[0, 3.2, 'cut'], [9, 7.8, 'run'], [24, 14, 'run']], open: 0, kind: 'quick' },
  glance:   { legs: [[0, 5.2, 'cut'], [5.4, 13, 'run'], [13, 30, 'run']], open: 0, kind: 'quick' },
  hitch:    { legs: [[0, 6.8, 'cut'], [0.6, 5.6, 'sit']], open: 0, kind: 'quick' },
  stick:    { legs: [[0, 6.2, 'cut'], [-1.8, 5.7, 'sit']], open: 0, kind: 'quick' },
  choice:   { legs: [[0, 6.2, 'cut'], [0.4, 5.7, 'sit']], open: 0, kind: 'quick', option: true },
  spot:     { legs: [[2, 3.6, 'run'], [5, 6.5, 'sit']], open: 0, kind: 'quick' },
  speedOut: { legs: [[0, 4.2, 'run'], [-4, 6, 'run'], [-16, 6.2, 'run']], open: 0, kind: 'quick' },
  in5:      { legs: [[0, 6.6, 'cut'], [26, 7.4, 'run']], open: 0, kind: 'quick' },
  out:      { legs: [[0, 12, 'cut'], [-14, 11.6, 'run']], open: 0, kind: 'mid' },
  dig:      { legs: [[0, 12, 'cut'], [26, 12.6, 'run']], open: 0, kind: 'mid' },
  deepDig:  { legs: [[0, 15, 'cut'], [26, 15.8, 'run']], open: 0, kind: 'mid' },
  basic:    { legs: [[0, 10, 'cut'], [22, 10.4, 'run']], open: 0, kind: 'mid' },
  curl:     { legs: [[0, 12.4, 'cut'], [2.4, 10.2, 'sit']], open: 0, kind: 'mid' },
  comeback: { legs: [[0, 18, 'cut'], [-3.6, 15.4, 'sit']], open: 0, kind: 'mid' },
  over:     { legs: [[1.5, 8, 'run'], [11, 17, 'run'], [32, 22, 'run']], open: 0, kind: 'mid' },
  deepOver: { legs: [[1.5, 9, 'run'], [10, 16.5, 'run'], [36, 22, 'run']], open: 1, kind: 'mid' },
  drag:     { legs: [[2, 2.6, 'run'], [9, 4.4, 'run'], [34, 5.2, 'run']], open: 0, kind: 'quick' },
  mesh:     { legs: [[2.5, 3.2, 'run'], [9, 5.2, 'run'], [34, 6, 'run']], open: 0, kind: 'quick' },
  whip:     { legs: [[4.5, 5, 'cut'], [-10, 5.4, 'run']], open: 0, kind: 'quick' },
  arrow:    { legs: [[-4, 1.2, 'run'], [-14, 2.6, 'run'], [-22, 3, 'run']], open: 0, kind: 'quick' },
  sail:     { legs: [[0, 10.5, 'run'], [-2.5, 13.6, 'run'], [-16, 18.5, 'run']], open: 1, kind: 'mid' },
  leak:     { wait: 1.2, legs: [[-3, 2.5, 'run'], [-7, 11, 'run'], [-8, 46, 'run']], open: 0, kind: 'deep' },
  // behind the line, with blockers in front
  bubble:   { legs: [[-3, -1.5, 'run'], [-9.5, -0.6, 'run'], [-12.5, 12, 'run']], open: 0, kind: 'screen' },
  tunnel:   { legs: [[-0.4, 0.9, 'cut'], [5, -1.7, 'run'], [10, -0.4, 'run'], [13, 14, 'run']], open: 0, kind: 'screen' },
  slip:     { wait: 0.8, legs: [[-2.6, 2.2, 'run'], [-9.5, 1.6, 'ease'], [-11.5, 5, 'ease']], open: 0, kind: 'screen' },
  // out of the backfield
  flat:     { line: true, legs: [[-4, -2.8, 'run'], [-11, -0.6, 'run'], [-24, 1.6, 'run']], open: 0, kind: 'quick' },
  swing:    { legs: [[-5, 0.6, 'run'], [-10, 3.2, 'run'], [-14.5, 5.6, 'ease']], open: 0, kind: 'quick' },
  check:    { line: true, wait: 0.6, legs: [[-1.4, 0.4, 'run'], [-0.6, 2.6, 'sit']], open: 0, kind: 'quick' },    // he looks for somebody to block first
  angle:    { line: true, legs: [[-4.5, 2, 'cut'], [5, 5, 'run'], [18, 7.6, 'run']], open: 0, kind: 'quick' },
  wheel:    { legs: [[-7, 4.4, 'run'], [-11, 9, 'run'], [-12, 48, 'run']], open: 0, kind: 'deep' },
};
/** Not routes, but jobs a play can write in the same place: stay in and protect, or go out and block for the man with the ball. */
export const JOBS = new Set(['block', 'stalk']);
