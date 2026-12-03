import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../../data/repositories_impl/dashboard_repository_impl.dart';
import '../../../../domain/entities/dashboard.dart';
import '../models/dashboard_view_state.dart';
import '../models/disk_io_rate.dart';
import '../utils/dashboard_calculators.dart';

export '../models/dashboard_view_state.dart';
export '../models/disk_io_rate.dart';
export '../models/speed_point.dart';

part 'dashboard_provider.g.dart';

/// 仪表盘数据加载器，依赖当前激活服务器。
///
/// - 首次 build：拉取监控选项与 base/current，初始化历史序列。
/// - 可见时刷新：由 DashboardPage 在概览 Tab 可见时每秒触发一次 current。
/// - 下拉刷新：直接拉一次 current，不清空旧数据（避免图表闪白）。
/// - 出错恢复：`state` 无值时，`refresh()` 会触发 provider 重建。
@Riverpod(dependencies: [dashboardRepository])
class DashboardController extends _$DashboardController {
  static const _minPointInterval = Duration(milliseconds: 500);

  bool _refreshingCurrent = false;
  bool _refreshingBase = false;
  bool _refreshPending = false;
  bool _disposed = false;
  int _selectionRevision = 0;
  int _generation = 0;
  DashboardCurrent? _rateBaseline;
  DateTime? _rateBaselineTime;
  DateTime? _lastDataPointTime;

  @override
  Future<DashboardViewState> build() async {
    _disposed = false;
    final generation = ++_generation;
    _refreshingBase = false;
    _refreshingCurrent = false;
    _refreshPending = false;
    _rateBaseline = null;
    _rateBaselineTime = null;
    ref.onDispose(() { _disposed = true; _generation++; });
    final repo = await ref.watch(dashboardRepositoryProvider.future);
    final options = await Future.wait([
      _loadOptions(repo.getMonitorIoOptions),
      _loadOptions(repo.getMonitorNetOptions),
    ]);
    final ioOptions = options[0];
    final netOptions = options[1];
    final selectedIoOption = ioOptions.first;
    final selectedNetOption = netOptions.first;
    final dashboard = await repo.getDashboard(
      ioOption: selectedIoOption,
      netOption: selectedNetOption,
    );
    final now = DateTime.now();
    if (generation == _generation && !_disposed) {
      _lastDataPointTime = now;
      _rateBaseline = dashboard.current;
      _rateBaselineTime = now;
    }
    return DashboardViewState(
      dashboard: dashboard,
      downloadHistory: NetworkSpeedSeries.initialHistory(now),
      uploadHistory: NetworkSpeedSeries.initialHistory(now),
      now: now,
      ioOptions: ioOptions,
      netOptions: netOptions,
      selectedIoOption: selectedIoOption,
      selectedNetOption: selectedNetOption,
      ioRate: const DiskIoRate.zero(),
      lastFetchMs: 0,
    );
  }

  /// 下拉刷新。
  ///
  /// - 有旧数据时：静默拉取新 current，图表继续展示旧历史以避免闪白。
  /// - 无旧数据（首次加载失败）时：触发 provider 重建，让用户能从错误中恢复。
  Future<void> refresh() async {
    if (!state.hasValue) {
      ref.invalidateSelf();
      await future;
      return;
    }
    await refreshCurrent();
  }

  /// 手动刷新基础信息。
  Future<void> refreshBase() async {
    if (_refreshingBase || !state.hasValue) return;

    _refreshingBase = true;
    final previous = state.requireValue;
    final revision = _selectionRevision;
    final generation = _generation;
    try {
      final repo = await ref.read(dashboardRepositoryProvider.future);
      final base = await repo.getDashboardBase(
        ioOption: previous.selectedIoOption,
        netOption: previous.selectedNetOption,
      );
      if (_disposed || generation != _generation || revision != _selectionRevision) return;
      final latest = state.valueOrNull;
      if (latest == null) return;
      state = AsyncValue.data(latest.copyWith(
        dashboard: Dashboard(base: base, current: latest.dashboard.current),
      ));
    } catch (error, stack) {
      if (!_disposed && generation == _generation && revision == _selectionRevision && !state.hasValue) {
        state = AsyncValue.error(error, stack);
      }
    } finally {
      if (generation == _generation) _refreshingBase = false;
    }
  }

  /// Keep the last successful sample during transient connection failures.
  Future<void> refreshCurrent() async {
    if (_disposed || !state.hasValue) return;
    if (_refreshingCurrent) return;
    _refreshingCurrent = true;
    final generation = _generation;
    try {
      do {
        _refreshPending = false;
        final previous = state.valueOrNull;
        if (_disposed || generation != _generation || previous == null) return;
        final revision = _selectionRevision;
        try {
          final repo = await ref.read(dashboardRepositoryProvider.future);
          final watch = Stopwatch()..start();
          final current = await repo.getDashboardCurrent(
            ioOption: previous.selectedIoOption,
            netOption: previous.selectedNetOption,
          );
          if (_disposed || generation != _generation) return;
          if (revision != _selectionRevision) continue;
          final latest = state.valueOrNull;
          if (latest == null) return;
          final dashboard = Dashboard(base: latest.dashboard.base, current: current);
          state = AsyncValue.data(
            _buildNextState(latest, dashboard).copyWith(lastFetchMs: watch.elapsedMilliseconds, stale: false),
          );
        } catch (error, stack) {
          if (!_disposed && revision == _selectionRevision && !state.hasValue) {
            state = AsyncValue.error(error, stack);
          }
        }
      } while (_refreshPending && !_disposed && generation == _generation);
    } finally {
      if (generation == _generation) _refreshingCurrent = false;
    }
  }

  Future<void> selectIoOption(String option) async {
    final previous = state.valueOrNull;
    if (previous == null || previous.selectedIoOption == option || !previous.ioOptions.contains(option)) return;

    _selectionRevision++;
    _rateBaseline = null;
    _rateBaselineTime = null;
    _refreshPending = true;
    state = AsyncValue.data(
      previous.copyWith(
        selectedIoOption: option,
        ioRate: const DiskIoRate.zero(),
      ),
    );
    await refreshCurrent();
  }

  Future<void> selectNetOption(String option) async {
    final previous = state.valueOrNull;
    if (previous == null || previous.selectedNetOption == option || !previous.netOptions.contains(option)) return;

    _selectionRevision++;
    _rateBaseline = null;
    _rateBaselineTime = null;
    _refreshPending = true;
    final now = DateTime.now();
    _lastDataPointTime = now;
    state = AsyncValue.data(
      previous.copyWith(
        selectedNetOption: option,
        downloadHistory: NetworkSpeedSeries.initialHistory(now),
        uploadHistory: NetworkSpeedSeries.initialHistory(now),
        now: now,
      ),
    );
    await refreshCurrent();
  }

  DashboardViewState _buildNextState(
    DashboardViewState previous,
    Dashboard dashboard,
  ) {
    final now = DateTime.now();
    final lastPointTime = _lastDataPointTime;
    if (lastPointTime != null) {
      final elapsed = now.difference(lastPointTime);
      // 间隔过短（< 500ms）时只更新数据、不追加采样点，避免图表抖动。
      if (!elapsed.isNegative && elapsed < _minPointInterval) {
        return previous.copyWith(dashboard: dashboard, now: now);
      }
    }

    final previousCurrent = _rateBaseline ?? dashboard.current;
    final baselineTime = _rateBaselineTime;
    final seconds = baselineTime == null ? 0.0 : now.difference(baselineTime).inMicroseconds / 1000000;
    _rateBaseline = dashboard.current;
    _rateBaselineTime = now;
    final downloadSpeed = seconds <= 0
        ? 0.0
        : (dashboard.current.netBytesRecv - previousCurrent.netBytesRecv) /
              seconds;
    final uploadSpeed = seconds <= 0
        ? 0.0
        : (dashboard.current.netBytesSent - previousCurrent.netBytesSent) /
              seconds;
    final ioRate = DiskIoRateCalculator.calculate(
      previousCurrent,
      dashboard.current,
      seconds,
    );

    final historyResult = NetworkSpeedSeries.appendWithGapCheck(
      downloadHistory: previous.downloadHistory,
      uploadHistory: previous.uploadHistory,
      downloadSpeed: downloadSpeed,
      uploadSpeed: uploadSpeed,
      now: now,
      lastPointTime: lastPointTime,
    );

    _lastDataPointTime = now;

    return previous.copyWith(
      dashboard: dashboard,
      downloadHistory: historyResult.download,
      uploadHistory: historyResult.upload,
      now: now,
      ioRate: ioRate,
    );
  }

  List<String> _normalizeOptions(List<String> options) {
    final values = [
      'all',
      ...options.where((option) => option.isNotEmpty && option != 'all'),
    ];
    return values.toSet().toList(growable: false);
  }

  Future<List<String>> _loadOptions(
    Future<List<String>> Function() load,
  ) async {
    try {
      return _normalizeOptions(await load());
    } catch (_) {
      return const ['all'];
    }
  }
}
