# Renders the Super MD app icon: dark rounded square + bold "MD" gradient text.
# Outputs icon-<size>.png (16..256 + 1024 master) into resources/icons.
Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\resources\icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null

$size = 1024
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded-square background (JetBrains-ish dark charcoal)
$r = 200
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc(0, 0, $r * 2, $r * 2, 180, 90)
$path.AddArc($size - $r * 2, 0, $r * 2, $r * 2, 270, 90)
$path.AddArc($size - $r * 2, $size - $r * 2, $r * 2, $r * 2, 0, 90)
$path.AddArc(0, $size - $r * 2, $r * 2, $r * 2, 90, 90)
$path.CloseFigure()
$bg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 43, 45, 48))
$g.FillPath($bg, $path)

# "MD" in a blue -> cyan horizontal gradient
$gradRect = New-Object System.Drawing.Rectangle(120, 0, ($size - 240), $size)
$fg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $gradRect,
  [System.Drawing.Color]::FromArgb(255, 53, 116, 240),
  [System.Drawing.Color]::FromArgb(255, 51, 195, 224),
  [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$font = New-Object System.Drawing.Font('Segoe UI', 400, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString('MD', $font, $fg, (New-Object System.Drawing.RectangleF(0, 0, $size, $size)), $fmt)
$g.Dispose()

$bmp.Save((Join-Path $out 'icon-1024.png'), [System.Drawing.Imaging.ImageFormat]::Png)

foreach ($s in 256, 128, 64, 48, 32, 16) {
  $small = New-Object System.Drawing.Bitmap($s, $s)
  $sg = [System.Drawing.Graphics]::FromImage($small)
  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $sg.DrawImage($bmp, 0, 0, $s, $s)
  $sg.Dispose()
  $small.Save((Join-Path $out "icon-$s.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $small.Dispose()
}
$bmp.Dispose()
Write-Output "icon PNGs written to $out"
