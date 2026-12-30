# Ponte SSH: una richiesta JSON per riga su stdin, una risposta JSON per riga su stdout.
# Usa il client OpenSSH di Windows. Password e impronta del server le chiede una finestra a parte,
# che le passa direttamente a ssh: qui non arrivano e non si salvano.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$env:PSModulePath = "$PSHOME\Modules"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true
$ssh = $null
$errors = $null
$folder = $null
$maxOutput = 30000

$window = @'
using System;
using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
public static class Chiedi {
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static void Answer(string text) {
        byte[] bytes = new UTF8Encoding(false).GetBytes(text + "\n");
        using (var output = Console.OpenStandardOutput()) output.Write(bytes, 0, bytes.Length);
    }
    static string Said(string asked, string host) {
        var key = Regex.Match(asked, "^Enter passphrase for key '(.+)':$");
        if (key.Success) return "Frase segreta della chiave\n" + key.Groups[1].Value;
        var user = Regex.Match(asked, "^(.+)@[^@]+'s password:$");
        if (user.Success) return "Password di " + user.Groups[1].Value + " su " + host;
        // Le altre domande le scrive il server: si mostrano come sono.
        return "Il server " + host + " chiede:\n" + asked;
    }
    [STAThread] public static int Main(string[] args) {
        // Se il collegamento viene annullato dal pannello, la finestra si chiude da sola.
        int parent;
        if (int.TryParse(Environment.GetEnvironmentVariable("WORKBAY_PONTE"), out parent)) {
            var watch = new Thread(() => { try { Process.GetProcessById(parent).WaitForExit(); } catch { } Environment.Exit(1); });
            watch.IsBackground = true;
            watch.Start();
        }
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        string asked = args.Length > 0 ? args[0] : "";
        string host = Environment.GetEnvironmentVariable("WORKBAY_HOST") ?? "";
        bool isKey = asked.Contains("(yes/no");
        var print = Regex.Match(asked, @"(\S+) key fingerprint is (\S+?)\.?(\s|$)");
        string title = isKey ? "Prima volta con " + host : "Accesso a " + host;
        string body = isKey
            ? "Questo PC non ha mai visto " + host + ".\n\nImpronta " + (print.Success ? print.Groups[1].Value + ":\n" + print.Groups[2].Value : "non riconosciuta:\n" + asked.Trim())
              + "\n\nSe puoi, confrontala con quella del server. Se ti fidi, resta salvata e non verrà più chiesta."
            : Said(asked.Trim(), host);
        using (var form = new Form())
        using (var text = new Label())
        using (var box = new TextBox())
        using (var ok = new Button())
        using (var no = new Button()) {
            form.Text = title;
            form.Font = SystemFonts.MessageBoxFont;
            form.AutoScaleMode = AutoScaleMode.Font;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false; form.MinimizeBox = false;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.TopMost = true;
            int unit = form.Font.Height, width = unit * 26, y = unit;
            text.Text = body; text.AutoSize = true; text.UseMnemonic = false;
            text.MaximumSize = new Size(width, 0); text.Location = new Point(unit, y);
            form.Controls.Add(text);
            y += text.GetPreferredSize(new Size(width, 0)).Height + unit;
            if (!isKey) {
                box.UseSystemPasswordChar = true; box.Width = width; box.Location = new Point(unit, y);
                form.Controls.Add(box);
                y += box.Height + unit;
            }
            ok.Text = isKey ? "Mi fido" : "Accedi"; no.Text = "Annulla";
            ok.Size = no.Size = new Size(unit * 6, unit * 2);
            no.Location = new Point(unit + width - no.Width, y);
            ok.Location = new Point(no.Left - ok.Width - unit / 2, y);
            ok.DialogResult = DialogResult.OK; no.DialogResult = DialogResult.Cancel;
            form.Controls.Add(ok); form.Controls.Add(no);
            // Per l'impronta Invio non basta: fidarsi e' una scelta.
            form.AcceptButton = isKey ? no : ok; form.CancelButton = no;
            form.ClientSize = new Size(width + unit * 2, y + ok.Height + unit);
            form.Shown += (s, e) => { form.Activate(); if (isKey) no.Focus(); else box.Focus(); };
            if (form.ShowDialog() != DialogResult.OK) return 1;
            Answer(isKey ? "yes" : box.Text);
            return 0;
        }
    }
}
'@

function Write-Reply([hashtable]$reply) {
    $writer.WriteLine((ConvertTo-Json $reply -Compress -Depth 4))
}

function Send-Line([string]$text) {
    $bytes = $utf8.GetBytes($text + "`n")
    $ssh.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    $ssh.StandardInput.BaseStream.Flush()
}

# La riga successiva, o $null se il tempo finisce o la connessione si chiude.
function Read-Until([datetime]$limit) {
    $task = $ssh.StandardOutput.ReadLineAsync()
    $left = [int][Math]::Max(0, ($limit - [datetime]::UtcNow).TotalMilliseconds)
    if (-not $task.Wait($left)) { return $null }
    return $task.Result
}

function Stop-Ssh {
    if ($null -ne $script:ssh) { try { if (-not $script:ssh.HasExited) { $script:ssh.Kill() } } catch { } }
    $script:ssh = $null
}

function Test-Open { return ($null -ne $script:ssh -and -not $script:ssh.HasExited) }

function Get-Reason {
    $text = ''
    try { if ($errors.Wait(3000)) { $text = [string]$errors.Result } } catch { }
    if ($text -match 'REMOTE HOST IDENTIFICATION HAS CHANGED') {
        return "L'impronta del server è cambiata: può essere stato reinstallato, oppure qualcuno si è messo in mezzo. Controlla; se è tutto a posto togli la vecchia con ssh-keygen -R e riprova."
    }
    if ($text -match 'Host key verification failed') { return 'Accesso annullato: impronta del server non accettata.' }
    if ($text -match 'Permission denied') { return 'Accesso rifiutato o annullato: controlla utente e password.' }
    if ($text -match 'Could not resolve hostname') { return 'Indirizzo non trovato.' }
    if ($text -match 'Connection refused') { return 'Il server rifiuta la connessione: SSH non è attivo su quella porta.' }
    if ($text -match 'timed out') { return 'Il server non risponde.' }
    $last = @($text -split "`r?`n" | Where-Object { $_.Trim() }) | Select-Object -Last 1
    if ($last) { return "$last" }
    return 'La connessione non si è aperta.'
}

try {
    while ($null -ne ($line = $reader.ReadLine())) {
        if (-not $line.Trim()) { continue }
        $id = 0
        try {
            $req = ConvertFrom-Json $line
            $id = $req.id
            if ($req.op -eq 'connect') {
                if ($req.host -notmatch '\A[A-Za-z0-9_][A-Za-z0-9._-]*\z') { throw 'Indirizzo non valido.' }
                if ($req.user -notmatch '\A[A-Za-z0-9_][A-Za-z0-9._@\\-]*\z') { throw 'Utente non valido.' }
                $exe = "$env:SystemRoot\System32\OpenSSH\ssh.exe"
                if (-not (Test-Path -LiteralPath $exe)) { throw 'Manca il client OpenSSH: si aggiunge dalle funzionalità facoltative di Windows.' }

                # Un collegamento interrotto di colpo puo' aver lasciato la sua cartella.
                Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'workbay-ssh-*' -ErrorAction SilentlyContinue |
                    Where-Object { $_.CreationTime -lt (Get-Date).AddHours(-1) } |
                    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
                $folder = Join-Path ([IO.Path]::GetTempPath()) ('workbay-ssh-' + [guid]::NewGuid().ToString('N'))
                $null = New-Item -ItemType Directory -Path $folder
                $asker = Join-Path $folder 'chiedi.exe'
                Add-Type -TypeDefinition $window -OutputAssembly $asker -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms, System.Drawing

                $start = New-Object System.Diagnostics.ProcessStartInfo $exe
                $start.Arguments = '-T -p {0} -l "{1}" -o ConnectTimeout=20 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=ask -o NumberOfPasswordPrompts=2 -o ForwardAgent=no -o ClearAllForwardings=yes -- {2} sh' -f [int]$req.port, $req.user, $req.host
                $start.UseShellExecute = $false
                $start.CreateNoWindow = $true
                $start.RedirectStandardInput = $true
                $start.RedirectStandardOutput = $true
                $start.RedirectStandardError = $true
                $start.StandardOutputEncoding = $utf8
                $start.StandardErrorEncoding = $utf8
                $start.EnvironmentVariables['SSH_ASKPASS'] = $asker
                $start.EnvironmentVariables['SSH_ASKPASS_REQUIRE'] = 'force'
                $start.EnvironmentVariables['DISPLAY'] = 'workbay'
                $start.EnvironmentVariables['WORKBAY_PONTE'] = "$PID"
                $start.EnvironmentVariables['WORKBAY_HOST'] = [string]$req.host
                $script:ssh = [System.Diagnostics.Process]::Start($start)
                $errors = $ssh.StandardError.ReadToEndAsync()

                $ready = 'PRONTO_' + [guid]::NewGuid().ToString('N')
                Send-Line "printf '%s %s\n' $ready `"`$(uname -sr 2>/dev/null)`""
                # Cinque minuti: c'e' da scrivere la password.
                $limit = [datetime]::UtcNow.AddMinutes(5)
                do { $got = Read-Until $limit } while ($null -ne $got -and -not $got.StartsWith($ready))
                if ($null -eq $got) {
                    $why = if ($ssh.WaitForExit(500)) { Get-Reason } else { 'Il server non ha aperto una shell.' }
                    Stop-Ssh
                    throw $why
                }
                Write-Reply @{ id = $id; ok = $true; text = $got.Substring($ready.Length).Trim(); open = $true }
            }
            elseif ($req.op -eq 'run') {
                if (-not (Test-Open)) { throw 'Nessuna connessione aperta.' }
                $mark = [guid]::NewGuid().ToString('N')
                $seconds = [int]$req.timeout
                $code = [Convert]::ToBase64String($utf8.GetBytes((([string]$req.command) -replace "`r`n", "`n")))
                # Ogni comando in una shell sua, senza input; `timeout` lo ferma sul server, dove c'e'.
                Send-Line ("printf '\nINIZIO_$mark\n'; ( PATH=`"`$PATH:/usr/local/sbin:/usr/sbin:/sbin`"; export PATH; c=`"`$(printf %s '$code' | base64 -d)`"; " +
                    "s=`"`$(command -v bash || command -v sh)`"; if command -v timeout >/dev/null 2>&1; then timeout $seconds `"`$s`" -c `"`$c`"; else `"`$s`" -c `"`$c`"; fi ) </dev/null 2>&1; printf '\nFINE_${mark}_%s\n' `"`$?`"")
                $limit = [datetime]::UtcNow.AddSeconds($seconds + 5)
                $text = New-Object System.Text.StringBuilder
                $isInside = $false; $isCut = $false; $exit = $null
                while ($null -ne ($got = Read-Until $limit)) {
                    if (-not $isInside) { $isInside = $got -eq "INIZIO_$mark"; continue }
                    if ($got.StartsWith("FINE_${mark}_")) { $exit = [int]$got.Substring(38); break }
                    if ($text.Length -lt $maxOutput) { $null = $text.Append($got + "`n") } else { $isCut = $true }
                }
                if ($null -eq $exit) {
                    $wasOpen = Test-Open
                    Stop-Ssh
                    if ($wasOpen) { throw "Comando interrotto dopo $seconds secondi e connessione chiusa. Potrebbe essere stato eseguito in parte." }
                    throw 'La connessione si è chiusa durante il comando.'
                }
                $shown = $text.ToString().TrimEnd()
                if ($shown.Length -gt $maxOutput) { $shown = $shown.Substring(0, $maxOutput); $isCut = $true }
                if ($isCut) { $shown += "`n[output troncato]" }
                if ($exit -eq 124) { $shown += "`nComando interrotto dopo $seconds secondi. Potrebbe essere stato eseguito in parte." }
                elseif ($exit -ne 0) { $shown += "`n[codice di uscita $exit]" }
                Write-Reply @{ id = $id; ok = ($exit -eq 0); text = $shown.Trim(); open = $true }
            }
            else { throw 'Richiesta sconosciuta.' }
        } catch {
            $problem = $_.Exception
            while ($problem.InnerException) { $problem = $problem.InnerException }
            Write-Reply @{ id = $id; ok = $false; text = [string]$problem.Message; open = [bool](Test-Open) }
        }
        # Dopo l'accesso la finestra non serve piu'.
        if ($folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue; $folder = $null }
    }
} finally {
    Stop-Ssh
    if ($folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue }
}
