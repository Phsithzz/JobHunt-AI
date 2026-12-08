import '../../domain/entities/user.dart';

class UserModel extends User {
  const UserModel({required super.id, required super.email});

  /// Reads the api's `{user: {id, email}}` (`authResponseSchema` in `packages/shared`).
  factory UserModel.fromJson(Object? json) {
    if (json case {'user': {'id': String id, 'email': String email}}) {
      return UserModel(id: id, email: email);
    }
    throw const FormatException('user');
  }
}
