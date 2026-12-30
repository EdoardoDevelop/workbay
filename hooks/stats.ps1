# Valori di questo PC: una riga JSON ogni 2 secondi su stdout, finche' il pannello e' aperto.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Avviato da un programma che usa PowerShell 7, erediterebbe i suoi moduli, che qui non si caricano.
$env:PSModulePath = "$PSHOME\Modules"
Add-Type -AssemblyName Microsoft.VisualBasic
Add-Type -Namespace Pc -Name Cpu -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
'@
$memory = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object System.Text.UTF8Encoding($false)))
$writer.AutoFlush = $true

# Solo i dischi veri: Google Drive e simili si presentano come dischi fissi ma non lo sono.
$real = @(try {
    Get-CimInstance Win32_LogicalDiskToPartition | ForEach-Object { $_.Dependent.DeviceID }
} catch { })

function Get-Cpu {
    $idle = 0L; $kernel = 0L; $user = 0L
    [void][Pc.Cpu]::GetSystemTimes([ref]$idle, [ref]$kernel, [ref]$user)
    # Il tempo kernel comprende gia' quello inattivo.
    @{ Idle = $idle; Total = $kernel + $user }
}

# Solo le schede con un gateway: quelle virtuali conterebbero due volte lo stesso traffico.
function Get-Net {
    $bytes = @{}
    foreach ($card in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($card.OperationalStatus -ne 'Up' -or $card.NetworkInterfaceType -eq 'Loopback') { continue }
        try {
            if ($card.GetIPProperties().GatewayAddresses.Count -eq 0) { continue }
            $now = $card.GetIPStatistics()
            $bytes[$card.Id] = @($now.BytesReceived, $now.BytesSent)
        } catch { }
    }
    $bytes
}

$cpu = Get-Cpu
$net = Get-Net
$watch = [Diagnostics.Stopwatch]::StartNew()
while ($true) {
    Start-Sleep -Milliseconds 2000
    $seconds = $watch.Elapsed.TotalSeconds
    $watch.Restart()
    $cpuNow = Get-Cpu
    $netNow = Get-Net
    $total = $cpuNow.Total - $cpu.Total
    $busy = if ($total -gt 0) { 100 * (1 - ($cpuNow.Idle - $cpu.Idle) / $total) } else { 0 }
    $down = 0; $up = 0
    foreach ($id in $netNow.Keys) {
        if (-not $net.ContainsKey($id)) { continue }
        $down += [Math]::Max(0, $netNow[$id][0] - $net[$id][0])
        $up += [Math]::Max(0, $netNow[$id][1] - $net[$id][1])
    }
    $cpu = $cpuNow
    $net = $netNow
    $disks = @(foreach ($drive in [IO.DriveInfo]::GetDrives()) {
        $name = $drive.Name.Substring(0, 2)
        if ($drive.DriveType -eq 'Fixed' -and $drive.IsReady -and ($real.Count -eq 0 -or $real -contains $name)) {
            @{ name = $name; free = $drive.AvailableFreeSpace; total = $drive.TotalSize }
        }
    })
    $line = ConvertTo-Json -Compress -Depth 3 @{
        cpu   = [int][Math]::Min(100, [Math]::Max(0, $busy))
        ram   = [int](100 * (1 - $memory.AvailablePhysicalMemory / $memory.TotalPhysicalMemory))
        disks = $disks
        down  = [long]($down / $seconds)
        up    = [long]($up / $seconds)
    }
    # Se Claude Code e' stato chiuso la scrittura fallisce e lo script finisce.
    try { $writer.WriteLine($line) } catch { exit }
}
