import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import 'core/di/injection_container.dart';
import 'core/router/app_router.dart';
import 'features/auth/presentation/bloc/auth_bloc.dart';
import 'features/notifications/presentation/bloc/push_cubit.dart';

class JobHuntApp extends StatefulWidget {
  const JobHuntApp({super.key});

  @override
  State<JobHuntApp> createState() => _JobHuntAppState();
}

class _JobHuntAppState extends State<JobHuntApp> {
  final AuthBloc _auth = sl<AuthBloc>();
  final PushCubit _push = sl<PushCubit>();
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  late final GoRouter _router = createRouter(_auth);

  bool get _signedIn => _auth.state.status == AuthStatus.authenticated;

  @override
  void initState() {
    super.initState();
    // The session check can finish before the first frame; the listener below only sees changes.
    if (_auth.state.status != AuthStatus.unknown) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _onAuth(context, _auth.state);
      });
    }
  }

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  void _onAuth(BuildContext context, AuthState state) {
    if (state.status == AuthStatus.authenticated) {
      _push.signedIn();
      // A notification tapped before the session check finished (it launched the app).
      final jobId = _push.state.openJobId;
      if (jobId != null) _openJob(jobId);
    } else if (state.status == AuthStatus.unauthenticated) {
      _push.signedOut();
    }
  }

  void _onPush(BuildContext context, PushState state) {
    final jobId = state.openJobId;
    // Signed out or still checking: kept until sign-in (see _onAuth).
    if (jobId != null && _signedIn) _openJob(jobId);

    final notice = state.notice;
    if (notice != null) {
      final noticeJob = notice.jobId;
      _messenger.currentState?.showSnackBar(
        SnackBar(
          content: Text('${notice.title}: ${notice.body}'),
          action: noticeJob == null
              ? null
              : SnackBarAction(
                  label: 'Open',
                  onPressed: () => _router.go(Routes.job(noticeJob)),
                ),
        ),
      );
      _push.noticeShown();
    }
  }

  void _openJob(String jobId) {
    _router.go(Routes.job(jobId));
    _push.jobOpened();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: _auth,
      child: MultiBlocListener(
        listeners: [
          BlocListener<AuthBloc, AuthState>(
            bloc: _auth,
            listenWhen: (previous, current) =>
                previous.status != current.status,
            listener: _onAuth,
          ),
          BlocListener<PushCubit, PushState>(
            bloc: _push,
            listenWhen: (previous, current) =>
                (current.openJobId != null &&
                    current.openJobId != previous.openJobId) ||
                (current.notice != null && current.notice != previous.notice),
            listener: _onPush,
          ),
        ],
        child: MaterialApp.router(
          title: 'JobHunt AI',
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(
              seedColor: const Color(0xFF4F46E5),
            ),
          ),
          scaffoldMessengerKey: _messenger,
          routerConfig: _router,
        ),
      ),
    );
  }
}
