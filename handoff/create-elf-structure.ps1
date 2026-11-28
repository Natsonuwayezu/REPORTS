<#
  ELF Parent Portal - project scaffold
  Creates the folder structure and placeholder (stub) files.

  - Safe to re-run: existing files are NEVER overwritten.
  - Stub files contain only a one-line marker (or {} for JSON). Real code is
    added one file at a time, in later steps.
  - No keys, URLs or secrets are written anywhere. They will live in ONE file
    (parent\config.js) when we build it.

  Run from PowerShell, in the folder where you want the project created:
      powershell -ExecutionPolicy Bypass -File .\create-elf-structure.ps1
  Optional custom location:
      powershell -ExecutionPolicy Bypass -File .\create-elf-structure.ps1 -Root "C:\Users\UK\Desktop\PROJECTS\REPORTS\ELF-Portal"

  From CMD:
      powershell -NoProfile -ExecutionPolicy Bypass -File create-elf-structure.ps1
#>

param(
    [string]$Root = ".\ELF-Portal"
)

$ErrorActionPreference = 'Stop'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# ---------------------------------------------------------------- folders
$folders = @(
    'parent',
    'parent\js',
    'parent\js\data',
    'parent\i18n',
    'shared',
    'shared\css',
    'shared\assets',
    'admin',
    '_reference',
    '_reference\mockups',
    '_reference\docs'
)

# ------------------------------------------------------------------ files
# Parent Portal pages (one per approved screen; names are plain, no numbers)
$pages = @(
    'parent\index.html',            # 01 Landing (the QR opens /?t=TOKEN here)
    'parent\pin.html',              # 02 PIN
    'parent\select.html',           # 03 Select year and term
    'parent\report-term.html',      # 04 Report card, term
    'parent\report-annual.html',    # 05 Report card, annual
    'parent\details-term.html',     # 06 Details, term
    'parent\details-annual.html',   # 07 Details, annual
    'parent\more-info.html',        # 08 More info
    'parent\request-change.html',   # 09 Request a change
    'parent\my-requests.html',      # 10 My requests
    'parent\blocked.html',          # 11-17 Paused, locked, not found, inactive, PIN locked, unavailable, errors
    'parent\help.html'              # 18 Help
)

# JavaScript modules
$scripts = @(
    'parent\config.js',                   # the ONE file for mode, API URL and keys (placeholders)
    'parent\js\data\contract.js',         # state codes + response shape validation
    'parent\js\data\client.js',           # the only data API the pages use
    'parent\js\data\provider-live.js',    # real HTTPS calls
    'parent\js\data\provider-test.js',    # isolated test data (deleted when going live for good)
    'parent\js\session.js',               # token + PIN session handling
    'parent\js\i18n.js',                  # translation loader
    'parent\js\shell.js'                  # topbar, theme, language, toasts
)

# Stylesheets
$styles = @(
    'shared\css\tokens.css',
    'shared\css\base.css',
    'shared\css\components.css',
    'shared\css\layout.css'
)

# Translations (one file per language)
$json = @(
    'parent\i18n\en.json',
    'parent\i18n\fr.json',    # needs native review
    'parent\i18n\rw.json'     # needs native review
)

# Other
$other = @(
    'parent\_headers',        # security headers for Cloudflare Pages / Netlify
    'README.md',
    '.gitignore'
)

# ----------------------------------------------------------------- create
$created = 0
$skipped = 0

function New-Stub {
    param([string]$RelPath, [string]$Content)
    $full = Join-Path $script:Root $RelPath
    if (Test-Path -LiteralPath $full) {
        $script:skipped++
        Write-Host ("  exists   " + $RelPath) -ForegroundColor DarkGray
        return
    }
    [System.IO.File]::WriteAllText($full, $Content, $script:utf8NoBom)
    $script:created++
    Write-Host ("  created  " + $RelPath) -ForegroundColor Green
}

Write-Host ""
Write-Host "ELF Parent Portal scaffold" -ForegroundColor Cyan
Write-Host ("Target: " + (Join-Path (Get-Location) $Root)) -ForegroundColor Cyan
Write-Host ""

# Make sure the root exists, then resolve it to an absolute path
New-Item -ItemType Directory -Force -Path $Root | Out-Null
$Root = (Resolve-Path -LiteralPath $Root).Path

Write-Host "Folders" -ForegroundColor Yellow
foreach ($f in $folders) {
    $full = Join-Path $Root $f
    if (-not (Test-Path -LiteralPath $full)) {
        New-Item -ItemType Directory -Force -Path $full | Out-Null
        Write-Host ("  created  " + $f + "\") -ForegroundColor Green
    } else {
        Write-Host ("  exists   " + $f + "\") -ForegroundColor DarkGray
    }
}

Write-Host ""
Write-Host "Files" -ForegroundColor Yellow

foreach ($p in $pages) {
    New-Stub $p ("<!-- ELF Parent Portal: " + $p + " - placeholder, built in its own step. -->`r`n")
}
foreach ($s in $scripts) {
    New-Stub $s ("/* ELF Parent Portal: " + $s + " - placeholder, built in its own step. */`r`n")
}
foreach ($c in $styles) {
    New-Stub $c ("/* ELF: " + $c + " - placeholder, built in its own step. */`r`n")
}
foreach ($j in $json) {
    New-Stub $j "{}`r`n"
}

New-Stub 'parent\_headers' ("# ELF Parent Portal: security headers - placeholder, built in its own step.`r`n")
New-Stub 'README.md' ("# ELF Parent Portal`r`n`r`nPlaceholder. Deployment notes are written at the end of the build.`r`n")
New-Stub '.gitignore' ("# Local-only files`r`n_reference/`r`n*.local.*`r`nThumbs.db`r`n.DS_Store`r`n")

# Keep the empty admin folder (the Admin Portal is a separate build, later)
New-Stub 'admin\.gitkeep' ""

# ---------------------------------------------------------------- summary
Write-Host ""
Write-Host ("Done. Created " + $created + " file(s), skipped " + $skipped + " that already existed.") -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Copy your ORIGINAL mockup files (01-landing.html ... mock.js, tokens.css, etc.)"
Write-Host ("     into: " + (Join-Path $Root '_reference\mockups'))
Write-Host "  2. Copy ELF_Frontend_Brief.md and ELF_Report_Portal_Design_Spec.md into:"
Write-Host ("     " + (Join-Path $Root '_reference\docs'))
Write-Host "  3. Put your school logo at: shared\assets\logo.png"
Write-Host "  4. Come back and tell me it is done. We continue with parent\config.js."
Write-Host ""