# Paints each panel with made-up contents, dark and light, to look at them beside the design.
#   tools\windows-views.ps1 <sheen.exe> <folder for the pictures>
# Fails when one can't be painted.
param([string]$exe, [string]$out)
New-Item -ItemType Directory -Force $out | Out-Null
$exe = (Resolve-Path $exe).Path
$wrong = 0
$views = 'bar', 'home', 'dial', 'dial-runs', 'loads', 'moods', 'level', 'windows-loud', 'shelf', 'quick', 'bluetooth', 'agents', 'agents-unpaired', 'widget-music', 'widget-computer', 'widget-ai', 'widget-github', 'weather', 'start', 'search', 'clips',
    'welcome0', 'welcome1', 'welcome2', 'offer', 'update', 'settings-general', 'settings-look', 'settings-bar', 'settings-island', 'settings-search', 'settings-keys', 'settings-starling',
    'settings-privacy', 'settings-about', 'pill-toast', 'pill-agent', 'pill-timer', 'pill-music'
foreach ($theme in 'dark', 'light') {
    foreach ($view in $views) {
        $to = Join-Path (Resolve-Path $out) "$view-$theme.png"
        $p = Start-Process $exe (@('--render', $view, "`"$to`"", 'accent=#6fdcc8') + $(if ($theme -eq 'light') { 'light' })) -PassThru -NoNewWindow -RedirectStandardError "$to.txt"
        if (-not $p.WaitForExit(30000)) { $p.Kill() }
        if (Test-Path $to) { $said = Get-Content "$to.txt"; if ($said) { "note   ${view}: $said" } } else { "wrong  $view was not painted: $(Get-Content "$to.txt")"; $wrong++ }
        Remove-Item "$to.txt" -ErrorAction SilentlyContinue
    }
}
if ($wrong) { exit 1 }
