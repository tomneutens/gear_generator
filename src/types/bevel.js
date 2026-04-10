// Bevel Gear type — conical gears using Tredgold's approximation (back-cone development)

import {
  gearDimensions, validateGear, centerDistance,
  generateGearProfile, computeMeshOffsets, solveConstraints,
  minProfileShift
} from '../gear-math.js';

const DEG = Math.PI / 180;
const COLORS = ['#4fc3f7','#ff8a65','#81c784','#ba68c8','#fff176','#f06292','#4db6ac','#e57373'];

/** Compute cone angle for gear i in a pair with shaft angle sigma */
function coneAngle(z1, z2, sigmaDeg) {
  const sigma = sigmaDeg * DEG;
  return Math.atan2(Math.sin(sigma), (z2 / z1 + Math.cos(sigma)));
}

export default {
  id: 'bevel',
  name: 'Bevel Gear',
  icon: '\ud83d\udd27',
  description: 'Conical gears for intersecting shafts (2D shows back-cone development)',

  addLabel: '+ Add Gear',
  canAdd: true,
  canRemove: true,
  minElements: 1,
  propagateParams: ['m', 'alphaDeg', 'shaftAngle'],

  createElement(params, existing) {
    const def = existing.length > 0
      ? { m: existing[0].m, z: 20, alphaDeg: existing[0].alphaDeg, x: 0, shaftAngle: existing[0].shaftAngle || 90 }
      : { m: 2, z: 20, alphaDeg: 20, x: 0, shaftAngle: 90 };
    return {
      elementType: 'gear',
      m: params.m ?? def.m,
      z: params.z ?? def.z,
      alphaDeg: params.alphaDeg ?? def.alphaDeg,
      x: params.x ?? def.x,
      shaftAngle: params.shaftAngle ?? def.shaftAngle,
      color: COLORS[existing.length % COLORS.length],
    };
  },

  getParamFields() {
    return [
      { key: 'm', label: 'Module', min: 0.1, max: 50, step: 0.1, unit: 'mm' },
      { key: 'z', label: 'Teeth', min: 4, max: 300, step: 1, unit: '' },
      { key: 'alphaDeg', label: 'Pressure angle', min: 10, max: 35, step: 0.5, unit: '\u00b0' },
      { key: 'shaftAngle', label: 'Shaft angle', min: 10, max: 170, step: 1, unit: '\u00b0' },
      { key: 'x', label: 'Profile shift', min: -0.5, max: 1.5, step: 0.01, unit: '' },
    ];
  },

  getParamValue(element, key) { return element[key]; },

  formatParamValue(key, val) {
    if (key === 'z' || key === 'shaftAngle') return String(Math.round(val));
    if (key === 'x') return val.toFixed(2);
    return val.toFixed(3);
  },

  generateProfile(element) {
    // Use standard spur profile — the 2D representation is the back-cone development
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

  getDerivedValues(element, allElements) {
    const d = element.dims;
    if (!d) return [];
    const idx = allElements.indexOf(element);
    const items = [
      ['Pitch diameter', d.pitchDiameter.toFixed(3) + ' mm'],
      ['Tip diameter', d.tipDiameter.toFixed(3) + ' mm'],
      ['Root diameter', (d.rootRadius * 2).toFixed(3) + ' mm'],
    ];
    // Compute cone angle if there's a pair
    if (allElements.length >= 2 && idx >= 0) {
      const other = idx === 0 ? allElements[1] : allElements[idx - 1];
      const delta = coneAngle(element.z, other.z, element.shaftAngle) / DEG;
      const zv = element.z / Math.cos(delta * DEG);
      const coneDistance = element.m * element.z / (2 * Math.sin(delta * DEG));
      items.push(['Cone angle (\u03b4)', delta.toFixed(2) + '\u00b0']);
      items.push(['Virtual teeth (z\u1d65)', zv.toFixed(1)]);
      items.push(['Cone distance', coneDistance.toFixed(2) + ' mm']);
    }
    return items;
  },

  validate(element, allElements) {
    const base = validateGear(element.m, element.z, element.alphaDeg, element.x);
    if (element.shaftAngle <= 0 || element.shaftAngle >= 180) {
      base.warnings.push('Shaft angle must be between 0\u00b0 and 180\u00b0');
      base.valid = false;
    }
    return base;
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
      if (Math.abs(a.shaftAngle - b.shaftAngle) > 0.01) issues.push('Shaft angle mismatch');
      results.push({ gearA: a.id, gearB: b.id, valid: issues.length === 0, issues });
    }
    return results;
  },

  solveConstraints,

  getElementLabel(element) {
    return 'Gear ' + element.id + ': z=' + element.z + ', \u03a3=' + (element.shaftAngle || 90) + '\u00b0';
  },

  paramTooltips: {
    m: { title: 'Module', desc: 'Outer transverse module of the bevel gear.' },
    z: { title: 'Teeth', desc: 'Number of teeth on the bevel gear.' },
    alphaDeg: { title: 'Pressure Angle', desc: 'Standard pressure angle in the transverse plane.' },
    shaftAngle: { title: 'Shaft Angle (\u03a3)', desc: 'Angle between the intersecting shafts. 90\u00b0 is the most common configuration.' },
    x: { title: 'Profile Shift', desc: 'Profile shift coefficient.' },
  },

  derivedTooltips: {
    'Cone angle (\u03b4)': { desc: 'Half-angle of the pitch cone.', formula: '\u03b4 = atan(sin\u03a3 / (z\u2082/z\u2081 + cos\u03a3))' },
    'Virtual teeth (z\u1d65)': { desc: 'Equivalent spur gear teeth (Tredgold approximation).', formula: 'z\u1d65 = z / cos(\u03b4)' },
    'Cone distance': { desc: 'Length of the pitch cone from apex to mid-face.', formula: 'R = mz / (2 sin \u03b4)' },
  },
};
