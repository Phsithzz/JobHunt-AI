import '../../../../core/constants/api_constants.dart';
import '../../../../core/network/api_client.dart';
import '../models/user_model.dart';

/// Talks to the api. Throws `ApiException`; the repository turns it into a `Failure`.
abstract class AuthRemoteDataSource {
  Future<UserModel> getMe();
  Future<UserModel> login({required String email, required String password});
  Future<void> logout();
  Stream<void> get sessionExpired;
}

class AuthRemoteDataSourceImpl implements AuthRemoteDataSource {
  AuthRemoteDataSourceImpl({required this.client});

  final ApiClient client;

  @override
  Future<UserModel> getMe() =>
      client.request('GET', ApiPaths.me, parse: UserModel.fromJson);

  /// The answer's `Set-Cookie` lines are the session; [ApiClient] saves them.
  @override
  Future<UserModel> login({required String email, required String password}) =>
      client.request(
        'POST',
        ApiPaths.login,
        body: {'email': email, 'password': password},
        parse: UserModel.fromJson,
      );

  @override
  Future<void> logout() async {
    try {
      await client.request('POST', ApiPaths.logout, parse: (_) {});
    } finally {
      await client.clearSession();
    }
  }

  @override
  Stream<void> get sessionExpired => client.sessionExpired;
}
