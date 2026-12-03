import 'dart:async';
import 'dart:ui' show FontFeature;

import 'package:flutter/cupertino.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../../core/router/app_router.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../domain/entities/server.dart';
import '../../../common/components/floating_tab_bar.dart';
import '../../../common/components/frosted_action_button.dart';
import '../../../common/components/frosted_scaffold.dart';
import '../../purchases/providers/purchase_provider.dart';
import '../../purchases/widgets/purchase_prompt.dart';
import '../../settings/providers/app_settings_provider.dart';
import '../providers/servers_provider.dart';
import '../widgets/add_server_sheet.dart';
import '../widgets/server_card.dart';
import '../widgets/server_context_menu.dart';
import '../widgets/server_memo_curl_card.dart';
import 'servers_settings_tab.dart';
import '../../operations/screens/operations_page.dart';

class ServersPage extends ConsumerStatefulWidget {
  const ServersPage({super.key});

  @override
  ConsumerState<ServersPage> createState() => _ServersPageState();
}

class _ServersPageState extends ConsumerState<ServersPage> with RouteAware, WidgetsBindingObserver {
  List<FloatingTabItemData> _tabItems(BuildContext context) => [
    FloatingTabItemData(
      icon: CupertinoIcons.rectangle_stack,
      activeIcon: CupertinoIcons.rectangle_stack_fill,
      label: context.l10n.nav_servers,
      nativeSymbol: 'rectangle.stack.fill',
    ),
    FloatingTabItemData(
      icon: CupertinoIcons.waveform_path_ecg,
      activeIcon: CupertinoIcons.waveform_path_ecg,
      label: Localizations.localeOf(context).languageCode == 'zh' ? '运维' : 'Operations',
      nativeSymbol: 'waveform.path.ecg',
    ),
    FloatingTabItemData(
      icon: CupertinoIcons.gear,
      activeIcon: CupertinoIcons.gear_solid,
      label: context.l10n.nav_settings,
      nativeSymbol: 'gearshape.fill',
    ),
  ];

  int _selectedIndex = 0;
  Timer? _refreshTimer;
  ProviderSubscription<AsyncValue<AppSettings>>? _settingsSubscription;
  bool _autoRefreshEnabled = true;
  int _refreshIntervalSeconds =
      AppSettingsController.defaultServersRefreshIntervalSeconds;
  bool _isCurrentRoute = true;
  bool _foreground = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    _foreground = lifecycle == null || lifecycle == AppLifecycleState.resumed;
    _settingsSubscription = ref.listenManual<AsyncValue<AppSettings>>(
      appSettingsControllerProvider,
      (_, next) => _applyRefreshSettings(next.valueOrNull),
      fireImmediately: true,
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    routeObserver.subscribe(this, ModalRoute.of(context)!);
  }

  @override
  void didPushNext() {
    _isCurrentRoute = false;
    _stopTimer();
  }

  @override
  void didPopNext() {
    _isCurrentRoute = true;
    _syncTimerWithSettings();
    _refreshServerSnapshots();
  }

  void _applyRefreshSettings(AppSettings? settings) {
    _autoRefreshEnabled = settings?.serversAutoRefreshEnabled ?? true;
    _refreshIntervalSeconds =
        settings?.serversRefreshIntervalSeconds ??
        AppSettingsController.defaultServersRefreshIntervalSeconds;
    _syncTimerWithSettings();
  }

  void _syncTimerWithSettings() {
    if (!_isCurrentRoute || !_foreground || _selectedIndex != 0 || !_autoRefreshEnabled) {
      _stopTimer();
      return;
    }
    _startTimer(Duration(seconds: _refreshIntervalSeconds));
  }

  void _startTimer(Duration interval) {
    _stopTimer();
    _refreshTimer = Timer.periodic(interval, (_) => _refreshServerSnapshots());
  }

  void _stopTimer() {
    _refreshTimer?.cancel();
    _refreshTimer = null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _syncTimerWithSettings();
    if (_foreground && _isCurrentRoute) _refreshServerSnapshots();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    routeObserver.unsubscribe(this);
    _settingsSubscription?.close();
    _stopTimer();
    super.dispose();
  }

  void _selectTab(int index) {
    setState(() => _selectedIndex = index);
    _syncTimerWithSettings();
    if (index == 0) {
      _refreshServerSnapshots();
    }
  }

  void _refreshServerSnapshots() {
    if (!mounted || !_foreground || !_isCurrentRoute || _selectedIndex != 0) return;
    final servers = ref.read(serversNotifierProvider).valueOrNull;
    if (servers == null || servers.isEmpty) return;
    for (final server in servers) {
      if (!ref.read(serverDashboardSnapshotProvider(server.id)).isLoading) {
        ref.invalidate(serverDashboardSnapshotProvider(server.id));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final tabItems = _tabItems(context);

    return CupertinoPageScaffold(
      backgroundColor: AppColors.background(context),
      child: Stack(
        children: [
          IndexedStack(
            index: _selectedIndex,
            children: [
              _ServerListTab(onAddServer: _handleAddServer),
              const OperationsPage(),
              const ServersSettingsTab(),
            ],
          ),
          if (MediaQuery.viewInsetsOf(context).bottom == 0)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: FloatingTabBar(
              items: tabItems,
              selectedIndex: _selectedIndex,
              expandItems: true,
              horizontalMargin: 16,
              contentHorizontalPadding: 8,
              onTabSelected: _selectTab,
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _handleAddServer() async {
    final servers = ref.read(serversNotifierProvider).valueOrNull ?? const [];
    final serverCount = servers.length;
    final purchaseState = await ref.read(purchaseControllerProvider.future);
    if (!mounted) return;

    if (serverCount == 0 || purchaseState.canAddServer(serverCount)) {
      await AddServerSheet.show(context);
      return;
    }

    await showUnlimitedServersPurchasePrompt(
      context,
      ref,
      serverCount: serverCount,
    );
  }
}

class _ServerListTab extends ConsumerStatefulWidget {
  final VoidCallback onAddServer;

  const _ServerListTab({required this.onAddServer});

  @override
  ConsumerState<_ServerListTab> createState() => _ServerListTabState();
}

class _ServerListTabState extends ConsumerState<_ServerListTab> {
  List<Server>? _orderedServers;
  List<int> _sourceIds = const [];
  bool _isSorting = false;
  String _query = '';
  int _statusFilter = 0;
  int _sortMode = 0;
  final _queryController = TextEditingController();

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final serversAsync = ref.watch(serversNotifierProvider);
    final cardStyle =
        ref.watch(appSettingsControllerProvider).valueOrNull?.serverCardStyle ??
        ServerCardStyle.simple;

    return FrostedScaffold(
      title: 'Mono Dash XY',
      showBackButton: false,
      largeTitle: true,
      fadeOutDistance: 41,
      trailingBuilder: (isDark, isOverlapping) => FrostedActionButton(
        text: '',
        icon: CupertinoIcons.add,
        isDark: isDark,
        isOverlapping: isOverlapping,
        onTap: widget.onAddServer,
      ),
      body: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(
          parent: BouncingScrollPhysics(),
        ),
        slivers: [
          SliverToBoxAdapter(
            child: SizedBox(
              height: FrostedScaffold.contentTopPadding(context) + 60,
            ),
          ),
          if (_isSorting)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.secondaryBackground(
                      context,
                    ).withValues(alpha: 0.72),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: AppColors.separator(
                        context,
                      ).withValues(alpha: 0.12),
                      width: 0.5,
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        CupertinoIcons.line_horizontal_3,
                        size: 18,
                        color: AppColors.secondaryLabel(context),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          l10n.servers_sortHint,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.secondaryLabel(context),
                          ),
                        ),
                      ),
                      CupertinoButton(
                        padding: EdgeInsets.zero,
                        minimumSize: Size.zero,
                        onPressed: () => setState(() => _isSorting = false),
                        child: Text(l10n.common_done),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          serversAsync.when(
            data: (servers) {
              final orderedServers = _syncOrderedServers(servers);
              final snapshots = {for (final server in servers) server.id: ref.watch(serverDashboardSnapshotProvider(server.id))};
              final online = snapshots.values.where((v) => !v.hasError && v.hasValue).length;
              final errors = snapshots.values.where((v) => v.hasError).length;
              final pending = servers.length - online - errors;
              final visible = _isSorting ? orderedServers : orderedServers.where((server) {
                final snapshot = snapshots[server.id]!;
                final term = _query.trim().toLowerCase();
                final matches = term.isEmpty || '${server.displayName} ${server.host}:${server.port}'.toLowerCase().contains(term);
                final statusMatches = _statusFilter == 0 || (_statusFilter == 1 && snapshot.hasValue && !snapshot.hasError) || (_statusFilter == 2 && snapshot.hasError) || (_statusFilter == 3 && !snapshot.hasValue && !snapshot.hasError);
                return matches && statusMatches;
              }).toList();
              if (!_isSorting && _sortMode != 0) {
                visible.sort((a, b) {
                  if (_sortMode == 1) return a.displayName.toLowerCase().compareTo(b.displayName.toLowerCase());
                  final left = snapshots[a.id];
                  final right = snapshots[b.id];
                  final l = left == null || left.hasError ? null : left.valueOrNull?.fetchMs;
                  final r = right == null || right.hasError ? null : right.valueOrNull?.fetchMs;
                  return (l ?? 2147483647).compareTo(r ?? 2147483647);
                });
              }
              if (servers.isEmpty) {
                return SliverFillRemaining(
                  hasScrollBody: false,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 120),
                    child: Center(
                      child: Text(
                        l10n.servers_empty,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: AppColors.secondaryLabel(context),
                        ),
                      ),
                    ),
                  ),
                );
              }

              return SliverMainAxisGroup(slivers: [
                if (!_isSorting) SliverToBoxAdapter(child: _buildControlCenter(context, servers.length, online, errors, pending)),
                if (!_isSorting && visible.isEmpty)
                  SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.all(32), child: Center(child: Text(Localizations.localeOf(context).languageCode == 'zh' ? '没有匹配的服务器' : 'No matching servers')))),
                SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 132),
                sliver: SliverReorderableList(
                  itemBuilder: (context, index) {
                    final server = visible[index];
                    return Builder(
                      key: ValueKey(server.id),
                      builder: (itemContext) {
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onLongPress: _isSorting
                                ? null
                                : () => _showServerMenu(
                                    itemContext,
                                    server,
                                    cardStyle,
                                  ),
                            child: _isSorting
                                ? ReorderableDragStartListener(
                                    index: index,
                                    child: ServerCard(
                                      server: server,
                                      style: cardStyle,
                                    ),
                                  )
                                : ServerMemoCurlCard(
                                    server: server,
                                    style: cardStyle,
                                    onTap: () =>
                                        context.push('/server/${server.id}'),
                                  ),
                          ),
                        );
                      },
                    );
                  },
                  itemCount: visible.length,
                  onReorder: (oldIndex, newIndex) { if (_isSorting) _reorderServers(oldIndex, newIndex); },
                ),
              ),
              ]);
            },
            loading: () => const SliverFillRemaining(
              child: Center(child: CupertinoActivityIndicator()),
            ),
            error: (err, stack) => SliverFillRemaining(
              child: Center(child: Text(l10n.servers_loadFailed('$err'))),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildControlCenter(BuildContext context, int total, int online, int errors, int pending) {
    final zh = Localizations.localeOf(context).languageCode == 'zh';
    final labels = [zh ? '全部' : 'All', zh ? '在线' : 'Online', zh ? '异常' : 'Issues', zh ? '待连接' : 'Pending'];
    final counts = [total, online, errors, pending];
    final colors = [const Color(0xFFFFFFFF), const Color(0xFF66E5B3), const Color(0xFFFFB59B), const Color(0xFFB9C9E3)];
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF172B43), Color(0xFF253D62)]), borderRadius: BorderRadius.circular(24)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [const Icon(CupertinoIcons.waveform_path_ecg, color: Color(0xFF66E5B3), size: 19), const SizedBox(width: 8), Expanded(child: Text(zh ? '基础设施总览' : 'Infrastructure', style: const TextStyle(color: Color(0xFFE3EAF5), fontWeight: FontWeight.w600, fontSize: 14))), CupertinoButton(padding: EdgeInsets.zero, minimumSize: const Size(36, 36), onPressed: () { final servers = ref.read(serversNotifierProvider).valueOrNull ?? const <Server>[]; for (final server in servers) { ref.invalidate(serverDashboardSnapshotProvider(server.id)); } }, child: const Icon(CupertinoIcons.refresh, color: Color(0xFFFFFFFF), size: 19))]),
            const SizedBox(height: 10),
            Row(children: [for (var i = 0; i < labels.length; i++) Expanded(child: CupertinoButton(padding: const EdgeInsets.symmetric(vertical: 8), onPressed: () => setState(() => _statusFilter = i), child: Container(width: double.infinity, padding: const EdgeInsets.symmetric(vertical: 8), decoration: BoxDecoration(color: _statusFilter == i ? const Color(0x22FFFFFF) : const Color(0x00FFFFFF), borderRadius: BorderRadius.circular(12)), child: Column(children: [Text('${counts[i]}', style: TextStyle(color: colors[i], fontSize: 27, fontWeight: FontWeight.w700, fontFeatures: const [FontFeature.tabularFigures()])), const SizedBox(height: 4), Text(labels[i], maxLines: 1, style: const TextStyle(color: Color(0xFFD8E3F0), fontSize: 11))]))))]),
          ]),
        ),
        const SizedBox(height: 12),
        CupertinoSearchTextField(controller: _queryController, placeholder: zh ? '搜索服务器名称或地址' : 'Search name or address', onChanged: (value) => setState(() => _query = value), onSuffixTap: () { _queryController.clear(); setState(() => _query = ''); }),
        const SizedBox(height: 12),
        Row(children: [Expanded(child: Text(zh ? '我的服务器' : 'My servers', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.label(context)))), CupertinoButton(padding: EdgeInsets.zero, minimumSize: const Size(44, 44), onPressed: () => setState(() => _sortMode = (_sortMode + 1) % 3), child: Row(mainAxisSize: MainAxisSize.min, children: [const Icon(CupertinoIcons.arrow_up_arrow_down, size: 16), const SizedBox(width: 4), Text([zh ? '默认' : 'Default', zh ? '名称' : 'Name', zh ? '延迟' : 'Latency'][_sortMode], style: const TextStyle(fontSize: 13))]))]),
      ]),
    );
  }

  void _showServerMenu(
    BuildContext itemContext,
    Server server,
    ServerCardStyle cardStyle,
  ) {
    ServerContextMenu.show(
      itemContext,
      server,
      style: cardStyle,
      onSort: () => setState(() => _isSorting = true),
      onEdit: () => AddServerSheet.edit(context, server),
      onDelete: () => _confirmDelete(server),
    );
  }

  Future<void> _confirmDelete(Server server) async {
    final confirmed = await showCupertinoDialog<bool>(
      context: context,
      builder: (context) => CupertinoAlertDialog(
        title: Text(context.l10n.servers_deleteTitle),
        content: Text(context.l10n.servers_deleteContent(server.displayName)),
        actions: [
          CupertinoDialogAction(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(context.l10n.common_cancel),
          ),
          CupertinoDialogAction(
            isDestructiveAction: true,
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(context.l10n.common_delete),
          ),
        ],
      ),
    );

    if (confirmed != true) return;
    await ref.read(serversNotifierProvider.notifier).removeServer(server.id);
  }

  List<Server> _syncOrderedServers(List<Server> servers) {
    final ids = [for (final server in servers) server.id];
    if (_orderedServers == null || !_sameIds(ids, _sourceIds)) {
      _orderedServers = [...servers];
      _sourceIds = ids;
      return _orderedServers!;
    }

    final latestById = {for (final server in servers) server.id: server};
    final orderedIds = [for (final server in _orderedServers!) server.id];
    _orderedServers = [for (final id in orderedIds) ?latestById[id]];
    return _orderedServers!;
  }

  void _reorderServers(int oldIndex, int newIndex) {
    final orderedServers = _orderedServers;
    if (orderedServers == null) return;

    setState(() {
      if (newIndex > oldIndex) newIndex -= 1;
      final moved = orderedServers.removeAt(oldIndex);
      orderedServers.insert(newIndex, moved);
      _sourceIds = [for (final server in orderedServers) server.id];
    });

    ref.read(serversNotifierProvider.notifier).reorderServers([
      for (final server in orderedServers) server.id,
    ]);
  }

  bool _sameIds(List<int> first, List<int> second) {
    if (first.length != second.length) return false;
    for (var i = 0; i < first.length; i++) {
      if (first[i] != second[i]) return false;
    }
    return true;
  }
}
