import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';

void main() {
  test('no connection is a NetworkFailure with the same message', () {
    expect(
      failureFrom(
        const ApiException(
          ApiErrorKind.network,
          'Could not reach JobHunt at http://test.local.',
        ),
      ),
      const NetworkFailure('Could not reach JobHunt at http://test.local.'),
    );
  });

  test('a timeout is a NetworkFailure', () {
    expect(
      failureFrom(
        const ApiException(
          ApiErrorKind.timeout,
          'The server took too long to answer.',
        ),
      ),
      const NetworkFailure('The server took too long to answer.'),
    );
  });

  test('a 401 is an AuthFailure', () {
    expect(
      failureFrom(
        const ApiException(
          ApiErrorKind.http,
          'Invalid email or password',
          status: 401,
        ),
      ),
      const AuthFailure('Invalid email or password'),
    );
  });

  test('a 404 is a NotFoundFailure', () {
    expect(
      failureFrom(
        const ApiException(ApiErrorKind.http, 'Job not found', status: 404),
      ),
      const NotFoundFailure('Job not found'),
    );
  });

  test('a 429 is a RateLimitFailure with its own message', () {
    final failure = failureFrom(
      const ApiException(ApiErrorKind.http, 'ThrottlerException', status: 429),
    );
    expect(failure, isA<RateLimitFailure>());
    expect(failure.message, 'Too many attempts. Try again in a minute.');
    expect(failure.statusCode, 429);
  });

  test('another status is a ServerFailure that keeps the status', () {
    expect(
      failureFrom(
        const ApiException(
          ApiErrorKind.http,
          'The server is not responding. Please try again.',
          status: 503,
        ),
      ),
      const ServerFailure(
        'The server is not responding. Please try again.',
        statusCode: 503,
      ),
    );
  });

  test('an unexpected answer is a ServerFailure', () {
    expect(
      failureFrom(
        const ApiException(
          ApiErrorKind.invalidResponse,
          'The server sent an unexpected response.',
          status: 200,
        ),
      ),
      const ServerFailure('The server sent an unexpected response.'),
    );
  });

  test('anything else is a generic ServerFailure', () {
    expect(
      failureFrom(StateError('x')),
      const ServerFailure('Something went wrong. Please try again.'),
    );
  });
}
