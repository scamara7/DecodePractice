// The route tree. A route is a list of legs in YARDS measured from where the receiver lines up:
//   [inside, depth, how]   inside + = toward the ball, - = toward his sideline; depth is from his alignment
//   how: 'run'  pass through at speed        'cut' plant and break here
//        'sit'  stop here and show the quarterback his numbers
// `open` is the leg that ends the stem: the ball should arrive soon after it.
export const ROUTES = {
  go:       { legs: [[-0.8, 6, 'run'], [-1.4, 48, 'run']], open: 0, kind: 'deep' },
  fade:     { legs: [[-2.5, 6, 'run'], [-3.5, 48, 'run']], open: 0, kind: 'deep' },
  seam:     { legs: [[0, 8, 'run'], [0.6, 48, 'run']], open: 0, kind: 'deep' },
  post:     { legs: [[0, 12, 'cut'], [11, 36, 'run'], [16, 50, 'run']], open: 0, kind: 'deep' },
  skinny:   { legs: [[0, 9, 'cut'], [4, 24, 'run'], [7, 45, 'run']], open: 0, kind: 'deep' },
  corner:   { legs: [[1, 11, 'cut'], [-9, 24, 'run'], [-14, 31, 'run']], open: 0, kind: 'deep' },
  slant:    { legs: [[0, 3.2, 'cut'], [9, 9, 'run'], [24, 17, 'run']], open: 0, kind: 'quick' },
  hitch:    { legs: [[0, 6.5, 'cut'], [0.6, 5.2, 'sit']], open: 0, kind: 'quick' },
  stick:    { legs: [[0, 6, 'cut'], [-1.8, 5.6, 'sit']], open: 0, kind: 'quick' },
  spot:     { legs: [[2, 3, 'run'], [5, 5.2, 'sit']], open: 0, kind: 'quick' },
  speedOut: { legs: [[0, 4.5, 'run'], [-4, 6.4, 'run'], [-16, 6.6, 'run']], open: 0, kind: 'quick' },
  out:      { legs: [[0, 10.5, 'cut'], [-14, 10.2, 'run']], open: 0, kind: 'mid' },
  dig:      { legs: [[0, 12, 'cut'], [26, 12.6, 'run']], open: 0, kind: 'mid' },
  basic:    { legs: [[0, 10, 'cut'], [22, 10.4, 'run']], open: 0, kind: 'mid' },
  curl:     { legs: [[0, 13, 'cut'], [2.4, 11, 'sit']], open: 0, kind: 'mid' },
  comeback: { legs: [[0, 16, 'cut'], [-3.6, 13, 'sit']], open: 0, kind: 'mid' },
  over:     { legs: [[2, 7, 'run'], [12, 14, 'run'], [32, 19, 'run']], open: 0, kind: 'mid' },
  drag:     { legs: [[2, 2.6, 'run'], [9, 5, 'run'], [34, 6, 'run']], open: 0, kind: 'quick' },
  mesh:     { legs: [[2.5, 3.2, 'run'], [9, 5.6, 'run'], [34, 6.6, 'run']], open: 0, kind: 'quick' },
  whip:     { legs: [[4.5, 5, 'cut'], [-10, 5.4, 'run']], open: 0, kind: 'quick' },
  arrow:    { legs: [[-4, 1.8, 'run'], [-14, 4, 'run']], open: 0, kind: 'quick' },
  sail:     { legs: [[0, 11, 'cut'], [-16, 15, 'run']], open: 0, kind: 'mid' },
  bubble:   { legs: [[-2, -1.6, 'run'], [-7, -0.4, 'run'], [-10, 12, 'run']], open: 0, kind: 'screen' },
  // out of the backfield: depths are from his spot behind the line
  flat:     { legs: [[-4, 3.6, 'run'], [-13, 8.4, 'run']], open: 0, kind: 'quick' },
  swing:    { legs: [[-5, 0.6, 'run'], [-10, 3.5, 'run'], [-12, 30, 'run']], open: 0, kind: 'quick' },
  check:    { legs: [[-1.5, 7.5, 'run'], [-0.6, 10.2, 'sit']], open: 0, kind: 'quick' },
  angle:    { legs: [[-4.5, 7.5, 'cut'], [5, 12.5, 'run'], [18, 17, 'run']], open: 0, kind: 'quick' },
  wheel:    { legs: [[-7, 4.4, 'run'], [-11, 9, 'run'], [-12, 48, 'run']], open: 0, kind: 'deep' },
};
