#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName='Run')]
param(
    [Parameter(ParameterSetName='Prepare',Mandatory=$true)][switch]$PrepareWhisper,
    [Parameter(ParameterSetName='Devices',Mandatory=$true)][switch]$ListMicrophones,
    [Parameter(ParameterSetName='Run')][ValidateSet('Whisper','Native','Keyboard')][string]$InputMode='Whisper',
    [Parameter(ParameterSetName='Run')]
    [Parameter(ParameterSetName='Prepare')]
    [ValidateSet('small','base.en')][string]$WhisperModel='small',
    [Parameter(ParameterSetName='Run')][ValidateRange(0,999)][int]$MicrophoneDevice=10,
    [Parameter(ParameterSetName='Run')][ValidateRange(1,32)][int]$MicrophoneChannel=1,
    [Parameter(ParameterSetName='Run')][ValidateRange(5,120)][int]$SessionMinutes=120,
    [Parameter(ParameterSetName='Run')][switch]$EnableAll,
    [Parameter(ParameterSetName='Run')][switch]$TraceSpeech,
    [Parameter(ParameterSetName='Run')][string]$ProjectRoot=(Join-Path $PSScriptRoot 'nexora-dashboard-integrated')
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop'){
    throw 'Use Windows PowerShell 5.1.'
}
$Python=Join-Path $PSScriptRoot 'Whisper\.venv\Scripts\python.exe'
$Worker=Join-Path $PSScriptRoot 'Whisper\jarvis-speech-worker.py'
if($PrepareWhisper -or $ListMicrophones -or $InputMode -eq 'Whisper'){
    if(!(Test-Path -LiteralPath $Python -PathType Leaf)){throw 'Existing Whisper virtual environment not found. Restore the previously installed Whisper environment first.'}
    if(!(Test-Path -LiteralPath $Worker -PathType Leaf)){throw 'Copy the integrated speech worker into the Whisper directory first.'}
}
if($ListMicrophones){
    & $Python -m sounddevice
    if($LASTEXITCODE -ne 0){throw 'Microphone inventory failed.'}
    return
}
if($PrepareWhisper){
    Write-Host "Preparing Whisper $WhisperModel cache. Inference is not started. Microphone remains closed."
    & $Python $Worker --prepare --model $WhisperModel
    if($LASTEXITCODE -ne 0){throw 'Whisper preparation failed. Keep the existing Native or Keyboard options.'}
    Write-Host 'MODEL CACHE READY. No model was loaded into inference memory and no speech or action tests were run.' -ForegroundColor Green
    return
}
$Listener=Join-Path $PSScriptRoot 'Native-Wake-Word.ps1'
if(!(Test-Path -LiteralPath $Listener -PathType Leaf)){throw 'Integrated listener is missing.'}
$Options=@{
    InputMode=$InputMode
    WhisperModel=$WhisperModel
    MicrophoneDevice=$MicrophoneDevice
    MicrophoneChannel=$MicrophoneChannel
    SessionMinutes=$SessionMinutes
    TraceSpeech=$TraceSpeech
}
if($EnableAll){
    if(!(Test-Path -LiteralPath $ProjectRoot -PathType Container)){throw 'Choose the existing Nexora project folder with -ProjectRoot.'}
    $Options.EnableAI=$true
    $Options.EnableVision=$true
    $Options.EnableNavigation=$true
    $Options.EnableWeb=$true
    $Options.EnableNotes=$true
    $Options.ProjectRoot=$ProjectRoot
    Write-Host 'All existing navigator categories requested. Session consent and action confirmations still apply.'
    Write-Host 'Start the local Nexora services and Ollama separately. Approved app launches require JARVIS_APP_LAUNCH_ENABLED=1 on the local launcher; accounts require GRAVITY_ACCOUNTS_ENABLED=1 and initialized accounts.'
}
& $Listener @Options
