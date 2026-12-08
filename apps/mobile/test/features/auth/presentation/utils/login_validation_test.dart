import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/features/auth/presentation/utils/login_validation.dart';

void main() {
  test('validateEmail', () {
    expect(validateEmail(null), 'Enter a valid email address');
    expect(validateEmail(''), 'Enter a valid email address');
    expect(validateEmail('ann@example'), 'Enter a valid email address');
    expect(validateEmail('ann example.com'), 'Enter a valid email address');
    expect(validateEmail(' Ann@Example.com '), isNull);
    expect(validateEmail('ann.lee+jobs@mail.example.co.th'), isNull);
  });

  test('validatePassword', () {
    expect(validatePassword(null), 'Enter your password');
    expect(validatePassword(''), 'Enter your password');
    expect(validatePassword('x' * 129), 'Use at most 128 characters');
    expect(validatePassword('x' * 128), isNull);
    expect(validatePassword('x'), isNull);
  });
}
