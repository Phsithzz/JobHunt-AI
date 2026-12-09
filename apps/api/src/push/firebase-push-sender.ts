import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import {
  getMessaging,
  type BatchResponse,
  type FidMulticastMessage,
} from 'firebase-admin/messaging';
import type { PushMessage, PushSender } from './push-sender';

/** One multicast through FCM: `getMessaging(app).sendEachForMulticast`, or a fake in tests. */
export type MulticastSend = (message: FidMulticastMessage) => Promise<BatchResponse>;

/**
 * The FCM error that means the phone's installation will never take a message again (the app
 * was uninstalled or signed out). Anything else may pass, so its id is kept.
 */
const DEAD_CODE = 'messaging/installation-id-not-registered';

const VARIABLE = 'FIREBASE_SERVICE_ACCOUNT_FILE';

/** Sends through Firebase Cloud Messaging with the project's service-account key. */
export class FirebasePushSender implements PushSender {
  readonly enabled = true;

  constructor(private readonly multicast: MulticastSend) {}

  /**
   * Reads the service-account key. A bad file stops the api from starting, so a broken setup is
   * noticed at once; the error never shows the file's content (it holds a private key).
   */
  static fromFile(path: string): FirebasePushSender {
    let key: unknown;
    try {
      key = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      throw new Error(`${VARIABLE}: cannot read ${path} as JSON`);
    }
    if (!isServiceAccount(key)) {
      throw new Error(`${VARIABLE}: ${path} is not a service account key`);
    }
    const app = initializeApp(
      {
        credential: cert({
          projectId: key.project_id,
          clientEmail: key.client_email,
          privateKey: key.private_key,
        }),
      },
      'jobhunt-push',
    );
    const messaging = getMessaging(app);
    return new FirebasePushSender((message) => messaging.sendEachForMulticast(message));
  }

  async send(tokens: string[], message: PushMessage): Promise<{ deadTokens: string[] }> {
    if (tokens.length === 0) return { deadTokens: [] };
    // The app registers with FCM and sends its Firebase Installation ID (FID): FCM's direct-send
    // target since registration tokens were deprecated.
    const result = await this.multicast({
      fids: tokens,
      notification: { title: message.title, body: message.body },
      data: message.data,
      // Shown at once even when the phone is idle (a reminder is time-sensitive).
      android: { priority: 'high' },
    });
    const deadTokens = result.responses.flatMap((response, i) =>
      !response.success && response.error?.code === DEAD_CODE ? [tokens[i]] : [],
    );
    // A failed request (FCM or the network down) comes back as a failed response, not a throw.
    // When no phone got the message and one may still, throw so the reminder is tried again.
    const retry = result.responses.find((r) => !r.success && r.error?.code !== DEAD_CODE);
    if (result.successCount === 0 && retry) {
      throw new Error(`No phone got the message: ${retry.error?.code ?? 'unknown error'}`);
    }
    return { deadTokens };
  }
}

type ServiceAccountKey = { project_id: string; client_email: string; private_key: string };

function isServiceAccount(value: unknown): value is ServiceAccountKey {
  if (typeof value !== 'object' || value === null) return false;
  const key = value as Record<string, unknown>;
  return (
    key['type'] === 'service_account' &&
    typeof key['project_id'] === 'string' &&
    typeof key['client_email'] === 'string' &&
    typeof key['private_key'] === 'string'
  );
}
