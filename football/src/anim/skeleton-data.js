// THE skeleton. Animation, physics, the athlete mesh and the renderer all read this one table.
//
// Rest pose: a T-pose for a 1.88 m (6 ft 2 in) man, metres, facing +z, up +y, so his LEFT is +x.
// Every bone's rest rotation is identity: a bone frame is axis-aligned in the rest pose and `pos` is
// the world position of the bone's joint. A pose is one local quaternion per bone relative to that.
//
// Positions may be refined to fit the athlete mesh (tools/model). Names, order and parents may not
// change: bone index is used as an array offset everywhere.

export const REF_HEIGHT = 1.88;

export const BONES = [
  // name         parent          rest position (x, y, z)
  ['hips',        null,          [0, 1.000, 0]],            // 0
  ['spine1',      'hips',        [0, 1.100, -0.012]],       // 1
  ['spine2',      'spine1',      [0, 1.225, -0.020]],       // 2
  ['chest',       'spine2',      [0, 1.350, -0.025]],       // 3
  ['neck',        'chest',       [0, 1.560, -0.020]],       // 4
  ['head',        'neck',        [0, 1.660, 0.005]],        // 5
  ['clavicleL',   'chest',       [0.025, 1.515, 0.000]],    // 6
  ['upperArmL',   'clavicleL',   [0.200, 1.515, -0.020]],   // 7
  ['forearmL',    'upperArmL',   [0.505, 1.515, -0.020]],   // 8
  ['handL',       'forearmL',    [0.775, 1.515, -0.015]],   // 9
  ['clavicleR',   'chest',       [-0.025, 1.515, 0.000]],   // 10
  ['upperArmR',   'clavicleR',   [-0.200, 1.515, -0.020]],  // 11
  ['forearmR',    'upperArmR',   [-0.505, 1.515, -0.020]],  // 12
  ['handR',       'forearmR',    [-0.775, 1.515, -0.015]],  // 13
  ['thighL',      'hips',        [0.095, 0.965, 0]],        // 14
  ['shinL',       'thighL',      [0.097, 0.515, 0.012]],    // 15
  ['footL',       'shinL',       [0.097, 0.083, -0.025]],   // 16
  ['toeL',        'footL',       [0.100, 0.025, 0.125]],    // 17
  ['thighR',      'hips',        [-0.095, 0.965, 0]],       // 18
  ['shinR',       'thighR',      [-0.097, 0.515, 0.012]],   // 19
  ['footR',       'shinR',       [-0.097, 0.083, -0.025]],  // 20
  ['toeR',        'footR',       [-0.100, 0.025, 0.125]],   // 21
  ['fingersL',    'handL',       [0.868, 1.510, -0.010]],   // 22 all four fingers, first joint
  ['fingers2L',   'fingersL',    [0.915, 1.508, -0.010]],   // 23 all four fingers, second joint
  ['thumbL',      'handL',       [0.800, 1.500, 0.020]],    // 24
  ['fingersR',    'handR',       [-0.868, 1.510, -0.010]],  // 25
  ['fingers2R',   'fingersR',    [-0.915, 1.508, -0.010]],  // 26
  ['thumbR',      'handR',       [-0.800, 1.500, 0.020]],   // 27
];

/** Points that are not joints but matter: used for contact, IK and drawing. Bone-local rest offsets. */
export const TIPS = {
  headTop: ['head', [0, 0.22, 0.01]],
  headCenter: ['head', [0, 0.095, 0.025]],
  palmL: ['handL', [0.075, -0.02, 0.0]],
  palmR: ['handR', [-0.075, -0.02, 0.0]],
  fingertipsL: ['fingers2L', [0.045, 0, 0]],
  fingertipsR: ['fingers2R', [-0.045, 0, 0]],
  toeEndL: ['toeL', [0, -0.005, 0.085]],
  toeEndR: ['toeR', [0, -0.005, 0.085]],
  heelL: ['footL', [0, -0.075, -0.05]],
  heelR: ['footR', [0, -0.075, -0.05]],
};
