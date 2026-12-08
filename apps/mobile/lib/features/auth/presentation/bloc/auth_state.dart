part of 'auth_bloc.dart';

enum AuthStatus {
  /// Checking the saved session.
  unknown,

  /// The api could not be reached (or was down), so the saved session could not be checked.
  offline,
  unauthenticated,
  authenticated,
}

class AuthState extends Equatable {
  const AuthState({
    this.status = AuthStatus.unknown,
    this.user,
    this.submitting = false,
    this.error,
  });

  final AuthStatus status;
  final User? user;

  /// A sign-in is waiting for the api.
  final bool submitting;

  /// Shown on the splash (offline) or the sign-in page.
  final String? error;

  @override
  List<Object?> get props => [status, user, submitting, error];
}
