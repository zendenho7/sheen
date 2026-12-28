# Runs Sheen beside the taskbar on a real Windows desktop, moves the mouse as a person would, and keeps a picture of each step.
#   tools\windows-desktop.ps1 <sheen.exe> <folder for the pictures>
# Then it opens the file as somebody would who has just downloaded it, and installs it for this user.
# Fails when a promise about the island, the bar or the installation is broken. Not for a computer in use.
param([string]$exe, [string]$out)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Hand {
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, UIntPtr e);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long p);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
    [DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a, uint n, IntPtr v, uint f);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    public static uint Owner(int x, int y) { uint p; GetWindowThreadProcessId(WindowFromPoint(((long)y << 32) | (uint)x), out p); return p; }
}
'@
[void][Hand]::SetProcessDPIAware()
# As large as most have it, where the computer lets us.
try { Set-DisplayResolution -Width 1920 -Height 1080 -Force; Start-Sleep 3 } catch { "no other resolution: $_" }
# A server has these off, and then nothing moves or shines through.
[void][Hand]::SystemParametersInfoW(0x1043, 0, [IntPtr]1, 3)
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' EnableTransparency 1 -Type DWord
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$mid = [int]($screen.Width / 2)
New-Item -ItemType Directory -Force $out | Out-Null
$script:n = 0; $script:wrong = 0
function Shot($name) {
    $b = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.CopyFromScreen(0, 0, 0, 0, $b.Size)
    $b.Save((Join-Path $out ('{0:d2}-{1}.png' -f $script:n++, $name)))
    $g.Dispose(); $b.Dispose()
}
function To($x, $y) { [void][Hand]::SetCursorPos($x, $y); [Hand]::mouse_event(1, 1, 0, 0, [UIntPtr]::Zero) }
function Push($up) { 1..12 | ForEach-Object { [Hand]::mouse_event(1, 0, -$up, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 15 } }
function Click { [Hand]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [Hand]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
# Who gets a click at this place?
function Ours($x, $y) { [Hand]::Owner($x, $y) -eq $script:sheen.Id }
# Between its islands the bar lets clicks through.
function Bar { [bool](200..($screen.Width - 200) | Where-Object { $_ % 20 -eq 0 -and (Ours $_ ($screen.Height - 30)) }) }
function Expect($what, $is, $want) { if ($is -eq $want) { "ok     $what" } else { "wrong  ${what}: $is"; $script:wrong++ } }

$env:SHEEN_HOME = Join-Path ([IO.Path]::GetTempPath()) ('sheen-' + [guid]::NewGuid())
New-Item -ItemType Directory $env:SHEEN_HOME | Out-Null
Set-Content (Join-Path $env:SHEEN_HOME 'config.toml') "[general]`nwelcomed = true`n[look]`ntheme = `"dark`"`n"
(New-Object -ComObject Shell.Application).MinimizeAll()
To $mid 400
$script:sheen = Start-Process $exe '--try' -PassThru
try {
    Start-Sleep 6; Shot 'rest'
    Expect 'at rest the island takes clicks' (Ours $mid 24) $true
    Expect 'the bar is hidden' (Bar) $false

    $window = Start-Process powershell '-NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.Form; $f.WindowState = ''Maximized''; $f.BackColor = ''White''; $f.Text = ''White window''; [void]$f.ShowDialog()"' -PassThru
    Start-Sleep 5; Shot 'under-a-window'
    Expect 'over a window clicks go through the line' (Ours $mid 5) $false
    Expect 'and through the place of the island' (Ours $mid 24) $false

    To 300 0; Start-Sleep -Milliseconds 1200
    Expect 'touching the top calls nothing' (Ours $mid 24) $false
    Push 10; Start-Sleep -Milliseconds 700; Shot 'called'
    Expect 'pushing against the top calls the island' (Ours $mid 24) $true
    Start-Sleep -Milliseconds 2500
    Expect 'it stays while the pointer is along the top' (Ours $mid 24) $true

    To $mid 24; Start-Sleep -Milliseconds 400; Click; Start-Sleep -Milliseconds 1500; Shot 'grown'
    Expect 'pressed, it grows' (Ours $mid 300) $true
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 300
    To $mid 500; Start-Sleep -Milliseconds 3500; Shot 'left'
    Expect 'left alone it is a line again' (Ours $mid 24) $false

    To $mid ($screen.Height - 1); Start-Sleep -Milliseconds 1500; Shot 'bar'
    Expect 'the bottom edge calls the bar' (Bar) $true
    Expect 'but not the island' (Ours $mid 24) $false
    # From the left end to the right one of what is ours there.
    $row = $screen.Height - 53
    $ours = 0..($screen.Width - 1) | Where-Object { $_ % 4 -eq 0 -and (Ours $_ $row) }
    Expect 'the dock is one piece' (($ours[-1] - $ours[0]) / 4 + 1) $ours.Count
    To ($ours[0] + 110) $row; Start-Sleep -Milliseconds 900; Shot 'app'
    To ($ours[-1] - 120) $row; Start-Sleep -Milliseconds 400; Click; Start-Sleep -Milliseconds 1200; Shot 'quick'
    Expect 'a panel stands on the dock' (Ours ($ours[-1] - 120) ($screen.Height - 200)) $true
    Expect 'and the dock stays below it' (Ours ($ours[0] + 110) $row) $true
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    To $mid 400; Start-Sleep -Milliseconds 2500; Shot 'bar-gone'
    Expect 'the bar leaves again' (Bar) $false
    Expect 'it still runs' $script:sheen.HasExited $false
} finally {
    if ($window) { Stop-Process -Id $window.Id -ErrorAction SilentlyContinue }
    Start-Process $exe '--quit' -Wait
    if (Test-Path (Join-Path $env:SHEEN_HOME 'crash.txt')) { Get-Content (Join-Path $env:SHEEN_HOME 'crash.txt'); $script:wrong++ }
    if (-not $script:sheen.HasExited) { Stop-Process -Id $script:sheen.Id }
}
# From a download, as its owner opens it.
Remove-Item Env:SHEEN_HOME
$download = Join-Path ([IO.Path]::GetTempPath()) 'downloads\sheen.exe'
$home_ = Join-Path $env:LOCALAPPDATA 'Programs\Sheen\sheen.exe'
$run = { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').Sheen }
$taskbar = { [Hand]::IsWindowVisible([Hand]::FindWindowW('Shell_TrayWnd', $null)) }
# Without the small one that gives the taskbar back after a crash.
$running = { @(Get-CimInstance Win32_Process -Filter "Name = 'sheen.exe'" | Where-Object { $_.ExecutablePath -eq $home_ -and $_.CommandLine -notmatch '--(watch|guard)' } | ForEach-Object ProcessId) }
New-Item -ItemType Directory -Force (Split-Path $download) | Out-Null
Copy-Item $exe $download
Set-Content -Path $download -Stream Zone.Identifier -Value "[ZoneTransfer]`nZoneId=3"
# Not through the shell, which would ask first whether to trust a download.
function Open-Download { $i = New-Object Diagnostics.ProcessStartInfo $download; $i.UseShellExecute = $false; [Diagnostics.Process]::Start($i) }
$script:sheen = Open-Download
Start-Sleep 6; Shot 'offer'
Expect 'opened from a download it leaves the taskbar' (& $taskbar) $true
Expect 'and installs nothing by itself' (Test-Path $home_) $false
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep 9; Shot 'installed'
Expect 'after Install the file is there' (Test-Path $home_) $true
Expect 'without the mark for downloads' ([bool](Get-Item $home_ -Stream Zone.Identifier -ErrorAction SilentlyContinue)) $false
Expect 'it starts with Windows' (& $run) "`"$home_`""
Expect 'the download has ended' $script:sheen.HasExited $true
Expect 'the installed one runs' (& $running).Count 1
Expect 'and the taskbar has made room' (& $taskbar) $false
$before = (& $running)[0]
# Not `-Wait`: that waits for the installed copy too, which goes on running.
(Open-Download).WaitForExit(20000) | Out-Null; Start-Sleep 6; Shot 'opened-again'
Expect 'opened again it takes the place of the installed one' ((& $running).Count -eq 1 -and (& $running)[0] -ne $before) $true
Start-Process $home_ '--quit' -Wait; Start-Sleep 3; Shot 'quit'
Expect 'when it ends the taskbar is back' (& $taskbar) $true
$crash = Join-Path $env:LOCALAPPDATA 'Sheen\crash.txt'
if (Test-Path $crash) { Get-Content $crash; $script:wrong++ }
if ($script:wrong) { exit 1 }
