part of 'push_cubit.dart';

class PushState extends Equatable {
  const PushState({this.available = false, this.notice, this.openJobId});

  /// Firebase started (the app was built with google-services.json).
  final bool available;

  /// A notification that arrived while the app was open, to show once.
  final PushNotice? notice;

  /// A job to open because its notification was tapped, once the user is signed in.
  final String? openJobId;

  @override
  List<Object?> get props => [available, notice, openJobId];
}
