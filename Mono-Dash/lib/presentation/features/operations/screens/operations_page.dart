import 'dart:async';
import 'dart:io';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../../core/theme/app_theme.dart';
import '../../../../domain/entities/server.dart';
import '../../../common/components/frosted_scaffold.dart';
import '../../../common/components/info_panel.dart';
import '../../servers/providers/servers_provider.dart';
import '../utils/diagnostic_target.dart';

class OperationsPage extends ConsumerStatefulWidget {
  const OperationsPage({super.key});
  @override
  ConsumerState<OperationsPage> createState() => _OperationsPageState();
}

class _OperationsPageState extends ConsumerState<OperationsPage> {
  final _target = TextEditingController();
  final _notes = TextEditingController();
  static const _notesKey = 'xy.ops.notes.v1';
  final List<String> _history = [];
  bool _busy = false;
  bool _notesReady = false;
  bool _saving = false;
  bool _copied = false;
  String? _result;
  int _mode = 0;
  int _section = 0;

  bool get _zh => Localizations.localeOf(context).languageCode == 'zh';
  String tr(String zh, String en) => _zh ? zh : en;
  @override
  void initState() {
    super.initState();
    _loadNotes();
  }
  Future<void> _loadNotes() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      _notes.text = prefs.getString(_notesKey) ?? '';
      setState(() => _notesReady = true);
    } catch (_) {
      if (mounted) setState(() => _notesReady = false);
    }
  }
  Future<void> _saveNotes() async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!await prefs.setString(_notesKey, _notes.text)) throw StateError('save');
      if (mounted) await showCupertinoDialog<void>(context: context, builder: (ctx) => CupertinoAlertDialog(title: Text(tr('已保存','Saved')), actions: [CupertinoDialogAction(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))]));
    } catch (_) {
      if (mounted) await showCupertinoDialog<void>(context: context, builder: (ctx) => CupertinoAlertDialog(title: Text(tr('保存失败','Could not save')), actions: [CupertinoDialogAction(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))]));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  void dispose() {
    _target.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _pickServer(List<Server> servers) async {
    if (servers.isEmpty || _busy) return;
    final server = await showCupertinoModalPopup<Server>(context: context, builder: (ctx) => CupertinoActionSheet(
      title: Text(tr('选择服务器','Choose server')),
      actions: [for (final server in servers) CupertinoActionSheetAction(onPressed: () => Navigator.pop(ctx, server), child: Text(server.displayName))],
      cancelButton: CupertinoActionSheetAction(onPressed: () => Navigator.pop(ctx), child: Text(tr('取消','Cancel'))),
    ));
    if (!mounted || server == null) return;
    _target.text = server.baseUrl.toString();
  }

  Future<void> _run() async {
    if (_busy) return;
    final uri = parseDiagnosticTarget(_target.text);
    if (uri == null) {
      setState(() => _result = tr('请输入有效的 HTTP(S) 地址或主机:端口，不包含账号、参数或片段。','Enter an HTTP(S) URL or host:port without credentials, query or fragment.'));
      return;
    }
    FocusScope.of(context).unfocus();
    final mode = _mode;
    final timer = Stopwatch()..start();
    final lines = <String>['${['DNS','TCP','HTTP / TLS'][mode]}  ${uri.host}:${uri.port}'];
    setState(() { _busy = true; _result = null; _copied = false; });
    HttpClient? client;
    Socket? socket;
    try {
      if (mode == 0) {
        final addresses = await InternetAddress.lookup(uri.host).timeout(const Duration(seconds: 8));
        lines.addAll(addresses.map((a) => a.address));
      } else if (mode == 1) {
        socket = await Socket.connect(uri.host, uri.port, timeout: const Duration(seconds: 8));
        lines.add('TCP connected');
      } else {
        client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
        final request = await client.headUrl(uri).timeout(const Duration(seconds: 8));
        request.followRedirects = false;
        final response = await request.close().timeout(const Duration(seconds: 8));
        lines.add('HTTP ${response.statusCode}');
        if (uri.scheme == 'https') lines.add(tr('TLS 证书验证通过','TLS certificate verified'));
        lines.add(tr('不自动跟随重定向','Redirects not followed'));
      }
      lines.add('${timer.elapsedMilliseconds} ms');
    } on TimeoutException {
      lines.add(tr('请求超时','Timed out'));
    } on HandshakeException {
      lines.add(tr('TLS 握手或证书验证失败','TLS handshake or certificate validation failed'));
    } on SocketException {
      lines.add(tr('网络连接或 DNS 失败','Network connection or DNS failed'));
    } catch (_) {
      lines.add(tr('检查失败','Check failed'));
    } finally {
      socket?.destroy();
      client?.close(force: true);
    }
    if (!mounted) return;
    final result = lines.join('\n');
    setState(() {
      _result = result;
      _busy = false;
      _history.insert(0, result);
      if (_history.length > 20) _history.removeLast();
    });
  }

  Future<void> _copy(String value) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (mounted) setState(() => _copied = true);
  }

  @override
  Widget build(BuildContext context) {
    final servers = ref.watch(serversNotifierProvider).valueOrNull ?? const <Server>[];
    return FrostedScaffold(
      title: tr('运维工作台','Operations'),
      showBackButton: false,
      largeTitle: true,
      body: ListView(
        padding: EdgeInsets.fromLTRB(16, FrostedScaffold.contentTopPadding(context) + 64, 16, 140),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          Text(tr('诊断网络 · 记录维护事项','Diagnose connectivity and keep runbooks'), style: TextStyle(fontSize: 14, color: AppColors.secondaryLabel(context))),
          const SizedBox(height: 16),
          CupertinoSlidingSegmentedControl<int>(groupValue: _section, children: {0: Text(tr('网络诊断','Diagnostics')), 1: Text(tr('备忘录','Runbook')), 2: Text(tr('健康巡检','Health'))}, onValueChanged: (value) { if (value != null) setState(() => _section = value); }),
          const SizedBox(height: 16),
          if (_section == 0) ...[
            InfoPanel(title: tr('连接检查','Connection check'), icon: CupertinoIcons.waveform_path_ecg, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              CupertinoSlidingSegmentedControl<int>(groupValue: _mode, children: const {0: Text('DNS'),1: Text('TCP'),2: Text('HTTP/TLS')}, onValueChanged: _busy ? (_) {} : (value) { if (value != null) setState(() => _mode = value); }),
              const SizedBox(height: 14),
              CupertinoTextField(controller: _target, enabled: !_busy, placeholder: 'https://example.com:443', keyboardType: TextInputType.url, autocorrect: false, padding: const EdgeInsets.all(12), textInputAction: TextInputAction.go, onSubmitted: (_) => _run()),
              CupertinoButton(onPressed: servers.isEmpty || _busy ? null : () => _pickServer(servers), child: Text(tr('从已添加服务器选择','Choose a saved server'))),
              CupertinoButton.filled(onPressed: _busy ? null : _run, child: _busy ? const CupertinoActivityIndicator() : Text(tr('开始检查','Run check'))),
              const SizedBox(height: 10),
              Text(tr('仅手动执行，不发送 API 密钥；HTTPS 不跳过证书验证。','Runs on demand, sends no API key and validates HTTPS certificates.'), style: TextStyle(fontSize: 12, color: AppColors.secondaryLabel(context))),
            ])),
            if (_result != null) ...[
              const SizedBox(height: 14),
              InfoPanel(title: tr('检查结果','Result'), trailing: CupertinoButton(padding: EdgeInsets.zero, minimumSize: const Size(44,44), onPressed: () => _copy(_result!), child: Icon(_copied ? CupertinoIcons.check_mark : CupertinoIcons.doc_on_doc)), child: Text(_result!, style: TextStyle(fontFamily: 'monospace', fontSize: 13, color: AppColors.label(context)))),
            ],
            if (_history.isNotEmpty) ...[
              const SizedBox(height: 14),
              InfoPanel(title: tr('本次会话记录','Session history'), trailing: CupertinoButton(padding: EdgeInsets.zero, onPressed: _busy ? null : () => setState(_history.clear), child: Text(tr('清空','Clear'))), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final result in _history) Padding(padding: const EdgeInsets.only(bottom: 12), child: CupertinoButton(padding: const EdgeInsets.symmetric(vertical: 6), onPressed: () => setState(() { _result = result; _copied = false; }), child: Align(alignment: Alignment.centerLeft, child: Text(result, style: TextStyle(fontSize: 12, color: AppColors.label(context))))))])),
            ],
          ] else if (_section == 1) ...[
            InfoPanel(title: tr('维护备忘录','Maintenance runbook'), icon: CupertinoIcons.doc_text, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(tr('仅保存在本机，不进行云同步。请勿保存密码或 API 密钥。','Stored locally, not synced. Do not store passwords or API keys.'), style: TextStyle(fontSize: 12, color: AppColors.secondaryLabel(context))),
              const SizedBox(height: 12),
              CupertinoTextField(controller: _notes, enabled: _notesReady && !_saving, minLines: 8, maxLines: 16, padding: const EdgeInsets.all(12), placeholder: tr('待办、维护步骤、故障记录…','Tasks, maintenance steps, incident notes…')),
              const SizedBox(height: 12),
              CupertinoButton.filled(onPressed: _notesReady && !_saving ? _saveNotes : null, child: Text(tr('保存','Save'))),
              if (!_notesReady) CupertinoButton(onPressed: _loadNotes, child: Text(tr('重新读取','Reload notes'))),
            ])),
          ] else ...[
            _FleetHealth(servers: servers),
          ],
        ],
      ),
    );
  }
}

class _FleetHealth extends ConsumerStatefulWidget {
  const _FleetHealth({required this.servers});
  final List<Server> servers;
  @override
  ConsumerState<_FleetHealth> createState() => _FleetHealthState();
}
class _FleetHealthState extends ConsumerState<_FleetHealth> {
  int threshold = 90;
  @override
  Widget build(BuildContext context) {
    final zh = Localizations.localeOf(context).languageCode == 'zh';
    final issues = <(String,String)>[];
    int ready = 0, pending = 0;
    for (final server in widget.servers) {
      final value = ref.watch(serverDashboardSnapshotProvider(server.id));
      if (value.isLoading) { pending++; continue; }
      if (value.hasError) { issues.add((server.displayName, zh ? '面板请求失败' : 'Panel request failed')); continue; }
      final cur = value.valueOrNull?.dashboard.current;
      if (cur == null) { pending++; continue; }
      ready++;
      final metrics = <String>[];
      if (cur.cpuUsedPercent.isFinite && cur.cpuUsedPercent >= threshold) metrics.add('CPU ${cur.cpuUsedPercent.toStringAsFixed(1)}%');
      if (cur.memoryUsedPercent.isFinite && cur.memoryUsedPercent >= threshold) metrics.add('${zh ? '内存' : 'Memory'} ${cur.memoryUsedPercent.toStringAsFixed(1)}%');
      final disks = cur.disks.where((d) => d.usedPercent.isFinite && d.usedPercent >= threshold).toList();
      if (disks.isNotEmpty) metrics.add('${zh ? '高使用率磁盘' : 'High-use disks'}: ${disks.length}');
      if (metrics.isNotEmpty) issues.add((server.displayName,metrics.join(' · ')));
    }
    final summary = '${zh ? '健康巡检' : 'Health check'} · ${DateTime.now().toLocal()}\n${zh ? '已读取' : 'Read'}: $ready / ${widget.servers.length}\n${zh ? '待检查' : 'Pending'}: $pending\n${zh ? '异常或高负载' : 'Issues'}: ${issues.length}\n${issues.map((e)=>'${e.$1}: ${e.$2}').join('\n')}';
    return InfoPanel(title: zh ? '服务器健康巡检' : 'Fleet health', icon: CupertinoIcons.waveform_path_ecg, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(zh ? '根据已获取的面板数据检查 CPU、内存及磁盘。不是持续后台告警。' : 'Checks current panel snapshots for CPU, memory and disk usage. Not a background alert service.', style: TextStyle(fontSize: 12,color:AppColors.secondaryLabel(context))),
      const SizedBox(height: 12),
      CupertinoSlidingSegmentedControl<int>(groupValue:threshold,children:const {80:Text('≥ 80%'),90:Text('≥ 90%'),95:Text('≥ 95%')},onValueChanged:(v){if(v!=null)setState(()=>threshold=v);}),
      const SizedBox(height: 14),
      Text('${zh ? '已读取' : 'Read'} $ready / ${widget.servers.length} · ${zh ? '待检查' : 'Pending'} $pending',style:TextStyle(color:AppColors.secondaryLabel(context),fontSize:13)),
      const SizedBox(height: 8),
      Text('${issues.length} ${zh ? '台需关注' : 'need attention'}',style:TextStyle(fontSize:25,fontWeight:FontWeight.w700,color:issues.isEmpty?AppColors.label(context):CupertinoColors.systemOrange.resolveFrom(context))),
      if (issues.isEmpty) Padding(padding:const EdgeInsets.symmetric(vertical:12),child:Text(widget.servers.isEmpty?(zh?'请先添加服务器':'Add a server first'):(pending>0?(zh?'等待检查完成':'Waiting for checks'):(zh?'当前样本未发现超阈值或连接异常':'No issues detected in current samples')),style:TextStyle(color:AppColors.secondaryLabel(context)))),
      for(final issue in issues) Padding(padding:const EdgeInsets.symmetric(vertical:8),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(issue.$1,style:TextStyle(fontWeight:FontWeight.w600,color:AppColors.label(context))),Text(issue.$2,style:TextStyle(fontSize:13,color:AppColors.secondaryLabel(context)))])),
      CupertinoButton.filled(onPressed:widget.servers.isEmpty||pending>0?null:(){for(final server in widget.servers){ref.invalidate(serverDashboardSnapshotProvider(server.id));}},child:Text(zh?'重新巡检':'Refresh checks')),
      CupertinoButton(onPressed:widget.servers.isEmpty?null:()async{await Clipboard.setData(ClipboardData(text:summary));},child:Text(zh?'复制巡检报告':'Copy report')),
    ]));
  }
}
