import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';
import 'package:jobhunt_mobile/features/notifications/data/datasources/devices_remote_data_source.dart';

import '../../../../support/memory_session_store.dart';

void main() {
  late List<http.Request> requests;
  late int status;

  DevicesRemoteDataSource source() => DevicesRemoteDataSourceImpl(
    client: ApiClient(
      baseUrl: 'http://test.local',
      session: MemorySessionStore(),
      client: MockClient((request) async {
        requests.add(request);
        return http.Response('', status);
      }),
    ),
  );

  setUp(() {
    requests = [];
    status = 204;
  });

  test('register PUTs the token to /api/devices', () async {
    await source().register('fid-a');
    expect(requests.single.method, 'PUT');
    expect(requests.single.url.path, '/api/devices');
    expect(jsonDecode(requests.single.body), {'token': 'fid-a'});
  });

  test('unregister DELETEs the token at /api/devices', () async {
    await source().unregister('fid-a');
    expect(requests.single.method, 'DELETE');
    expect(requests.single.url.path, '/api/devices');
    expect(jsonDecode(requests.single.body), {'token': 'fid-a'});
  });

  test('a refused request throws', () async {
    status = 400;
    await expectLater(source().register('fid-a'), throwsA(isA<ApiException>()));
  });
}
