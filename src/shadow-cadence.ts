/**
 * Rendering-only cadence. Medium keeps the last world shadow map on every
 * second displayed frame; high refreshes each frame and low skips refreshes.
 * Qasr bakes static casters once on entry to low quality.
 * Physics/input/animation still update at their original rates.
 */
export class ShadowCadence {
  private worldFrames = 0

  reset() {
    this.worldFrames = 0
  }

  next(quality: number): boolean {
    const frame = this.worldFrames++
    return quality === 2 || (quality === 1 && frame % 2 === 0)
  }
}
