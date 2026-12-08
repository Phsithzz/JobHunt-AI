import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../errors/failures.dart';

/// One thing the app can do, such as "get the jobs" or "sign in".
///
/// Blocs depend on use cases, never on repositories directly. Call it like a function:
/// `await getJobs(const NoParams())`.
abstract class UseCase<T, Params> {
  Future<Either<Failure, T>> call(Params params);
}

/// For use cases that need no input.
class NoParams extends Equatable {
  const NoParams();

  @override
  List<Object?> get props => [];
}
