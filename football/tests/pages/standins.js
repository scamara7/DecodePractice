// Stand-ins for the athlete renderer and the motion library with the same interface, so the game loop can be
// developed and tested on its own: stick men with a walk made of sines.
import * as THREE from 'three';
import { N, PARENT, B, makePose, fk } from '../../src/anim/skeleton.js';
import { qAxis, qMul } from '../../src/core/math.js';

const _p = makePose(), _t = new Float32Array(4);
export const motion = {
  makeAnim: () => ({ phase: 0 }),
  stepAnim(e, dt) { e.anim.phase += Math.hypot(e.v.x, e.v.z) * dt * 2.6; },
  evalPose(e, pose) {
    pose.root[0] = e.p.x; pose.root[2] = e.p.z; const s = Math.hypot(e.v.x, e.v.z), k = Math.min(1, s / 7), ph = e.anim.phase;
    pose.root[1] = e.p.y + (e.state === 'down' ? 0.2 : 0.93 * e.ph.scale - 0.05 * k);
    for (let i = 0; i < N; i++) pose.q.set([0, 0, 0, 1], i * 4);
    qAxis(pose.q, 0, 0, 1, 0, e.yaw); if (e.state === 'down') { qAxis(_t, 0, 1, 0, 0, 1.4); qMul(pose.q, 0, pose.q, 0, _t, 0); }
    const rx = (b, a) => qAxis(pose.q, b * 4, 1, 0, 0, a), sw = Math.sin(ph) * 0.9 * k;
    rx(B.spine1, 0.12 + 0.12 * k); rx(B.thighL, -sw - 0.15 * k); rx(B.thighR, sw - 0.15 * k); rx(B.shinL, 0.2 * k + Math.max(0, Math.cos(ph)) * 1.2 * k); rx(B.shinR, 0.2 * k + Math.max(0, -Math.cos(ph)) * 1.2 * k);
    for (const [u, f, s2, a] of [[B.upperArmL, B.forearmL, -1, sw], [B.upperArmR, B.forearmR, 1, -sw]]) { qAxis(pose.q, u * 4, 0, 0, 1, s2 * 1.35); qAxis(_t, 0, 1, 0, 0, a - 0.2); qMul(pose.q, u * 4, _t, 0, pose.q, u * 4); qAxis(pose.q, f * 4, 0, 1, 0, s2 * (0.4 + 1.1 * k)); }
    return pose;
  },
  poseWorld(e, W) { if (e.body && e.body.W) { W.p.set(e.body.W.p); W.q.set(e.body.W.q); W.scale = e.body.W.scale; return W; } motion.evalPose(e, _p); return fk(_p, e.ph.scale, W); },
  calm() {},
};

export class StickAthletes {
  constructor(max = 48) {
    this.group = new THREE.Group(); this.max = max; this.on = new Uint8Array(max); this.col = Array.from({ length: max }, () => new THREE.Color('#888'));
    const g = new THREE.CapsuleGeometry(1, 1, 3, 8); g.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.7 }), max * N); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.group.add(this.mesh);
    this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.s = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.radius = Array.from({ length: N }, (_, i) => (i <= B.chest ? 0.17 : i === B.head ? 0.13 : [B.upperArmL, B.upperArmR, B.forearmL, B.forearmR].includes(i) ? 0.055 : i >= B.fingersL ? 0.02 : 0.075));
  }
  setLook(i, look) { const u = look.team?.uniforms?.[look.kit || 'home']; this.col[i].set(look.kind === 'official' ? '#ddd' : look.kind === 'coach' ? '#444' : u ? u.jersey.base : '#888'); this.pants = this.pants || []; this.pants[i] = new THREE.Color(u ? u.pants.base : '#222'); this.helmet = this.helmet || []; this.helmet[i] = new THREE.Color(u ? u.helmet.shell : '#a87'); }
  setPose(i, W) {
    for (let k = 1; k < N; k++) {
      const p = PARENT[k]; this.a.fromArray(W.p, p * 3); this.b.fromArray(W.p, k * 3); if (k === B.head) { this.a.copy(this.b); this.b.y += 0.12; }
      this.v.subVectors(this.b, this.a); const l = this.v.length() || 1e-4; this.q.setFromUnitVectors(this.up, this.v.divideScalar(l)); const r = this.radius[k];
      this.M.compose(this.a, this.q, this.s.set(r, l, r)); this.mesh.setMatrixAt(i * N + k, this.M);
      this.mesh.setColorAt(i * N + k, k === B.head ? this.helmet?.[i] || this.col[i] : k >= B.thighL && k <= B.toeR ? this.pants?.[i] || this.col[i] : this.col[i]);
    }
  }
  setVisible(i, on) { if (!on && this.on[i]) { this.M.makeScale(0, 0, 0); for (let k = 0; k < N; k++) this.mesh.setMatrixAt(i * N + k, this.M); } this.on[i] = on ? 1 : 0; }
  setHighlight() {}
  update() { this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}
