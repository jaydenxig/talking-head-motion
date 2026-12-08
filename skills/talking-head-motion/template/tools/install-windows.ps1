# talking-head-motion 一键安装（Windows），由仓库根目录的「一键安装-Windows.bat」调用。
# 除了 Node.js（没有的话会弹出官方安装窗口），其余都装在 template 文件夹里（node_modules、.runtime），重复运行没关系。
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$template = Split-Path $PSScriptRoot -Parent
Set-Location $template
$NodeVer = 'v22.12.0'
Write-Host '== talking-head-motion 一键安装 =='
Write-Host "安装位置：$template"

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Node-Ok {
  try { $v = & node -p "process.versions.node.split('.')[0]" 2>$null; return ([int]$v -ge 18) } catch { return $false }
}
function Get-File($urls, $dest) {
  foreach ($u in $urls) {
    try {
      if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        & curl.exe -fL --connect-timeout 15 --progress-bar -o $dest $u
        if ($LASTEXITCODE -eq 0) { return $true }
      } else {
        Invoke-WebRequest -Uri $u -OutFile $dest -UseBasicParsing -TimeoutSec 600
        return $true
      }
    } catch {}
    Write-Host "  从 $u 下载没成功，换一个地址"
  }
  return $false
}

Write-Host ''
Write-Host '【0】Node.js'
if (-not (Node-Ok)) {
  Write-Host '  这台电脑上没有 Node.js（或版本太旧），下载官方安装包（约 30 MB）…'
  $msi = Join-Path $env:TEMP "node-$NodeVer-x64.msi"
  $ok = Get-File @("https://npmmirror.com/mirrors/node/$NodeVer/node-$NodeVer-x64.msi", "https://nodejs.org/dist/$NodeVer/node-$NodeVer-x64.msi") $msi
  if ($ok) {
    Write-Host '  马上弹出 Node.js 安装窗口：一路点 Next，最后点 Install（会问要不要允许，点「是」）。装完点 Finish，这里会自动接着往下走。'
    Start-Process msiexec.exe -ArgumentList '/i', "`"$msi`"" -Wait
    Refresh-Path
  }
  if (-not (Node-Ok)) {
    Write-Host '  ✗ Node.js 没装上。请到 nodejs.org 下载安装包装好，再双击一次「一键安装-Windows.bat」。'
    exit 1
  }
}
Write-Host ("  ✓ 用的是 " + (& node -v))

Write-Host ''
Write-Host '【0】模板依赖（Remotion 等，第一次要几分钟）'
$R = 'https://registry.npmmirror.com'; $R2 = 'https://registry.npmjs.org'
try { Invoke-WebRequest -Uri 'https://registry.npmjs.org/react' -Method Head -UseBasicParsing -TimeoutSec 5 | Out-Null; $R = 'https://registry.npmjs.org'; $R2 = 'https://registry.npmmirror.com' } catch {}
$env:THM_REGISTRY = $R
Write-Host "  npm 源：$R"
& npm.cmd install --no-audit --no-fund --registry $R
if ($LASTEXITCODE -ne 0) {
  Write-Host "  换个源再试一次：$R2"
  $env:THM_REGISTRY = $R2
  & npm.cmd install --no-audit --no-fund --registry $R2
  if ($LASTEXITCODE -ne 0) { Write-Host '  ✗ 依赖没装上，把上面的报错发给你的 AI 看看。'; exit 1 }
}

& node tools/setup.mjs
exit $LASTEXITCODE
