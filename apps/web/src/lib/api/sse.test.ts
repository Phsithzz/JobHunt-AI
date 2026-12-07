import { parseSse, type SseFrame } from './sse';

/** A body that arrives in the given pieces, like a slow network. */
function streamOf(...chunks: Array<string | Uint8Array>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<SseFrame[]> {
  const frames: SseFrame[] = [];
  for await (const frame of parseSse(stream)) frames.push(frame);
  return frames;
}

describe('parseSse', () => {
  it('splits frames on blank lines', async () => {
    const frames = await collect(
      streamOf('event: delta\ndata: {"a":1}\n\nevent: done\ndata: {"b":2}\n\n'),
    );
    expect(frames).toEqual([
      { event: 'delta', data: '{"a":1}' },
      { event: 'done', data: '{"b":2}' },
    ]);
  });

  it('handles a frame split mid-line and a Thai character split across chunks', async () => {
    const bytes = new TextEncoder().encode('event: delta\ndata: {"text":"สวัสดี"}\n\n');
    // "ส" is three bytes in UTF-8: cut inside it, and inside the "data:" line
    const thai = bytes.indexOf(0xe0);
    const frames = await collect(
      streamOf(bytes.slice(0, 9), bytes.slice(9, thai + 1), bytes.slice(thai + 1)),
    );
    expect(frames).toEqual([{ event: 'delta', data: '{"text":"สวัสดี"}' }]);
  });

  it('joins multi-line data', async () => {
    const frames = await collect(streamOf('data: one\ndata: two\n\n'));
    expect(frames).toEqual([{ event: 'message', data: 'one\ntwo' }]);
  });

  it('ignores comment lines (pings)', async () => {
    const frames = await collect(
      streamOf(': ping\n\nevent: waiting\n: ping\ndata: {}\n\n: ping\n\n'),
    );
    expect(frames).toEqual([{ event: 'waiting', data: '{}' }]);
  });

  it('emits a last frame without a trailing blank line', async () => {
    const frames = await collect(streamOf('event: done\r\ndata: {}'));
    expect(frames).toEqual([{ event: 'done', data: '{}' }]);
  });
});
