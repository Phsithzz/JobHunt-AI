enum ApiErrorKind {
  /// The api answered with an error status.
  http,

  /// The request never reached the api (computer off, wrong address, no Wi-Fi).
  network,

  /// The api did not answer in time.
  timeout,

  /// The api answered, but not with the JSON the app expects.
  invalidResponse,
}

/// What the data layer throws. Repositories turn it into a `Failure` for the blocs.
class ApiException implements Exception {
  const ApiException(this.kind, this.message, {this.status = 0});

  final ApiErrorKind kind;
  final String message;

  /// The HTTP status, or 0 when there was no answer.
  final int status;

  @override
  String toString() => 'ApiException($kind, $status, $message)';
}

/// The message to show for an error answer, like `messageFrom` in `apps/web/src/lib/api/core.ts`:
/// Nest sends `{message: string}`, or `{message: string[]}` for validation errors.
String messageFrom(Object? body, int status) {
  final message = switch (body) {
    {'message': final String message} => message,
    {'message': [final String first, ...]} => first,
    _ => null,
  };
  if (message != null) return message;
  // No message from the api: usually the proxy answering for an api that is down.
  if (status >= 500) return 'The server is not responding. Please try again.';
  return 'Request failed ($status)';
}
