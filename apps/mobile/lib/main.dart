import 'package:flutter/widgets.dart';

import 'app.dart';
import 'core/di/injection_container.dart';
import 'features/auth/presentation/bloc/auth_bloc.dart';
import 'features/notifications/presentation/bloc/push_cubit.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initDependencies();
  // Interview reminders; without google-services.json push stays off and the app still works.
  sl<PushCubit>().start();
  // Check the saved session while the splash shows.
  sl<AuthBloc>().add(const AuthStarted());
  runApp(const JobHuntApp());
}
