import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';

/// This phone's registration for interview reminders.
abstract class DevicesRepository {
  Future<Either<Failure, void>> register(String token);
  Future<Either<Failure, void>> unregister(String token);
}
