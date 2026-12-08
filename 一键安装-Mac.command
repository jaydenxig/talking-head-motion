#!/bin/bash
# talking-head-motion 一键安装（macOS）：双击运行。
# 双击提示「无法打开」或「无法验证开发者」的话：打开「终端」，把这个文件拖进终端窗口，按回车。
# 除了 Node.js（没有的话会弹出官方安装窗口），其余都装在 skills/talking-head-motion/template 里（node_modules、.runtime），重复双击没关系。
cd "$(dirname "$0")/skills/talking-head-motion/template" || { echo "没找到模板文件夹，请确认这个文件还在仓库根目录。"; read -r -p "按回车关闭"; exit 1; }
NODE_VER=v22.12.0
echo "== talking-head-motion 一键安装 =="
echo "安装位置：$PWD"

node_ok() { command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 18 ]; }

echo
echo "【0】Node.js"
if ! node_ok; then
  echo "  这台电脑上没有 Node.js（或版本太旧），下载官方安装包（约 85 MB）…"
  PKG="${TMPDIR:-/tmp}/node-$NODE_VER.pkg"
  ok=""
  for U in "https://npmmirror.com/mirrors/node/$NODE_VER/node-$NODE_VER.pkg" "https://nodejs.org/dist/$NODE_VER/node-$NODE_VER.pkg"; do
    if curl -fL --connect-timeout 15 --progress-bar -o "$PKG" "$U"; then ok=1; break; fi
    echo "  从 $U 下载没成功，换一个地址"
  done
  if [ -n "$ok" ]; then
    echo "  马上弹出 Node.js 安装窗口：一路点「继续」，最后输入开机密码。装完关掉那个窗口，这里会自动接着往下走。"
    open -W "$PKG"
    export PATH="/usr/local/bin:$PATH"
  fi
  if ! node_ok; then
    echo "  ✗ Node.js 没装上。请到 nodejs.org 下载安装包装好，再双击一次这个文件。"
    read -r -p "按回车关闭"; exit 1
  fi
fi
echo "  ✓ 用的是 $(node -v)（$(command -v node)）"

echo
echo "【0】模板依赖（Remotion 等，第一次要几分钟）"
if curl -s -o /dev/null -m 5 https://registry.npmjs.org/react; then R=https://registry.npmjs.org; R2=https://registry.npmmirror.com
else R=https://registry.npmmirror.com; R2=https://registry.npmjs.org; fi
export THM_REGISTRY="$R"
echo "  npm 源：$R"
if ! npm install --no-audit --no-fund --registry "$R"; then
  echo "  换个源再试一次：$R2"
  export THM_REGISTRY="$R2"
  npm install --no-audit --no-fund --registry "$R2" || { echo "  ✗ 依赖没装上，把上面的报错发给你的 AI 看看。"; read -r -p "按回车关闭"; exit 1; }
fi

node tools/setup.mjs
echo
read -r -p "按回车关闭窗口"
