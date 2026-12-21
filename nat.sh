#!/bin/sh
# Snell v6 + Xray VLESS / REALITY / Vision for Alpine Linux behind IPv4 NAT.
# Usage: sh nat.sh [install [public-host snell-public[:local] vless-public[:local]]]
# Set REALITY_SNI to change the TLS target. NAT_CACHE may point to pre-downloaded ZIPs.
set -eu
umask 077
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
APP=/opt/natproxy
CTL=/usr/local/bin/natctl
CONF=$APP/config
SVCS="nat-snell nat-vless"
SN_VER=6.0.0
XR_VER=26.11.9
work='' rollback='' lock=''
fail() { printf '错误：%s\n' "$*" >&2; exit 1; }
say() { printf '%s\n' "$*"; }
usage() {
    cat <<'HELP'
natctl show      查看 Surge 节点与 VLESS 链接（含密钥）
natctl status    查看端口和服务状态
natctl map       修改公网入口和端口映射，保留密钥
natctl start     启动两项服务
natctl stop      停止两项服务
natctl restart   重启两项服务
natctl logs      查看近期日志
natctl remove    卸载本脚本创建的服务与配置
HELP
}

# Accept only IPv4 literals and simple DNS names. No shell commands are sourced.
valid_host() {
    case "$1" in ''|*[!a-zA-Z0-9.-]*|.*|*.|*..*) return 1 ;; esac
    [ "${#1}" -le 253 ] || return 1
    printf '%s\n' "$1" | awk -F. '
        NF < 2 {exit 1}
        /^[0-9.]+$/ {
            if (NF!=4) exit 1
            for(i=1;i<=4;i++) if($i>255 || $i~/^0[0-9]/) exit 1
            exit 0
        }
        { for(i=1;i<=NF;i++) if(length($i)>63 || $i~/^-|-$|^$/) exit 1 }
    '
}
valid_port() {
    case "$1" in ''|0*|*[!0-9]*) return 1 ;; esac
    [ "${#1}" -le 5 ] && [ "$1" -le 65535 ]
}
parse_pair() {
    outside=${1%%:*}
    inside=${1#*:}
    if ! valid_port "$outside" || ! valid_port "$inside"; then fail '端口请填 1–65535，例如 31001 或 31001:7177。'; fi
    [ "$inside" != 22 ] || fail '内网 22 端口留给 SSH，请换一条映射。'
}
get_map() {
    if [ "$#" -eq 0 ]; then
        say '先在商家面板准备两条 TCP 映射。外网 31001 → 内网 7177 就填 31001:7177，同号只填一个数字。'
        printf '公网入口 IPv4 或域名（不带协议和端口）> '
        IFS= read -r host || fail '缺少公网入口。'
        printf 'Snell  外网端口:内网端口 > '
        IFS= read -r sm || fail '缺少 Snell 端口。'
        printf 'VLESS  外网端口:内网端口 > '
        IFS= read -r vm || fail '缺少 VLESS 端口。'
    elif [ "$#" -eq 3 ]; then
        host=$1 sm=$2 vm=$3
    else
        fail '请交互运行，或给出三个参数：公网入口 Snell映射 VLESS映射。'
    fi
    valid_host "$host" || fail '公网入口格式错误，请填商家提供的 IPv4 或域名。'
    parse_pair "$sm"; sp=$outside sl=$inside
    parse_pair "$vm"; vp=$outside vl=$inside
    if [ "$sp" = "$vp" ] || [ "$sl" = "$vl" ]; then fail '两条 TCP 映射的外网端口不能相同，内网端口也不能相同。'; fi
    sni=${REALITY_SNI:-${sni:-www.microsoft.com}}
    if ! valid_host "$sni" || [ "$host" = "$sni" ]; then fail 'REALITY_SNI 需为另一个支持 TLS 1.3 的域名。'; fi
    case "$sni" in *[a-zA-Z]*) ;; *) fail 'REALITY_SNI 必须为域名。' ;; esac
    say "Snell  $host:$sp → 本机 TCP $sl"
    say "VLESS  $host:$vp → 本机 TCP $vl，REALITY 目标 $sni:443"
}

# Inspect kernel state without requiring netlink, which some NAT containers disable.
listens() {
    lp=$(printf '%04X' "$1")
    cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | awk -v p="$lp" -v uid="${2:-}" '
        $4=="0A" && (uid=="" || $8==uid) {
            split($2, a, ":"); if (toupper(a[2])==p) ok=1
        }
        END {exit !ok}'
}
free_ports() {
    for port in "$sl" "$vl"; do
        if listens "$port"; then
            if [ "$action" = map ] && { listens "$port" "$(id -u nat-snell)" || listens "$port" "$(id -u nat-vless)"; }; then
                continue
            fi
            fail "本机 TCP $port 已被占用。请换映射，现有进程不会被终止。"
        fi
    done
}
fetch() {
    url=$1 sum=$2 bin=$3
    file=${url##*/}
    say "准备 $file"
    if [ -n "${NAT_CACHE:-}" ] && [ -f "$NAT_CACHE/$file" ]; then
        cp "$NAT_CACHE/$file" "$work/file.zip"
    else
        curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 12 \
            --max-time 180 -o "$work/file.zip" "$url" || fail "下载失败，请检查 DNS、磁盘及网络：$url"
    fi
    printf '%s  %s\n' "$sum" "$work/file.zip" | sha256sum -c - >/dev/null || fail "$file 校验失败，已拒绝执行。"
    unzip -p "$work/file.zip" "$bin" >"$work/$bin" || fail "$file 解压失败。"
    chmod 755 "$work/$bin"
    rm -f "$work/file.zip"
}
downloads() {
    case "$(apk --print-arch)" in
        x86_64)
            sa=amd64 xa=64
            ss=8a9c4463ca87cfa5eaa37c6af0d37ab93ea275aa12391985bb2a375ca3abd7f2
            xs=b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82 ;;
        aarch64)
            sa=aarch64 xa=arm64-v8a
            ss=a0b2915cbc77dc3baf8fa069e741c20808d8a10c3a8a93e709a0a580645c3bd7
            xs=64ed6858982a7f5eb85d88b811089063bd4f17561f4c8f44e0f1dc8e6f6430be ;;
        x86)
            sa=i386 xa=32
            ss=67060ef79ac4ef0bb64c520302396620b3a06f8f6d5ceb450be283e4fa749335
            xs=225343a01db48e23c1d3091e7fa45971b0d12c20943927846a4a87da374e384d ;;
        *) fail '本脚本支持 Alpine x86_64、aarch64、x86。' ;;
    esac
    apk add --no-cache curl ca-certificates unzip libgcc libstdc++ gcompat openrc || fail '安装依赖失败，请检查 Alpine 软件源和 DNS。'
    fetch "https://dl.nssurge.com/snell/snell-server-v$SN_VER-linux-$sa.zip" "$ss" snell-server
    fetch "https://github.com/XTLS/Xray-core/releases/download/v$XR_VER/Xray-linux-$xa.zip" "$xs" xray
    "$work/snell-server" -v || fail 'Snell 无法运行，请检查 gcompat 和 libstdc++。'
    "$work/xray" version
}
randhex() {
    od -An -N "$1" -tx1 /dev/urandom | tr -d ' \n'
}
make_keys() {
    psk=$(randhex 16)
    sid=$(randhex 8)
    uuid=$("$work/xray" uuid)
    pair=$("$work/xray" x25519)
    priv=$(printf '%s\n' "$pair" | awk -F': *' '/^PrivateKey:/{print $2}')
    pub=$(printf '%s\n' "$pair" | awk -F': *' '/^(Password|PublicKey)/{print $2}')
    if [ "${#psk}" != 32 ] || [ "${#sid}" != 16 ] || [ "${#uuid}" != 36 ] ||
        [ "${#priv}" != 43 ] || [ "${#pub}" != 43 ]; then fail '凭据生成失败，已中止。'; fi
    printf '%s %s %s %s %s\n' "$psk" "$sid" "$uuid" "$priv" "$pub" >"$work/keys"
}

render() {
    dir=$work/new
    mkdir -m 755 "$dir"
    read -r psk sid uuid priv pub <"$APP/keys"
    printf '%s %s %s %s %s %s\n' "$host" "$sp" "$sl" "$vp" "$vl" "$sni" >"$dir/map"
    cat >"$dir/snell.conf" <<END
[snell-server]
listen = 0.0.0.0:$sl
psk = $psk
mode = default
dns-ip-preference = prefer-ipv4
END
    cat >"$dir/xray.json" <<END
{
  "log": {"loglevel":"error","access":"none"},
  "inbounds": [{
    "listen":"0.0.0.0", "port":$vl, "protocol":"vless",
    "settings": {"clients":[{"id":"$uuid","flow":"xtls-rprx-vision"}],"decryption":"none"},
    "streamSettings": {
      "network":"raw","security":"reality",
      "realitySettings": {
        "target":"$sni:443","serverNames":["$sni"],
        "privateKey":"$priv","shortIds":["$sid"]
      }
    }
  }],
  "outbounds": [{"protocol":"freedom"}]
}
END
    "$APP/xray" run -test -config "$dir/xray.json" >/dev/null || fail 'Xray 配置自检失败。'
    chgrp nat-snell "$dir/snell.conf"
    chgrp nat-vless "$dir/xray.json"
    chmod 640 "$dir/snell.conf" "$dir/xray.json"
    if [ "$sl" -lt 1024 ]; then touch "$dir/nat-snell.low"; fi
    if [ "$vl" -lt 1024 ]; then touch "$dir/nat-vless.low"; fi
    cat >"$dir/client.txt" <<END

复制以下两行到 Surge 已有的 [Proxy] 段，切勿公开：
NAT-Snell6 = snell, $host, $sp, psk=$psk, version=6
NAT-VLESS = vless, $host, $vp, username=$uuid, flow=xtls-rprx-vision, sni=$sni, reality-public-key=$pub, reality-short-id=$sid

VLESS 导入链接：
vless://$uuid@$host:$vp?encryption=none&security=reality&type=tcp&flow=xtls-rprx-vision&sni=$sni&fp=chrome&pbk=$pub&sid=$sid#NAT-VLESS
END
}
load_map() {
    read -r host sp sl vp vl sni <"$CONF/map"
}
has_rc() { [ -e /run/openrc/softlevel ]; }
select_service() {
    svc=$1
    case "$svc" in
        nat-snell) bin=snell-server; args="-l error -c $CONF/snell.conf"; port=$sl; ext=$sp ;;
        nat-vless) bin=xray; args="run -config $CONF/xray.json"; port=$vl; ext=$vp ;;
        *) fail '服务名错误。' ;;
    esac
    log=/var/log/$svc.log
    pidfile=/run/$svc.standalone.pid
}
write_service() {
    select_service "$1"
    cat >"/etc/init.d/$svc" <<END
#!/sbin/openrc-run
supervisor=supervise-daemon
command="$APP/$bin"
command_args="$args"
command_user="$svc:$svc"
output_log="$log"
error_log="$log"
respawn_delay=3
respawn_max=5
respawn_period=60
if [ -f "$CONF/$svc.low" ]; then capabilities="^cap_net_bind_service"; fi
depend() { after net; }
END
    chmod 755 "/etc/init.d/$svc"
}
# For container images where OpenRC is installed but is not PID 1's init system.
standalone_running() {
    [ -s "$pidfile" ] || return 1
    pid=$(cat "$pidfile")
    case "$pid" in ''|*[!0-9]*) return 1 ;; esac
    [ -r "/proc/$pid/status" ] && awk -v uid="$(id -u "$svc")" \
        '$1=="Uid:" && $2==uid {found=1} END {exit !found}' "/proc/$pid/status"
}
service_action() {
    select_service "$1"
    if has_rc; then
        rc-service "$svc" "$2"
        return
    fi
    if [ "$2" = stop ]; then
        if standalone_running; then
            start-stop-daemon -K -p "$pidfile" -u "$svc" -R TERM/5/KILL/2 || return 1
        fi
        rm -f "$pidfile"
    elif ! standalone_running; then
        rm -f "$pidfile"
        set --
        if [ -f "$CONF/$svc.low" ]; then set -- --capabilities '^cap_net_bind_service'; fi
        # The argument list contains only fixed paths and options from select_service.
        # shellcheck disable=SC2086
        start-stop-daemon -S -b -m -p "$pidfile" -u "$svc:$svc" -1 "$log" -2 "$log" \
            "$@" -x "$APP/$bin" -- $args
    fi
}
status() {
    load_map
    rc=0
    if has_rc; then say '服务管理：OpenRC'; else say '服务管理：容器后台模式，重启后需执行 natctl start。'; fi
    for name in $SVCS; do
        select_service "$name"
        if listens "$port" "$(id -u "$name")"; then state=已监听; else state=未监听; rc=1; fi
        say "$name  $host:$ext → TCP $port  $state"
    done
    return "$rc"
}
logs() {
    for name in $SVCS; do
        say "---- $name ----"
        tail -n 15 "/var/log/$name.log" || :
    done
}
start_all() {
    load_map
    for name in $SVCS; do service_action "$name" start || return 1; done
    tries=0
    until status >/dev/null; do
        tries=$((tries + 1))
        if [ "$tries" -ge 12 ]; then
            logs >&2
            say '请确认端口空闲，若容器限制低端口，请改用 1024 以上的内网端口。' >&2
            return 1
        fi
        sleep 1
    done
    status
}
stop_all() {
    failed=0
    for name in $SVCS; do service_action "$name" stop || failed=1; done
    return "$failed"
}

exists() { [ -e "$1" ] || [ -L "$1" ]; }
preflight() {
    [ -f "$0" ] || fail '请先下载脚本到本地，再用 sh 运行。'
    for path in "$APP" "$CTL"; do
        if exists "$path"; then fail "路径已存在，未覆盖 $path"; fi
    done
    for name in $SVCS; do
        for path in "/etc/init.d/$name" "/etc/conf.d/$name" "/var/log/$name.log" "/run/$name.standalone.pid" "/etc/runlevels/default/$name"; do
            if exists "$path"; then fail "已有同名文件，未覆盖 $path"; fi
        done
        if id "$name" >/dev/null 2>&1 || grep -q "^$name:" /etc/group; then fail "已存在用户或组 $name，已停止。"; fi
    done
}
remove_files() {
    for name in $SVCS; do
        if [ -L "/etc/runlevels/default/$name" ]; then rc-update del "$name" default || return 1; fi
        rm -f "/etc/init.d/$name" "/run/$name.standalone.pid" "/var/log/$name.log"
        if id "$name" >/dev/null 2>&1; then deluser "$name" || return 1; fi
        if grep -q "^$name:" /etc/group; then delgroup "$name" || return 1; fi
    done
    rm -f "$CTL"
    rm -rf "$APP"
}
cleanup() {
    code=$?
    trap - EXIT HUP INT TERM
    set +e
    case "$rollback" in
        install)
            say '安装没有完成，正在清理本次创建的服务。' >&2
            if [ -f "$CONF/map" ]; then
                for name in $SVCS; do
                    if [ -x "/etc/init.d/$name" ]; then service_action "$name" stop; fi
                done
            fi
            remove_files || say '清理未完成，请检查 /opt/natproxy 和 OpenRC 服务。' >&2 ;;
        map)
            say '映射修改失败，正在恢复原配置。' >&2
            if [ -d "$work/previous" ]; then
                stop_all
                if [ -d "$CONF" ]; then mv "$CONF" "$work/failed"; fi
                if ! mv "$work/previous" "$CONF"; then
                    say "原配置已保留在 $work/previous，请手动恢复。" >&2
                    work=''
                fi
            fi
            if [ -f "$CONF/map" ]; then start_all || say '请用 natctl logs 查看错误。' >&2; fi ;;
    esac
    if [ -n "$work" ]; then rm -rf "$work"; fi
    if [ -n "$lock" ]; then rmdir "$lock"; fi
    exit "$code"
}
install_services() {
    preflight
    downloads
    make_keys
    rollback=install
    mkdir -m 755 "$APP"
    mv "$work/snell-server" "$work/xray" "$work/keys" "$APP/"
    for name in $SVCS; do
        addgroup -S "$name"
        adduser -S -D -H -G "$name" -s /sbin/nologin "$name"
        touch "/var/log/$name.log"
        chown "$name:$name" "/var/log/$name.log"
        write_service "$name"
    done
    render
    mv "$work/new" "$CONF"
    install -m 755 "$0" "$CTL"
    start_all || fail '服务未能正常监听，已中止安装。'
    if has_rc; then
        for name in $SVCS; do rc-update add "$name" default; done
        say '已加入 OpenRC 默认启动级别。'
    fi
    rollback=''
}
change_map() {
    render
    rollback=map
    stop_all || fail '停止旧服务失败。'
    mv "$CONF" "$work/previous"
    mv "$work/new" "$CONF"
    start_all || fail '新配置启动失败。'
    rollback=''
}

[ "$(id -u)" -eq 0 ] || fail '请用 root 运行。'
if [ ! -f /etc/alpine-release ] || ! command -v apk >/dev/null; then fail '本脚本适用于 Alpine Linux。'; fi
[ -r /proc/net/tcp ] || fail '容器未提供 /proc/net/tcp，无法检查监听端口。'
action=${1:-install}
if [ "$#" -gt 0 ]; then shift; fi
case "$action" in
    help|-h|--help) usage; exit 0 ;;
    install)
        if [ -f "$CONF/map" ] && [ -x "$CTL" ]; then
            say '已经安装，未更改配置和密钥。修改映射请运行 natctl map。'
            status || :
            usage
            exit 0
        fi ;;
    show|status|logs|start|stop|restart|map|remove)
        if [ ! -f "$CONF/map" ] || [ ! -x "$CTL" ]; then fail '尚未安装，请先运行安装脚本。'; fi
        load_map ;;
    *) usage; exit 1 ;;
esac
case "$action" in
    status) status; exit ;;
    logs) logs; exit ;;
    show) cat "$CONF/client.txt"; exit ;;
    install|map) get_map "$@"; free_ports ;;
    remove)
        printf '将删除两项服务、配置、密钥及日志，保留系统依赖。输入 DELETE 确认 > '
        read -r answer && [ "$answer" = DELETE ] || exit 1 ;;
esac
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
mkdir /run/natproxy.lock 2>/dev/null || fail '已有管理操作在运行，或 /run 不可写。'
lock=/run/natproxy.lock
case "$action" in
    install|map)
        (umask 022; mkdir -p /opt /usr/local/bin /var/log)
        work=$(mktemp -d /opt/.natproxy.XXXXXX)
        if [ "$action" = install ]; then install_services; else change_map; fi
        say '本机监听正常。公网能否连接取决于商家的 TCP 映射和防火墙。'
        cat "$CONF/client.txt"
        say '再次查看运行 natctl show，修改映射运行 natctl map，查看帮助运行 natctl help。' ;;
    start) start_all ;;
    stop) stop_all ;;
    restart) stop_all && start_all ;;
    remove) stop_all || fail '停止失败，已保留配置。'; remove_files; say '已卸载。' ;;
esac
