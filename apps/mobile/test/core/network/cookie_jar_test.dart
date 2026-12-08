import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/network/cookie_jar.dart';

// The lines Express sends for a login, attributes and all.
const access =
    'access_token=jwt.a.b; Max-Age=900; Path=/; Expires=Tue, 08 Dec 2026 12:49:56 GMT; HttpOnly; SameSite=Lax';
const refresh =
    'refresh_token=r1; Max-Age=604800; Path=/; Expires=Tue, 15 Dec 2026 12:34:56 GMT; HttpOnly; SameSite=Lax';
final now = DateTime.utc(2026, 12, 8, 12, 34, 56);

void main() {
  test('keeps name and value, ignores the attributes', () {
    final jar = CookieJar();
    expect(jar.apply([access, refresh], now: now), isTrue);
    expect(jar.cookies, {'access_token': 'jwt.a.b', 'refresh_token': 'r1'});
    expect(jar.header, 'access_token=jwt.a.b; refresh_token=r1');
  });

  test('an Expires in the past deletes the cookie', () {
    final jar = CookieJar({'access_token': 'old', 'refresh_token': 'r1'});
    expect(
      jar.apply([
        'access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      ], now: now),
      isTrue,
    );
    expect(jar.cookies, {'refresh_token': 'r1'});
  });

  test('Max-Age=0 deletes the cookie', () {
    final jar = CookieJar({'access_token': 'a1', 'refresh_token': 'r1'});
    expect(jar.apply(['refresh_token=; Max-Age=0; Path=/'], now: now), isTrue);
    expect(jar.cookies, {'access_token': 'a1'});
  });

  test('a value replaces the old one', () {
    final jar = CookieJar({'refresh_token': 'r1'});
    expect(jar.apply(['refresh_token=r2; Path=/'], now: now), isTrue);
    expect(jar.cookies, {'refresh_token': 'r2'});
  });

  test('same values report no change', () {
    final jar = CookieJar();
    jar.apply([access], now: now);
    expect(jar.apply([access], now: now), isFalse);
  });

  test('header is null when empty', () {
    expect(CookieJar().header, isNull);
  });

  test('a line without "=" is ignored', () {
    final jar = CookieJar({'refresh_token': 'r1'});
    expect(jar.apply(['garbage'], now: now), isFalse);
    expect(jar.cookies, {'refresh_token': 'r1'});
  });

  test('clear empties the jar', () {
    final jar = CookieJar({'refresh_token': 'r1'});
    jar.clear();
    expect(jar.cookies, isEmpty);
  });

  test('cookies cannot be changed from outside', () {
    final jar = CookieJar({'refresh_token': 'r1'});
    expect(() => jar.cookies['x'] = 'y', throwsUnsupportedError);
  });
}
