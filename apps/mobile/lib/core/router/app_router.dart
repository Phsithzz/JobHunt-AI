import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/bloc/auth_bloc.dart';
import '../../features/auth/presentation/pages/login_page.dart';
import '../../features/auth/presentation/pages/splash_page.dart';
import '../../features/jobs/presentation/pages/board_page.dart';
import '../../features/jobs/presentation/pages/job_detail_page.dart';

abstract final class Routes {
  static const splash = '/splash';
  static const login = '/login';
  static const jobs = '/jobs';

  static String job(String id) => '/jobs/${Uri.encodeComponent(id)}';
}

/// The pages, and where each [AuthStatus] is allowed to be. Every change of the [AuthBloc]
/// state re-runs `redirect`, so signing in or out moves the user without any page navigating.
GoRouter createRouter(AuthBloc auth) => GoRouter(
  initialLocation: Routes.splash,
  refreshListenable: _StreamListenable(auth.stream),
  redirect: (context, state) =>
      authRedirect(auth.state.status, state.matchedLocation),
  routes: [
    GoRoute(path: Routes.splash, builder: (_, _) => const SplashPage()),
    GoRoute(path: Routes.login, builder: (_, _) => const LoginPage()),
    GoRoute(
      path: Routes.jobs,
      builder: (_, _) => const BoardPage(),
      routes: [
        GoRoute(
          path: ':id',
          builder: (_, state) => JobDetailPage(id: state.pathParameters['id']!),
        ),
      ],
    ),
  ],
);

/// Where to send the user, or `null` to stay.
String? authRedirect(AuthStatus status, String location) => switch (status) {
  AuthStatus.unknown ||
  AuthStatus.offline => location == Routes.splash ? null : Routes.splash,
  AuthStatus.unauthenticated => location == Routes.login ? null : Routes.login,
  AuthStatus.authenticated =>
    location == Routes.splash || location == Routes.login ? Routes.jobs : null,
};

/// go_router listens to a [Listenable]; a bloc gives a stream.
class _StreamListenable extends ChangeNotifier {
  _StreamListenable(Stream<Object?> stream) {
    _subscription = stream.listen((_) => notifyListeners());
  }

  late final StreamSubscription<Object?> _subscription;

  @override
  void dispose() {
    _subscription.cancel();
    super.dispose();
  }
}
