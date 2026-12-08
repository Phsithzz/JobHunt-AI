import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/features/jobs/data/datasources/jobs_remote_data_source.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/memory_session_store.dart';

void main() {
  late List<http.Request> requests;
  late JobsRemoteDataSourceImpl remote;

  setUp(() {
    requests = [];
    remote = JobsRemoteDataSourceImpl(
      client: ApiClient(
        baseUrl: 'http://test.local',
        session: MemorySessionStore(),
        client: MockClient((request) async {
          requests.add(request);
          final body = request.url.path == '/api/jobs'
              ? [jobJson()]
              : jobJson(status: 'APPLIED');
          return http.Response.bytes(utf8.encode(jsonEncode(body)), 200);
        }),
      ),
    );
  });

  test('getJobs reads GET /api/jobs', () async {
    final jobs = await remote.getJobs();
    expect(requests.single.method, 'GET');
    expect(requests.single.url.path, '/api/jobs');
    expect(jobs.single.id, 'job-1');
  });

  test('getJob reads GET /api/jobs/<id>', () async {
    await remote.getJob('job-1');
    expect(requests.single.method, 'GET');
    expect(requests.single.url.path, '/api/jobs/job-1');
  });

  test('updateJobStatus sends PATCH with the status, id encoded', () async {
    final job = await remote.updateJobStatus('a/b', JobStatus.applied);
    expect(requests.single.method, 'PATCH');
    expect(requests.single.url.toString(), 'http://test.local/api/jobs/a%2Fb');
    expect(requests.single.body, '{"status":"APPLIED"}');
    expect(job.status, JobStatus.applied);
  });
}
