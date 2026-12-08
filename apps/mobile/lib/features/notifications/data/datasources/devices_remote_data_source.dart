import '../../../../core/constants/api_constants.dart';
import '../../../../core/network/api_client.dart';

abstract class DevicesRemoteDataSource {
  Future<void> register(String token);
  Future<void> unregister(String token);
}

class DevicesRemoteDataSourceImpl implements DevicesRemoteDataSource {
  DevicesRemoteDataSourceImpl({required this.client});

  final ApiClient client;

  @override
  Future<void> register(String token) => client.request(
    'PUT',
    ApiPaths.devices,
    body: {'token': token},
    parse: (_) {},
  );

  @override
  Future<void> unregister(String token) => client.request(
    'DELETE',
    ApiPaths.devices,
    body: {'token': token},
    parse: (_) {},
  );
}
