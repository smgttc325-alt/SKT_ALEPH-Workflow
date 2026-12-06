# make_samples.ps1 - Hanjang Gongbang (T03) test files.
# Draws synthetic images with code (self-made, no camera metadata) and
# writes files that the editor must reject.
# Usage (from the project folder):
#   powershell -ExecutionPolicy Bypass -File tools/make_samples.ps1
param([string]$Out = (Join-Path $PSScriptRoot '..\samples'))

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Out = [System.IO.Path]::GetFullPath($Out)
$Rej = Join-Path $Out 'reject'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
New-Item -ItemType Directory -Force -Path $Rej | Out-Null

function Color($hex, $a = 255) {
  $c = [System.Drawing.ColorTranslator]::FromHtml($hex)
  return [System.Drawing.Color]::FromArgb($a, $c.R, $c.G, $c.B)
}

function Fill-VGradient($g, $w, $h, $top, $bottom) {
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $br = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, (Color $top), (Color $bottom), 90.0)
  $g.FillRectangle($br, $rect)
  $br.Dispose()
}

function Fill-Hill($g, $w, $h, $baseY, $amp, $phase, $hex) {
  $pts = New-Object System.Collections.Generic.List[System.Drawing.PointF]
  $pts.Add((New-Object System.Drawing.PointF(0, $h)))
  for ($x = 0; $x -le $w; $x += 20) {
    $y = $baseY + $amp * [Math]::Sin(($x / $w) * 2 * [Math]::PI + $phase)
    $pts.Add((New-Object System.Drawing.PointF($x, $y)))
  }
  $pts.Add((New-Object System.Drawing.PointF($w, $h)))
  $br = New-Object System.Drawing.SolidBrush((Color $hex))
  $g.FillPolygon($br, $pts.ToArray())
  $br.Dispose()
}

function Save-Jpeg($bmp, $path, $quality) {
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$quality)
  $bmp.Save($path, $codec, $params)
}

# 1) Landscape JPEG 1600x1000: sunset over hills
$w = 1600; $h = 1000
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
Fill-VGradient $g $w $h '#ff9a5a' '#6a3d8f'
$sun = New-Object System.Drawing.SolidBrush((Color '#ffe29a'))
$g.FillEllipse($sun, 1050, 380, 260, 260); $sun.Dispose()
Fill-Hill $g $w $h 700 40 0.0 '#4a2c6b'
Fill-Hill $g $w $h 800 30 1.7 '#2d1b45'
$g.Dispose()
Save-Jpeg $bmp (Join-Path $Out 'landscape-sunset.jpg') 90
$bmp.Dispose()

# 2) Portrait PNG 1000x1600: night sky with stars and moon
$w = 1000; $h = 1600
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
Fill-VGradient $g $w $h '#0b1d3a' '#1f6f78'
$rnd = New-Object System.Random 42
$star = New-Object System.Drawing.SolidBrush((Color '#ffffff' 220))
for ($i = 0; $i -lt 160; $i++) {
  $r = 1 + $rnd.NextDouble() * 3
  $g.FillEllipse($star, $rnd.Next(0, $w), $rnd.Next(0, [int]($h * 0.7)), $r, $r)
}
$star.Dispose()
$moon = New-Object System.Drawing.SolidBrush((Color '#f4f1de'))
$g.FillEllipse($moon, 640, 220, 180, 180); $moon.Dispose()
Fill-Hill $g $w $h 1250 60 0.5 '#123d44'
Fill-Hill $g $w $h 1380 45 2.4 '#0a262b'
$g.Dispose()
$bmp.Save((Join-Path $Out 'portrait-night.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# 3) Transparent PNG 1200x1200: overlapping translucent circles
$w = 1200; $h = 1200
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
$g.Clear([System.Drawing.Color]::Transparent)
$specs = @(@('#ef476f', 200, 200, 520), @('#06d6a0', 480, 260, 520), @('#118ab2', 340, 520, 520))
foreach ($s in $specs) {
  $br = New-Object System.Drawing.SolidBrush((Color $s[0] 170))
  $g.FillEllipse($br, $s[1], $s[2], $s[3], $s[3]); $br.Dispose()
}
$g.Dispose()
$bmp.Save((Join-Path $Out 'transparent-circles.png'), [System.Drawing.Imaging.ImageFormat]::Png)

# --- Files the editor must reject ---
# GIF and BMP (real images, unsupported formats)
$bmp.Save((Join-Path $Rej 'circles.gif'), [System.Drawing.Imaging.ImageFormat]::Gif)
$small = New-Object System.Drawing.Bitmap($bmp, 300, 300)
$small.Save((Join-Path $Rej 'circles.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$small.Dispose(); $bmp.Dispose()

# WebP: 1x1 lossless image (well-known feature-detection sample)
[System.IO.File]::WriteAllBytes((Join-Path $Rej 'pixel.webp'), [Convert]::FromBase64String('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='))

# SVG (text-based vector image)
$svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="#ef476f"/></svg>'
[System.IO.File]::WriteAllText((Join-Path $Rej 'circle.svg'), $svg)

# Text file disguised with a .png extension
[System.IO.File]::WriteAllText((Join-Path $Rej 'not-an-image.png'), 'This is a plain text file, not a PNG image.')

# Empty file (0 bytes)
[System.IO.File]::WriteAllBytes((Join-Path $Rej 'empty.png'), [byte[]]@())

# JPEG signature followed by garbage: passes the signature check, fails decoding
$junk = New-Object byte[] 4096
(New-Object System.Random 7).NextBytes($junk)
$junk[0] = 0xFF; $junk[1] = 0xD8; $junk[2] = 0xFF; $junk[3] = 0xE0
[System.IO.File]::WriteAllBytes((Join-Path $Rej 'broken.jpg'), $junk)

# Real PNG saved with a .jpg extension (name and content disagree)
Copy-Item (Join-Path $Out 'portrait-night.png') (Join-Path $Rej 'png-named.jpg') -Force

# 4) Crop grid PNG 1600x1000: labeled 100px cells (A1..P10), red frame, orange center cross.
#    Shows exactly which part of the source each output ratio keeps (card 2).
$w = 1600; $h = 1000
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$cellA = New-Object System.Drawing.SolidBrush((Color '#2f3e46'))
$cellB = New-Object System.Drawing.SolidBrush((Color '#354f52'))
$labelBrush = New-Object System.Drawing.SolidBrush((Color '#cad2c5'))
$font = New-Object System.Drawing.Font('Arial', 26, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$cols = 'ABCDEFGHIJKLMNOP'
for ($r = 0; $r -lt 10; $r++) {
  for ($c = 0; $c -lt 16; $c++) {
    $brush = if ((($r + $c) % 2) -eq 0) { $cellA } else { $cellB }
    $g.FillRectangle($brush, $c * 100, $r * 100, 100, 100)
    $rect = New-Object System.Drawing.RectangleF(($c * 100), ($r * 100), 100, 100)
    $g.DrawString("$($cols[$c])$($r + 1)", $font, $labelBrush, $rect, $fmt)
  }
}
$gridPen = New-Object System.Drawing.Pen((Color '#84a98c'), 2)
for ($x = 0; $x -le $w; $x += 100) { $g.DrawLine($gridPen, $x, 0, $x, $h) }
for ($y = 0; $y -le $h; $y += 100) { $g.DrawLine($gridPen, 0, $y, $w, $y) }
$framePen = New-Object System.Drawing.Pen((Color '#e63946'), 12)
$g.DrawRectangle($framePen, 6, 6, $w - 12, $h - 12)
$crossPen = New-Object System.Drawing.Pen((Color '#f4a261'), 6)
$g.DrawLine($crossPen, ($w / 2 - 60), ($h / 2), ($w / 2 + 60), ($h / 2))
$g.DrawLine($crossPen, ($w / 2), ($h / 2 - 60), ($w / 2), ($h / 2 + 60))
$g.Dispose()
$bmp.Save((Join-Path $Out 'crop-grid.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

Get-ChildItem $Out -Recurse -File | Select-Object @{n='file';e={$_.FullName.Substring($Out.Length + 1)}}, Length | Format-Table -AutoSize
