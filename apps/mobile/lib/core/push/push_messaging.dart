import 'package:equatable/equatable.dart';

/// A notification that arrived while the app was open (Android only shows it by itself when the
/// app is in the background).
class PushNotice extends Equatable {
  const PushNotice({required this.title, required this.body, this.jobId});

  final String title;
  final String body;

  /// The job a reminder is about, from the message's data.
  final String? jobId;

  @override
  List<Object?> get props => [title, body, jobId];
}

/// Push messaging on this phone: Firebase Cloud Messaging in the app, a fake in tests.
///
/// The phone's push id is its Firebase Installation ID (FID): the app registers it with FCM and
/// sends it to the api, which sends reminders to it.
abstract interface class PushMessaging {
  /// Starts Firebase. `false` when the app was built without `google-services.json`: push is
  /// off and everything else works.
  Future<bool> start();

  /// Asks to show notifications (Android 13 and later show a dialog). `true` when allowed.
  Future<bool> requestPermission();

  /// Registers this phone with FCM and returns its push id; `null` when push is off.
  Future<String?> register();

  /// The id from the last [register] in this run; `null` before one or after [unregister].
  String? get currentId;

  /// A new id after FCM reset this phone's registration.
  Stream<String> get idChanges;

  /// Notifications that arrive while the app is open.
  Stream<PushNotice> get foregroundNotices;

  /// Job ids from tapped notifications, including the one that launched the app.
  Stream<String> get openedJobs;

  /// Unregisters this phone from FCM: nothing sent to its id arrives any more.
  Future<void> unregister();
}
