import 'package:flutter_test/flutter_test.dart';
import 'package:mono_dash/presentation/features/containers/models/container_monitor_state.dart';

void main() {
  test('successful refresh clears a previous error', () {
    const failed = ContainerMonitorState(error: 'offline', isLoading: false);
    expect(failed.copyWith(clearError: true).error, isNull);
    expect(failed.copyWith(intervalSeconds: 5).error, 'offline');
  });
}
