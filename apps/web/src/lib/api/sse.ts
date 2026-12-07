export interface SseFrame {
  event: string;
  data: string;
}

/**
 * Reads Server-Sent Events from a fetch body (EventSource cannot POST). A frame ends at a blank
 * line; its `data:` lines are joined with newlines; lines starting with `:` are comments, such
 * as the api's pings. The decoder keeps a character split across two network chunks whole,
 * which matters for Thai: every Thai letter is three bytes.
 */
export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseFrame> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = '';
  let data: string[] = [];
  let finished = false;

  /** Applies one line; returns the frame a blank line completes. */
  const takeLine = (raw: string): SseFrame | null => {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line === '') {
      const frame = data.length > 0 ? { event: event || 'message', data: data.join('\n') } : null;
      event = '';
      data = [];
      return frame;
    }
    if (line.startsWith(':')) return null;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
    return null;
  };

  try {
    while (!finished) {
      const { value, done } = await reader.read();
      finished = done;
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const frame = takeLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (frame) yield frame;
      }
    }
    // The body ended without the closing blank line: still deliver what arrived.
    if (buffer) takeLine(buffer);
    const last = takeLine('');
    if (last) yield last;
  } finally {
    // Stopped early (the caller broke out of the loop): close the body instead of leaking it.
    if (!finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
