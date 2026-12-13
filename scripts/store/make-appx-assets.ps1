# Makes the Microsoft Store package's tile and logo images (build/appx/) from GameMate's icon
# (build/icon.png, 512 x 512): each logo at 100 % and 200 % scale, and the taskbar sizes without a
# coloured plate. electron-builder's AppX target picks them up by name.
#
#   powershell -NoProfile -File scripts/store/make-appx-assets.ps1
#
# The images are committed; run this again only when the icon changes.
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$icon = [System.Drawing.Image]::FromFile((Join-Path $root 'build\icon.png'))
$out = Join-Path $root 'build\appx'
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter *.png | Remove-Item

# Draws the icon centred on a transparent canvas, filling `fill` of the canvas's height.
function Save-Logo([string]$name, [int]$width, [int]$height, [double]$fill) {
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $size = [int][Math]::Round([Math]::Min($width, $height) * $fill)
  $x = [int](($width - $size) / 2)
  $y = [int](($height - $size) / 2)
  $graphics.DrawImage($icon, $x, $y, $size, $size)
  $graphics.Dispose()
  $bitmap.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
}

foreach ($scale in 100, 200) {
  $f = $scale / 100
  Save-Logo "StoreLogo.scale-$scale.png" (50 * $f) (50 * $f) 1.0
  Save-Logo "Square44x44Logo.scale-$scale.png" (44 * $f) (44 * $f) 1.0
  Save-Logo "Square150x150Logo.scale-$scale.png" (150 * $f) (150 * $f) 0.66
  Save-Logo "Wide310x150Logo.scale-$scale.png" (310 * $f) (150 * $f) 0.66
}
foreach ($size in 16, 24, 32, 48, 256) {
  Save-Logo "Square44x44Logo.targetsize-$size.png" $size $size 1.0
  Save-Logo "Square44x44Logo.targetsize-${size}_altform-unplated.png" $size $size 1.0
}
$icon.Dispose()
Get-ChildItem $out -Filter *.png | ForEach-Object { $_.Name }
