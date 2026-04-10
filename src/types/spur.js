// Spur Gear type — external involute spur gears in a linear chain

import {
  gearDimensions, validateGear, centerDistance,
  generateGearProfile, computeMeshOffsets, solveConstraints,
  minProfileShift, inv
} from '../gear-math.js';

const COLORS = ['#4fc3f7','#ff8a65','#81c784','#ba68c8','#fff176','#f06292','#4db6ac','#e57373'];

export default {
  id: 'spur',
  name: 'Spur Gear',
  icon: '⚙',
  description: 'External spur gears with involute tooth profiles',

  addLabel: '+ Add Gear',
  canAdd: true,
  canRemove: true,
  minElements: 1,
  propagateParams: ['m', 'alphaDeg'],

  createElement(params, existing) {
    const def = existing.length > 0
      ? { m: existing[0].m, z: 20, alphaDeg: existing[0].alphaDeg, x: 0 }
      : { m: 2, z: 20, alphaDeg: 20, x: 0 };
    return {
      elementType: 'gear',
      m: params.m ?? def.m,
      z: params.z ?? def.z,
      alphaDeg: params.alphaDeg ?? def.alphaDeg,
      x: params.x ?? def.x,
      color: COLORS[existing.length % COLORS.length],
    };
  },

  getParamFields(element) {
    return [
      { key: 'm', label: 'Module', min: 0.1, max: 50, step: 0.1, unit: 'mm' },
      { key: 'z', label: 'Teeth', min: 4, max: 300, step: 1, unit: '' },
      { key: 'alphaDeg', label: 'Pressure angle', min: 10, max: 35, step: 0.5, unit: '°' },
      { key: 'baseDiameter', label: 'Base diameter', min: 0.1, max: 10000, step: 0.1, unit: 'mm' },
      { key: 'x', label: 'Profile shift', min: -0.5, max: 1.5, step: 0.01, unit: '' },
    ];
  },

  getParamValue(element, key) {
    if (key === 'baseDiameter') return element.dims ? element.dims.baseDiameter : 0;
    return element[key];
  },

  formatParamValue(key, val) {
    if (key === 'z') return String(val);
    if (key === 'baseDiameter') return val.toFixed(3);
    if (key === 'x') return val.toFixed(2);
    return val.toFixed(3);
  },

  generateProfile(element) {
    const result = generateGearProfile(element.m, element.z, element.alphaDeg, element.x);
    return { profile: result.profile, dims: result.dims, extraShapes: [] };
  },

  computePositions(elements) {
    for (let i = 0; i < elements.length; i++) {
      if (i === 0) { elements[i].posX = 0; elements[i].posY = 0; continue; }
      const prev = elements[i - 1];
      const el = elements[i];
      const cd = centerDistance(el.m, prev.z, el.z, el.alphaDeg, prev.x, el.x);
      el.posX = prev.posX + cd;
      el.posY = prev.posY;
    }
  },

  computeMeshPhases(elements) {
    const offsets = computeMeshOffsets(elements);
    for (let i = 0; i < elements.length; i++) elements[i].meshPhase = offsets[i] || 0;
  },

  getRotationSpeeds(elements, baseSpeed) {
    return elements.map((el, i) => {
      let speed = baseSpeed;
      for (let j = 1; j <= i; j++) speed *= -(elements[j - 1].z / elements[j].z);
      return { speed, meshPhase: el.meshPhase };
    });
  },

  getDerivedValues(element) {
    const d = element.dims;
    if (!d) return [];
    return [
      ['Pitch diameter', d.pitchDiameter.toFixed(3) + ' mm'],
      ['Tip diameter', d.tipDiameter.toFixed(3) + ' mm'],
      ['Root diameter', (d.rootRadius * 2).toFixed(3) + ' mm'],
      ['Addendum', d.addendum.toFixed(3) + ' mm'],
      ['Dedendum', d.dedendum.toFixed(3) + ' mm'],
      ['Circular pitch', d.circularPitch.toFixed(3) + ' mm'],
    ];
  },

  validate(element) {
    return validateGear(element.m, element.z, element.alphaDeg, element.x);
  },

  getRatios(elements) {
    const pairs = [];
    let overall = 1;
    for (let i = 1; i < elements.length; i++) {
      const ratio = elements[i].z / elements[i - 1].z;
      pairs.push({ from: elements[i - 1].id, to: elements[i].id, ratio });
      overall *= ratio;
    }
    return { pairs, overall };
  },

  getMeshingStatus(elements) {
    const results = [];
    for (let i = 1; i < elements.length; i++) {
      const a = elements[i - 1], b = elements[i];
      const issues = [];
      if (Math.abs(a.m - b.m) > 0.001) issues.push('Module mismatch');
      if (Math.abs(a.alphaDeg - b.alphaDeg) > 0.01) issues.push('Pressure angle mismatch');
      const cd = centerDistance(a.m, a.z, b.z, a.alphaDeg, a.x, b.x);
      if (a.dims.tipRadius > cd - b.dims.rootRadius + 0.01 * a.m) issues.push('Possible tip interference');
      if (b.dims.tipRadius > cd - a.dims.rootRadius + 0.01 * a.m) issues.push('Possible tip interference');
      results.push({ gearA: a.id, gearB: b.id, valid: issues.length === 0, issues });
    }
    return results;
  },

  solveConstraints,

  getElementLabel(element) {
    return 'Gear ' + element.id + ': z=' + element.z + ', m=' + element.m.toFixed(2);
  },

  paramTooltips: {
    m: {
      title: 'Module (m)',
      desc: 'The ratio of the pitch diameter to the number of teeth. Defines tooth size. Meshing gears must share the same module.',
      formula: 'm = d / z',
      diagram: () => '<svg viewBox="0 0 120 90" class="tt-diagram"><line x1="10" y1="45" x2="110" y2="45" stroke="#4fc3f7" stroke-width="1" stroke-dasharray="4,3"/><rect x="25" y="20" width="16" height="50" rx="2" fill="#4fc3f780" stroke="#4fc3f7" stroke-width="1"/><rect x="51" y="20" width="16" height="50" rx="2" fill="#4fc3f780" stroke="#4fc3f7" stroke-width="1"/><rect x="77" y="20" width="16" height="50" rx="2" fill="#4fc3f780" stroke="#4fc3f7" stroke-width="1"/><line x1="25" y1="80" x2="51" y2="80" stroke="#ff8a65" stroke-width="1.5"/><line x1="25" y1="78" x2="25" y2="82" stroke="#ff8a65" stroke-width="1.5"/><line x1="51" y1="78" x2="51" y2="82" stroke="#ff8a65" stroke-width="1.5"/><text x="38" y="89" fill="#ff8a65" font-size="8" text-anchor="middle">p = \u03c0m</text></svg>',
    },
    z: {
      title: 'Number of Teeth (z)',
      desc: 'How many teeth the gear has. More teeth = larger gear at the same module. Gear ratio = ratio of tooth counts.',
      formula: 'z = d / m',
    },
    alphaDeg: {
      title: 'Pressure Angle (\u03b1)',
      desc: 'Angle between the tooth face and a tangent to the pitch circle. Standard: 20\u00b0. Larger = stronger teeth but more radial force.',
      formula: '\u03b1 typically 14.5\u00b0 or 20\u00b0',
    },
    baseDiameter: {
      title: 'Base Diameter',
      desc: 'Diameter of the base circle from which the involute tooth profile is generated.',
      formula: 'd_b = m \u00d7 z \u00d7 cos(\u03b1)',
    },
    x: {
      title: 'Profile Shift (x)',
      desc: 'Shifts the cutting tool during manufacturing. Positive = thicker teeth at root. Used to avoid undercutting on small gears.',
      formula: 'x_min = (z_min \u2212 z) / z_min',
    },
  },

  derivedTooltips: {
    'Pitch diameter': { desc: 'Diameter of the pitch circle \u2014 the rolling contact circle.', formula: 'd = m \u00d7 z' },
    'Tip diameter': { desc: 'Outer diameter at the tooth tips.', formula: 'd_a = m(z + 2) + 2mx' },
    'Root diameter': { desc: 'Diameter at the bottom of tooth spaces.', formula: 'd_f = m(z \u2212 2.5) + 2mx' },
    'Addendum': { desc: 'Tooth height above the pitch circle.', formula: 'a = m(1 + x)' },
    'Dedendum': { desc: 'Tooth depth below the pitch circle.', formula: 'b = m(1.25 \u2212 x)' },
    'Circular pitch': { desc: 'Arc distance between adjacent teeth on the pitch circle.', formula: 'p = \u03c0m' },
  },
};
