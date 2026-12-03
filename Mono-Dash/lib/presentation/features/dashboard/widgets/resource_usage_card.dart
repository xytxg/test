import 'package:flutter/cupertino.dart';
import 'package:flutter_tabler_icons/flutter_tabler_icons.dart';

import '../../../../core/localization/l10n_x.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/utils/formatter.dart';
import '../../../../domain/entities/dashboard.dart';
import '../../../common/components/skeleton_item.dart';
import '../utils/dashboard_display_helpers.dart';
import 'dashboard_linear_meter.dart';

class DashboardResourceUsageCard extends StatelessWidget {
  const DashboardResourceUsageCard({
    super.key,
    required this.base,
    required this.current,
    required this.disk,
    this.loading = false,
  });

  final DashboardBase base;
  final DashboardCurrent current;
  final DiskUsage? disk;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;

    final metrics = <(IconData, String, double, String, Color)>[
      (TablerIcons.cpu, 'CPU', current.cpuUsedPercent, formatDashboardCpuUsage(base, current), CupertinoColors.systemGreen.resolveFrom(context)),
      (TablerIcons.device_sd_card, l10n.dashboard_memory, current.memoryUsedPercent, '${Formatter.adaptiveBytes(current.memoryUsed)} / ${Formatter.adaptiveBytes(current.memoryTotal)}', CupertinoColors.systemPurple.resolveFrom(context)),
      (TablerIcons.database, l10n.dashboard_disk, disk?.usedPercent ?? 0, disk == null ? '—' : '${Formatter.adaptiveBytes(disk!.used)} / ${Formatter.adaptiveBytes(disk!.total)}', CupertinoColors.systemBlue.resolveFrom(context)),
      (TablerIcons.arrows_diagonal, 'Swap', current.swapMemoryUsedPercent, current.swapMemoryTotal == 0 ? '—' : '${Formatter.adaptiveBytes(current.swapMemoryUsed)} / ${Formatter.adaptiveBytes(current.swapMemoryTotal)}', CupertinoColors.systemOrange.resolveFrom(context)),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(padding: const EdgeInsets.fromLTRB(2, 4, 2, 10), child: Text(l10n.dashboard_resourceUsageTitle, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.label(context)))),
      for (int i = 0; i < metrics.length; i += 2) ...[
        Row(children: [
          for (final m in metrics.skip(i).take(2)) Expanded(child: Padding(padding: EdgeInsets.only(left: m == metrics[i] ? 0 : 5, right: m == metrics[i] ? 5 : 0), child: _MetricTile(icon: m.$1, label: m.$2, percent: m.$3, value: m.$4, color: m.$5, loading: loading))),
        ]),
        if (i + 2 < metrics.length) const SizedBox(height: 10),
      ],
    ]);
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({required this.icon, required this.label, required this.percent, required this.value, required this.color, required this.loading});
  final IconData icon;
  final String label;
  final double percent;
  final String value;
  final Color color;
  final bool loading;
  @override
  Widget build(BuildContext context) {
    final p = percent.isFinite ? percent.clamp(0.0, 100.0).toDouble() : 0.0;
    final tint = p >= 90 ? CupertinoColors.systemRed.resolveFrom(context) : color;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: AppColors.secondaryBackground(context), borderRadius: BorderRadius.circular(20), border: Border.all(color: AppColors.separator(context).withValues(alpha: .12), width: .5)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Icon(icon, size: 18, color: tint), const SizedBox(width: 6), Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: AppColors.secondaryLabel(context), fontWeight: FontWeight.w600)))]),
        const SizedBox(height: 12),
        if (loading) const SkeletonItem.text(width: 72, height: 28) else Text('${p.toStringAsFixed(1)}%', style: TextStyle(fontSize: 29, fontWeight: FontWeight.w700, color: AppColors.label(context), letterSpacing: -1)),
        const SizedBox(height: 9),
        Stack(children: [DashboardLinearMeter(percent: 100, color: tint.withValues(alpha: .12)), if (!loading) DashboardLinearMeter(percent: p, color: tint)]),
        const SizedBox(height: 9),
        if (loading) const SkeletonItem.text(width: 90, height: 12) else Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: AppColors.secondaryLabel(context))),
      ]),
    );
  }
}
