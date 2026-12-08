import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BatchResponse, MulticastMessage } from 'firebase-admin/messaging';
import { FirebasePushSender } from './firebase-push-sender';
import type { PushMessage } from './push-sender';

const message: PushMessage = {
  title: 'Interview in 1 hour',
  body: 'Flutter developer at Invented Co',
  data: { jobId: 'job-1', kind: 'interview-hour' },
};

const failed = (code: string) => ({ success: false, error: { code, message: code } });
const ok = { success: true, messageId: 'm' };

function sender(answer: BatchResponse | Error) {
  const calls: MulticastMessage[] = [];
  const push = new FirebasePushSender(async (multicast) => {
    calls.push(multicast);
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { push, calls };
}

describe('FirebasePushSender', () => {
  it('is enabled', () => {
    expect(sender({ responses: [], successCount: 0, failureCount: 0 }).push.enabled).toBe(true);
  });

  it('sends one multicast with the message', async () => {
    const { push, calls } = sender({ responses: [ok, ok], successCount: 2, failureCount: 0 });

    await push.send(['fcm-token-a', 'fcm-token-b'], message);

    expect(calls).toEqual([
      {
        tokens: ['fcm-token-a', 'fcm-token-b'],
        notification: { title: message.title, body: message.body },
        data: message.data,
        android: { priority: 'high' },
      },
    ]);
  });

  it('reports unregistered and invalid tokens as dead', async () => {
    const { push } = sender({
      responses: [
        ok,
        failed('messaging/registration-token-not-registered'),
        failed('messaging/invalid-registration-token'),
        failed('messaging/internal-error'),
      ],
      successCount: 1,
      failureCount: 3,
    } as BatchResponse);

    const result = await push.send(['ok', 'gone', 'invalid', 'busy'], message);

    expect(result).toEqual({ deadTokens: ['gone', 'invalid'] });
  });

  it('a thrown send rejects', async () => {
    const { push } = sender(new Error('getaddrinfo ENOTFOUND fcm.googleapis.com'));
    await expect(push.send(['fcm-token-a'], message)).rejects.toThrow(/ENOTFOUND/);
  });

  it('sends nothing for no tokens', async () => {
    const { push, calls } = sender({ responses: [], successCount: 0, failureCount: 0 });
    expect(await push.send([], message)).toEqual({ deadTokens: [] });
    expect(calls).toHaveLength(0);
  });
});

describe('FirebasePushSender.fromFile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jobhunt-push-'));
  const file = (name: string, content: string) => {
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  };

  it('rejects a missing file, naming the variable', () => {
    expect(() => FirebasePushSender.fromFile(join(dir, 'nope.json'))).toThrow(
      /FIREBASE_SERVICE_ACCOUNT_FILE/,
    );
  });

  it('rejects a file that is not JSON, without showing its content', () => {
    const path = file('broken.json', 'secret-looking-text {');
    expect(() => FirebasePushSender.fromFile(path)).toThrow(/FIREBASE_SERVICE_ACCOUNT_FILE/);
    expect(() => FirebasePushSender.fromFile(path)).not.toThrow(/secret-looking-text/);
  });

  it('rejects JSON that is not a service account key', () => {
    const path = file('client.json', JSON.stringify({ type: 'authorized_user', client_id: 'x' }));
    expect(() => FirebasePushSender.fromFile(path)).toThrow(/not a service account key/);
  });
});
