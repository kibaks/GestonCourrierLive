import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = new URL('../public/downloads/', import.meta.url)
for (const os of ['windows', 'mac']) {
  const data = readFileSync(new URL('agent-numerisation-armp-' + os + '.zip', dir))
  if (data.readUInt32LE(0) !== 0x04034b50) throw Error('Archive invalide ' + os)
  const hash = createHash('sha256').update(data).digest('hex')
  const payload = data.toString('base64').match(/.{1,76}/g).join('\n')
  const mac = [
    '#!/bin/bash', 'set -eu',
    'work="$(mktemp -d)"', "trap 'rm -rf \"$work\"' EXIT",
    "base64 -D -o \"$work/agent.zip\" <<'ARMP_DATA'", payload, 'ARMP_DATA',
    'cd "$work"', 'echo "' + hash + '  agent.zip" | shasum -a 256 -c -',
    'ditto -x -k agent.zip .', 'bash agent-numerisation-armp/install-agent-mac.sh'
  ].join('\n')
  const command = [
    "$ErrorActionPreference='Stop'",
    "$dir=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())",
    "New-Item -ItemType Directory -Path $dir | Out-Null",
    "try { $zip=Join-Path $dir 'agent.zip'",
    "$body=([IO.File]::ReadAllText($env:ARMP_SETUP) -split '(?m)^::ARMP_DATA',2)[-1]",
    "[IO.File]::WriteAllBytes($zip,[Convert]::FromBase64String($body))",
    "if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '" + hash + "') {throw 'Archive invalide'}",
    "Expand-Archive -LiteralPath $zip -DestinationPath $dir",
    "& (Join-Path $dir 'agent-numerisation-armp\\install-agent-windows.ps1') } finally { Remove-Item -LiteralPath $dir -Recurse -Force }"
  ].join('; ')
  const windows = ['@echo off','setlocal','set "ARMP_SETUP=%~f0"',
    'powershell.exe -NoProfile -Command "' + command + '"',
    'set "result=%errorlevel%"','pause','exit /b %result%','::ARMP_DATA',payload].join('\n').replace(/\n/g,'\r\n')
  const name = os === 'mac' ? 'Installer-ARMP-Mac.command' : 'Installer-ARMP-Windows.cmd'
  writeFileSync(new URL(name, dir), os === 'mac' ? mac + '\n' : windows + '\r\n')
}

