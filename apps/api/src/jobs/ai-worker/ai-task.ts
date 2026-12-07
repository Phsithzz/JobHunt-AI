/**
 * One kind of background AI work kept in the job table (an analysis, a match). The worker asks
 * every task for its oldest queued item and runs the oldest of all, one at a time.
 */
export interface AiTask {
  readonly name: string;
  /** The oldest queued item, or null when there is none. */
  next(): Promise<{ id: string; queuedAt: Date } | null>;
  /** QUEUED → RUNNING with a conditional update: of several claimers exactly one gets true. */
  claim(id: string): Promise<boolean>;
  /** Runs a claimed item and saves the result or the failure. Never throws. */
  run(id: string): Promise<void>;
  /** Puts items a restart cut off back in the queue; returns how many. */
  recover(): Promise<number>;
}

/** Injection token for the tasks, in tie-break order (earlier wins when queued at the same time). */
export const AI_TASKS = Symbol('AI_TASKS');
