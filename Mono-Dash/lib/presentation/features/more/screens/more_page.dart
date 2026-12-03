import 'package:flutter/cupertino.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_tabler_icons/flutter_tabler_icons.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../common/components/frosted_scaffold.dart';
import '../../../common/components/sub_menu_page.dart';
import '../../../common/components/terminal/app_terminal.dart';
import '../../server_detail/providers/active_server_provider.dart';
import '../../app_store/screens/app_store_page.dart';
import '../../databases/screens/database_page.dart';
import '../../websites/screens/ssl_manage_page.dart';
import '../../cronjobs/screens/cronjob_page.dart';
import '../../log/screens/log_hub_page.dart';
import '../../panel_settings/screens/panel_settings_page.dart';
import '../../runtimes/screens/runtime_page.dart';
import '../../firewall/screens/firewall_page.dart';
import '../../process/screens/process_page.dart';
import '../../ssh/screens/ssh_page.dart';
import '../../supervisor/screens/supervisor_page.dart';

class MorePage extends ConsumerStatefulWidget {
  const MorePage({super.key, required this.onOpenFilesPath});

  final ValueChanged<String> onOpenFilesPath;

  @override
  ConsumerState<MorePage> createState() => _MorePageState();
}

class _MorePageState extends ConsumerState<MorePage> {
  String _query = '';
  final _search = TextEditingController();
  @override
  void dispose() { _search.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final serverId = ref.watch(activeServerIdProvider);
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
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 132),
          sliver: SliverList.list(
            children: [
              Text(Localizations.localeOf(context).languageCode == 'zh' ? '管理中心' : 'Management center', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: AppColors.label(context))),
              const SizedBox(height: 6),
              Text(Localizations.localeOf(context).languageCode == 'zh' ? '应用、服务、安全与系统工具' : 'Apps, services, security and system tools', style: TextStyle(fontSize: 13, color: AppColors.secondaryLabel(context))),
              const SizedBox(height: 16),
              CupertinoSearchTextField(controller: _search, placeholder: Localizations.localeOf(context).languageCode == 'zh' ? '搜索管理工具' : 'Find a tool', onChanged: (value) => setState(() => _query = value.trim().toLowerCase()), onSuffixTap: () { _search.clear(); setState(() => _query = ''); }),
              const SizedBox(height: 18),
              _ToolGroup(query: _query,
                title: l10n.more_appsServices,
                children: [
                  SubMenuRow(
                    icon: TablerIcons.apps,
                    iconColor: CupertinoColors.activeBlue,
                    title: l10n.more_appStoreTitle,
                    subtitle: l10n.more_appStoreSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => AppStorePage(serverId: serverId),
                      ),
                    ),
                  ),
                  // SubMenuRow(
                  //   icon: TablerIcons.tool,
                  //   iconColor: CupertinoColors.systemTeal,
                  //   title: '工具箱',
                  //   subtitle: '快速设置、缓存清理、进程守护等',
                  //   onTap: () => Navigator.of(context).push(
                  //     CupertinoPageRoute<void>(
                  //       builder: (_) => ToolboxPage(serverId: serverId),
                  //     ),
                  //   ),
                  // ),
                  SubMenuRow(
                    icon: TablerIcons.terminal_2,
                    iconColor: CupertinoColors.systemGrey,
                    title: l10n.more_terminalTitle,
                    subtitle: l10n.more_terminalSubtitle,
                    onTap: () => showAppTerminal(
                      context,
                      containerId: '',
                      command: '/bin/bash',
                      source: 'host',
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.shield_cog,
                    iconColor: CupertinoColors.systemTeal,
                    title: l10n.supervisor_menuTitle,
                    subtitle: l10n.supervisor_menuSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => SupervisorPage(
                          serverId: serverId,
                          onOpenFilesPath: widget.onOpenFilesPath,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _ToolGroup(query: _query,
                title: l10n.more_webServices,
                children: [
                  SubMenuRow(
                    icon: TablerIcons.certificate,
                    iconColor: CupertinoColors.systemGreen,
                    title: l10n.more_sslTitle,
                    subtitle: l10n.more_sslSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => SslManagePage(serverId: serverId),
                      ),
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.server_2,
                    iconColor: CupertinoColors.systemIndigo,
                    title: l10n.more_runtimeTitle,
                    subtitle: l10n.more_runtimeSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => RuntimePage(
                          serverId: serverId,
                          onOpenFilesPath: widget.onOpenFilesPath,
                        ),
                      ),
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.database,
                    iconColor: CupertinoColors.systemPurple,
                    title: l10n.more_databaseTitle,
                    subtitle: l10n.more_databaseSubtitle,
                    onTap: () => showDatabaseSheet(context, serverId),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _ToolGroup(query: _query,
                title: l10n.more_operations,
                children: [
                  SubMenuRow(
                    icon: TablerIcons.clock,
                    iconColor: CupertinoColors.systemOrange,
                    title: l10n.more_cronjobTitle,
                    subtitle: l10n.more_cronjobSubtitle,
                    onTap: () => openCronjobPage(context, serverId),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.settings,
                    iconColor: CupertinoColors.systemGrey,
                    title: l10n.more_panelSettingsTitle,
                    subtitle: l10n.more_panelSettingsSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => PanelSettingsPage(serverId: serverId),
                      ),
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.file_text,
                    iconColor: CupertinoColors.systemBrown,
                    title: l10n.log_hubTitle,
                    subtitle: l10n.more_logAuditSubtitle,
                    onTap: () => openLogHubPage(context, serverId),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _ToolGroup(query: _query,
                title: l10n.more_system,
                children: [
                  // SubMenuRow(
                  //   icon: TablerIcons.chart_bar,
                  //   iconColor: CupertinoColors.systemRed,
                  //   title: '监控',
                  //   subtitle: '系统资源占用、网络流量与负载监控',
                  //   onTap: () {},
                  // ),
                  SubMenuRow(
                    icon: TablerIcons.shield_lock,
                    iconColor: CupertinoColors.systemYellow,
                    title: l10n.more_firewallTitle,
                    subtitle: l10n.more_firewallSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => FirewallPage(serverId: serverId),
                      ),
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.cpu,
                    iconColor: CupertinoColors.systemPink,
                    title: l10n.process_title,
                    subtitle: l10n.more_processSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => ProcessPage(serverId: serverId),
                      ),
                    ),
                  ),
                  SubMenuRow(
                    icon: TablerIcons.key,
                    iconColor: CupertinoColors.systemGrey2,
                    title: l10n.more_sshTitle,
                    subtitle: l10n.more_sshSubtitle,
                    onTap: () => Navigator.of(context).push(
                      CupertinoPageRoute<void>(
                        builder: (_) => SshPage(serverId: serverId),
                      ),
                    ),
                  ),
                  // SubMenuRow(
                  //   icon: TablerIcons.device_floppy,
                  //   iconColor: CupertinoColors.systemBlue,
                  //   title: '磁盘管理',
                  //   subtitle: '管理磁盘分区、挂载点与磁盘扩容',
                  //   onTap: () => Navigator.of(context).push(
                  //     CupertinoPageRoute<void>(
                  //       builder: (_) => DiskPage(serverId: serverId),
                  //     ),
                  //   ),
                  // ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ToolGroup extends StatelessWidget {
  const _ToolGroup({required this.query, required this.title, required this.children});
  final String query;
  final String title;
  final List<SubMenuRow> children;
  @override
  Widget build(BuildContext context) {
    final items = children.where((item) => '${item.title} ${item.subtitle}'.toLowerCase().contains(query)).toList();
    if (items.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(padding: const EdgeInsets.fromLTRB(4, 2, 4, 10), child: Text(title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.label(context)))),
      LayoutBuilder(builder: (context, constraints) {
        final columns = constraints.maxWidth >= 680 ? 4 : (constraints.maxWidth >= 300 ? 2 : 1);
        final width = (constraints.maxWidth - (columns - 1) * 10) / columns;
        return Wrap(spacing: 10, runSpacing: 10, children: [
          for (final item in items) SizedBox(width: width, child: CupertinoButton(
            padding: const EdgeInsets.all(14),
            borderRadius: BorderRadius.circular(22),
            color: AppColors.secondaryBackground(context),
            onPressed: item.onTap,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: CupertinoDynamicColor.resolve(item.iconColor, context).withValues(alpha: .13), borderRadius: BorderRadius.circular(14)), child: Icon(item.icon, size: 24, color: CupertinoDynamicColor.resolve(item.iconColor, context))),
              const SizedBox(height: 12),
              Text(item.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.label(context))),
              const SizedBox(height: 5),
              Text(item.subtitle, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: AppColors.secondaryLabel(context))),
            ]),
          )),
        ]);
      }),
    ]);
  }
}
