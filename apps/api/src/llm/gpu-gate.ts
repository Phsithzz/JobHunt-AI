import { Injectable } from '@nestjs/common';

/**
 * The GPU runs one model call at a time, so a waiting chat user matters more than a queued
 * analysis. While a chat answers, the extraction worker claims no new jobs; when the last chat
 * ends, listeners (the worker) are told so it can continue.
 */
@Injectable()
export class GpuGate {
  private chats = 0;
  private readonly listeners: (() => void)[] = [];

  get chatActive(): boolean {
    return this.chats > 0;
  }

  chatStarted(): void {
    this.chats++;
  }

  chatEnded(): void {
    this.chats = Math.max(0, this.chats - 1);
    if (this.chats === 0) for (const listener of this.listeners) listener();
  }

  onChatsEnded(listener: () => void): void {
    this.listeners.push(listener);
  }
}
