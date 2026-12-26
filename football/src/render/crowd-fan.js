// What each of sixty thousand spectators is doing right now, decided in the vertex shader from his own random numbers, the
// mood of his side of the building and the clock. No list of people is ever walked on the processor.

/** What every fan is doing, from his own random numbers, the mood of his side of the building and the clock. */
export const FAN_GLSL = /* glsl */`
uniform vec4 uMood[64];      // half a second of memory each for home (0..31) and away (32..63): standing, clapping, cheering, dismay
uniform vec3 uFocus;         // where the last reaction started (x, z) and how fast it spreads, m/s
uniform vec4 uWave;          // the wave: position 0..1 around the bowl, strength, width, jump energy
uniform vec4 uHabit;         // towels, clap rate Hz, gaze x, gaze z

vec4 seatRandom(float seat) {
  uint n = uint(seat) * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; n = (n >> 22u) ^ n;
  uvec4 v = uvec4(n, n * 1664525u + 1013904223u, n * 22695477u + 1u, n * 1103515245u + 12345u); v ^= v >> 15u;
  return vec4(v & 65535u) / 65535.;
}
float on(float a, float x) { return smoothstep(a - .05, a + .05, x * 1.1 - .05); }

/** Mood as it has reached this point: news travels outward from where the play happened. */
vec4 moodAt(vec3 p, float away, float r) {
  float s = clamp((distance(p.xz, uFocus.xy) / uFocus.z + r * .45) * 15., 0., 30.), i = floor(s); int k = int(i + away * 32.);
  return mix(uMood[k], uMood[k + 1], s - i);
}
float waveAt(vec3 p) {
  float a = atan(p.z * .585, p.x) * ${(1 / (2 * Math.PI)).toFixed(6)}, d = abs(fract(a - uWave.x + .5) - .5);
  return smoothstep(uWave.z, uWave.z * .35, d) * uWave.y;
}
struct Fan { float stand, clap, up, sad, towel, idle, beat, sway; };
Fan fanDoing(vec4 r, float passion, vec4 mood, float wave, float t) {
  Fan f; float eager = r.x * mix(1.4, .74, passion);
  f.up = max(on(eager, mood.z), wave);
  f.clap = on(eager, mood.z + mood.y) * (1. - f.up);
  f.sad = on(1. - eager * .7, mood.w) * (1. - f.up) * (1. - f.clap);
  f.stand = max(on(r.y * mix(1.25, .7, passion), mood.x), max(f.up, wave));
  f.towel = on(fract(r.y * 5.7 + r.x), uHabit.x) * f.stand * (1. - wave) * (1. - f.sad);
  f.idle = abs(fract(t * (.012 + .018 * r.z) + r.w * 6.4) * 2. - 1.);               // drifts between resting poses, no longer in one than in another
  f.beat = t * mix(.85, 1.15, r.z) * uHabit.y + r.w;                                // his own clapping time
  f.sway = sin(t * (.6 + .7 * r.w) + r.z * 30.) * .5 + sin(t * (1.3 + r.x) + r.y * 20.) * .3;
  return f;
}
float hop(vec4 r, float t) { return abs(sin((t * (1.55 + .5 * r.z) + r.w) * 3.14159)); }
`;
