import 'package:equatable/equatable.dart';

import '../network/api_exception.dart';

/// What a repository returns on the left of an `Either` when something went wrong.
///
/// The data layer throws [ApiException]; repositories catch it and hand the blocs a [Failure]
/// instead, so the blocs never deal with HTTP. The UI shows [message].
abstract class Failure extends Equatable {
  const Failure(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  List<Object?> get props => [message, statusCode];
}

/// The api could not be reached, or did not answer in time.
class NetworkFailure extends Failure {
  const NetworkFailure(super.message);
}

/// A 401: wrong password, or no session.
class AuthFailure extends Failure {
  const AuthFailure(super.message) : super(statusCode: 401);
}

class NotFoundFailure extends Failure {
  const NotFoundFailure(super.message) : super(statusCode: 404);
}

/// A 429 from the api's rate limits.
class RateLimitFailure extends Failure {
  const RateLimitFailure()
    : super('Too many attempts. Try again in a minute.', statusCode: 429);
}

/// Any other error answer, an answer the app cannot read, or a bug.
class ServerFailure extends Failure {
  const ServerFailure(super.message, {super.statusCode});
}

/// The one place that decides which [Failure] an error becomes.
Failure failureFrom(Object error) {
  if (error is! ApiException) {
    return const ServerFailure('Something went wrong. Please try again.');
  }
  return switch (error.kind) {
    ApiErrorKind.network ||
    ApiErrorKind.timeout => NetworkFailure(error.message),
    ApiErrorKind.invalidResponse => ServerFailure(error.message),
    ApiErrorKind.http => switch (error.status) {
      401 => AuthFailure(error.message),
      404 => NotFoundFailure(error.message),
      429 => const RateLimitFailure(),
      _ => ServerFailure(error.message, statusCode: error.status),
    },
  };
}
