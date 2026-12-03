/// Only explicit HTTP(S) targets, without credentials or query tokens.
Uri? parseDiagnosticTarget(String text) {
  final raw = text.trim();
  if (raw.isEmpty || raw.length > 2048 || RegExp(r'\s').hasMatch(raw)) return null;
  try {
    final uri = Uri.tryParse(raw.contains('://') ? raw : 'https://$raw');
    if (uri == null || !uri.hasAuthority || uri.host.isEmpty ||
        !{'http', 'https'}.contains(uri.scheme) || uri.userInfo.isNotEmpty ||
        uri.hasQuery || uri.hasFragment || uri.port < 1 || uri.port > 65535) return null;
    return uri;
  } on FormatException {
    return null;
  }
}
