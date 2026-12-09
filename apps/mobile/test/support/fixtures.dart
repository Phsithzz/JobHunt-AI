// Invented data only: no real job post or fact ever goes in a test.

Map<String, Object?> factJson({
  String id = 'fact-1',
  String project = 'Recipe App',
}) => {
  'id': id,
  'project': project,
  'statement': 'Built the Recipe App screens in Flutter.',
  'source': 'https://example.com/recipe-app',
  'tags': ['Flutter'],
  'createdAt': '2026-11-01T09:00:00.000Z',
  'updatedAt': '2026-11-02T09:00:00.000Z',
};

Map<String, Object?> jobJson({
  String id = 'job-1',
  String? title = 'Flutter Developer',
  String status = 'SAVED',
  String extractionStatus = 'DONE',
  bool withMatch = true,
  String? interviewAt,
}) => {
  'id': id,
  'title': title,
  'company': 'Acme Co., Ltd.',
  'sourceUrl': 'https://example.com/jobs/1',
  'rawText': 'We are hiring a Flutter developer to build our mobile app.',
  'salaryMin': 25000,
  'salaryMax': 35000,
  'status': status,
  'appliedAt': null,
  'interviewAt': interviewAt,
  'notes': null,
  'createdAt': '2026-12-01T09:00:00.000Z',
  'updatedAt': '2026-12-02T10:30:00.000Z',
  'extractionStatus': extractionStatus,
  'extraction': {
    'title': 'Flutter Developer',
    'company': 'Acme Co., Ltd.',
    'seniority': 'junior',
    'employmentType': 'full-time',
    'yearsOfExperienceMin': 2,
    'yearsOfExperienceMax': 4,
    'salary': {
      'min': 25000,
      'max': 35000,
      'currency': 'THB',
      'period': 'month',
    },
    'location': 'Bangkok',
    'workMode': 'hybrid',
    'requiredSkills': ['Flutter', 'Dart', 'การทดสอบ'],
    'preferredSkills': ['Firebase'],
  },
  'extractionError': null,
  'extractedAt': '2026-12-02T10:00:00.000Z',
  'extractionStale': false,
  'matchStatus': withMatch ? 'DONE' : 'NONE',
  'match': withMatch
      ? {
          'score': 72,
          'required': {'matched': 4, 'total': 6},
          'preferred': {'matched': 1, 'total': 2},
          'skills': [
            {
              'skill': 'Flutter',
              'kind': 'required',
              'factIds': ['fact-1'],
              'reason': 'Recipe App uses Flutter.',
            },
            {
              'skill': 'Kotlin',
              'kind': 'required',
              'factIds': <String>[],
              'reason': null,
            },
          ],
          'recommendedProjects': [
            {'project': 'Recipe App', 'skills': 3},
          ],
          'rejectedCitations': 0,
        }
      : null,
  'matchError': null,
  'matchedAt': withMatch ? '2026-12-02T10:05:00.000Z' : null,
  'matchStale': false,
};
