// Lightweight procedural animation for the hierarchical low-poly avatar.
// Contact feet are expressed in world space, not in frame-relative sine waves.
// No physics objects or skinned meshes are created by this planner.
export type Point3 = { x: number; y: number; z: number };
export type FootFloor = (x: number, z: number) => number;
export type FootClear = (x: number, z: number, y: number) => boolean;
export type FootPose = Point3 & { yaw: number; planted: boolean };
export type NpcPose = {
  feet: readonly [FootPose, FootPose];
  hipY: number;
  hipX: number;
  hipZ: number;
  speed: number;
  phase: number;
  lateral: number;
  turning: number;
};
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
const ease = (t: number) => t * t * (3 - 2 * t);
const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.z - b.z);
type Step = {
  side: 0 | 1;
  elapsed: number;
  duration: number;
  from: FootPose;
  to: FootPose;
};
const zero = () => ({ x: 0, y: 0, z: 0 });
const FOOT_HEIGHT = 0.1;
export class NpcLocomotion {
  private root: Point3 | null = null;
  private yaw = 0;
  private vx = 0;
  private vz = 0;
  private turn = 0;
  private compression = 0;
  private hips = 0;
  private step: Step | null = null;
  private next: 0 | 1 = 0;
  private feet: [FootPose, FootPose] = [
    { ...zero(), yaw: 0, planted: true },
    { ...zero(), yaw: 0, planted: true },
  ];
  private hasReset = true;
  private starting = true;
  reset(side: 0 | 1 = 0) {
    this.root = null;
    this.step = null;
    this.next = side;
    this.vx = this.vz = this.turn = 0;
    this.hasReset = true;
    this.starting = true;
  }
  private ground(x: number, z: number, floor: FootFloor, root: Point3) {
    const y = floor(x, z);
    return Number.isFinite(y) ? y : root.y;
  }
  private nominal(
    root: Point3,
    yaw: number,
    side: number,
    duck: number,
    floor: FootFloor,
  ): FootPose {
    // A faster stride naturally narrows the track between the two boots.
    const running = clamp(Math.hypot(this.vx, this.vz) / 3.25);
    const lateral =
      (side === 0 ? -1 : 1) * (0.14 - 0.039 * running + 0.035 * duck);
    const forward = (side === 0 ? 0.025 : -0.015) + 0.045 * duck;
    const x = root.x + Math.cos(yaw) * lateral + Math.sin(yaw) * forward;
    const z = root.z - Math.sin(yaw) * lateral + Math.cos(yaw) * forward;
    return {
      x,
      z,
      y: this.ground(x, z, floor, root) + FOOT_HEIGHT,
      yaw: yaw + (side === 0 ? -0.11 : 0.11),
      planted: true,
    };
  }
  private target(
    root: Point3,
    yaw: number,
    side: 0 | 1,
    duck: number,
    horizon: number,
    floor: FootFloor,
    clear?: FootClear,
  ): FootPose {
    // The projected foot position lands a little ahead of the future root.
    // Back off the prediction when the next animation step would enter scenery.
    const expected = Math.hypot(this.vx, this.vz);
    const d = Math.min(0.99, expected * horizon);
    const dx = expected > 1e-5 ? (this.vx / expected) * d : 0,
      dz = expected > 1e-5 ? (this.vz / expected) * d : 0;
    for (const f of [1, 0.75, 0.45, 0.2, 0]) {
      const q = this.nominal(
        { ...root, x: root.x + dx * f, z: root.z + dz * f },
        yaw,
        side,
        duck,
        floor,
      );
      if (Math.abs(q.y - FOOT_HEIGHT - root.y) > 0.48) continue;
      if (!clear || clear(q.x, q.z, q.y - FOOT_HEIGHT)) return q;
    }
    const current = this.feet[side];
    return { ...current, planted: true };
  }
  sample(
    root: Point3,
    yaw: number,
    duck: number,
    seconds: number,
    floor: FootFloor,
    clear?: FootClear,
  ): NpcPose {
    const dt = clamp(seconds, 1 / 240, 0.06);
    const reset =
      !this.root ||
      distance(root, this.root) > 0.72 ||
      Math.abs(root.y - this.root.y) > 0.55;
    if (reset) {
      this.feet[0] = this.nominal(root, yaw, 0, duck, floor);
      this.feet[1] = this.nominal(root, yaw, 1, duck, floor);
      this.step = null;
      this.vx = this.vz = this.turn = 0;
      this.compression = 0;
      this.hips = root.y + 0.914 - 0.28 * duck;
      this.yaw = yaw;
      this.hasReset = true;
      this.starting = true;
    } else {
      // On a descending stair the trailing heel stays planted. Absorb the
      // drop at the pelvis, inside the IK reach envelope.
      this.compression = Math.max(this.compression*Math.exp(-dt*12),
        clamp(this.root!.y-root.y,0,.24)*.16);
      const braking = distance(root,this.root!) / dt < .18;
      const k = 1 - Math.exp(-dt * (braking ? 26 : 13));
      const rawX = (root.x - this.root!.x) / dt,
        rawZ = (root.z - this.root!.z) / dt;
      // The first step follows the actual acceleration rather than leaving
      // the initial support leg stretched backwards while a low-pass warms up.
      const reversed = rawX * this.vx + rawZ * this.vz < -0.15;
      if ((this.starting || reversed) && Math.hypot(rawX, rawZ) > 0.2) {
        this.vx = rawX;
        this.vz = rawZ;
      } else {
        this.vx = mix(this.vx, rawX, k);
        this.vz = mix(this.vz, rawZ, k);
      }
      this.turn = mix(
        this.turn,
        angle(yaw - this.yaw) / dt,
        1 - Math.exp(-dt * 9),
      );
    }
    this.root = { x: root.x, y: root.y, z: root.z };
    this.yaw = yaw;
    const speed = Math.hypot(this.vx, this.vz);
    const walking = speed > 0.2;
    if (!walking && !this.step) this.starting = true;
    const normalDuration = clamp(
      0.337 - 0.039 * speed + 0.022 * duck,
      0.193,
      0.34,
    );
    const duration =
      walking && this.starting ? normalDuration * 0.6 : normalDuration;
    if (!this.step && !reset) {
      // If stopped or turning on the spot, recover the least comfortable foot
      // with one deliberate step instead of marching in place or pivot-sliding.
      const needs = [0, 1].map((i) => {
        const current = this.feet[i],
          desired = this.nominal(root, yaw, i, duck, floor);
        return (
          distance(current, desired) +
          0.115 * Math.abs(angle(desired.yaw - current.yaw))
        );
      });
      const correction: 0 | 1 = needs[1] > needs[0] ? 1 : 0;
      const far: 0 | 1 =
        distance(root, this.feet[1]) > distance(root, this.feet[0]) ? 1 : 0;
      const side: 0 | 1 = walking
        ? distance(root, this.feet[far]) > 0.42
          ? far
          : this.next
        : correction;
      if (walking || needs[side] > 0.115) {
        const horizon = walking ? duration * (this.starting ? 1.7 : 1.43) : 0;
        const destination = this.target(
          root,
          yaw,
          side,
          duck,
          horizon,
          floor,
          clear,
        );
        if (
          distance(destination, this.feet[side]) > 0.025 ||
          Math.abs(angle(destination.yaw - this.feet[side].yaw)) > 0.18
        ) {
          if (walking) this.starting = false;
          this.step = {
            side,
            elapsed: 0,
            duration,
            from: { ...this.feet[side] },
            to: destination,
          };
        }
      }
    }
    if (this.step) {
      const step = this.step;
      // A sharp navigation turn or an ascending stair can stretch the
      // previous support leg. Accelerate the recovery swing continuously,
      // rather than forcing the pelvis into a sudden deep squat.
      const support = this.feet[step.side === 0 ? 1 : 0];
      const supportReach = distance(root, support);
      const recovery = 1 + 3.0 * ease(clamp((supportReach - 0.36) / 0.24));
      step.elapsed = Math.min(step.duration, step.elapsed + dt * recovery);
      const u = step.elapsed / step.duration;
      // During early swing the endpoint follows a changing pace or turn.
      // Freeze the late swing destination and its foot heading before touchdown.
      const behind =
        (step.to.x - root.x) * this.vx + (step.to.z - root.z) * this.vz <
        -0.16 * speed;
      const predictedMismatch =
        u > 0.45 && (distance(root, step.to) > 0.62 || (speed > 0.6 && behind));
      if (u < 0.6 || predictedMismatch) {
        const prediction = this.target(
          root,
          yaw,
          step.side,
          duck,
          walking ? (step.duration * (1.43 - u)) / recovery : 0,
          floor,
          clear,
        );
        const alpha = 1 - Math.exp(-dt * (predictedMismatch ? 29 : 12));
        step.to.x = mix(step.to.x, prediction.x, alpha);
        step.to.z = mix(step.to.z, prediction.z, alpha);
        step.to.y =
          this.ground(step.to.x, step.to.z, floor, root) + FOOT_HEIGHT;
        step.to.yaw += angle(prediction.yaw - step.to.yaw) * alpha;
      }
      // Heel rises early in the swing and passes under the hips. The boot
      // travels faster mid-stride and settles into a locked contact.
      const run = clamp((speed - 1.6) / 1.7);
      // End with a near-vertical touchdown so the boot does not skate
      // along the floor in the last few frames before it locks.
      const blend = ease(clamp(u / .93)) - run * .035 * Math.sin(Math.PI * u) ** 2;
      const x = mix(step.from.x, step.to.x, blend),
        z = mix(step.from.z, step.to.z, blend);
      const rise =
        (0.046 + 0.014 * Math.min(3, speed) + 0.083 * run + 0.018 * duck) *
        Math.sin(Math.PI * u) ** 1.6 *
        (1 + 0.52 * run * Math.cos(Math.PI * u));
      const y = Math.max(
        mix(step.from.y, step.to.y, blend) + rise,
        this.ground(x, z, floor, root) + FOOT_HEIGHT,
      );
      const foot = this.feet[step.side];
      foot.x = x;
      foot.z = z;
      foot.y = y;
      foot.yaw = step.from.yaw + angle(step.to.yaw - step.from.yaw) * blend;
      foot.planted = u >= 1;
      if (u >= 1) {
        this.next = step.side === 0 ? 1 : 0;
        this.step = null;
      }
    }
    const feet = this.feet;
    const gait = clamp(speed / 2.75);
    const phase = this.step
      ? (this.step.elapsed / this.step.duration +
          (this.step.side === 1 ? 1 : 0)) *
        Math.PI
      : 0;
    const sway = this.step?.side === 0 ? 1 : this.step?.side === 1 ? -1 : 0;
    const lateral = clamp(
      (this.vx * Math.cos(yaw) - this.vz * Math.sin(yaw)) / 3,
      -1,
      1,
    );
    const lean = clamp(this.turn / 6, -1, 1);
    const hipX = 0.012 * gait * sway * Math.sin(phase) ** 2;
    const hipZ = -duck * 0.11 + gait * 0.018;
    // Keep reachable hip height even when the feet occupy adjacent stairs.
    // Values here are in metres; the mesh IK consumes centimetres.
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let upper = Infinity,
      lower = -Infinity;
    for (let i = 0; i < 2; i++) {
      const foot = feet[i],
        dx = foot.x - root.x,
        dz = foot.z - root.z;
      const x = dx * c - dz * s - hipX - (i === 0 ? -0.09 : 0.09),
        z = dx * s + dz * c - hipZ;
      const h2 = x * x + z * z;
      upper = Math.min(
        upper,
        foot.y + Math.sqrt(Math.max(0.12, 0.817 ** 2 - h2)),
      );
      const minimum = foot.planted ? 0.5 : 0.42;
      lower = Math.max(
        lower,
        foot.y + Math.sqrt(Math.max(0.045, minimum ** 2 - h2)),
      );
    }
    if (this.step) {
      // A foot descending to a lower stair would otherwise force the pelvis
      // down when it contacts. Anticipate that reach near the end of swing.
      const step = this.step;
      const progress = step.elapsed / step.duration;
      const remaining = step.duration - step.elapsed;
      const dx = step.to.x - root.x - this.vx * remaining;
      const dz = step.to.z - root.z - this.vz * remaining;
      const x = dx * c - dz * s - hipX - (step.side === 0 ? -0.09 : 0.09),
        z = dx * s + dz * c - hipZ;
      const landingUpper =
        step.to.y + Math.sqrt(Math.max(0.12, 0.817 ** 2 - x * x - z * z));
      upper = Math.min(
        upper,
        mix(upper, landingUpper, ease(clamp((progress - 0.2) / 0.8))),
      );
    }
    const bob = this.step ? 0.012 * Math.sin(phase) ** 2 : 0;
    const desired = root.y + 0.91 - 0.28 * duck - 0.027 * gait + bob - this.compression;
    const hipGoal = Math.min(upper, Math.max(lower, desired));
    if (this.hasReset) {
      this.hips = hipGoal;
      this.hasReset = false;
    } else
      this.hips = Math.min(
        upper,
        Math.max(
          Math.min(lower, upper),
          mix(this.hips, hipGoal, 1 - Math.exp(-dt * 15)),
        ),
      );
    return {
      feet,
      hipY: (this.hips - root.y) * 100,
      hipX: hipX * 100,
      hipZ: hipZ * 100,
      speed: gait,
      phase,
      lateral,
      turning: lean,
    };
  }
}
