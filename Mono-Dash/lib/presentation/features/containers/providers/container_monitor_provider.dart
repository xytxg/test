import 'dart:async';
import 'package:flutter/widgets.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import '../../../../data/repositories_impl/container_repository_impl.dart';
import '../models/container_monitor_state.dart';

part 'container_monitor_provider.g.dart';

@Riverpod(dependencies: [containerRepository])
class ContainerMonitor extends _$ContainerMonitor {
  Timer? _timer;
  bool _fetching = false;
  bool _disposed = false;
  int _generation = 0;

  @override
  ContainerMonitorState build(String containerId) {
    _disposed = false;
    _fetching = false;
    _generation++;
    _startPolling(2);

    ref.onDispose(() {
      _disposed = true;
      _generation++;
      _timer?.cancel();
    });

    final generation = _generation;
    Future.microtask(() { if (!_disposed && generation == _generation) _fetchStats(); });

    return const ContainerMonitorState();
  }

  void _startPolling(int seconds) {
    _timer?.cancel();
    _timer = Timer.periodic(Duration(seconds: seconds), (_) => _fetchStats());
  }

  Future<void> _fetchStats() async {
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    if (_disposed || _fetching || (lifecycle != null && lifecycle != AppLifecycleState.resumed)) return;
    final generation = _generation;
    _fetching = true;
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      if (_disposed || generation != _generation) return;
      final stats = await repo.getContainerStats(containerId);

      if (_disposed || generation != _generation) return;
      final newHistory = [...state.history, stats];
      if (newHistory.length > 30) {
        newHistory.removeAt(0);
      }

      state = state.copyWith(
        history: newHistory,
        isLoading: false,
        totalPointsCount: state.totalPointsCount + 1,
        clearError: true,
      );
    } catch (e) {
      if (!_disposed && generation == _generation) {
        state = state.copyWith(error: e.toString(), isLoading: false);
      }
    } finally {
      if (generation == _generation) _fetching = false;
    }
  }

  void setInterval(int seconds) {
    if (seconds < 1 || seconds > 3600 || state.intervalSeconds == seconds) return;
    state = state.copyWith(intervalSeconds: seconds);
    _startPolling(seconds);
  }
}
