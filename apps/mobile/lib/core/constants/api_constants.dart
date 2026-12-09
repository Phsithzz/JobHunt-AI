/// Where the web app runs. The app calls `<apiUrl>/api/...`, which the web app's `proxy.ts`
/// forwards to the api, the same way the browser does.
///
/// `10.0.2.2` is the Android emulator's name for the computer it runs on. On a real phone, pass
/// the computer's address: `flutter run --dart-define=API_URL=http://192.168.1.20:3000`.
const apiUrl = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:3000',
);

abstract final class ApiPaths {
  static const me = '/api/auth/me';
  static const login = '/api/auth/login';
  static const logout = '/api/auth/logout';
  static const refresh = '/api/auth/refresh';
  static const jobs = '/api/jobs';
  static const facts = '/api/facts';
  static const devices = '/api/devices';

  static String job(String id) => '/api/jobs/${Uri.encodeComponent(id)}';
}
