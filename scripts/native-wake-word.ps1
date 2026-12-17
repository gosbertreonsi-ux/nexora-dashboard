#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName='Listen')]
param(
    [Parameter(ParameterSetName='Check')][switch]$Check,
    [Parameter(ParameterSetName='Test')][switch]$SelfTest,
    [Parameter(ParameterSetName='Listen')][ValidateRange(5,120)][int]$SessionMinutes=30,
    [Parameter(ParameterSetName='Listen')][switch]$EnableAI
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest

function Resolve-NativePhrase {
    param([string]$Text,[double]$Confidence,[bool]$Awake)
    if ($Confidence -lt 0.85 -or [double]::IsNaN($Confidence) -or $Confidence -gt 1) { return 'ignore' }
    $Phrase=($Text.Trim().ToLowerInvariant() -replace '\s+',' ')
    if ($Phrase -eq 'jarvis stop listening') { return 'stop' }
    if (!$Awake) {
        if ($Phrase -in @('jarvis','hey jarvis')) { return 'wake' }
        return 'ignore'
    }
    switch -Exact ($Phrase) {
        'stop listening' { return 'stop' }
        'cancel' { return 'cancel' }
        'what time is it' { return 'time' }
        'check nexora' { return 'health' }
        'help' { return 'help' }
        'ask a question' { return 'ask' }
        default { return 'ignore' }
    }
}
function Resolve-Dictation {
    param([string]$Text,[double]$Confidence)
    if ([double]::IsNaN($Confidence) -or $Confidence -lt 0.55 -or $Confidence -gt 1) { return $null }
    $Question=$Text.Trim()
    if (!$Question -or $Question.Length -gt 1000) { return $null }
    $Phrase=$Question.ToLowerInvariant() -replace '[.!?]+
    $Cases=@(
        @{Text='Jarvis';Confidence=0.95;Awake=$false;Expected='wake'},
        @{Text='Hey Jarvis';Confidence=0.94;Awake=$false;Expected='wake'},
        @{Text='Jarvis';Confidence=0.50;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$true;Expected='health'},
        @{Text='what time is it';Confidence=0.96;Awake=$true;Expected='time'},
        @{Text='Jarvis stop listening';Confidence=0.99;Awake=$false;Expected='stop'},
        @{Text='stop listening';Confidence=0.99;Awake=$true;Expected='stop'},
        @{Text='cancel';Confidence=0.95;Awake=$true;Expected='cancel'},
        @{Text='help';Confidence=0.95;Awake=$true;Expected='help'},
        @{Text='ask a question';Confidence=0.95;Awake=$true;Expected='ask'},
        @{Text='ask a question';Confidence=0.95;Awake=$false;Expected='ignore'},
        @{Text='open PowerShell';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='check nexora and delete files';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='Jarvis';Confidence=[double]::NaN;Awake=$false;Expected='ignore'}
    )
    foreach ($Case in $Cases) {
        $Actual=Resolve-NativePhrase -Text $Case.Text -Confidence $Case.Confidence -Awake $Case.Awake
        if ($Actual -ne $Case.Expected) { throw "Phrase test failed: $($Case.Text): expected $($Case.Expected), got $Actual" }
    }
    if ((Resolve-Dictation 'Explain gravity' 0.9) -ne 'Explain gravity') { throw 'Dictation question rejected' }
    if ($null -ne (Resolve-Dictation 'cancel' 0.9)) { throw 'Cancel must not be sent' }
    if ($null -ne (Resolve-Dictation 'hello' 0.4)) { throw 'Low confidence question accepted' }
    if ($null -ne (Resolve-Dictation ('x'*1001) 0.9)) { throw 'Oversized question accepted' }
    if ((Resolve-Dictation 'open calculator' 0.9) -ne 'open calculator') { throw 'Dictation must remain text only' }
    $Answer=Get-NativeAnswer ([pscustomobject]@{status='SUCCESS';action='AI_RESPONSE';text='Example answer'})
    if ($Answer -ne 'Example answer') { throw 'Answer validation failed' }
    $Rejected=$false
    try { Get-NativeAnswer ([pscustomobject]@{status='SUCCESS';action='EXECUTE';text='No'}) | Out-Null } catch { $Rejected=$true }
    if (!$Rejected) { throw 'Unexpected model action accepted' }
    Write-Host "$($Cases.Count) native wake-word routing tests and 7 dictation/response checks passed." -ForegroundColor Green
    return
}

if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Use Windows PowerShell 5.1 (powershell.exe), not PowerShell Core.'
}
Add-Type -AssemblyName System.Speech
Add-Type -AssemblyName System.Net.Http

function New-NativeGrammar {
    param([string]$Name,[string[]]$Phrases,[System.Globalization.CultureInfo]$Culture)
    $Choices=[System.Speech.Recognition.Choices]::new($Phrases)
    $Builder=[System.Speech.Recognition.GrammarBuilder]::new()
    $Builder.Culture=$Culture
    $Builder.Append($Choices)
    $Grammar=[System.Speech.Recognition.Grammar]::new($Builder)
    $Grammar.Name=$Name
    return $Grammar
}

function Test-LocalService {
    param([ValidateSet('dashboard','jarvis','gravity','ollama')][string]$Service)
    $Targets=@{
        dashboard=@{Url='http://127.0.0.1:3010/api/desktop-health';Name='nexora-dashboard'}
        jarvis=@{Url='http://127.0.0.1:8082/health';Name='nexora-jarvis'}
        gravity=@{Url='http://127.0.0.1:8081/health';Name='nexora-gravity-status'}
        ollama=@{Url='http://127.0.0.1:11434/api/tags';Name=''}
    }
    $Target=$Targets[$Service]
    $Response=$null
    $Reader=$null
    try {
        $Request=[System.Net.HttpWebRequest]::Create($Target.Url)
        $Request.Method='GET'
        $Request.Proxy=$null
        $Request.AllowAutoRedirect=$false
        $Request.Timeout=2000
        $Request.ReadWriteTimeout=2000
        $Request.UseDefaultCredentials=$false
        $Response=$Request.GetResponse()
        if ([int]$Response.StatusCode -ne 200) { return 'not ready' }
        $Reader=[System.IO.StreamReader]::new($Response.GetResponseStream())
        $Buffer=New-Object char[] 16385
        $Count=$Reader.ReadBlock($Buffer,0,$Buffer.Length)
        if ($Count -gt 16384) { return 'response too large' }
        $Body=(-join $Buffer[0..([Math]::Max(0,$Count-1))]) | ConvertFrom-Json
        if ($Service -eq 'ollama') {
            if ($null -eq $Body.PSObject.Properties['models']) { return 'unexpected response' }
            if (@($Body.models | Where-Object { $_.PSObject.Properties['name'] -and $_.name -eq 'qwen2.5:3b' }).Count -gt 0) { return 'model available' }
            return 'reachable but expected model not found'
        }
        if ($Body.service -eq $Target.Name -and $Body.status -eq 'ok') { return 'ready' }
        return 'unexpected response'
    } catch {
        return 'unavailable'
    } finally {
        if ($Reader) { $Reader.Dispose() }
        if ($Response) { $Response.Dispose() }
    }
}

function Invoke-NativeQuestion {
    param([string]$Question,[System.Security.SecureString]$OwnerToken,[int]$TimeoutSeconds)
    if (!$Question.Trim() -or $Question.Length -gt 1000 -or $TimeoutSeconds -lt 1) { throw 'Invalid question or session deadline.' }
    if ((Test-LocalService 'jarvis') -ne 'ready') { throw 'JARVIS core unavailable.' }
    $Handler=[System.Net.Http.HttpClientHandler]::new()
    $Handler.AllowAutoRedirect=$false
    $Handler.UseProxy=$false
    $Handler.UseDefaultCredentials=$false
    $Client=[System.Net.Http.HttpClient]::new($Handler)
    $Client.Timeout=[TimeSpan]::FromSeconds([Math]::Min(125,$TimeoutSeconds))
    $Client.MaxResponseContentBufferSize=65536
    $Request=$null
    $Response=$null
    $Pointer=[IntPtr]::Zero
    try {
        $Pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($OwnerToken)
        $Token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($Pointer)
        if ($Token -notmatch '^[a-fA-F0-9]{64}[System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
$OwnerToken=$null
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only fixed commands. Optional AI dictation sends text only to the authenticated local JARVIS API.'
    Write-Host 'AI questions are stateless; no conversation history is saved by this script.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    if ($EnableAI) {
        if ((Test-LocalService 'jarvis') -ne 'ready') { throw 'Start Nexora desktop services first.' }
        $OwnerToken=Read-Host 'Enter the current local JARVIS owner token (hidden; do not share)' -AsSecureString
        if ($OwnerToken.Length -ne 64) { throw 'A 64-character local token is required.' }
    }
    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening','ask a question') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Dictation=$null
    if ($EnableAI) {
        try {
            $Dictation=[System.Speech.Recognition.DictationGrammar]::new()
            $Dictation.Name='question'
            $Engine.LoadGrammar($Dictation)
            $Dictation.Enabled=$false
        } catch { throw 'The selected Windows recognizer does not support local dictation. Check installed speech components.' }
    }
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $EndSession=$false
    $CommandUntil=0.0
    while (!$EndSession -and $Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' {
                if ($EnableAI) { Speak-Native 'Say Jarvis, then ask a question, check Nexora, what time is it, help, cancel, or stop listening.' }
                else { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening. AI dictation is disabled.' }
            }
            'ask' {
                if (!$EnableAI -or $null -eq $Dictation) { Speak-Native 'AI dictation is disabled. Restart the listener with Enable AI.'; continue }
                Speak-Native 'What would you like to ask?'
                $Wake.Enabled=$false
                $Commands.Enabled=$false
                $Dictation.Enabled=$true
                $Spoken=$null
                try {
                    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(950)
                    $Engine.SetInputToDefaultAudioDevice()
                    $Spoken=$Engine.Recognize([TimeSpan]::FromSeconds(10))
                } finally {
                    $Engine.SetInputToNull()
                    $Dictation.Enabled=$false
                    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
                }
                if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
                if ($null -eq $Spoken) { Speak-Native 'I did not hear a question.'; continue }
                $Question=Resolve-Dictation -Text $Spoken.Text -Confidence $Spoken.Confidence
                if (!$Question) {
                    if ($Spoken.Confidence -ge 0.85 -and ($Spoken.Text.Trim().ToLowerInvariant() -replace '[.!?]+
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($OwnerToken) { $OwnerToken.Dispose() }
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
,'' -replace '\s+',' '
    if ($Phrase -in @('cancel','stop listening','jarvis stop listening')) { return $null }
    return $Question
}
function Get-NativeAnswer {
    param([object]$Payload)
    if ($null -eq $Payload -or $null -eq $Payload.PSObject.Properties['status'] -or $Payload.status -ne 'SUCCESS' -or
        $null -eq $Payload.PSObject.Properties['action'] -or $Payload.action -ne 'AI_RESPONSE' -or
        $null -eq $Payload.PSObject.Properties['text'] -or $Payload.text -isnot [string] -or !$Payload.text.Trim()) {
        throw 'Unexpected conversational response.'
    }
    $Answer=$Payload.text.Trim()
    if ($Answer.Length -gt 1200) { $Answer=$Answer.Substring(0,1200)+' ... Full answer shortened for speech.' }
    return $Answer
}
if ($SelfTest) {
    $Cases=@(
        @{Text='Jarvis';Confidence=0.95;Awake=$false;Expected='wake'},
        @{Text='Hey Jarvis';Confidence=0.94;Awake=$false;Expected='wake'},
        @{Text='Jarvis';Confidence=0.50;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$true;Expected='health'},
        @{Text='what time is it';Confidence=0.96;Awake=$true;Expected='time'},
        @{Text='Jarvis stop listening';Confidence=0.99;Awake=$false;Expected='stop'},
        @{Text='stop listening';Confidence=0.99;Awake=$true;Expected='stop'},
        @{Text='cancel';Confidence=0.95;Awake=$true;Expected='cancel'},
        @{Text='help';Confidence=0.95;Awake=$true;Expected='help'},
        @{Text='open PowerShell';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='check nexora and delete files';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='Jarvis';Confidence=[double]::NaN;Awake=$false;Expected='ignore'}
    )
    foreach ($Case in $Cases) {
        $Actual=Resolve-NativePhrase -Text $Case.Text -Confidence $Case.Confidence -Awake $Case.Awake
        if ($Actual -ne $Case.Expected) { throw "Phrase test failed: $($Case.Text): expected $($Case.Expected), got $Actual" }
    }
    Write-Host "$($Cases.Count) native wake-word routing tests passed." -ForegroundColor Green
    return
}

if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Use Windows PowerShell 5.1 (powershell.exe), not PowerShell Core.'
}
Add-Type -AssemblyName System.Speech

function New-NativeGrammar {
    param([string]$Name,[string[]]$Phrases,[System.Globalization.CultureInfo]$Culture)
    $Choices=[System.Speech.Recognition.Choices]::new($Phrases)
    $Builder=[System.Speech.Recognition.GrammarBuilder]::new()
    $Builder.Culture=$Culture
    $Builder.Append($Choices)
    $Grammar=[System.Speech.Recognition.Grammar]::new($Builder)
    $Grammar.Name=$Name
    return $Grammar
}

function Test-LocalService {
    param([ValidateSet('dashboard','jarvis','gravity','ollama')][string]$Service)
    $Targets=@{
        dashboard=@{Url='http://127.0.0.1:3010/api/desktop-health';Name='nexora-dashboard'}
        jarvis=@{Url='http://127.0.0.1:8082/health';Name='nexora-jarvis'}
        gravity=@{Url='http://127.0.0.1:8081/health';Name='nexora-gravity-status'}
        ollama=@{Url='http://127.0.0.1:11434/api/tags';Name=''}
    }
    $Target=$Targets[$Service]
    $Response=$null
    $Reader=$null
    try {
        $Request=[System.Net.HttpWebRequest]::Create($Target.Url)
        $Request.Method='GET'
        $Request.Proxy=$null
        $Request.AllowAutoRedirect=$false
        $Request.Timeout=2000
        $Request.ReadWriteTimeout=2000
        $Request.UseDefaultCredentials=$false
        $Response=$Request.GetResponse()
        if ([int]$Response.StatusCode -ne 200) { return 'not ready' }
        $Reader=[System.IO.StreamReader]::new($Response.GetResponseStream())
        $Buffer=New-Object char[] 16385
        $Count=$Reader.ReadBlock($Buffer,0,$Buffer.Length)
        if ($Count -gt 16384) { return 'response too large' }
        $Body=(-join $Buffer[0..([Math]::Max(0,$Count-1))]) | ConvertFrom-Json
        if ($Service -eq 'ollama') {
            if ($null -eq $Body.PSObject.Properties['models']) { return 'unexpected response' }
            if (@($Body.models | Where-Object { $_.PSObject.Properties['name'] -and $_.name -eq 'qwen2.5:3b' }).Count -gt 0) { return 'model available' }
            return 'reachable but expected model not found'
        }
        if ($Body.service -eq $Target.Name -and $Body.status -eq 'ok') { return 'ready' }
        return 'unexpected response'
    } catch {
        return 'unavailable'
    } finally {
        if ($Reader) { $Reader.Dispose() }
        if ($Response) { $Response.Dispose() }
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
) { throw 'Invalid local owner token.' }
        $Request=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post,'http://127.0.0.1:8082/v1/ask')
        $Request.Headers.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$Token)
        $Request.Content=[System.Net.Http.StringContent]::new((@{question=$Question;remember=$false}|ConvertTo-Json -Compress),[System.Text.Encoding]::UTF8,'application/json')
        $Response=$Client.SendAsync($Request).GetAwaiter().GetResult()
        if ([int]$Response.StatusCode -ne 200) {
            switch ([int]$Response.StatusCode) {
                401 { throw 'Local token rejected. Restart listener with the current launcher token.' }
                429 { throw 'The local model is busy. Try again.' }
                default { throw 'Local AI unavailable. Check Ollama.' }
            }
        }
        $Payload=$Response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
        return (Get-NativeAnswer $Payload)
    } finally {
        if ($Pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($Pointer) }
        $Token=$null
        if ($Response) { $Response.Dispose() }
        if ($Request) { $Request.Dispose() }
        $Client.Dispose()
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
,'' -replace '\s+',' '
    if ($Phrase -in @('cancel','stop listening','jarvis stop listening')) { return $null }
    return $Question
}
function Get-NativeAnswer {
    param([object]$Payload)
    if ($null -eq $Payload -or $null -eq $Payload.PSObject.Properties['status'] -or $Payload.status -ne 'SUCCESS' -or
        $null -eq $Payload.PSObject.Properties['action'] -or $Payload.action -ne 'AI_RESPONSE' -or
        $null -eq $Payload.PSObject.Properties['text'] -or $Payload.text -isnot [string] -or !$Payload.text.Trim()) {
        throw 'Unexpected conversational response.'
    }
    $Answer=$Payload.text.Trim()
    if ($Answer.Length -gt 1200) { $Answer=$Answer.Substring(0,1200)+' ... Full answer shortened for speech.' }
    return $Answer
}
if ($SelfTest) {
    $Cases=@(
        @{Text='Jarvis';Confidence=0.95;Awake=$false;Expected='wake'},
        @{Text='Hey Jarvis';Confidence=0.94;Awake=$false;Expected='wake'},
        @{Text='Jarvis';Confidence=0.50;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$true;Expected='health'},
        @{Text='what time is it';Confidence=0.96;Awake=$true;Expected='time'},
        @{Text='Jarvis stop listening';Confidence=0.99;Awake=$false;Expected='stop'},
        @{Text='stop listening';Confidence=0.99;Awake=$true;Expected='stop'},
        @{Text='cancel';Confidence=0.95;Awake=$true;Expected='cancel'},
        @{Text='help';Confidence=0.95;Awake=$true;Expected='help'},
        @{Text='open PowerShell';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='check nexora and delete files';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='Jarvis';Confidence=[double]::NaN;Awake=$false;Expected='ignore'}
    )
    foreach ($Case in $Cases) {
        $Actual=Resolve-NativePhrase -Text $Case.Text -Confidence $Case.Confidence -Awake $Case.Awake
        if ($Actual -ne $Case.Expected) { throw "Phrase test failed: $($Case.Text): expected $($Case.Expected), got $Actual" }
    }
    Write-Host "$($Cases.Count) native wake-word routing tests passed." -ForegroundColor Green
    return
}

if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Use Windows PowerShell 5.1 (powershell.exe), not PowerShell Core.'
}
Add-Type -AssemblyName System.Speech

function New-NativeGrammar {
    param([string]$Name,[string[]]$Phrases,[System.Globalization.CultureInfo]$Culture)
    $Choices=[System.Speech.Recognition.Choices]::new($Phrases)
    $Builder=[System.Speech.Recognition.GrammarBuilder]::new()
    $Builder.Culture=$Culture
    $Builder.Append($Choices)
    $Grammar=[System.Speech.Recognition.Grammar]::new($Builder)
    $Grammar.Name=$Name
    return $Grammar
}

function Test-LocalService {
    param([ValidateSet('dashboard','jarvis','gravity','ollama')][string]$Service)
    $Targets=@{
        dashboard=@{Url='http://127.0.0.1:3010/api/desktop-health';Name='nexora-dashboard'}
        jarvis=@{Url='http://127.0.0.1:8082/health';Name='nexora-jarvis'}
        gravity=@{Url='http://127.0.0.1:8081/health';Name='nexora-gravity-status'}
        ollama=@{Url='http://127.0.0.1:11434/api/tags';Name=''}
    }
    $Target=$Targets[$Service]
    $Response=$null
    $Reader=$null
    try {
        $Request=[System.Net.HttpWebRequest]::Create($Target.Url)
        $Request.Method='GET'
        $Request.Proxy=$null
        $Request.AllowAutoRedirect=$false
        $Request.Timeout=2000
        $Request.ReadWriteTimeout=2000
        $Request.UseDefaultCredentials=$false
        $Response=$Request.GetResponse()
        if ([int]$Response.StatusCode -ne 200) { return 'not ready' }
        $Reader=[System.IO.StreamReader]::new($Response.GetResponseStream())
        $Buffer=New-Object char[] 16385
        $Count=$Reader.ReadBlock($Buffer,0,$Buffer.Length)
        if ($Count -gt 16384) { return 'response too large' }
        $Body=(-join $Buffer[0..([Math]::Max(0,$Count-1))]) | ConvertFrom-Json
        if ($Service -eq 'ollama') {
            if ($null -eq $Body.PSObject.Properties['models']) { return 'unexpected response' }
            if (@($Body.models | Where-Object { $_.PSObject.Properties['name'] -and $_.name -eq 'qwen2.5:3b' }).Count -gt 0) { return 'model available' }
            return 'reachable but expected model not found'
        }
        if ($Body.service -eq $Target.Name -and $Body.status -eq 'ok') { return 'ready' }
        return 'unexpected response'
    } catch {
        return 'unavailable'
    } finally {
        if ($Reader) { $Reader.Dispose() }
        if ($Response) { $Response.Dispose() }
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
,'') -in @('stop listening','jarvis stop listening')) {
                        $EndSession=$true
                        Speak-Native 'Stopping the local navigator.'
                    } else { Speak-Native 'Question cancelled or not recognized clearly.' }
                    if ($EndSession) { break }
                    continue
                }
                Speak-Native 'Thinking locally.'
                $Remaining=[int][Math]::Floor(($SessionMinutes*60)-$Clock.Elapsed.TotalSeconds)
                if ($Remaining -lt 1) { break }
                try {
                    $Answer=Invoke-NativeQuestion -Question $Question -OwnerToken $OwnerToken -TimeoutSeconds $Remaining
                    if ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) { Speak-Native $Answer }
                } catch {
                    if ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) { Speak-Native 'I could not complete the local AI request. Check the current token, JARVIS and Ollama.' }
                } finally { $Question=$null; $Spoken=$null; $Answer=$null }
            }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
,'' -replace '\s+',' '
    if ($Phrase -in @('cancel','stop listening','jarvis stop listening')) { return $null }
    return $Question
}
function Get-NativeAnswer {
    param([object]$Payload)
    if ($null -eq $Payload -or $null -eq $Payload.PSObject.Properties['status'] -or $Payload.status -ne 'SUCCESS' -or
        $null -eq $Payload.PSObject.Properties['action'] -or $Payload.action -ne 'AI_RESPONSE' -or
        $null -eq $Payload.PSObject.Properties['text'] -or $Payload.text -isnot [string] -or !$Payload.text.Trim()) {
        throw 'Unexpected conversational response.'
    }
    $Answer=$Payload.text.Trim()
    if ($Answer.Length -gt 1200) { $Answer=$Answer.Substring(0,1200)+' ... Full answer shortened for speech.' }
    return $Answer
}
if ($SelfTest) {
    $Cases=@(
        @{Text='Jarvis';Confidence=0.95;Awake=$false;Expected='wake'},
        @{Text='Hey Jarvis';Confidence=0.94;Awake=$false;Expected='wake'},
        @{Text='Jarvis';Confidence=0.50;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$true;Expected='health'},
        @{Text='what time is it';Confidence=0.96;Awake=$true;Expected='time'},
        @{Text='Jarvis stop listening';Confidence=0.99;Awake=$false;Expected='stop'},
        @{Text='stop listening';Confidence=0.99;Awake=$true;Expected='stop'},
        @{Text='cancel';Confidence=0.95;Awake=$true;Expected='cancel'},
        @{Text='help';Confidence=0.95;Awake=$true;Expected='help'},
        @{Text='open PowerShell';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='check nexora and delete files';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='Jarvis';Confidence=[double]::NaN;Awake=$false;Expected='ignore'}
    )
    foreach ($Case in $Cases) {
        $Actual=Resolve-NativePhrase -Text $Case.Text -Confidence $Case.Confidence -Awake $Case.Awake
        if ($Actual -ne $Case.Expected) { throw "Phrase test failed: $($Case.Text): expected $($Case.Expected), got $Actual" }
    }
    Write-Host "$($Cases.Count) native wake-word routing tests passed." -ForegroundColor Green
    return
}

if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Use Windows PowerShell 5.1 (powershell.exe), not PowerShell Core.'
}
Add-Type -AssemblyName System.Speech

function New-NativeGrammar {
    param([string]$Name,[string[]]$Phrases,[System.Globalization.CultureInfo]$Culture)
    $Choices=[System.Speech.Recognition.Choices]::new($Phrases)
    $Builder=[System.Speech.Recognition.GrammarBuilder]::new()
    $Builder.Culture=$Culture
    $Builder.Append($Choices)
    $Grammar=[System.Speech.Recognition.Grammar]::new($Builder)
    $Grammar.Name=$Name
    return $Grammar
}

function Test-LocalService {
    param([ValidateSet('dashboard','jarvis','gravity','ollama')][string]$Service)
    $Targets=@{
        dashboard=@{Url='http://127.0.0.1:3010/api/desktop-health';Name='nexora-dashboard'}
        jarvis=@{Url='http://127.0.0.1:8082/health';Name='nexora-jarvis'}
        gravity=@{Url='http://127.0.0.1:8081/health';Name='nexora-gravity-status'}
        ollama=@{Url='http://127.0.0.1:11434/api/tags';Name=''}
    }
    $Target=$Targets[$Service]
    $Response=$null
    $Reader=$null
    try {
        $Request=[System.Net.HttpWebRequest]::Create($Target.Url)
        $Request.Method='GET'
        $Request.Proxy=$null
        $Request.AllowAutoRedirect=$false
        $Request.Timeout=2000
        $Request.ReadWriteTimeout=2000
        $Request.UseDefaultCredentials=$false
        $Response=$Request.GetResponse()
        if ([int]$Response.StatusCode -ne 200) { return 'not ready' }
        $Reader=[System.IO.StreamReader]::new($Response.GetResponseStream())
        $Buffer=New-Object char[] 16385
        $Count=$Reader.ReadBlock($Buffer,0,$Buffer.Length)
        if ($Count -gt 16384) { return 'response too large' }
        $Body=(-join $Buffer[0..([Math]::Max(0,$Count-1))]) | ConvertFrom-Json
        if ($Service -eq 'ollama') {
            if ($null -eq $Body.PSObject.Properties['models']) { return 'unexpected response' }
            if (@($Body.models | Where-Object { $_.PSObject.Properties['name'] -and $_.name -eq 'qwen2.5:3b' }).Count -gt 0) { return 'model available' }
            return 'reachable but expected model not found'
        }
        if ($Body.service -eq $Target.Name -and $Body.status -eq 'ok') { return 'ready' }
        return 'unexpected response'
    } catch {
        return 'unavailable'
    } finally {
        if ($Reader) { $Reader.Dispose() }
        if ($Response) { $Response.Dispose() }
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
) { throw 'Invalid local owner token.' }
        $Request=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post,'http://127.0.0.1:8082/v1/ask')
        $Request.Headers.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$Token)
        $Request.Content=[System.Net.Http.StringContent]::new((@{question=$Question;remember=$false}|ConvertTo-Json -Compress),[System.Text.Encoding]::UTF8,'application/json')
        $Response=$Client.SendAsync($Request).GetAwaiter().GetResult()
        if ([int]$Response.StatusCode -ne 200) {
            switch ([int]$Response.StatusCode) {
                401 { throw 'Local token rejected. Restart listener with the current launcher token.' }
                429 { throw 'The local model is busy. Try again.' }
                default { throw 'Local AI unavailable. Check Ollama.' }
            }
        }
        $Payload=$Response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
        return (Get-NativeAnswer $Payload)
    } finally {
        if ($Pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($Pointer) }
        $Token=$null
        if ($Response) { $Response.Dispose() }
        if ($Request) { $Request.Dispose() }
        $Client.Dispose()
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
,'' -replace '\s+',' '
    if ($Phrase -in @('cancel','stop listening','jarvis stop listening')) { return $null }
    return $Question
}
function Get-NativeAnswer {
    param([object]$Payload)
    if ($null -eq $Payload -or $null -eq $Payload.PSObject.Properties['status'] -or $Payload.status -ne 'SUCCESS' -or
        $null -eq $Payload.PSObject.Properties['action'] -or $Payload.action -ne 'AI_RESPONSE' -or
        $null -eq $Payload.PSObject.Properties['text'] -or $Payload.text -isnot [string] -or !$Payload.text.Trim()) {
        throw 'Unexpected conversational response.'
    }
    $Answer=$Payload.text.Trim()
    if ($Answer.Length -gt 1200) { $Answer=$Answer.Substring(0,1200)+' ... Full answer shortened for speech.' }
    return $Answer
}
if ($SelfTest) {
    $Cases=@(
        @{Text='Jarvis';Confidence=0.95;Awake=$false;Expected='wake'},
        @{Text='Hey Jarvis';Confidence=0.94;Awake=$false;Expected='wake'},
        @{Text='Jarvis';Confidence=0.50;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$false;Expected='ignore'},
        @{Text='check nexora';Confidence=0.99;Awake=$true;Expected='health'},
        @{Text='what time is it';Confidence=0.96;Awake=$true;Expected='time'},
        @{Text='Jarvis stop listening';Confidence=0.99;Awake=$false;Expected='stop'},
        @{Text='stop listening';Confidence=0.99;Awake=$true;Expected='stop'},
        @{Text='cancel';Confidence=0.95;Awake=$true;Expected='cancel'},
        @{Text='help';Confidence=0.95;Awake=$true;Expected='help'},
        @{Text='open PowerShell';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='check nexora and delete files';Confidence=0.99;Awake=$true;Expected='ignore'},
        @{Text='Jarvis';Confidence=[double]::NaN;Awake=$false;Expected='ignore'}
    )
    foreach ($Case in $Cases) {
        $Actual=Resolve-NativePhrase -Text $Case.Text -Confidence $Case.Confidence -Awake $Case.Awake
        if ($Actual -ne $Case.Expected) { throw "Phrase test failed: $($Case.Text): expected $($Case.Expected), got $Actual" }
    }
    Write-Host "$($Cases.Count) native wake-word routing tests passed." -ForegroundColor Green
    return
}

if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Use Windows PowerShell 5.1 (powershell.exe), not PowerShell Core.'
}
Add-Type -AssemblyName System.Speech

function New-NativeGrammar {
    param([string]$Name,[string[]]$Phrases,[System.Globalization.CultureInfo]$Culture)
    $Choices=[System.Speech.Recognition.Choices]::new($Phrases)
    $Builder=[System.Speech.Recognition.GrammarBuilder]::new()
    $Builder.Culture=$Culture
    $Builder.Append($Choices)
    $Grammar=[System.Speech.Recognition.Grammar]::new($Builder)
    $Grammar.Name=$Name
    return $Grammar
}

function Test-LocalService {
    param([ValidateSet('dashboard','jarvis','gravity','ollama')][string]$Service)
    $Targets=@{
        dashboard=@{Url='http://127.0.0.1:3010/api/desktop-health';Name='nexora-dashboard'}
        jarvis=@{Url='http://127.0.0.1:8082/health';Name='nexora-jarvis'}
        gravity=@{Url='http://127.0.0.1:8081/health';Name='nexora-gravity-status'}
        ollama=@{Url='http://127.0.0.1:11434/api/tags';Name=''}
    }
    $Target=$Targets[$Service]
    $Response=$null
    $Reader=$null
    try {
        $Request=[System.Net.HttpWebRequest]::Create($Target.Url)
        $Request.Method='GET'
        $Request.Proxy=$null
        $Request.AllowAutoRedirect=$false
        $Request.Timeout=2000
        $Request.ReadWriteTimeout=2000
        $Request.UseDefaultCredentials=$false
        $Response=$Request.GetResponse()
        if ([int]$Response.StatusCode -ne 200) { return 'not ready' }
        $Reader=[System.IO.StreamReader]::new($Response.GetResponseStream())
        $Buffer=New-Object char[] 16385
        $Count=$Reader.ReadBlock($Buffer,0,$Buffer.Length)
        if ($Count -gt 16384) { return 'response too large' }
        $Body=(-join $Buffer[0..([Math]::Max(0,$Count-1))]) | ConvertFrom-Json
        if ($Service -eq 'ollama') {
            if ($null -eq $Body.PSObject.Properties['models']) { return 'unexpected response' }
            if (@($Body.models | Where-Object { $_.PSObject.Properties['name'] -and $_.name -eq 'qwen2.5:3b' }).Count -gt 0) { return 'model available' }
            return 'reachable but expected model not found'
        }
        if ($Body.service -eq $Target.Name -and $Body.status -eq 'ok') { return 'ready' }
        return 'unexpected response'
    } catch {
        return 'unavailable'
    } finally {
        if ($Reader) { $Reader.Dispose() }
        if ($Response) { $Response.Dispose() }
    }
}

$Recognizers=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' })
$Synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$Engine=$null
$Mutex=$null
$OwnMutex=$false
try {
    $Voices=@($Synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' })
    if ($Check) {
        Write-Host 'English local recognition engines:'
        $Recognizers | ForEach-Object { Write-Host ("  "+$_.Name+" ("+$_.Culture.Name+")") }
        Write-Host 'English installed desktop voices:'
        $Voices | ForEach-Object { Write-Host ("  "+$_.VoiceInfo.Name) }
        if (!$Recognizers.Count -or !$Voices.Count) {
            throw 'An English desktop recognizer and enabled English voice are required. Check Windows speech and language settings.'
        }
        Write-Host 'Speech components found. Microphone has not been opened.' -ForegroundColor Green
        return
    }
    if (!$Recognizers.Count -or !$Voices.Count) { throw 'Run with -Check and configure English Windows speech first.' }
    $Preferred=@($Recognizers | Where-Object { $_.Culture.Name -eq 'en-US' })
    $Selected=if ($Preferred.Count) { $Preferred[0] } else { $Recognizers[0] }
    $SelectedVoice=@($Voices | Where-Object { $_.VoiceInfo.Culture.Name -eq $Selected.Culture.Name })
    $Voice=if ($SelectedVoice.Count) { $SelectedVoice[0] } else { $Voices[0] }

    Write-Host 'NEXORA JARVIS - LOCAL WAKE WORD'
    Write-Host 'This opens the default microphone for a bounded local speech session.'
    Write-Host 'No audio is recorded to disk or sent by this script to a cloud service.'
    Write-Host 'The microphone will be used to recognize ambient speech. Other people may trigger the wake word.'
    Write-Host 'Read-only commands only. No computer control or AI dictation in this phase.'
    Write-Host 'Stop by saying Jarvis stop listening, or press Ctrl+C or close this console.'
    if ((Read-Host 'Type START to allow microphone recognition') -cne 'START') {
        Write-Host 'Not started.'
        return
    }

    $Mutex=[System.Threading.Mutex]::new($false,'Local\NexoraNativeWakeWord')
    try { $OwnMutex=$Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $OwnMutex=$true }
    if (!$OwnMutex) { throw 'Another native JARVIS listener is running.' }

    $Engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($Selected.Id)
    $Engine.BabbleTimeout=[TimeSpan]::FromSeconds(3)
    $Engine.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(350)
    $Engine.EndSilenceTimeoutAmbiguous=[TimeSpan]::FromMilliseconds(650)
    $Wake=New-NativeGrammar -Name 'wake' -Phrases @('Jarvis','Hey Jarvis','Jarvis stop listening') -Culture $Selected.Culture
    $Commands=New-NativeGrammar -Name 'commands' -Phrases @('what time is it','check nexora','help','cancel','stop listening','Jarvis stop listening') -Culture $Selected.Culture
    $Engine.LoadGrammar($Wake)
    $Engine.LoadGrammar($Commands)
    $Commands.Enabled=$false
    $Synth.SelectVoice($Voice.VoiceInfo.Name)
    $Synth.SetOutputToDefaultAudioDevice()

    function Speak-Native {
        param([string]$Text)
        $Engine.SetInputToNull()
        Write-Host "JARVIS: $Text" -ForegroundColor Cyan
        $Synth.Speak($Text)
    }

    $Clock=[System.Diagnostics.Stopwatch]::StartNew()
    Speak-Native 'Local navigator ready. Say Jarvis to wake me.'
    $Awake=$false
    $CommandUntil=0.0
    while ($Clock.Elapsed.TotalMinutes -lt $SessionMinutes) {
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false }
        $Wake.Enabled=!$Awake
        $Commands.Enabled=$Awake
        $Engine.SetInputToDefaultAudioDevice()
        $Result=$Engine.Recognize([TimeSpan]::FromSeconds(3))
        $Engine.SetInputToNull()
        if ($Clock.Elapsed.TotalMinutes -ge $SessionMinutes) { break }
        if ($null -eq $Result) { continue }
        if ($Awake -and $Clock.Elapsed.TotalSeconds -ge $CommandUntil) { $Awake=$false; continue }
        $Action=Resolve-NativePhrase -Text $Result.Text -Confidence $Result.Confidence -Awake $Awake
        if ($Action -eq 'ignore') { continue }
        if ($Action -eq 'stop') { Speak-Native 'Stopping the local navigator.'; break }
        if ($Action -eq 'wake') {
            Speak-Native 'I am listening.'
            $Awake=$true
            $CommandUntil=$Clock.Elapsed.TotalSeconds+12
            continue
        }
        $Awake=$false
        switch -Exact ($Action) {
            'cancel' { Speak-Native 'Cancelled.' }
            'time' { Speak-Native ("It is "+(Get-Date -Format 'h:mm tt')+".") }
            'help' { Speak-Native 'Say Jarvis, then check Nexora, what time is it, help, cancel, or stop listening.' }
            'health' {
                $Status=@()
                foreach ($Name in @('dashboard','jarvis','gravity','ollama')) {
                    $Status+=($Name+' '+(Test-LocalService $Name))
                }
                Speak-Native (($Status -join '. ')+'. This checks service availability, not AI inference.')
            }
        }
    }
    Write-Host 'Native listening session ended.'
} finally {
    if ($Engine) { $Engine.Dispose() }
    if ($Synth) { $Synth.Dispose() }
    if ($Mutex) {
        if ($OwnMutex) { $Mutex.ReleaseMutex() }
        $Mutex.Dispose()
    }
}
