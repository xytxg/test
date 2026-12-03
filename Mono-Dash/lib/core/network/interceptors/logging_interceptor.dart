import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../../utils/app_logger.dart';

/// Logs HTTP metadata only. Never records URLs, headers or payloads,
/// which may contain API credentials, file contents or database passwords.
class LoggingInterceptor extends Interceptor {
  static const _tag = 'network.http';

  /// Legacy debug setting; payload logging is intentionally disabled.
  static bool showResponseData = false;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (kDebugMode) {
      AppLogger.d(_tag, 'HTTP ${options.method} request');
    }
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    if (kDebugMode) {
      AppLogger.d(_tag, 'HTTP ${response.requestOptions.method} status=${response.statusCode}');
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    AppLogger.w(_tag, 'HTTP ${err.requestOptions.method} status=${err.response?.statusCode} type=${err.type}');
    handler.next(err);
  }
}
