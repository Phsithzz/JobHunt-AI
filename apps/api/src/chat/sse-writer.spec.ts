import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { SseWriter } from './sse-writer';

/** Just enough of an Express response to watch what the writer does. */
class FakeResponse extends EventEmitter {
  statusCode = 0;
  headers: Record<string, string> = {};
  flushed = false;
  written: string[] = [];
  writableEnded = false;

  status(code: number) {
    this.statusCode = code;
    return this;
  }
  setHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
  }
  flushHeaders() {
    this.flushed = true;
  }
  write(chunk: string) {
    this.written.push(chunk);
    return true;
  }
  end() {
    this.writableEnded = true;
    this.emit('close');
  }
}

function setup() {
  const res = new FakeResponse();
  const writer = new SseWriter(res as unknown as Response);
  return { res, writer };
}

describe('SseWriter', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('open sends the SSE headers at once', () => {
    const { res, writer } = setup();
    writer.open();
    expect(res.statusCode).toBe(200);
    expect(res.headers).toEqual({
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    expect(res.flushed).toBe(true);
    writer.end();
  });

  it('send writes event and data frames', () => {
    const { res, writer } = setup();
    writer.open();
    writer.send({ type: 'delta', text: 'ไทย\nline' });
    writer.send({ type: 'waiting' });
    expect(res.written).toEqual([
      'event: delta\ndata: {"type":"delta","text":"ไทย\\nline"}\n\n',
      'event: waiting\ndata: {"type":"waiting"}\n\n',
    ]);
    writer.end();
  });

  it('pings every 10 s until ended', () => {
    const { res, writer } = setup();
    writer.open();
    jest.advanceTimersByTime(9_999);
    expect(res.written).toEqual([]);
    jest.advanceTimersByTime(1);
    jest.advanceTimersByTime(10_000);
    expect(res.written).toEqual([': ping\n\n', ': ping\n\n']);
    writer.end();
    jest.advanceTimersByTime(30_000);
    expect(res.written).toHaveLength(2);
  });

  it('reports a client that went away, but not a normal end', () => {
    const gone = setup();
    const goneListener = jest.fn();
    gone.writer.onClientGone(goneListener);
    gone.writer.open();
    gone.res.emit('close'); // the browser disconnected: the response never ended
    expect(goneListener).toHaveBeenCalledTimes(1);

    const normal = setup();
    const normalListener = jest.fn();
    normal.writer.onClientGone(normalListener);
    normal.writer.open();
    normal.writer.end();
    expect(normalListener).not.toHaveBeenCalled();
  });

  it('ignores sends after the client went away', () => {
    const { res, writer } = setup();
    writer.open();
    res.emit('close');
    writer.send({ type: 'delta', text: 'late' });
    jest.advanceTimersByTime(30_000);
    expect(res.written).toEqual([]);
  });
});
