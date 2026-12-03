import 'dart:async';
import 'package:flutter/cupertino.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_tabler_icons/flutter_tabler_icons.dart';
import 'package:uuid/uuid.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../../core/router/sheet_route_tracker.dart';
import '../../../../core/utils/debouncer.dart';
import '../../../../data/dto/container/container_resource_stats_dto.dart';
import '../../../../data/dto/container/container_search_dto.dart';
import '../../../../data/repositories_impl/container_repository_impl.dart';
import '../../../common/app_toast.dart';
import '../../../common/components/frosted_dialog.dart';
import '../../../common/components/frosted_filter_bar.dart';
import '../../../common/components/task_log_sheet.dart';
import '../models/container_list_state.dart';

final containerListControllerProvider =
    StateNotifierProvider.autoDispose<
      ContainerListController,
      AsyncValue<ContainerListState>
    >((ref) {
      return ContainerListController(ref);
    }, dependencies: [containerRepositoryProvider]);

class ContainerListController
    extends StateNotifier<AsyncValue<ContainerListState>> {
  ContainerListController(this.ref) : super(const AsyncValue.loading()) {
    _init();
  }

  final Ref ref;
  Timer? _statsTimer;
  final _searchDebounce = Debouncer();
  bool _statsPollingEnabled = true;
  bool _statsRequestInFlight = false;
  int _listRevision = 0;
  bool _listRequestInFlight = false;

  Future<void> _init() => _fetchFirstPage(initial: true);

  void setStatsPolling(bool enabled) {
    if (_statsPollingEnabled == enabled) return;
    _statsPollingEnabled = enabled;
    if (enabled) {
      _startStatsPolling();
    } else {
      _statsTimer?.cancel();
    }
  }

  void _startStatsPolling() {
    _statsTimer?.cancel();
    if (!_statsPollingEnabled) return;
    _statsTimer = Timer.periodic(const Duration(seconds: 5), (_) => _poll());
  }

  Future<void> _poll() async {
    if (!mounted || !_statsPollingEnabled || _statsRequestInFlight ||
        _listRequestInFlight || sheetRouteTracker.hasActiveSheet) return;
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    if (lifecycle != null && lifecycle != AppLifecycleState.resumed) return;
    final current = state.valueOrNull;
    if (current == null || current.isLoadingMore) return;
    final revision = _listRevision;
    _statsRequestInFlight = true;
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      if (!mounted || revision != _listRevision) return;
      final (status, search, stats) = await (
        repo.getStatus(),
        repo.searchContainers(page: 1, pageSize: current.page * current.pageSize,
          state: current.filterState, name: current.searchQuery),
        repo.getContainerResourceStats(),
      ).wait;
      if (!mounted || !_statsPollingEnabled || revision != _listRevision ||
          _listRequestInFlight || sheetRouteTracker.hasActiveSheet) return;
      final latest = state.valueOrNull;
      if (latest == null || latest.isLoadingMore || latest.page != current.page) return;
      state = AsyncValue.data(latest.copyWith(
        containers: search.items, total: search.total, statusSummary: status,
        stats: {for (final stat in stats) stat.containerID: stat},
      ));
    } catch (_) {
      // Retain the last successful list when a background poll fails.
    } finally {
      _statsRequestInFlight = false;
    }
  }

  @override
  void dispose() {
    _listRevision++;
    _statsTimer?.cancel();
    _searchDebounce.dispose();
    super.dispose();
  }

  Future<void> refresh() => _fetchFirstPage();

  Future<void> _fetchFirstPage({bool initial = false}) async {
    if (!mounted) return;
    final current = state.valueOrNull ?? const ContainerListState();
    final revision = ++_listRevision;
    _listRequestInFlight = true;
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      if (!mounted || revision != _listRevision) return;
      final shouldFetchStats = !sheetRouteTracker.hasActiveSheet;
      final (status, search, stats) = await (
        repo.getStatus(),
        repo.searchContainers(page: 1, pageSize: current.pageSize,
          state: current.filterState, name: current.searchQuery),
        shouldFetchStats ? repo.getContainerResourceStats().then<Map<String, ContainerResourceStatsDto>>(
          (items) => {for (final stat in items) stat.containerID: stat},
          onError: (Object error, StackTrace stack) => current.stats,
        ) : Future.value(current.stats),
      ).wait;
      if (!mounted || revision != _listRevision) return;
      final latest = state.valueOrNull ?? current;
      state = AsyncValue.data(latest.copyWith(
        containers: search.items, total: search.total, statusSummary: status,
        stats: stats, page: 1, isLoadingMore: false,
      ));
      if (initial || _statsTimer == null || !_statsTimer!.isActive) _startStatsPolling();
    } catch (error, stack) {
      if (!mounted || revision != _listRevision) return;
      state = AsyncValue.error(error, stack);
    } finally {
      if (revision == _listRevision) _listRequestInFlight = false;
    }
  }

  Future<void> loadMore() async {
    if (!mounted || _listRequestInFlight) return;
    final current = state.valueOrNull;
    if (current == null || current.isLoadingMore ||
        current.containers.length >= current.total) return;
    final revision = ++_listRevision;
    _listRequestInFlight = true;
    state = AsyncValue.data(current.copyWith(isLoadingMore: true));
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      if (!mounted || revision != _listRevision) return;
      final search = await repo.searchContainers(page: current.page + 1,
        pageSize: current.pageSize, state: current.filterState, name: current.searchQuery);
      if (!mounted || revision != _listRevision) return;
      final latest = state.valueOrNull;
      if (latest == null) return;
      final seen = latest.containers.map((c) => c.containerID).toSet();
      state = AsyncValue.data(latest.copyWith(
        containers: [...latest.containers, ...search.items.where((c) => seen.add(c.containerID))],
        total: search.total, page: current.page + 1, isLoadingMore: false,
      ));
    } catch (_) {
      if (!mounted || revision != _listRevision) return;
      final latest = state.valueOrNull;
      if (latest != null) state = AsyncValue.data(latest.copyWith(isLoadingMore: false));
    } finally {
      if (revision == _listRevision) _listRequestInFlight = false;
    }
  }

  void filter(String filterState) {
    final current = state.valueOrNull;
    if (current == null || current.filterState == filterState) return;
    state = AsyncValue.data(current.copyWith(filterState: filterState, page: 1, isLoadingMore: false));
    unawaited(_fetchFirstPage());
  }

  void search(String query) {
    _searchDebounce(() {
      if (!mounted) return;
      final current = state.valueOrNull;
      if (current == null || current.searchQuery == query) return;
      state = AsyncValue.data(current.copyWith(searchQuery: query, page: 1, isLoadingMore: false));
      unawaited(_fetchFirstPage());
    });
  }

  void sortBy(ContainerSortType sortType) {
    final currentState = state.valueOrNull;
    if (currentState == null) return;
    state = AsyncValue.data(currentState.copyWith(sortType: sortType));
  }

  List<FilterItem> buildFilters(BuildContext context) {
    final currentState = state.valueOrNull;
    if (currentState == null) return [];
    final status = currentState.statusSummary;
    if (status == null) return [];

    final List<FilterItem> items = [
      FilterItem(
        label: context.l10n.containers_allCount(status.containerCount),
        value: 'all',
      ),
    ];

    final relevantStates = {
      'running': context.l10n.containers_running,
      'exited': context.l10n.containers_stateExited,
      'paused': context.l10n.containers_statePaused,
      'created': context.l10n.containers_stateCreated,
      'restarting': context.l10n.containers_stateRestarting,
      'removing': context.l10n.containers_stateRemoving,
      'dead': context.l10n.containers_stateDead,
    };

    final Map<String, int> counts = {
      'running': status.running,
      'exited': status.exited,
      'paused': status.paused,
      'created': status.created,
      'restarting': status.restarting,
      'removing': status.removing,
      'dead': status.dead,
    };

    final currentFilter = currentState.filterState;

    for (final stateKey in relevantStates.keys) {
      final count = counts[stateKey] ?? 0;
      if (count > 0 || stateKey == currentFilter) {
        items.add(
          FilterItem(
            label: context.l10n.containers_filterCount(
              relevantStates[stateKey]!,
              count,
            ),
            value: stateKey,
          ),
        );
      }
    }

    return items;
  }

  Future<void> pruneContainers(BuildContext context) async {
    final confirmed = await showFrostedConfirmDialog(
      context,
      title: context.l10n.containers_pruneContainers,
      icon: TablerIcons.trash,
      content: context.l10n.containers_pruneContainersConfirm,
      isDestructive: true,
    );

    if (confirmed != true) return;

    final taskID = const Uuid().v4();
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      await repo.pruneContainers(taskID: taskID);

      if (context.mounted) {
        showTaskLogSheet(
          context,
          title: context.l10n.containers_pruneContainers,
          taskID: taskID,
          reader: repo.readTaskLog,
        );
      }
    } catch (e) {
      if (!context.mounted) return;
      showAppErrorToast(
        context.l10n.containers_pruneFailed,
        description: e.toString(),
      );
    }
  }

  Future<void> togglePin(
    BuildContext context,
    ContainerItemDto container,
  ) async {
    final currentState = state.valueOrNull;
    if (currentState == null) return;

    final isPinned = !container.isPinned;
    final toastMessage = isPinned
        ? context.l10n.containers_addedFavorite
        : context.l10n.containers_removedFavorite;
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      await repo.saveDescription(
        id: container.containerID,
        type: 'container',
        isPinned: isPinned,
        description: container.description,
      );

      refresh();
      showAppToast(toastMessage);
    } catch (e) {
      if (!context.mounted) return;
      showAppErrorToast(
        context.l10n.containers_operationFailed,
        description: e.toString(),
      );
    }
  }

  Future<void> operateContainer({
    required BuildContext context,
    required ContainerItemDto container,
    required String operation,
    required String title,
  }) async {
    final confirmed = await showFrostedConfirmDialog(
      context,
      title: title,
      icon: _getOperationIcon(operation),
      content: context.l10n.containers_operationConfirm(
        _getOperationName(context, operation),
        container.name,
      ),
      isDestructive: operation == 'remove' || operation == 'kill',
    );

    if (confirmed != true) return;

    final taskID = const Uuid().v4();
    try {
      final repo = await ref.read(containerRepositoryProvider.future);
      await repo.operateContainer(
        names: [container.name],
        operation: operation,
        taskID: taskID,
      );

      if (context.mounted) {
        showTaskLogSheet(
          context,
          title: '$title: ${container.name}',
          taskID: taskID,
          reader: repo.readTaskLog,
        );
      }
    } catch (e) {
      if (!context.mounted) return;
      showAppErrorToast(
        context.l10n.containers_operationFailed,
        description: e.toString(),
      );
    }
  }

  IconData _getOperationIcon(String op) {
    switch (op) {
      case 'start':
        return TablerIcons.player_play;
      case 'stop':
        return TablerIcons.player_stop;
      case 'restart':
        return TablerIcons.refresh;
      case 'pause':
        return TablerIcons.player_pause;
      case 'unpause':
        return TablerIcons.player_play;
      case 'kill':
        return TablerIcons.bolt;
      case 'remove':
        return TablerIcons.trash;
      default:
        return TablerIcons.box;
    }
  }

  String _getOperationName(BuildContext context, String op) {
    switch (op) {
      case 'start':
        return context.l10n.containers_start;
      case 'stop':
        return context.l10n.containers_stop;
      case 'restart':
        return context.l10n.containers_restart;
      case 'pause':
        return context.l10n.containers_pause;
      case 'unpause':
        return context.l10n.containers_restore;
      case 'kill':
        return context.l10n.containers_forceStop;
      case 'remove':
        return context.l10n.common_delete;
      default:
        return context.l10n.containers_operationGeneric;
    }
  }
}
