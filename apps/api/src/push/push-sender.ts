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
   * Sends the message to every token. Resolves with the tokens FCM says are gone for good (the
   * app was uninstalled, the token rotated); throws when nothing could be sent at all.
   */
  send(tokens: string[], message: PushMessage): Promise<{ deadTokens: string[] }>;
}

/** Used when push is off. */
export const disabledPushSender: PushSender = {
  enabled: false,
  send: () => Promise.reject(new Error('Push is off: FIREBASE_SERVICE_ACCOUNT_FILE is not set')),
};
