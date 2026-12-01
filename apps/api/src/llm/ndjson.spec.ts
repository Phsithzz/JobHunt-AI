import { readNdjson } from './ndjson';

/** A body that delivers the given byte chunks one by one. */
function streamOf(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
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

async function collect(body: ReadableStream<Uint8Array>): Promise<unknown[]> {
  const items: unknown[] = [];
  for await (const item of readNdjson(body)) items.push(item);
  return items;
}

describe('readNdjson', () => {
  it('joins a line split across chunks', async () => {
    expect(await collect(streamOf(['{"a":', '1}\n{"b"', ':2}\n']))).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('decodes a Thai character split across chunks', async () => {
    const bytes = new TextEncoder().encode('{"t":"ไทย"}\n');
    const cut = bytes.indexOf(0xe0) + 1; // inside the 3-byte "ไ"
    expect(await collect(streamOf([bytes.slice(0, cut), bytes.slice(cut)]))).toEqual([
      { t: 'ไทย' },
    ]);
  });

  it('parses a last line without a newline', async () => {
    expect(await collect(streamOf(['{"a":1}\n\n{"done":true}']))).toEqual([
      { a: 1 },
      { done: true },
    ]);
  });
});
