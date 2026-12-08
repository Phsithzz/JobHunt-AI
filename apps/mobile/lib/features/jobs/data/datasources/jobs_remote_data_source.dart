import '../../../../core/constants/api_constants.dart';
import '../../../../core/network/api_client.dart';
import '../../domain/entities/job.dart';
import '../models/job_model.dart';

/// Talks to the api. Throws `ApiException`; the repository turns it into a `Failure`.
abstract class JobsRemoteDataSource {
  Future<List<JobModel>> getJobs();
  Future<JobModel> getJob(String id);
  Future<JobModel> updateJobStatus(String id, JobStatus status);
}

class JobsRemoteDataSourceImpl implements JobsRemoteDataSource {
  JobsRemoteDataSourceImpl({required this.client});

  final ApiClient client;

  @override
  Future<List<JobModel>> getJobs() =>
      client.request('GET', ApiPaths.jobs, parse: JobModel.listFromJson);

  @override
  Future<JobModel> getJob(String id) =>
      client.request('GET', ApiPaths.job(id), parse: JobModel.fromJson);

  @override
  Future<JobModel> updateJobStatus(String id, JobStatus status) =>
      client.request(
        'PATCH',
        ApiPaths.job(id),
        body: {'status': status.apiValue},
        parse: JobModel.fromJson,
      );
}
