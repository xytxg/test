import 'dart:async';

import 'package:flutter/cupertino.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../common/components/app_empty_state.dart';
import '../../../common/components/frosted_scaffold.dart';
import '../providers/dashboard_provider.dart';
import '../widgets/dashboard_content.dart';
import '../../server_detail/providers/active_server_provider.dart';
import '../../servers/providers/servers_provider.dart';

/// 概览 Tab：展示关键主机状态与实时监控。
///
/// 实时时钟通过 [ValueNotifier] 驱动，仅图表绑定订阅，避免整页 60Hz 重建。
class DashboardPage extends ConsumerStatefulWidget {
  const DashboardPage({super.key, this.isActive = true, this.onOpenTab});

  final bool isActive;
  final ValueChanged<int>? onOpenTab;

  @override
  ConsumerState<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends ConsumerState<DashboardPage>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  int _monitorMode = 0;
  Duration get _pollInterval => Duration(seconds: _monitorMode == 1 ? 5 : 1);

  final _nowNotifier = ValueNotifier<DateTime>(DateTime.now());
  late final Ticker _ticker;
  Timer? _pollTimer;
  bool _foreground = true;
  Duration _lastFrame = Duration.zero;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((elapsed) {
      if (elapsed < _lastFrame || elapsed - _lastFrame >= Duration(milliseconds: _monitorMode == 1 ? 200 : 33)) {
        _lastFrame = elapsed;
        _nowNotifier.value = DateTime.now();
      }
    });
    WidgetsBinding.instance.addObserver(this);
    _foreground = WidgetsBinding.instance.lifecycleState == null ||
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    _syncActivity();
  }

  @override
  void didUpdateWidget(covariant DashboardPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isActive != widget.isActive) _syncActivity();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _syncActivity();
  }

  void _syncActivity() {
    if (widget.isActive && _foreground && _monitorMode != 2) {
      if (!_ticker.isActive) _ticker.start();
      _pollTimer ??= Timer.periodic(_pollInterval, (_) => _refreshCurrentIfActive());
    } else {
      _ticker.stop();
      _pollTimer?.cancel();
      _pollTimer = null;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _ticker.dispose();
    _nowNotifier.dispose();
    super.dispose();
  }

  void _refreshCurrentIfActive() {
    if (!mounted || !widget.isActive || !_foreground || _monitorMode == 2) return;
    ref.read(dashboardControllerProvider.notifier).refreshCurrent();
  }

  void _setMonitorMode(int value) {
    if (_monitorMode == value) return;
    setState(() => _monitorMode = value);
    _pollTimer?.cancel();
    _pollTimer = null;
    _syncActivity();
    if (value != 2) _refreshCurrentIfActive();
  }

  Widget _buildMonitorControls(BuildContext context, DateTime? sampledAt, bool stale) {
    final zh = Localizations.localeOf(context).languageCode == 'zh';
    final time = sampledAt == null ? '—' : '${sampledAt.hour.toString().padLeft(2, '0')}:${sampledAt.minute.toString().padLeft(2, '0')}:${sampledAt.second.toString().padLeft(2, '0')}';
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [Expanded(child: Text(zh ? '实时监控' : 'Live monitor', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))), Text('${zh ? '采样' : 'Sample'} $time', style: TextStyle(fontSize: 12, color: CupertinoColors.secondaryLabel.resolveFrom(context)))]),
        if (stale) Padding(padding: const EdgeInsets.only(top: 8), child: Text(zh ? '连接异常，正在显示上次成功采样' : 'Connection failed; showing last successful sample', style: TextStyle(color: CupertinoColors.systemOrange.resolveFrom(context), fontSize: 12))),
        const SizedBox(height: 10),
        CupertinoSlidingSegmentedControl<int>(groupValue: _monitorMode, children: {0: Text(zh ? '实时 · 1秒' : 'Live · 1s'), 1: Text(zh ? '节能 · 5秒' : 'Eco · 5s'), 2: Text(zh ? '暂停' : 'Paused')}, onValueChanged: (value) {if (value != null) _setMonitorMode(value);}),
        if (widget.onOpenTab != null) ...[
          const SizedBox(height: 12),
          Row(children: [for (final item in [(1, CupertinoIcons.globe, zh ? '网站' : 'Sites'), (2, CupertinoIcons.folder, zh ? '文件' : 'Files'), (3, CupertinoIcons.cube_box, 'Docker'), (4, CupertinoIcons.ellipsis, zh ? '工具' : 'Tools')]) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: CupertinoButton(padding: const EdgeInsets.symmetric(vertical: 12), color: CupertinoColors.secondarySystemGroupedBackground.resolveFrom(context), borderRadius: BorderRadius.circular(15), onPressed: () => widget.onOpenTab!(item.$1), child: Column(mainAxisSize: MainAxisSize.min, children: [Icon(item.$2, color: CupertinoColors.activeBlue.resolveFrom(context), size: 22), const SizedBox(height: 6), Text(item.$3, style: TextStyle(fontSize: 12, color: CupertinoColors.label.resolveFrom(context)))]))))]),
        ],
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncData = ref.watch(dashboardControllerProvider);

    final serversAsync = ref.watch(serversNotifierProvider);
    final activeServerId = ref.watch(activeServerIdProvider);
    final base = asyncData.valueOrNull?.dashboard.base;
    final displayName = serversAsync.maybeWhen(
      data: (servers) {
        for (final server in servers) {
          if (server.id != activeServerId) continue;
          return server.name?.isNotEmpty == true
              ? server.name!
              : (base?.hostname.isNotEmpty == true
                    ? base!.hostname
                    : server.displayName);
        }
        return base?.hostname;
      },
      orElse: () => null,
    );

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: SizedBox(
            height: FrostedScaffold.contentTopPadding(context) + 8,
          ),
        ),
        CupertinoSliverRefreshControl(
          onRefresh: () =>
              ref.read(dashboardControllerProvider.notifier).refresh(),
        ),
        SliverToBoxAdapter(child: _buildMonitorControls(context, asyncData.valueOrNull?.now, asyncData.valueOrNull?.stale ?? false)),
        asyncData.when(
          data: (data) => DashboardContent(
            state: data,
            displayName: displayName,
            nowNotifier: _nowNotifier,
          ),
          loading: () => DashboardContent(
            state: DashboardViewState.dummy(),
            displayName: displayName,
            nowNotifier: _nowNotifier,
            loading: true,
          ),
          error: (err, _) => _ErrorSliver(
            error: err,
            onRetry: () =>
                ref.read(dashboardControllerProvider.notifier).refresh(),
          ),
        ),
      ],
    );
  }
}

class _ErrorSliver extends StatelessWidget {
  const _ErrorSliver({required this.error, required this.onRetry});

  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return SliverFillRemaining(
      hasScrollBody: false,
      child: AppErrorState(
        title: context.l10n.dashboard_loadFailed,
        error: error,
        onRetry: onRetry,
      ),
    );
  }
}
