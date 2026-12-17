#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [ValidatePattern('^[a-f0-9]{40}$')]
    [string]$DashboardCommit,
    [string]$Root = (Join-Path $HOME 'Nexora-Preview')
)
$ErrorActionPreference = 'Stop'
$Root = [System.IO.Path]::GetFullPath($Root)
if (!(Get-Command git.exe -ErrorAction SilentlyContinue)) { throw 'Git for Windows is required.' }
if (!(Get-Command node.exe -ErrorAction SilentlyContinue)) { throw 'Node.js 22 or later is required.' }
if (!(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm is required.' }
$NodeMajor = [int]((& node.exe -p "process.versions.node.split('.')[0]") | Select-Object -Last 1)
if ($LASTEXITCODE -ne 0 -or $NodeMajor -lt 22) { throw 'Node.js 22 or later is required.' }

function Invoke-Checked {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed (exit $LASTEXITCODE)." }
}

function Prepare-Checkout {
    param([string]$Folder, [string]$Repo, [string]$Branch, [string]$Commit)
    $Path = Join-Path $Root $Folder
    if (!(Test-Path -LiteralPath $Path)) {
        Invoke-Checked git.exe @('clone','--no-checkout','--single-branch','--branch',$Branch,"https://github.com/gosbertreonsi-ux/$Repo.git",$Path)
        Invoke-Checked git.exe @('-C',$Path,'checkout','--detach',$Commit)
    }
    $Head = (& git.exe -C $Path rev-parse HEAD)
    if ($LASTEXITCODE -ne 0 -or $Head -ne $Commit) { throw "Existing folder has an unexpected revision: $Path. Nothing is overwritten." }
    $Remote = (& git.exe -C $Path remote get-url origin)
    if ($LASTEXITCODE -ne 0 -or $Remote -ne "https://github.com/gosbertreonsi-ux/$Repo.git") { throw "Unexpected origin: $Path" }
    $Changes = (& git.exe -C $Path status --porcelain)
    if ($LASTEXITCODE -ne 0 -or $Changes) { throw "Working tree is not clean: $Path. Preserve your changes manually." }
    return $Path
}
if (!(Test-Path -LiteralPath $Root)) { New-Item -ItemType Directory -Path $Root | Out-Null }
$Dashboard = Prepare-Checkout 'nexora-dashboard-integrated' 'nexora-dashboard' 'feature/framework-security-upgrade' $DashboardCommit
$Package = Get-Content -LiteralPath (Join-Path $Dashboard 'package.json') -Raw | ConvertFrom-Json
$Next = (& node.exe -e "const l=JSON.parse(require('node:fs').readFileSync(process.argv[1],'utf8'));console.log(l.packages['node_modules/next'].version)" (Join-Path $Dashboard 'package-lock.json'))
if ($LASTEXITCODE -ne 0) { throw 'Could not read dashboard lockfile.' }
if ($Package.dependencies.next -ne '16.5.3' -or $Next -ne '16.5.3' -or !(Test-Path -LiteralPath (Join-Path $Dashboard 'eslint.config.mjs'))) {
    throw 'Dashboard does not contain the reviewed Next.js 16.5.3 package and lockfile. Do not install this revision.'
}
$Jarvis = Prepare-Checkout 'nexora-jarvis-secure' 'nexora-jarvis' 'feature/security-dependencies' '056532ee5b0794dc4ea7e26b91bc303e0038e76a'
$Gravity = Prepare-Checkout 'nexora-gravity-secure' 'nexora-gravity' 'feature/minimal-secure-runtime' 'cef4a3b8413f3014fa4058226f18021b96d4b9f1'

# Verify all lockfile audits before installing packages or starting any service.
foreach ($Path in @($Dashboard,$Jarvis,$Gravity)) {
    Push-Location $Path
    try { Invoke-Checked npm.cmd @('audit','--omit=dev','--audit-level=high') }
    finally { Pop-Location }
}
Push-Location $Jarvis
try {
    Invoke-Checked npm.cmd @('ci','--ignore-scripts','--include=dev')
    Invoke-Checked npm.cmd @('test')
} finally { Pop-Location }
Push-Location $Gravity
try {
    Invoke-Checked npm.cmd @('ci','--ignore-scripts')
    Invoke-Checked npm.cmd @('run','test:status')
} finally { Pop-Location }
Push-Location $Dashboard
try {
    Invoke-Checked npm.cmd @('ci','--ignore-scripts','--include=dev')
    Invoke-Checked npm.cmd @('run','lint')
    Invoke-Checked npx.cmd @('--no-install','tsc','--noEmit')
    Invoke-Checked npm.cmd @('run','build')
} finally { Pop-Location }
Write-Host 'Preparation passed. No service has been started.' -ForegroundColor Green
Write-Host "Dashboard: $Dashboard"
Write-Host 'Complete the local acceptance checklist before creating a release or exposing the services.'
