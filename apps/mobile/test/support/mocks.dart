import 'package:jobhunt_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:jobhunt_mobile/features/facts/domain/repositories/facts_repository.dart';
import 'package:jobhunt_mobile/features/jobs/domain/repositories/jobs_repository.dart';
import 'package:jobhunt_mobile/features/notifications/domain/repositories/devices_repository.dart';
import 'package:mocktail/mocktail.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockJobsRepository extends Mock implements JobsRepository {}

class MockFactsRepository extends Mock implements FactsRepository {}

class MockDevicesRepository extends Mock implements DevicesRepository {}
