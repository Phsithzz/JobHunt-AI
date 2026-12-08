// The checks the sign-in form runs before it calls the api, with the same messages as
// `loginSchema` in `packages/shared/src/auth.ts`.

// The same pattern Zod 4 uses for z.email().
final _emailPattern = RegExp(
  r"^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$",
);

String? validateEmail(String? value) {
  final email = (value ?? '').trim().toLowerCase();
  if (email.length > 254 || !_emailPattern.hasMatch(email)) {
    return 'Enter a valid email address';
  }
  return null;
}

String? validatePassword(String? value) {
  if (value == null || value.isEmpty) return 'Enter your password';
  if (value.length > 128) return 'Use at most 128 characters';
  return null;
}
