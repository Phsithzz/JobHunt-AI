import { GpuGate } from './gpu-gate';

describe('GpuGate', () => {
  it('is active while any chat runs', () => {
    const gate = new GpuGate();
    expect(gate.chatActive).toBe(false);
    gate.chatStarted();
    gate.chatStarted();
    gate.chatEnded();
    expect(gate.chatActive).toBe(true);
    gate.chatEnded();
    expect(gate.chatActive).toBe(false);
  });

  it('calls listeners only when the last chat ends', () => {
    const gate = new GpuGate();
    const listener = jest.fn();
    gate.onChatsEnded(listener);
    gate.chatStarted();
    gate.chatStarted();
    gate.chatEnded();
    expect(listener).not.toHaveBeenCalled();
    gate.chatEnded();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
