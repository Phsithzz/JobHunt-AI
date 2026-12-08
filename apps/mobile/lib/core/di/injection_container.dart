import 'package:get_it/get_it.dart';
import 'package:http/http.dart' as http;

import '../../features/auth/data/datasources/auth_remote_data_source.dart';
import '../../features/auth/data/repositories/auth_repository_impl.dart';
import '../../features/auth/domain/repositories/auth_repository.dart';
import '../../features/auth/domain/usecases/get_current_user.dart';
import '../../features/auth/domain/usecases/login.dart';
import '../../features/auth/domain/usecases/logout.dart';
import '../../features/auth/domain/usecases/watch_session_expired.dart';
import '../../features/auth/presentation/bloc/auth_bloc.dart';
import '../../features/facts/data/datasources/facts_remote_data_source.dart';
import '../../features/facts/data/repositories/facts_repository_impl.dart';
import '../../features/facts/domain/repositories/facts_repository.dart';
import '../../features/facts/domain/usecases/get_facts.dart';
import '../../features/jobs/data/datasources/jobs_remote_data_source.dart';
import '../../features/jobs/data/repositories/jobs_repository_impl.dart';
import '../../features/jobs/domain/repositories/jobs_repository.dart';
import '../../features/jobs/domain/usecases/get_job.dart';
import '../../features/jobs/domain/usecases/get_jobs.dart';
import '../../features/jobs/domain/usecases/update_job_status.dart';
import '../../features/jobs/presentation/bloc/board/board_bloc.dart';
import '../../features/jobs/presentation/bloc/job_detail/job_detail_cubit.dart';
import '../../features/notifications/data/datasources/devices_remote_data_source.dart';
import '../../features/notifications/data/repositories/devices_repository_impl.dart';
import '../../features/notifications/domain/repositories/devices_repository.dart';
import '../../features/notifications/domain/usecases/register_device.dart';
import '../../features/notifications/domain/usecases/unregister_this_device.dart';
import '../../features/notifications/presentation/bloc/push_cubit.dart';
import '../constants/api_constants.dart';
import '../network/api_client.dart';
import '../network/session_store.dart';
import '../push/firebase_push_messaging.dart';
import '../push/push_messaging.dart';

/// The service locator: `sl<GetJobs>()` hands back the one the app was wired with.
final sl = GetIt.instance;

/// Wires the whole app, from the outside world in. Called once from `main`.
Future<void> initDependencies() async {
  //! External
  sl.registerLazySingleton<http.Client>(http.Client.new);
  sl.registerLazySingleton<SessionStore>(SecureSessionStore.new);
  sl.registerLazySingleton(
    () => ApiClient(baseUrl: apiUrl, session: sl(), client: sl()),
  );
  sl.registerLazySingleton<PushMessaging>(FirebasePushMessaging.new);

  //! Data sources
  sl.registerLazySingleton<AuthRemoteDataSource>(
    () => AuthRemoteDataSourceImpl(client: sl()),
  );
  sl.registerLazySingleton<JobsRemoteDataSource>(
    () => JobsRemoteDataSourceImpl(client: sl()),
  );
  sl.registerLazySingleton<FactsRemoteDataSource>(
    () => FactsRemoteDataSourceImpl(client: sl()),
  );
  sl.registerLazySingleton<DevicesRemoteDataSource>(
    () => DevicesRemoteDataSourceImpl(client: sl()),
  );

  //! Repositories
  sl.registerLazySingleton<AuthRepository>(
    () => AuthRepositoryImpl(remote: sl()),
  );
  sl.registerLazySingleton<JobsRepository>(
    () => JobsRepositoryImpl(remote: sl()),
  );
  sl.registerLazySingleton<FactsRepository>(
    () => FactsRepositoryImpl(remote: sl()),
  );
  sl.registerLazySingleton<DevicesRepository>(
    () => DevicesRepositoryImpl(remote: sl()),
  );

  registerUseCasesAndBlocs();
}

/// Everything above the repositories. Split out so widget tests can register mocked
/// repositories and still get the real use cases and blocs.
void registerUseCasesAndBlocs() {
  //! Use cases
  sl.registerLazySingleton(() => GetCurrentUser(sl()));
  sl.registerLazySingleton(() => Login(sl()));
  sl.registerLazySingleton(() => Logout(sl()));
  sl.registerLazySingleton(() => WatchSessionExpired(sl()));
  sl.registerLazySingleton(() => GetJobs(sl()));
  sl.registerLazySingleton(() => GetJob(sl()));
  sl.registerLazySingleton(() => UpdateJobStatus(sl()));
  sl.registerLazySingleton(() => GetFacts(sl()));
  sl.registerLazySingleton(() => RegisterDevice(sl()));
  sl.registerLazySingleton(
    () => UnregisterThisDevice(messaging: sl(), repository: sl()),
  );

  //! Blocs
  // One AuthBloc for the whole app: the router listens to it.
  sl.registerLazySingleton(
    () => AuthBloc(
      getCurrentUser: sl(),
      login: sl(),
      logout: sl(),
      watchSessionExpired: sl(),
      unregisterDevice: sl(),
    ),
    dispose: (bloc) => bloc.close(),
  );
  // One for the whole app: main.dart starts it, JobHuntApp reacts to it.
  sl.registerLazySingleton(
    () => PushCubit(messaging: sl(), registerDevice: sl()),
    dispose: (cubit) => cubit.close(),
  );
  // A new BoardBloc each time the board opens; BlocProvider closes it.
  sl.registerFactory(() => BoardBloc(getJobs: sl(), updateJobStatus: sl()));
  // One cubit per job page: `sl<JobDetailCubit>(param1: id)`.
  sl.registerFactoryParam<JobDetailCubit, String, void>(
    (id, _) => JobDetailCubit(
      getJob: sl(),
      getFacts: sl(),
      updateJobStatus: sl(),
      jobId: id,
    ),
  );
}
