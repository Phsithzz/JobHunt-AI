/** Sends notifications to phones. Firebase in the app, a fake in tests (see test/support). */
export const PUSH_SENDER = Symbol('PUSH_SENDER');

export interface PushMessage {
  title: string;
  body: string;
  /** Read by the app when the notification is tapped (FCM data values are strings). */
  data: Record<string, string>;
}

export interface PushSender {
  /** false when FIREBASE_SERVICE_ACCOUNT_FILE is not set: nothing can be sent. */
  readonly enabled: boolean;
  /**
   * Sends the message to every phone. A "token" is the phone's Firebase Installation ID (FID),
   * which the app registers with FCM and sends to PUT /api/devices. Resolves with the ones FCM
   * says are gone for good (app uninstalled, signed out); throws when nothing could be sent.
   */
  send(tokens: string[], message: PushMessage): Promise<{ deadTokens: string[] }>;
}

/** Used when push is off. */
export const disabledPushSender: PushSender = {
  enabled: false,
  send: () => Promise.reject(new Error('Push is off: FIREBASE_SERVICE_ACCOUNT_FILE is not set')),
};
