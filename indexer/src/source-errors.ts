// Errors a block source can raise that the collector handles on purpose.

/**
 * The source lists a block it has not processed yet. 3xpl does this: the block
 * comes back with a null hash and time and no events. Treating that as a real
 * (empty) block is what froze the collector at NU8 (Dec 2026), so sources
 * report it as this error and the collector waits instead.
 */
export class SourceNotReadyError extends Error {
  constructor(readonly height: number) {
    super(`source has not processed block ${height} yet`);
    this.name = "SourceNotReadyError";
  }
}

export function isSourceNotReady(err: unknown): err is SourceNotReadyError {
  return err instanceof SourceNotReadyError;
}
