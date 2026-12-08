$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $root "public\textures"
$icons = Join-Path $root "public\icons"
New-Item -ItemType Directory -Force -Path $dest, $icons | Out-Null

function Test-Image([string]$path) {
  if (-not (Test-Path $path)) { return $false }
  $item = Get-Item $path
  if ($item.Length -lt 8000) { return $false }
  $fs = [System.IO.File]::OpenRead($path)
  $buf = New-Object byte[] 12
  [void]$fs.Read($buf, 0, 12)
  $fs.Close()
  $jpeg = $buf[0] -eq 255 -and $buf[1] -eq 216
  $png = $buf[0] -eq 137 -and $buf[1] -eq 80
  $webp = $buf[0] -eq 82 -and $buf[1] -eq 73
  return ($jpeg -or $png -or $webp)
}

function Save-First([string]$path, [string[]]$urls) {
  foreach ($url in $urls) {
    & curl.exe -fsSL --retry 2 --retry-delay 1 -A "Mozilla/5.0" -o $path $url
    if (Test-Image $path) {
      Write-Host "OK $([IO.Path]::GetFileName($path))"
      return
    }
    if (Test-Path $path) { Remove-Item $path -Force }
    Write-Host "miss $url"
  }
  Write-Host "MISSING $([IO.Path]::GetFileName($path))"
}

$sss = "https://www.solarsystemscope.com/textures/download"
$gh = "https://raw.githubusercontent.com/zjoooooo/galaxy-explorer/main/images/solar-system"
$cdn = "https://cdn.jsdelivr.net/gh/KyleGough/solar-system@master/static/textures"

$jobs = @(
  @{ name = "sun.jpg"; urls = @("$sss/2k_sun.jpg") },
  @{ name = "mercury.jpg"; urls = @("$sss/2k_mercury.jpg") },
  @{ name = "venus.jpg"; urls = @("$sss/2k_venus_atmosphere.jpg") },
  @{ name = "earth.jpg"; urls = @("$sss/2k_earth_daymap.jpg") },
  @{ name = "earth-clouds.jpg"; urls = @("$sss/2k_earth_clouds.jpg") },
  @{ name = "mars.jpg"; urls = @("$sss/2k_mars.jpg") },
  @{ name = "jupiter.jpg"; urls = @("$sss/2k_jupiter.jpg") },
  @{ name = "saturn.jpg"; urls = @("$sss/2k_saturn.jpg") },
  @{ name = "uranus.jpg"; urls = @("$sss/2k_uranus.jpg") },
  @{ name = "neptune.jpg"; urls = @("$sss/2k_neptune.jpg") },
  @{ name = "moon.jpg"; urls = @("$sss/2k_moon.jpg") },
  @{ name = "milkyway.jpg"; urls = @("$sss/2k_stars_milky_way.jpg", "$sss/2k_stars.jpg") },
  @{ name = "saturn-ring.png"; urls = @("$sss/2k_saturn_ring_alpha.png") },
  @{ name = "io.jpg"; urls = @("$gh/io.jpg", "$cdn/io.jpg") },
  @{ name = "europa.jpg"; urls = @("$gh/europa.jpg", "$cdn/europa.jpg") },
  @{ name = "ganymede.jpg"; urls = @("$gh/ganymede.jpg", "$cdn/ganymede.jpg") },
  @{ name = "callisto.jpg"; urls = @("$gh/callisto.jpg", "$cdn/callisto.jpg") },
  @{ name = "titan.jpg"; urls = @("$gh/titan.jpg", "$cdn/titan.jpg") },
  @{ name = "pluto.jpg"; urls = @("$gh/pluto.jpg", "$cdn/pluto.jpg") }
)

foreach ($job in $jobs) {
  Save-First (Join-Path $dest $job.name) $job.urls
}

Add-Type -AssemblyName System.Drawing
function Save-Icon([int]$size, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(255, 7, 9, 16))
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(220, 230, 201, 138)), ([single]([Math]::Max(2, $size * 0.018)))
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 230, 201, 138))
  $inset = $size * 0.22
  $g.DrawEllipse($pen, $inset, $inset, $size - 2 * $inset, $size - 2 * $inset)
  $sun = $size * 0.075
  $g.FillEllipse($brush, ($size / 2) - $sun, ($size / 2) - $sun, $sun * 2, $sun * 2)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $pen.Dispose()
  $brush.Dispose()
  $g.Dispose()
  $bmp.Dispose()
}
Save-Icon 192 (Join-Path $icons "icon-192.png")
Save-Icon 512 (Join-Path $icons "icon-512.png")
Write-Host "icons ready"
Get-ChildItem $dest | Select-Object Name, Length | Format-Table -AutoSize
