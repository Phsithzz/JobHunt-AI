import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/push/push_messaging.dart';
import '../../domain/usecases/register_device.dart';

part 'push_state.dart';

/// Interview reminders on this phone. One for the whole app: [start] runs at launch, the app
/// calls [signedIn] and [signedOut] as the session changes, and reacts to [PushState].
/// (Sign-out itself unregisters the phone: see `UnregisterThisDevice` in `AuthBloc`.)
class PushCubit extends Cubit<PushState> {
  PushCubit({required this._messaging, required this._registerDevice})
    : super(const PushState());

  final PushMessaging _messaging;
  final RegisterDevice _registerDevice;
  final _subscriptions = <StreamSubscription<Object?>>[];
  Future<bool>? _starting;
  bool _signedIn = false;

  /// Starts Firebase once and listens for notices and taps. Safe to call again.
  Future<bool> start() => _starting ??= _start();

  Future<bool> _start() async {
    final available = await _messaging.start();
    if (!available || isClosed) return false;
    emit(_copy(available: true));
    _subscriptions
      ..add(
        _messaging.foregroundNotices.listen(
          (notice) => emit(_copy(notice: () => notice)),
        ),
      )
      ..add(
        _messaging.openedJobs.listen(
          (jobId) => emit(_copy(openJobId: () => jobId)),
        ),
      )
      // FCM can reset the phone's registration; the api needs the new id.
      ..add(
        _messaging.idChanges.listen((id) {
          if (_signedIn) _registerDevice(DeviceParams(id));
        }),
      );
    return true;
  }

  /// After sign-in (also at launch with a saved session): ask to show notifications, then
  /// register this phone with the api. A failed registration is tried again at the next launch.
  Future<void> signedIn() async {
    _signedIn = true;
    if (!await start()) return;
    if (!await _messaging.requestPermission()) return;
    final id = await _messaging.register();
    if (id != null && _signedIn) await _registerDevice(DeviceParams(id));
  }

  void signedOut() => _signedIn = false;

  void noticeShown() => emit(_copy(notice: () => null));

  void jobOpened() => emit(_copy(openJobId: () => null));

  PushState _copy({
    bool? available,
    PushNotice? Function()? notice,
    String? Function()? openJobId,
  }) => PushState(
    available: available ?? state.available,
    notice: notice == null ? state.notice : notice(),
    openJobId: openJobId == null ? state.openJobId : openJobId(),
  );

  @override
  Future<void> close() async {
    for (final subscription in _subscriptions) {
      await subscription.cancel();
    }
    return super.close();
  }
}
