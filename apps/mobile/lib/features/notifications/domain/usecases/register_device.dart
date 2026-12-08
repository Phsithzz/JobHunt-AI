import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../repositories/devices_repository.dart';

/// Tells the api this phone wants the user's interview reminders.
class RegisterDevice implements UseCase<void, DeviceParams> {
  RegisterDevice(this.repository);

  final DevicesRepository repository;

  @override
  Future<Either<Failure, void>> call(DeviceParams params) =>
      repository.register(params.token);
}

class DeviceParams extends Equatable {
  const DeviceParams(this.token);

  final String token;

  @override
  List<Object?> get props => [token];
}
