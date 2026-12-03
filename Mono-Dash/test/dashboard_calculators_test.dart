import 'package:flutter_test/flutter_test.dart';
import 'package:mono_dash/presentation/features/dashboard/models/speed_point.dart';
import 'package:mono_dash/presentation/features/dashboard/models/dashboard_view_state.dart';
import 'package:mono_dash/presentation/features/dashboard/utils/dashboard_calculators.dart';

void main() {
  test('history stays bounded and strictly chronological across clock changes', () {
    final now = DateTime.utc(2026, 1, 1);
    var history = <SpeedPoint>[];
    for (var i = 0; i < 10000; i++) {
      final time = now.add(Duration(milliseconds: i));
      history = NetworkSpeedSeries.appendPoint(history, SpeedPoint(1, time), time);
    }
    expect(history.length, lessThanOrEqualTo(150));
    final reset = now.add(const Duration(seconds: 2));
    history = NetworkSpeedSeries.appendPoint(history, SpeedPoint(0, reset), reset);
    expect(history.last.time, reset);
    for (var i = 1; i < history.length; i++) {
      expect(history[i].time.isAfter(history[i - 1].time), isTrue);
    }
  });
  test('invalid and negative network rates do not enter charts', () {
    final now = DateTime.utc(2026, 1, 1);
    final result = NetworkSpeedSeries.appendWithGapCheck(
      downloadHistory: [], uploadHistory: [],
      downloadSpeed: double.nan, uploadSpeed: -1, now: now,
    );
    expect(result.download.last.value, 0);
    expect(result.upload.last.value, 0);
  });
  test('invalid elapsed time cannot produce invalid disk rates', () {
    final current = DashboardViewState.dummy().dashboard.current;
    for (final seconds in [0.0, -1.0, double.nan, double.infinity]) {
      final result = DiskIoRateCalculator.calculate(current, current, seconds);
      expect(result.readBytesPerSecond, 0);
      expect(result.writeBytesPerSecond, 0);
      expect(result.latencyMs, 0);
    }
  });
}
