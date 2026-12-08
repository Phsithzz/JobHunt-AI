import '../repositories/auth_repository.dart';

/// A stream rather than a `Future<Either>`, so it does not implement `UseCase`.
class WatchSessionExpired {
  WatchSessionExpired(this.repository);

  final AuthRepository repository;

  Stream<void> call() => repository.sessionExpired;
}
