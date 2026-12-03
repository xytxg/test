import 'package:flutter/cupertino.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../common/components/frosted_scaffold.dart';
import '../../../common/components/app_empty_state.dart';
import '../../../../data/dto/container/docker_status_dto.dart';
import '../../server_detail/providers/active_server_provider.dart';
import '../models/container_overview_state.dart';
import '../providers/container_overview_provider.dart';
import '../widgets/container_overview_widgets.dart';
import 'container_list_page.dart';
import 'container_compose_page.dart';
import 'images_page.dart';
import 'network_page.dart';

class ContainersPage extends ConsumerWidget {
  const ContainersPage({super.key, this.isActive = true});

  final bool isActive;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!isActive) return const _InactiveContainersPage();

    final asyncState = ref.watch(containerOverviewProvider);
    final serverId = ref.watch(activeServerIdProvider);

    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(
        parent: BouncingScrollPhysics(),
      ),
      slivers: [
        CupertinoSliverRefreshControl(
          onRefresh: () =>
              ref.read(containerOverviewProvider.notifier).refresh(),
        ),
        SliverToBoxAdapter(
          child: SizedBox(
            height: FrostedScaffold.contentTopPadding(context) + 8,
          ),
        ),
        asyncState.when(
          data: (state) {
            if (!state.isDockerAvailable) {
              return SliverFillRemaining(
                hasScrollBody: false,
                child: DockerUnavailableCard(state: state),
              );
            }
            return _buildContent(context, state, serverId);
          },
          loading: () => _buildLoading(serverId),
          error: (err, _) => SliverFillRemaining(
            hasScrollBody: false,
            child: AppErrorState(
              title: context.l10n.containers_loadOverviewFailed,
              error: err,
              onRetry: () =>
                  ref.read(containerOverviewProvider.notifier).refresh(),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildContent(BuildContext context, ContainerOverviewState state, int serverId) {
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 132),
      sliver: SliverList.list(
        children: [
          _DockerWorkspace(state: state, serverId: serverId),
          const SizedBox(height: 12),
          DockerSummaryCard(state: state),
          const SizedBox(height: 10),
          ResourceOverviewCard(state: state, serverId: serverId),
          const SizedBox(height: 10),
          StorageUsageCard(state: state),
          const SizedBox(height: 10),
          DaemonConfigCard(state: state),
        ],
      ),
    );
  }

  Widget _buildLoading(int serverId) {
    const dummyState = ContainerOverviewState(
      dockerStatus: DockerStatusDto(isExist: true, isActive: false),
    );
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 132),
      sliver: SliverList.list(
        children: [
          const DockerSummaryCard(state: dummyState, loading: true),
          const SizedBox(height: 10),
          ResourceOverviewCard(
            state: dummyState,
            serverId: serverId,
            loading: true,
          ),
          const SizedBox(height: 10),
          const StorageUsageCard(state: dummyState, loading: true),
          const SizedBox(height: 10),
          const DaemonConfigCard(state: dummyState, loading: true),
        ],
      ),
    );
  }
}

class _InactiveContainersPage extends StatelessWidget {
  const _InactiveContainersPage();

  @override
  Widget build(BuildContext context) {
    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(
        parent: BouncingScrollPhysics(),
      ),
      slivers: [
        SliverToBoxAdapter(
          child: SizedBox(
            height: FrostedScaffold.contentTopPadding(context) + 8,
          ),
        ),
      ],
    );
  }
}

class _DockerWorkspace extends StatelessWidget {
  const _DockerWorkspace({required this.state, required this.serverId});
  final ContainerOverviewState state;
  final int serverId;

  @override
  Widget build(BuildContext context) {
    final zh = Localizations.localeOf(context).languageCode == 'zh';
    final stats = state.status;
    final items = <(String, IconData, int?, Widget)>[
      (zh ? '容器' : 'Containers', CupertinoIcons.cube_box, stats?.containerCount, ContainerListPage(serverId: serverId)),
      ('Compose', CupertinoIcons.layers, stats?.composeCount, ContainerComposePage(serverId: serverId)),
      (zh ? '镜像' : 'Images', CupertinoIcons.square_stack, stats?.imageCount, ImagesPage(serverId: serverId)),
      (zh ? '网络' : 'Networks', CupertinoIcons.globe, stats?.networkCount, NetworkPage(serverId: serverId)),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF172B43), Color(0xFF245579)]), borderRadius: BorderRadius.circular(24)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(zh ? 'Docker 工作台' : 'Docker workspace', style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: Color(0xFFFFFFFF))),
          const SizedBox(height: 14),
          Row(children: [
            for (final pair in [(zh ? '运行中' : 'Running', stats?.running, const Color(0xFF66E5B3)), (zh ? '已退出' : 'Exited', stats?.exited, const Color(0xFFD0D8E4)), (zh ? '暂停 / 重启' : 'Paused / Restarting', stats == null ? null : stats.paused + stats.restarting, const Color(0xFFFFCA8B))])
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(pair.$2?.toString() ?? '—', style: TextStyle(fontSize: 27, fontWeight: FontWeight.w700, color: pair.$3)), const SizedBox(height: 4), Text(pair.$1, maxLines: 2, style: const TextStyle(fontSize: 11, color: Color(0xFFDCE8F6)))])),
          ]),
        ]),
      ),
      const SizedBox(height: 12),
      for (int i = 0; i < items.length; i += 2) ...[
        Row(children: [
          for (int j = i; j < i + 2; j++) Expanded(child: Padding(padding: EdgeInsets.only(left: j == i ? 0 : 5, right: j == i ? 5 : 0), child: CupertinoButton(padding: const EdgeInsets.all(14), color: CupertinoColors.secondarySystemGroupedBackground.resolveFrom(context), borderRadius: BorderRadius.circular(18), onPressed: () => Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => items[j].$4)), child: Row(children: [Icon(items[j].$2, color: CupertinoColors.activeBlue.resolveFrom(context), size: 23), const SizedBox(width: 10), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(items[j].$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: CupertinoColors.secondaryLabel.resolveFrom(context))), Text(items[j].$3?.toString() ?? '—', style: TextStyle(fontSize: 23, fontWeight: FontWeight.w700, color: CupertinoColors.label.resolveFrom(context)))])), Icon(CupertinoIcons.chevron_right, size: 12, color: CupertinoColors.tertiaryLabel.resolveFrom(context))])))),
        ]),
        if (i + 2 < items.length) const SizedBox(height: 10),
      ],
    ]);
  }
}
