import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../../domain/entities/user.dart';
import '../../domain/usecases/get_current_user.dart';
import '../../domain/usecases/login.dart';
import '../../domain/usecases/logout.dart';
import '../../domain/usecases/watch_session_expired.dart';
import '../../../notifications/domain/usecases/unregister_this_device.dart';

part 'auth_event.dart';
part 'auth_state.dart';

/// Who is signed in. One for the whole app: the router redirects on its state.
class AuthBloc extends Bloc<AuthEvent, AuthState> {
  AuthBloc({
    required this._getCurrentUser,
    required this._login,
    required this._logout,
    required WatchSessionExpired watchSessionExpired,
    required this._unregisterDevice,
  }) : super(const AuthState()) {
    on<AuthStarted>(_onStarted);
    on<AuthLoginRequested>(_onLoginRequested);
    on<AuthLogoutRequested>(_onLogoutRequested);
    on<AuthSessionExpired>(_onSessionExpired);
    _expired = watchSessionExpired().listen(
      (_) => add(const AuthSessionExpired()),
    );
  }

  final GetCurrentUser _getCurrentUser;
  final Login _login;
  final Logout _logout;
  final UnregisterThisDevice _unregisterDevice;
  late final StreamSubscription<void> _expired;

  Future<void> _onStarted(AuthStarted event, Emitter<AuthState> emit) async {
    // "Try again" on the offline screen: show the check in progress.
    if (state.status != AuthStatus.unknown) emit(const AuthState());
    final result = await _getCurrentUser(const NoParams());
    result.fold(
      (failure) => emit(
        _sessionUnknown(failure)
            ? AuthState(status: AuthStatus.offline, error: failure.message)
            : const AuthState(status: AuthStatus.unauthenticated),
      ),
      (user) => emit(
        user == null
            ? const AuthState(status: AuthStatus.unauthenticated)
            : AuthState(status: AuthStatus.authenticated, user: user),
      ),
    );
  }

  /// No connection, a 429 or an outage says nothing about the session: keep it and let the
  /// user try again, rather than show the sign-in page.
  static bool _sessionUnknown(Failure failure) =>
      failure is NetworkFailure ||
      failure is RateLimitFailure ||
      (failure.statusCode ?? 500) >= 500;

  Future<void> _onLoginRequested(
    AuthLoginRequested event,
    Emitter<AuthState> emit,
  ) async {
    emit(const AuthState(status: AuthStatus.unauthenticated, submitting: true));
    final result = await _login(
      LoginParams(email: event.email, password: event.password),
    );
    result.fold(
      (failure) => emit(
        AuthState(status: AuthStatus.unauthenticated, error: failure.message),
      ),
      (user) => emit(AuthState(status: AuthStatus.authenticated, user: user)),
    );
  }

  Future<void> _onLogoutRequested(
    AuthLogoutRequested event,
    Emitter<AuthState> emit,
  ) async {
    // First, while the session still works: no more reminders on this phone.
    await _unregisterDevice(const NoParams());
    // The session is gone from this phone whatever the api answered.
    await _logout(const NoParams());
    emit(const AuthState(status: AuthStatus.unauthenticated));
  }

  void _onSessionExpired(AuthSessionExpired event, Emitter<AuthState> emit) {
    emit(
      const AuthState(
        status: AuthStatus.unauthenticated,
        error: 'Your session ended. Sign in again.',
      ),
    );
  }

  @override
  Future<void> close() async {
    await _expired.cancel();
    return super.close();
  }
}
