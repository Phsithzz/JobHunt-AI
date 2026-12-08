import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/push/push_messaging.dart';
import '../../../../core/usecase/usecase.dart';
import '../repositories/devices_repository.dart';

/// Stops reminders on this phone, on sign-out. Asks the api to forget the phone's push id (it
/// needs the session, so this runs before the sign-out), then unregisters the phone from FCM, so
/// even when the api could not be told (offline) nothing sent to the old id arrives. Never fails.
class UnregisterThisDevice implements UseCase<void, NoParams> {
  UnregisterThisDevice({required this.messaging, required this.repository});

  final PushMessaging messaging;
  final DevicesRepository repository;

  @override
  Future<Either<Failure, void>> call(NoParams params) async {
    final id = messaging.currentId;
    if (id != null) await repository.unregister(id);
    await messaging.unregister();
    return const Right(null);
  }
}
