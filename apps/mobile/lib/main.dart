import 'package:flutter/widgets.dart';

import 'app.dart';
import 'core/di/injection_container.dart';
import 'features/auth/presentation/bloc/auth_bloc.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initDependencies();
  // Check the saved session while the splash shows.
  sl<AuthBloc>().add(const AuthStarted());
  runApp(const JobHuntApp());
}
