import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/features/facts/data/datasources/facts_remote_data_source.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/memory_session_store.dart';

void main() {
  test('getFacts reads GET /api/facts', () async {
    final requests = <http.Request>[];
    final client = ApiClient(
      baseUrl: 'http://test.local',
      session: MemorySessionStore(),
      client: MockClient((request) async {
        requests.add(request);
        return http.Response(jsonEncode([factJson()]), 200);
      }),
    );
    final facts = await FactsRemoteDataSourceImpl(client: client).getFacts();
    expect(requests.single.method, 'GET');
    expect(requests.single.url.path, '/api/facts');
    expect(facts.single.project, 'Recipe App');
  });
}
