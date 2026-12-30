/** Bounded visual-asset cache. Gameplay never waits for a request. */
type Job<T> =
  | { kind: 'queued' | 'loading'; attempts: number; priority: boolean }
  | { kind: 'failed'; attempts: number; retryAt: number }
  | { kind: 'ready'; value: T }

export class WeaponArtQueue<T> {
  private jobs = new Map<string, Job<T>>()
  private waiting: string[] = []
  private running = 0
  private retained: ReadonlySet<string> | null = null
  constructor(
    private readonly load: (id: string, attempt: number) => Promise<T>,
    private readonly report: (id: string, error: unknown) => void = () => {},
    private readonly clock: () => number = Date.now,
    private readonly concurrency = 2,
    private readonly retire: (value: T) => void = () => {},
  ) {}

  get(id: string, selected = true): T | undefined {
    const job = this.jobs.get(id)
    if (job?.kind === 'ready') return job.value
    if (job?.kind === 'loading') return undefined
    if (job?.kind === 'queued') {
      if (selected && !job.priority) {
        job.priority = true
        this.waiting = [id, ...this.waiting.filter(x => x !== id)]
      }
      this.pump()
      return
    }
    if (job?.kind === 'failed' && (!selected || this.clock() < job.retryAt)) return
    this.jobs.set(id, {
      kind: 'queued', attempts: job?.kind === 'failed' ? job.attempts : 0, priority: selected,
    })
    if (selected) this.waiting.unshift(id)
    else this.waiting.push(id)
    this.pump()
  }

  /** Warm only equipped items. Discard old, unsent speculative requests. */
  warm(ids: readonly string[], selected: string) {
    const wanted = new Set(ids)
    wanted.add(selected)
    this.retained = wanted
    // Drop unused GPU resources on a loadout change, not merely when the
    // page exits. Rapidly trying all guns should not retain all 33 images.
    for (const [id, job] of this.jobs) {
      if (wanted.has(id) || job.kind === 'loading' || job.kind === 'queued') continue
      if (job.kind === 'ready') this.retire(job.value)
      this.jobs.delete(id)
    }
    this.waiting = this.waiting.filter(id => {
      if (wanted.has(id)) return true
      if (this.jobs.get(id)?.kind === 'queued') this.jobs.delete(id)
      return false
    })
    this.get(selected, true)
    for (const id of wanted) if (id !== selected) this.get(id, false)
  }

  status(id: string): 'downloaded' | 'loading' | 'fallback' {
    const kind = this.jobs.get(id)?.kind
    return kind === 'ready' ? 'downloaded'
      : kind === 'queued' || kind === 'loading' ? 'loading' : 'fallback'
  }

  /** A reconnect lets the next selected-frame retry immediately. */
  reconnect() {
    for (const job of this.jobs.values()) {
      if (job.kind === 'failed') job.retryAt = this.clock()
    }
  }

  private pump() {
    while (this.running < this.concurrency && this.waiting.length) {
      const id = this.waiting.shift()!
      const job = this.jobs.get(id)
      if (job?.kind !== 'queued') continue
      this.running++
      const attempts = job.attempts + 1
      this.jobs.set(id, { kind: 'loading', attempts, priority: job.priority })
      Promise.resolve().then(() => this.load(id, attempts)).then(
        value => {
          if (this.retained && !this.retained.has(id)) {
            this.retire(value)
            this.jobs.delete(id)
          } else this.jobs.set(id, { kind: 'ready', value })
        },
        error => {
          // A slow or briefly disconnected mobile browser is not a permanent
          // failure. Retry only when selected, with bounded backoff.
          const delay = Math.min(20_000, 500 * 3 ** Math.min(attempts - 1, 4))
          this.jobs.set(id, { kind: 'failed', attempts, retryAt: this.clock() + delay })
          this.report(id, error)
        },
      ).finally(() => { this.running--; this.pump() })
    }
  }
}
