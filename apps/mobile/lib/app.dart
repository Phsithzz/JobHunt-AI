import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import 'core/di/injection_container.dart';
import 'core/router/app_router.dart';
import 'features/auth/presentation/bloc/auth_bloc.dart';

class JobHuntApp extends StatefulWidget {
  const JobHuntApp({super.key});

  @override
  State<JobHuntApp> createState() => _JobHuntAppState();
}

class _JobHuntAppState extends State<JobHuntApp> {
  final AuthBloc _auth = sl<AuthBloc>();
  late final GoRouter _router = createRouter(_auth);

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: _auth,
      child: MaterialApp.router(
        title: 'JobHunt AI',
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF4F46E5)),
        ),
        routerConfig: _router,
      ),
    );
  }
}
