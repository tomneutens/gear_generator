// Helical Gear type — spur gears with a helix angle

import {
  gearDimensions, validateGear, centerDistance,
  generateGearProfile, computeMeshOffsets, solveConstraints as spurSolve,
  minProfileShift
} from '../gear-math.js';

const DEG = Math.PI / 180;
const COLORS = ['#4fc3f7','#ff8a65','#81c784','#ba68c8','#fff176','#f06292','#4db6ac','#e57373'];

/** Convert normal params to transverse params for profile generation */
function transverse(mn, alphaN_deg, beta_deg) {
  const beta = beta_deg * DEG;
  const cosB = Math.cos(beta);
  const mt = mn / cosB;
  const alphaT_deg = Math.atan(Math.tan(alphaN_deg * DEG) / cosB) / DEG;
  return { mt, alphaT_deg };
}

export default {
  id: 'helical',
  name: 'Helical Gear',
  icon: '\u2699',
  description: 'Helical gears with angled teeth for smoother, quieter operation',

  addLabel: '+ Add Gear',
  canAdd: true,
  canRemove: true,
  minElements: 1,
  propagateParams: ['m', 'alphaDeg', 'beta'],

  createElement(params, existing) {
    const def = existing.length > 0
      ? { m: existing[0].m, z: 20, alphaDeg: existing[0].alphaDeg, x: 0, beta: existing[0].beta || 15 }
      : { m: 2, z: 20, alphaDeg: 20, x: 0, beta: 15 };
    return {
      elementType: 'gear',
      m: params.m ?? def.m,
      z: params.z ?? def.z,
      alphaDeg: params.alphaDeg ?? def.alphaDeg,
      x: params.x ?? def.x,
      beta: params.beta ?? def.beta,
      color: COLORS[existing.length % COLORS.length],
    };
  },

  getParamFields(element) {
    return [
      { key: 'm', label: 'Normal module', min: 0.1, max: 50, step: 0.1, unit: 'mm' },
      { key: 'z', label: 'Teeth', min: 4, max: 300, step: 1, unit: '' },
      { key: 'alphaDeg', label: 'Normal pressure angle', min: 10, max: 35, step: 0.5, unit: '\u00b0' },
      { key: 'beta', label: 'Helix angle', min: 0, max: 45, step: 0.5, unit: '\u00b0' },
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
    // Generate cross-section using transverse parameters
    const { mt, alphaT_deg } = transverse(element.m, element.alphaDeg, element.beta);
    const result = generateGearProfile(mt, element.z, alphaT_deg, element.x);

    // Add helix angle indicator lines as extraShapes
    const r = result.dims.pitchRadius;
    const extraShapes = [];
    if (element.beta > 0) {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const da = 0.15; // visual offset for helix indication
        extraShapes.push({
          type: 'line',
          x1: r * 0.9 * Math.cos(a - da), y1: r * 0.9 * Math.sin(a - da),
          x2: r * 0.9 * Math.cos(a + da), y2: r * 0.9 * Math.sin(a + da),
          stroke: element.color, strokeWidth: result.dims.m * 0.08,
          strokeOpacity: 0.4,
        });
      }
    }
    return { profile: result.profile, dims: result.dims, extraShapes };
  },

  computePositions(elements) {
    for (let i = 0; i < elements.length; i++) {
      if (i === 0) { elements[i].posX = 0; elements[i].posY = 0; continue; }
      const prev = elements[i - 1];
      const el = elements[i];
      const { mt, alphaT_deg } = transverse(el.m, el.alphaDeg, el.beta);
      const cd = centerDistance(mt, prev.z, el.z, alphaT_deg, prev.x, el.x);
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
    const { mt, alphaT_deg } = transverse(element.m, element.alphaDeg, element.beta);
    const zv = element.z / Math.pow(Math.cos(element.beta * DEG), 3);
    return [
      ['Transverse module', mt.toFixed(3) + ' mm'],
      ['Transverse pressure angle', alphaT_deg.toFixed(2) + '\u00b0'],
      ['Virtual teeth (z\u1d65)', zv.toFixed(1)],
      ['Pitch diameter', d.pitchDiameter.toFixed(3) + ' mm'],
      ['Tip diameter', d.tipDiameter.toFixed(3) + ' mm'],
      ['Root diameter', (d.rootRadius * 2).toFixed(3) + ' mm'],
      ['Circular pitch', d.circularPitch.toFixed(3) + ' mm'],
    ];
  },

  validate(element) {
    const { mt, alphaT_deg } = transverse(element.m, element.alphaDeg, element.beta);
    return validateGear(mt, element.z, alphaT_deg, element.x);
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
      if (Math.abs(a.beta - b.beta) > 0.01) issues.push('Helix angle mismatch');
      results.push({ gearA: a.id, gearB: b.id, valid: issues.length === 0, issues });
    }
    return results;
  },

  solveConstraints(changed, params, locked) {
    // The constraint: baseDiameter = m * z * cos(alphaDeg) / cos(beta)
    // Delegate to spur solver which handles baseDiameter = m_t * z * cos(alpha_t)
    const beta = params.beta ?? 0;
    const { mt, alphaT_deg } = transverse(params.m, params.alphaDeg, beta);

    if (changed === 'beta') {
      // Helix changed — recalculate baseDiameter
      const newBd = mt * params.z * Math.cos(alphaT_deg * DEG);
      return { ...params, baseDiameter: newBd, error: null };
    }

    // Map to transverse space, solve, map back
    const tParams = { m: mt, z: params.z, alphaDeg: alphaT_deg, baseDiameter: params.baseDiameter, x: params.x };
    const solved = spurSolve(changed === 'm' ? 'm' : changed, tParams, locked);

    // Map transverse module back to normal module
    const cosB = Math.cos(beta * DEG);
    return {
      m: solved.m * cosB,
      z: solved.z,
      alphaDeg: params.alphaDeg, // keep normal pressure angle
      baseDiameter: solved.baseDiameter,
      x: solved.x,
      beta,
      error: solved.error,
    };
  },

  getElementLabel(element) {
    return 'Gear ' + element.id + ': z=' + element.z + ', \u03b2=' + (element.beta || 0).toFixed(1) + '\u00b0';
  },

  paramTooltips: {
    m: { title: 'Normal Module (m\u2099)', desc: 'Module measured in the normal plane (perpendicular to tooth helix). Meshing helical gears must share the same normal module.', formula: 'm\u2099 = m\u209c \u00d7 cos(\u03b2)' },
    z: { title: 'Number of Teeth', desc: 'Physical tooth count, same as spur gear.', formula: 'z = d / m\u209c' },
    alphaDeg: { title: 'Normal Pressure Angle', desc: 'Pressure angle in the normal plane. Typically 20\u00b0.', formula: '\u03b1\u2099 = atan(tan(\u03b1\u209c) \u00d7 cos(\u03b2))' },
    beta: { title: 'Helix Angle (\u03b2)', desc: 'Angle of the tooth helix relative to the gear axis. Larger angles give smoother operation but more axial thrust. Typical: 15\u00b0\u201330\u00b0.', formula: '\u03b2 = 0\u00b0 \u2192 spur gear' },
    baseDiameter: { title: 'Base Diameter', desc: 'Base circle for the transverse involute profile.', formula: 'd_b = m\u2099 \u00d7 z \u00d7 cos(\u03b1\u2099) / cos(\u03b2)' },
    x: { title: 'Profile Shift', desc: 'Same concept as spur gears, applied in the normal section.' },
  },

  derivedTooltips: {
    'Transverse module': { desc: 'Module in the transverse plane (cross-section).', formula: 'm\u209c = m\u2099 / cos(\u03b2)' },
    'Transverse pressure angle': { desc: 'Pressure angle in the cross-section plane.', formula: 'tan(\u03b1\u209c) = tan(\u03b1\u2099) / cos(\u03b2)' },
    'Virtual teeth (z\u1d65)': { desc: 'Equivalent spur gear teeth for checking undercutting.', formula: 'z\u1d65 = z / cos\u00b3(\u03b2)' },
  },
};
