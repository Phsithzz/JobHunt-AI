// Small helpers for reading JSON by hand. Each throws FormatException when the value has the
// wrong shape; ApiClient turns that into "The server sent an unexpected response."

List<String> stringList(Object? value) => switch (value) {
  List<Object?> list => [
    for (final item in list)
      item is String ? item : throw const FormatException('Expected strings'),
  ],
  _ => throw const FormatException('Expected a list'),
};

List<Object?> jsonList(Object? value) => switch (value) {
  List<Object?> list => list,
  _ => throw const FormatException('Expected a list'),
};

DateTime dateTime(Object? value) => switch (value) {
  String text => DateTime.parse(text),
  _ => throw const FormatException('Expected a date'),
};

DateTime? optionalDateTime(Object? value) =>
    value == null ? null : dateTime(value);
