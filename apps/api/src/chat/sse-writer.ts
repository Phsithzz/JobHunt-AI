import type { ChatStreamEvent } from '@jobhunt/shared';
import type { Response } from 'express';

/** Under the web proxy's 30 s idle limit, so a stream waiting for the GPU is not cut. */
const PING_MS = 10_000;

/**
 * Writes Server-Sent Events to an Express response: `event: <type>` + `data: <json>` frames,
 * a `: ping` comment while nothing else is sent, and a signal when the browser goes away.
 */
export class SseWriter {
  private timer?: NodeJS.Timeout;
  private closed = false;

  constructor(
    private readonly res: Response,
    private readonly pingMs = PING_MS,
  ) {
    res.on('close', () => {
      this.closed = true;
      clearInterval(this.timer);
    });
  }

  open(): void {
    this.res.status(200);
    this.res.setHeader('Content-Type', 'text/event-stream');
    // no-transform keeps compression from buffering the stream
    this.res.setHeader('Cache-Control', 'no-cache, no-transform');
    this.res.setHeader('X-Accel-Buffering', 'no');
    this.res.flushHeaders();
    this.timer = setInterval(() => this.write(': ping\n\n'), this.pingMs);
  }

  send(event: ChatStreamEvent): void {
    this.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }

  end(): void {
    clearInterval(this.timer);
    if (!this.closed) this.res.end();
  }

  /**
   * The browser disconnected (Stop, closed tab). Uses the response's `close` before it ended:
   * the request's own `close` fires as soon as its body is read, not on a disconnect.
   */
  onClientGone(listener: () => void): void {
    this.res.on('close', () => {
      if (!this.res.writableEnded) listener();
    });
  }

  private write(chunk: string): void {
    if (!this.closed && !this.res.writableEnded) this.res.write(chunk);
  }
}
