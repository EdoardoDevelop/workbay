# Ponte WinRM: una richiesta JSON per riga su stdin, una risposta JSON per riga su stdout.
# La password la chiede Windows (Get-Credential) e resta in questo processo.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Avviato da un programma che usa PowerShell 7, erediterebbe i suoi moduli, che qui non si caricano.
$env:PSModulePath = "$PSHOME\Modules"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true
$session = $null
$maxOutput = 30000

function Write-Reply([hashtable]$reply) {
    $writer.WriteLine((ConvertTo-Json $reply -Compress -Depth 4))
}

function Test-Trusted([string]$name) {
    $key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WSMAN\Client'
    $value = (Get-ItemProperty $key -Name trusted_hosts -ErrorAction SilentlyContinue).trusted_hosts
    foreach ($item in ("$value" -split ',')) {
        $pattern = $item.Trim()
        if ($pattern -and $name -like $pattern) { return $true }
    }
    return $false
}

function Add-Trusted([string]$name) {
    if (Test-Trusted $name) { return }
    # $name e' gia' stato controllato: solo lettere, cifre, punto, trattino e _.
    $script = @"
`$ErrorActionPreference = 'Stop'
`$env:PSModulePath = "`$PSHOME\Modules"
try {
    `$svc = Get-Service WinRM
    `$wasStopped = `$svc.Status -ne 'Running'
    if (`$wasStopped) { Start-Service WinRM }
    try { Set-Item WSMan:\localhost\Client\TrustedHosts -Value '$name' -Concatenate -Force }
    finally { if (`$wasStopped) { Stop-Service WinRM } }
    exit 0
} catch { exit 1 }
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    try {
        $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru `
            -ArgumentList '-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded
    } catch { throw 'Richiesta di amministratore annullata: TrustedHosts non modificato.' }
    if ($p.ExitCode -ne 0 -or -not (Test-Trusted $name)) {
        throw 'Non sono riuscito ad aggiornare TrustedHosts.'
    }
}

while ($null -ne ($line = $reader.ReadLine())) {
    if (-not $line.Trim()) { continue }
    $id = 0
    try {
        $req = ConvertFrom-Json $line
        $id = $req.id
        if ($req.op -eq 'connect') {
            if ($req.host -notmatch '\A[A-Za-z0-9._-]+\z') { throw 'Indirizzo non valido.' }
            $options = @{
                ComputerName  = [string]$req.host
                Port          = [int]$req.port
                SessionOption = New-PSSessionOption -OpenTimeout 20000 -OperationTimeout 60000 -MaxConnectionRetryCount 1
            }
            if ($req.https) { $options.UseSSL = $true }
            elseif ($req.trust) { Add-Trusted $req.host }
            $ask = @{ Message = "Password per $($req.host)" }
            if ($req.user) { $ask.UserName = [string]$req.user }
            try { $credential = Get-Credential @ask }
            catch [System.Management.Automation.ParameterBindingException] { $credential = $null }
            if ($null -eq $credential) { throw 'Accesso annullato.' }
            $options.Credential = $credential
            $session = New-PSSession @options
            $credential = $null
            $options.Clear()
            Write-Reply @{ id = $id; ok = $true; text = [string]$session.ComputerName }
        }
        elseif ($req.op -eq 'run') {
            if ($null -eq $session -or $session.State -ne 'Opened') { throw 'Nessuna connessione aperta.' }
            $job = Invoke-Command -Session $session -AsJob -ArgumentList ([string]$req.command) -ScriptBlock {
                param($code)
                $ProgressPreference = 'SilentlyContinue'
                $failed = $false
                $text = try { & ([scriptblock]::Create($code)) *>&1 | Out-String -Width 200 }
                        catch { $failed = $true; $_ | Out-String -Width 200 }
                [pscustomobject]@{ Text = "$text"; Failed = $failed }
            }
            try {
                if (-not (Wait-Job $job -Timeout ([int]$req.timeout))) {
                    Stop-Job $job
                    throw "Comando interrotto dopo $($req.timeout) secondi. Potrebbe essere stato eseguito in parte."
                }
                $answer = Receive-Job $job | Select-Object -Last 1
            } finally { Remove-Job $job -Force }
            if ($null -eq $answer) { throw 'Il PC remoto non ha risposto.' }
            $text = ([string]$answer.Text).TrimEnd()
            if ($text.Length -gt $maxOutput) { $text = $text.Substring(0, $maxOutput) + "`n[output troncato]" }
            Write-Reply @{ id = $id; ok = (-not $answer.Failed); text = $text; open = $true }
        }
        else { throw 'Richiesta sconosciuta.' }
    } catch {
        $open = $null -ne $session -and $session.State -eq 'Opened'
        Write-Reply @{ id = $id; ok = $false; text = [string]$_.Exception.Message; open = $open }
    }
}
if ($session) { Remove-PSSession $session }
