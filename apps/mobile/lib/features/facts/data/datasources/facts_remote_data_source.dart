import '../../../../core/constants/api_constants.dart';
import '../../../../core/network/api_client.dart';
import '../models/fact_model.dart';

/// Talks to the api. Throws `ApiException`; the repository turns it into a `Failure`.
abstract class FactsRemoteDataSource {
  Future<List<FactModel>> getFacts();
}

class FactsRemoteDataSourceImpl implements FactsRemoteDataSource {
  FactsRemoteDataSourceImpl({required this.client});

  final ApiClient client;

  @override
  Future<List<FactModel>> getFacts() =>
      client.request('GET', ApiPaths.facts, parse: FactModel.listFromJson);
}
