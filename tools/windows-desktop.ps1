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
    [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long p);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
    [DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a, uint n, IntPtr v, uint f);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool paint);
    public struct Box { public int L, T, R, B; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Box r);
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
# A key while the Windows key is held.
function Win($key) { foreach ($k in @(0x5B, 0), @($key, 0), @($key, 2), @(0x5B, 2)) { [Hand]::keybd_event($k[0], 0, $k[1], [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 } }
# Who gets a click at this place?
function Ours($x, $y) { [Hand]::Owner($x, $y) -eq $script:sheen.Id }
# Between its islands the bar lets clicks through.
function Bar { [bool](200..($screen.Width - 200) | Where-Object { $_ % 20 -eq 0 -and (Ours $_ ($screen.Height - 30)) }) }
# How bright the screen is at a place, from 0 to 1.
function Bright($x, $y) { $b = New-Object System.Drawing.Bitmap 1, 1; $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($x, $y, 0, 0, $b.Size); $b.GetPixel(0, 0).GetBrightness(); $g.Dispose(); $b.Dispose() }
# Does the first app in the dock reach higher once the pointer is on it? A folder is brighter than the dock.
function Grows($name) {
    $x = $script:ours[0] + 110; $y = $screen.Height - 82
    To ($script:ours[-1] - 120) ($screen.Height - 53); Start-Sleep -Milliseconds 900; $before = Bright $x $y
    To $x ($screen.Height - 53); Start-Sleep -Milliseconds 900; Shot $name
    (Bright $x $y) - $before -gt 0.15
}
# How far the brightness goes along a line of the screen.
function Range($from, $to, $y) { $all = for ($x = $from; $x -lt $to; $x += 6) { Bright $x $y }; $m = $all | Measure-Object -Minimum -Maximum; [math]::Round($m.Maximum - $m.Minimum, 2) }
# A window as large as the screen, in stripes.
function Stripes($theme) {
    $code = 'Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $f = New-Object System.Windows.Forms.Form; $f.WindowState = ''Maximized''; $f.Text = ''Stripes''; $f.Add_Paint({ param($s, $e) $c = ''Tomato'', ''White'', ''SeaGreen'', ''Black'', ''DodgerBlue'', ''Gold''; for ($i = 0; $i * 40 -lt $s.Width; $i++) { $b = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromName($c[$i % 6])); $e.Graphics.FillRectangle($b, $i * 40, 0, 40, $s.Height) }; $p = New-Object System.Drawing.Pen ([System.Drawing.Color]::Black), 4; for ($y = 0; $y -lt $s.Height; $y += 60) { $e.Graphics.DrawLine($p, 0, $y, $s.Width, $y) } }); [void]$f.ShowDialog()'
    Start-Process powershell "-NoProfile -Command `"$code`"" -PassThru
}
function Expect($what, $is, $want) { if ($is -eq $want) { "ok     $what" } else { "wrong  ${what}: $is"; $script:wrong++ } }
# A program that sends messages, as far as Windows is concerned: a name is all it takes.
$sender = 'Sheen.Test'
$banners = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\$sender"
function Banner { (Get-ItemProperty $banners -ErrorAction SilentlyContinue).ShowBanner }
# Only the old PowerShell reaches what sends them.
function Tell($title, $text) {
    $code = @"
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
`$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
`$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>$title</text><text>$text</text></binding></visual></toast>')
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('$sender').Show((New-Object Windows.UI.Notifications.ToastNotification `$xml))
"@
    powershell -NoProfile -EncodedCommand ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code)))
}
New-Item -Force "HKCU:\Software\Classes\AppUserModelId\$sender" | New-ItemProperty -Name DisplayName -Value 'Chat' | Out-Null
New-Item -Force $banners | Out-Null
# A server lets no program read them until somebody says so, as under Settings, Privacy, Notifications.
foreach ($hive in 'HKCU:\Software', 'HKLM:\SOFTWARE') {
    $consent = "$hive\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\userNotificationListener"
    foreach ($k in $consent, "$consent\NonPackaged") { if (-not (Test-Path $k)) { New-Item -Force $k | Out-Null }; Set-ItemProperty $k Value Allow }
}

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
    Expect 'an app grows under the pointer' (Grows 'app') $true
    To ($ours[-1] - 120) $row; Start-Sleep -Milliseconds 400; Click; Start-Sleep -Milliseconds 1200; Shot 'quick'
    Expect 'a panel stands on the dock' (Ours ($ours[-1] - 120) ($screen.Height - 200)) $true
    Expect 'and the dock stays below it' (Ours ($ours[0] + 110) $row) $true
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    To $mid 400; Start-Sleep -Milliseconds 2500; Shot 'bar-gone'
    Expect 'the bar leaves again' (Bar) $false
    # What is behind the glass goes on being seen in it, bent at the rim and only a little blurred.
    $striped = Stripes; Start-Sleep 5
    To $mid ($screen.Height - 1); Start-Sleep -Milliseconds 1800; Shot 'glass-dock'
    $seen = Range ($ours[0] + 40) ($ours[-1] - 40) ($screen.Height - 82)
    Expect "stripes are seen through the dock ($seen)" ($seen -gt 0.12) $true
    To ($ours[-1] - 120) $row; Start-Sleep -Milliseconds 400; Click; Start-Sleep -Milliseconds 90; Shot 'glass-opens'; Start-Sleep -Milliseconds 1200; Shot 'glass-panel'
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); To $mid 400; Start-Sleep -Milliseconds 2500
    Stop-Process -Id $striped.Id -ErrorAction SilentlyContinue
    Expect 'it still runs' $script:sheen.HasExited $false
} finally {
    if ($window) { Stop-Process -Id $window.Id -ErrorAction SilentlyContinue }
    Start-Process $exe '--quit' -Wait
    if (Test-Path (Join-Path $env:SHEEN_HOME 'crash.txt')) { Get-Content (Join-Path $env:SHEEN_HOME 'crash.txt'); $script:wrong++ }
    if (-not $script:sheen.HasExited) { Stop-Process -Id $script:sheen.Id }
}
# Where Windows shows no animations, as in many remote sessions.
[void][Hand]::SystemParametersInfoW(0x1043, 0, [IntPtr]::Zero, 3)
To $mid 400
$script:sheen = Start-Process $exe '--try' -PassThru
Start-Sleep 5; To $mid ($screen.Height - 1); Start-Sleep -Milliseconds 1500
Expect 'without animations an app grows too' (Grows 'app-without-animations') $true
Start-Process $exe '--quit' -Wait
if (-not $script:sheen.HasExited) { Stop-Process -Id $script:sheen.Id }
[void][Hand]::SystemParametersInfoW(0x1043, 0, [IntPtr]1, 3)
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
# The first run is in the middle now, with three pages.
$script:sheen = Get-Process -Id (& $running)[0]
$middle = [int]($screen.Height / 2)
Expect 'the first run is shown' (Ours $mid $middle) $true
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Shot 'first-run-look'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Shot 'first-run-pair'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2
Expect 'and ends' (Ours $mid ($middle + 150)) $false
Tell 'Olek Kowal' 'Are we still on for tomorrow? I can bring the prints, the frames and the lamp.'; Start-Sleep 3; Shot 'message'
Expect 'the island tells a message' (Ours $mid 60) $true
Expect 'and Windows is told to leave it its banner' (Banner) 0
Start-Sleep 8
Win 0x4E; Start-Sleep -Milliseconds 1500; Shot 'today'
Expect 'Win+N opens Today at the island' (Ours $mid 200) $true
# Its text is dark now, as Windows is light here.
Expect 'and it is as light as Windows' ((Bright $mid 20) -gt 0.6) $true
Win 0x4E; Start-Sleep 1; Shot 'today-closed'
Expect 'closed, the island is dark again' ((Bright $mid 12) -lt 0.2) $true
Win 0x41; Start-Sleep -Milliseconds 1500; Shot 'quick-settings'
Win 0x41; Start-Sleep 1
# Two things that go on: a timer, begun from the search, and a long command, as somebody types it in a terminal.
Win 0x53; Start-Sleep -Milliseconds 1200
[System.Windows.Forms.SendKeys]::SendWait('timer 5'); Start-Sleep -Milliseconds 800; Shot 'search'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1
$command = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\sheen.cmd'
Expect 'there is a command for terminals' (Test-Path $command) $true
$long = Start-Process cmd.exe "/c `"`"$command`" run ping -n 9 127.0.0.1 & exit /b 7`"" -PassThru -WindowStyle Hidden
Start-Sleep 5; Shot 'timer-and-command'
# The bubble has a gap to the island, through which clicks go.
$ours = $mid..($mid + 300) | Where-Object { Ours $_ 26 }
Expect 'a second thing has a bubble beside the island' ($ours[-1] - $ours[0] + 1 -gt $ours.Count) $true
Expect 'the terminal waits for it' $long.HasExited $false
Expect 'and the island knows' @(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Sheen\runs') -ErrorAction SilentlyContinue).Count 1
Start-Sleep 6; Shot 'long-command-done'
Expect 'when it ended the island has told' @(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Sheen\runs') -ErrorAction SilentlyContinue).Count 0
& $command run cmd /c "exit 3" | Out-Null
Expect 'its exit code is passed on' $LASTEXITCODE 3
# The dial, from the search; Escape leaves without a timer.
Win 0x53; Start-Sleep -Milliseconds 1200
[System.Windows.Forms.SendKeys]::SendWait('timer'); Start-Sleep -Milliseconds 800
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Shot 'dial'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1
# A download, the way a browser writes it.
$downloads = Join-Path $env:USERPROFILE 'Downloads'
$part = Join-Path $downloads 'tide tables.zip.crdownload'
1..14 | ForEach-Object { [IO.File]::AppendAllText($part, 'x' * 400000); Start-Sleep -Milliseconds 400 }
Shot 'download'
$ours = $mid..($mid + 300) | Where-Object { Ours $_ 26 }
Expect 'a download has a bubble too' ($ours[-1] - $ours[0] + 1 -gt $ours.Count) $true
Rename-Item $part 'tide tables.zip'; Start-Sleep 2; Shot 'download-here'
$stash = Join-Path $env:LOCALAPPDATA 'Sheen\stash.json'
Expect 'what has arrived is kept to be dragged on' ([bool](Select-String 'tide tables.zip' $stash -SimpleMatch -Quiet)) $true
# Moods: windows are kept for one, and come back to their places, also when their program was closed.
function Mood($n, $wait = 3) {
    foreach ($k in @(0x5B, 0), @(0x12, 0), @((0x30 + $n), 0), @((0x30 + $n), 2), @(0x12, 2), @(0x5B, 2)) { [Hand]::keybd_event($k[0], 0, $k[1], [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 }
    Start-Sleep $wait
}
function Pad { Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
function Place { $r = New-Object Hand+Box; [void][Hand]::GetWindowRect((Pad).MainWindowHandle, [ref]$r); "$($r.L) $($r.T) $($r.R) $($r.B)" }
function Press($name) {
    $by = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $name
    $found = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $by)
    if (-not $found) { "note   nothing is called $name"; return }
    $r = $found.Current.BoundingRectangle
    To ([int]($r.X + $r.Width / 2)) ([int]($r.Y + $r.Height / 2)); Start-Sleep -Milliseconds 300; Click; Start-Sleep 2
}
$theme = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
function Ground { [math]::Round((Bright ($screen.Width - 200) 300), 1) }
$light = [int](Get-ItemPropertyValue $theme SystemUsesLightTheme)
$moods = Join-Path $env:LOCALAPPDATA 'Sheen\moods.json'
Start-Process notepad; Start-Sleep 4
[void][Hand]::MoveWindow((Pad).MainWindowHandle, 120, 140, 520, 380, $true); Start-Sleep 1
$first = Place; $own = Ground
Mood 2; Shot 'mood-focus'
Expect 'Win+Alt+2 is Focus' (Get-Content $moods -Raw | ConvertFrom-Json).chosen 'Focus'
Expect 'and Windows is dark with it' ([int](Get-ItemPropertyValue $theme SystemUsesLightTheme)) 0
Expect 'with another wallpaper' ((Ground) -lt $own - 0.3) $true
Expect 'a mood without windows moves none' (Place) $first
Win 0x53; Start-Sleep -Milliseconds 1200
[System.Windows.Forms.SendKeys]::SendWait('moods'); Start-Sleep -Milliseconds 800
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 3; Shot 'moods'
Press 'Keep these windows for Focus'
Mood 1; Shot 'mood-everyday'
Expect 'Everyday brings the own theme back' ([int](Get-ItemPropertyValue $theme SystemUsesLightTheme)) $light
Expect 'and the own wallpaper' (Ground) $own
[void][Hand]::MoveWindow((Pad).MainWindowHandle, 300, 60, 400, 300, $true); Start-Sleep 1
Mood 2; Shot 'mood-back'
Expect 'Focus has its wallpaper again' ((Ground) -lt $own - 0.3) $true
Expect 'the window is back in its place' (Place) $first
Mood 1
(Pad).Kill(); Start-Sleep 2
Mood 2; Start-Sleep 5; Shot 'mood-opened'
Expect 'a program that was closed is opened again' ([bool](Pad)) $true
Expect 'and in its place' (Place) $first
# Quickly after each other: what counts is the last one, and nothing is lost.
foreach ($next in 3, 4, 1) { Mood $next 0 }
Start-Sleep 5; Shot 'mood-own'
Expect 'after three at once the own wallpaper is there' (Ground) $own
Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process
$before = (& $running)[0]
Start-Process $home_; Start-Sleep 3; Shot 'settings'
Expect 'started a second time it opens the settings' (Ours $mid $middle) $true
Expect 'and there is still one' (& $running)[0] $before
# Not `-Wait`: that waits for the installed copy too, which goes on running.
(Open-Download).WaitForExit(20000) | Out-Null; Start-Sleep 6; Shot 'opened-again'
Expect 'opened again it takes the place of the installed one' ((& $running).Count -eq 1 -and (& $running)[0] -ne $before) $true
# A program that draws on its own taskbar button, as chats do, and keeps what it found the first time.
$say = Join-Path ([IO.Path]::GetTempPath()) 'sheen-mark.txt'
Set-Content $say 'off'
$code = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ITaskbarList3 {
    void HrInit(); void AddTab(IntPtr h); void DeleteTab(IntPtr h); void ActivateTab(IntPtr h); void SetActiveAlt(IntPtr h);
    void MarkFullscreenWindow(IntPtr h, bool f); void SetProgressValue(IntPtr h, ulong a, ulong b); void SetProgressState(IntPtr h, int f);
    void RegisterTab(IntPtr t, IntPtr h); void UnregisterTab(IntPtr t); void SetTabOrder(IntPtr t, IntPtr b); void SetTabActive(IntPtr t, IntPtr h, uint r);
    void ThumbBarAddButtons(IntPtr h, uint n, IntPtr b); void ThumbBarUpdateButtons(IntPtr h, uint n, IntPtr b); void ThumbBarSetImageList(IntPtr h, IntPtr l);
    void SetOverlayIcon(IntPtr h, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string text);
}
[ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")] public class TaskbarList { }
public static class Marker {
    static ITaskbarList3 list;
    public static void Set(IntPtr h, IntPtr icon) { if (list == null) { list = (ITaskbarList3)new TaskbarList(); list.HrInit(); } list.SetOverlayIcon(h, icon, icon == IntPtr.Zero ? null : "3 unread"); }
}
'@
`$b = New-Object System.Drawing.Bitmap 16, 16
[System.Drawing.Graphics]::FromImage(`$b).Clear([System.Drawing.Color]::Magenta)
`$icon = `$b.GetHicon()
`$f = New-Object System.Windows.Forms.Form; `$f.Text = 'Marks'; `$script:was = ''
`$t = New-Object System.Windows.Forms.Timer; `$t.Interval = 400
`$t.Add_Tick({ `$now = (Get-Content '$say').Trim(); if (`$now -ne `$script:was) { `$script:was = `$now; [Marker]::Set(`$f.Handle, `$(if (`$now -eq 'on') { `$icon } else { [IntPtr]::Zero })) } })
`$f.Add_Shown({ `$t.Start() }); [void]`$f.ShowDialog()
"@
# Whether its colour is somewhere along the bottom of the screen.
function Marked {
    To $mid ($screen.Height - 1); Start-Sleep 2
    $b = New-Object System.Drawing.Bitmap $screen.Width, 110
    $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(0, $screen.Height - 110, 0, 0, $b.Size); $n = 0
    for ($y = 0; $y -lt 110; $y += 4) { for ($x = 0; $x -lt $screen.Width; $x += 4) { $p = $b.GetPixel($x, $y); if ($p.R -gt 220 -and $p.G -lt 60 -and $p.B -gt 220) { $n++ } } }
    $g.Dispose(); $b.Dispose(); $n -ge 3
}
$marker = Start-Process powershell "-NoProfile -EncodedCommand $([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code)))" -PassThru
Start-Sleep 8
Expect 'a program without a mark has none' (Marked) $false
Set-Content $say 'on'; Start-Sleep 2
Expect 'what a program lays over its button is on its icon' (Marked) $true
Shot 'mark'
Set-Content $say 'off'; Start-Sleep 2
Expect 'and goes when the program takes it away' (Marked) $false
Set-Content $say 'on'; Start-Sleep 2
Start-Process $home_ '--quit' -Wait; Start-Sleep 3; Shot 'quit'
Expect 'when it ends the taskbar is back' (& $taskbar) $true
Expect 'with the mark, which was passed on' (Marked) $true
Set-Content $say 'off'; Start-Sleep 2
Expect 'and the program finds the taskbar again' (Marked) $false
$marker.Kill()
Expect 'and so are the banners of Windows' ($null -eq (Banner)) $true
$crash = Join-Path $env:LOCALAPPDATA 'Sheen\crash.txt'
if (Test-Path $crash) { Get-Content $crash; $script:wrong++ }
# Not the code of the last command that ran, which was a test of its own.
exit [int]($script:wrong -gt 0)
