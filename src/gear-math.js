// gear-math.js — Involute spur gear math, profile generation, validation
//
// Uses a clean polar-coordinate approach:
//   For an involute point at radius r (where r ≥ rb):
//     pressure angle at r: φ = acos(rb/r)
//     involute function:   inv(φ) = tan(φ) - φ
//     polar angle offset from base circle tangent point = inv(φ)
//
//   Tooth centered at θ_c with half angular thickness halfThick at pitch circle:
//     Right flank at radius r:  θ = θ_c + halfThick + inv(α) - inv(acos(rb/r))
//     Left  flank at radius r:  θ = θ_c - halfThick - inv(α) + inv(acos(rb/r))

const DEG = Math.PI / 180;

/**
 * Involute function: inv(φ) = tan(φ) - φ
 */
export function inv(angleRad) {
  return Math.tan(angleRad) - angleRad;
}

/**
 * Compute all derived gear dimensions from the basic parameters.
 */
export function gearDimensions(m, z, alphaDeg, x = 0) {
  const alpha = alphaDeg * DEG;
  const cosA = Math.cos(alpha);

  const pitchDiameter = m * z;
  const baseDiameter = pitchDiameter * cosA;
  const addendum = m * (1 + x);
  const dedendum = m * (1.25 - x);
  const tipDiameter = pitchDiameter + 2 * addendum;
  const rootDiameter = pitchDiameter - 2 * dedendum;
  const circularPitch = Math.PI * m;
  const toothThicknessAtPitch = (Math.PI / 2 + 2 * x * Math.tan(alpha)) * m;

  return {
    m, z, alphaDeg, x, alpha,
    pitchDiameter,
    baseDiameter,
    addendum,
    dedendum,
    tipDiameter,
    rootDiameter,
    circularPitch,
    toothThicknessAtPitch,
    pitchRadius: pitchDiameter / 2,
    baseRadius: baseDiameter / 2,
    tipRadius: tipDiameter / 2,
    rootRadius: rootDiameter / 2,
  };
}

/**
 * Minimum number of teeth to avoid undercutting (without profile shift).
 */
export function minTeethNoUndercut(alphaDeg) {
  const sinA = Math.sin(alphaDeg * DEG);
  return Math.ceil(2 / (sinA * sinA));
}

/**
 * Minimum profile shift coefficient to avoid undercutting for given z and alpha.
 */
export function minProfileShift(z, alphaDeg) {
  const zMin = minTeethNoUndercut(alphaDeg);
  if (z >= zMin) return 0;
  return (zMin - z) / zMin;
}

/**
 * Validate gear parameters. Returns { valid, warnings[] }.
 */
export function validateGear(m, z, alphaDeg, x = 0) {
  const warnings = [];
  if (m <= 0) warnings.push('Module must be > 0');
  if (z < 4) warnings.push('Minimum 4 teeth required');
  if (alphaDeg < 10 || alphaDeg > 35) warnings.push('Pressure angle should be 10°–35°');

  const xMin = minProfileShift(z, alphaDeg);
  if (x < xMin - 0.001) {
    warnings.push(`Profile shift ≥ ${xMin.toFixed(3)} needed to avoid undercutting (currently ${x.toFixed(3)})`);
  }

  const dims = gearDimensions(m, z, alphaDeg, x);
  if (dims.tipRadius <= dims.baseRadius) {
    warnings.push('Tip radius is at or below base radius — gear is degenerate');
  }

  return { valid: warnings.length === 0, warnings };
}

/**
 * Constraint solver with parameter locking.
 *
 * The fundamental constraint is: baseDiameter = m * z * cos(alphaDeg)
 *
 * @param {string} changed - which parameter the user changed
 * @param {object} params - { m, z, alphaDeg, baseDiameter, x }
 * @param {Set<string>} locked - set of parameter keys that may not change
 * @returns {{ m, z, alphaDeg, baseDiameter, x, error: string|null }}
 */
export function solveConstraints(changed, params, locked = new Set()) {
  let { m, z, alphaDeg, baseDiameter, x } = { ...params };
  let error = null;

  // The constraint links 4 params: baseDiameter = m * z * cos(alphaDeg)
  // The changed param has a new value. We need to find one unlocked param
  // (other than the changed one) to solve for.
  const constraintParams = ['baseDiameter', 'm', 'z', 'alphaDeg']; // priority order
  const solvable = constraintParams.filter(k => k !== changed && !locked.has(k));

  if (solvable.length === 0) {
    // All other constraint params are locked — check if constraint is already satisfied
    const expected = m * z * Math.cos(alphaDeg * DEG);
    if (Math.abs(baseDiameter - expected) > 0.001) {
      error = 'Cannot satisfy constraints: all related parameters are locked';
    }
  } else {
    // Solve for the highest-priority unlocked param
    const target = solvable[0];

    switch (target) {
      case 'baseDiameter':
        baseDiameter = m * z * Math.cos(alphaDeg * DEG);
        break;
      case 'm': {
        const cosA = Math.cos(alphaDeg * DEG);
        if (z > 0 && cosA > 0) {
          m = baseDiameter / (z * cosA);
        } else {
          error = 'Cannot solve for module with current parameters';
        }
        break;
      }
      case 'z': {
        const cosA = Math.cos(alphaDeg * DEG);
        if (m > 0 && cosA > 0) {
          z = Math.round(baseDiameter / (m * cosA));
          z = Math.max(4, z);
          // Recalculate baseDiameter to match integer z (if baseDiameter is unlocked)
          if (!locked.has('baseDiameter')) {
            baseDiameter = m * z * cosA;
          }
        } else {
          error = 'Cannot solve for teeth count with current parameters';
        }
        break;
      }
      case 'alphaDeg': {
        if (m > 0 && z > 0) {
          const cosA = baseDiameter / (m * z);
          if (cosA > 0 && cosA <= 1) {
            alphaDeg = Math.acos(cosA) / DEG;
          } else {
            error = 'Cannot solve for pressure angle: base diameter too large for m×z';
          }
        } else {
          error = 'Cannot solve for pressure angle with current parameters';
        }
        break;
      }
    }
  }

  // Auto-adjust profile shift to minimum if undercut would occur
  if (!locked.has('x')) {
    const xMin = minProfileShift(z, alphaDeg);
    if (x < xMin) x = Math.ceil(xMin * 100) / 100;
  }

  return { m, z, alphaDeg, baseDiameter, x, error };
}

/**
 * Generate the full gear profile as an array of {x, y} points.
 * The gear is centered at the origin. Tooth 0 is centered at angle 0.
 *
 * Uses polar-coordinate involute math:
 *   Right flank at radius r:  θ = toothCenter + halfThick + inv(α) − inv(acos(rb/r))
 *   Left  flank at radius r:  θ = toothCenter − halfThick − inv(α) + inv(acos(rb/r))
 *
 * @returns {{ profile: {x:number,y:number}[], dims: object }}
 */
export function generateGearProfile(m, z, alphaDeg, x = 0, pointsPerFlank = 50) {
  const dims = gearDimensions(m, z, alphaDeg, x);
  const rb = dims.baseRadius;
  const ra = dims.tipRadius;
  const rr = dims.rootRadius;
  const alpha = dims.alpha;
  const invAlpha = inv(alpha);

  // Half angular tooth thickness at pitch circle
  // s_pitch = m * (π/2 + 2x·tan α)  (arc length)
  // half angular = s_pitch / (2 · rp) = (π/2 + 2x·tan α) / z
  const halfThick = (Math.PI / 2 + 2 * x * Math.tan(alpha)) / z;

  // Effective start radius: involute exists only for r ≥ rb
  const rInvStart = Math.max(rb, rr);
  const rInvEnd = ra;

  // Involute angle offset at the involute start radius
  const phiStart = Math.acos(Math.min(1, rb / rInvStart));
  const invPhiStart = inv(phiStart);
  // Involute angle offset at the tip
  const phiTip = Math.acos(Math.min(1, rb / ra));
  const invPhiTip = inv(phiTip);

  const profile = [];

  for (let i = 0; i < z; i++) {
    const tc = (2 * Math.PI * i) / z;  // tooth center angle
    const nextTc = (2 * Math.PI * (i + 1)) / z;

    // ── Left flank (involute from root/base up to tip) — counterclockwise ──
    for (let j = 0; j <= pointsPerFlank; j++) {
      const r = rInvStart + (rInvEnd - rInvStart) * (j / pointsPerFlank);
      const phi = Math.acos(Math.min(1, rb / r));
      const theta = tc - halfThick - invAlpha + inv(phi);
      profile.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }

    // ── Tip arc (from left flank tip to right flank tip) ──
    const thetaLeftTip = tc - halfThick - invAlpha + invPhiTip;
    const thetaRightTip = tc + halfThick + invAlpha - invPhiTip;
    const tipSweep = thetaRightTip - thetaLeftTip;  // positive, counterclockwise
    const tipSteps = Math.max(4, Math.ceil(Math.abs(tipSweep) * ra / (m * 0.12)));
    for (let j = 1; j < tipSteps; j++) {
      const a = thetaLeftTip + tipSweep * (j / tipSteps);
      profile.push({ x: ra * Math.cos(a), y: ra * Math.sin(a) });
    }

    // ── Right flank (involute from tip down to root/base) — counterclockwise ──
    for (let j = pointsPerFlank; j >= 0; j--) {
      const r = rInvStart + (rInvEnd - rInvStart) * (j / pointsPerFlank);
      const phi = Math.acos(Math.min(1, rb / r));
      const theta = tc + halfThick + invAlpha - inv(phi);
      profile.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }

    // ── Root section (from right root of this tooth to left root of next tooth) ──
    // Right flank root of this tooth
    const thetaRightRoot = tc + halfThick + invAlpha - invPhiStart;
    // Left flank root of next tooth
    const thetaNextLeftRoot = nextTc - halfThick - invAlpha + invPhiStart;
    // Root sweep is the gap between teeth (positive, counterclockwise direction)
    const rootSweep = thetaNextLeftRoot - thetaRightRoot;

    if (rr < rb) {
      // Radial line from base circle down to root circle (right side)
      profile.push({ x: rr * Math.cos(thetaRightRoot), y: rr * Math.sin(thetaRightRoot) });

      // Root arc at rootRadius
      const rootSteps = Math.max(4, Math.ceil(Math.abs(rootSweep) * Math.abs(rr) / (m * 0.15)));
      for (let j = 1; j < rootSteps; j++) {
        const a = thetaRightRoot + rootSweep * (j / rootSteps);
        profile.push({ x: rr * Math.cos(a), y: rr * Math.sin(a) });
      }

      // Radial line from root circle up to base circle (left side of next tooth)
      const thetaNextLeftBase = nextTc - halfThick - invAlpha; // inv(0) = 0
      profile.push({ x: rr * Math.cos(thetaNextLeftBase), y: rr * Math.sin(thetaNextLeftBase) });
      profile.push({ x: rInvStart * Math.cos(thetaNextLeftRoot), y: rInvStart * Math.sin(thetaNextLeftRoot) });
    } else {
      // Root arc at rootRadius between the two involute endpoints
      const rootSteps = Math.max(4, Math.ceil(Math.abs(rootSweep) * rr / (m * 0.15)));
      for (let j = 1; j < rootSteps; j++) {
        const a = thetaRightRoot + rootSweep * (j / rootSteps);
        profile.push({ x: rr * Math.cos(a), y: rr * Math.sin(a) });
      }
    }
  }

  return { profile, dims };
}

/**
 * Center distance between two meshing gears (accounting for profile shift).
 */
export function centerDistance(m, z1, z2, alphaDeg, x1 = 0, x2 = 0) {
  const alpha = alphaDeg * DEG;
  // Working pressure angle for shifted gears
  const invAlphaW = inv(alpha) + 2 * (x1 + x2) * Math.tan(alpha) / (z1 + z2);
  // Solve for alphaW numerically (Newton's method)
  let alphaW = alpha;
  for (let i = 0; i < 50; i++) {
    const f = inv(alphaW) - invAlphaW;
    const df = Math.tan(alphaW) * Math.tan(alphaW); // derivative of inv = tan²
    if (Math.abs(df) < 1e-15) break;
    const step = f / df;
    alphaW -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return m * (z1 + z2) / 2 * Math.cos(alpha) / Math.cos(alphaW);
}

/**
 * Compute the mesh phase offsets for a gear train so teeth interleave correctly.
 * Gear 0 has phase = 0 and its first tooth at angle 0 (facing right toward gear 1).
 * Each subsequent gear is offset so a tooth space faces the previous gear's tooth.
 *
 * @param {Array<{z: number}>} gears
 * @returns {number[]} mesh phase offset for each gear
 */
export function computeMeshOffsets(gears) {
  if (gears.length === 0) return [];
  const offsets = [0];
  // Gear 0 has a tooth at angle 0 facing gear 1.
  // We track whether the current gear has a tooth or space at angle 0 (facing next gear).
  let needSpaceAtPi = true; // gear 0 has tooth at 0 → gear 1 needs space at π

  for (let i = 1; i < gears.length; i++) {
    const z = gears[i].z;

    // Determine if we need to shift by half a tooth pitch
    // When needSpaceAtPi and z is even (or !needSpaceAtPi and z is odd): offset = π/z
    // Otherwise: offset = 0
    if (needSpaceAtPi === (z % 2 === 0)) {
      offsets.push(Math.PI / z);
      needSpaceAtPi = false;  // after offset: space at angle 0
    } else {
      offsets.push(0);
      needSpaceAtPi = true;   // after no offset: tooth at angle 0
    }
  }

  return offsets;
}

/**
 * Generate the inner profile of an internal (ring) gear.
 * The teeth point inward. Tip is inner, root is outer.
 * Used for planetary ring gears.
 */
export function generateInternalGearProfile(m, z, alphaDeg, x = 0, pointsPerFlank = 50) {
  const alpha = alphaDeg * DEG;
  const rp = m * z / 2;
  const rb = rp * Math.cos(alpha);
  const ha = m * (1 + x);
  const hf = m * (1.25 - x);
  const ra = rp - ha;  // tip radius (inner)
  const rr = rp + hf;  // root radius (outer)

  const invAlpha = inv(alpha);
  // For internal gear, tooth half-thickness is complementary
  const halfThick = (Math.PI / 2 - 2 * x * Math.tan(alpha)) / z;

  const rInvStart = Math.max(rb, ra);
  const rInvEnd = rr;

  const profile = [];

  for (let i = 0; i < z; i++) {
    const tc = (2 * Math.PI * i) / z;
    const nextTc = (2 * Math.PI * (i + 1)) / z;

    // Left flank: from root (outer) inward to tip (inner)
    for (let j = pointsPerFlank; j >= 0; j--) {
      const r = rInvStart + (rInvEnd - rInvStart) * (j / pointsPerFlank);
      const phi = Math.acos(Math.min(1, rb / r));
      const theta = tc - halfThick - invAlpha + inv(phi);
      profile.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }

    // If tip < base, add radial transition
    if (ra < rb) {
      const phiS = Math.acos(Math.min(1, rb / rInvStart));
      const thetaS = tc - halfThick - invAlpha + inv(phiS);
      profile.push({ x: ra * Math.cos(thetaS), y: ra * Math.sin(thetaS) });
    }

    // Tip arc (at inner radius)
    const effTip = Math.max(ra, rb);
    const phiTip = Math.acos(Math.min(1, rb / effTip));
    const invPhiTip = ra >= rb ? inv(phiTip) : 0;
    const thetaLT = tc - halfThick - invAlpha + invPhiTip;
    const thetaRT = tc + halfThick + invAlpha - invPhiTip;
    const tipSweep = thetaRT - thetaLT;
    const tipSteps = Math.max(4, Math.ceil(Math.abs(tipSweep) * Math.max(ra, 1) / (m * 0.12)));
    for (let j = 1; j < tipSteps; j++) {
      const a = thetaLT + tipSweep * (j / tipSteps);
      profile.push({ x: ra * Math.cos(a), y: ra * Math.sin(a) });
    }

    // If tip < base, radial transition back up
    if (ra < rb) {
      const phiS = Math.acos(Math.min(1, rb / rInvStart));
      const thetaS = tc + halfThick + invAlpha - inv(phiS);
      profile.push({ x: ra * Math.cos(thetaS), y: ra * Math.sin(thetaS) });
      profile.push({ x: rInvStart * Math.cos(thetaS), y: rInvStart * Math.sin(thetaS) });
    }

    // Right flank: from tip (inner) outward to root (outer)
    for (let j = 0; j <= pointsPerFlank; j++) {
      const r = rInvStart + (rInvEnd - rInvStart) * (j / pointsPerFlank);
      const phi = Math.acos(Math.min(1, rb / r));
      const theta = tc + halfThick + invAlpha - inv(phi);
      profile.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }

    // Root arc (at outer radius)
    const phiRoot = Math.acos(Math.min(1, rb / rr));
    const invPhiRoot = inv(phiRoot);
    const thetaRR = tc + halfThick + invAlpha - invPhiRoot;
    const thetaNLR = nextTc - halfThick - invAlpha + invPhiRoot;
    const rootSweep = thetaNLR - thetaRR;
    const rootSteps = Math.max(4, Math.ceil(Math.abs(rootSweep) * rr / (m * 0.15)));
    for (let j = 1; j < rootSteps; j++) {
      const a = thetaRR + rootSweep * (j / rootSteps);
      profile.push({ x: rr * Math.cos(a), y: rr * Math.sin(a) });
    }
  }

  const dims = {
    m, z, alphaDeg, x, alpha,
    pitchDiameter: rp * 2,
    baseDiameter: rb * 2,
    tipDiameter: ra * 2,
    rootDiameter: rr * 2,
    pitchRadius: rp,
    baseRadius: rb,
    tipRadius: ra,
    rootRadius: rr,
    addendum: ha,
    dedendum: hf,
    circularPitch: Math.PI * m,
    toothThicknessAtPitch: (Math.PI / 2 - 2 * x * Math.tan(alpha)) * m,
    outerRingRadius: rr + 2 * m,
  };

  return { profile, dims };
}
