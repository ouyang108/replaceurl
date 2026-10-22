# 从几何路径生成插件图标；不依赖远程图片、字体或额外图片服务。
Add-Type -AssemblyName System.Drawing
$iconDirectory = Join-Path $PSScriptRoot '..\public\icon'
$bitmap = [System.Drawing.Bitmap]::new(128, 128)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
$brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#087f73'))
$pen = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 7)
$pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
try {
  $shape.AddArc(4, 4, 32, 32, 180, 90)
  $shape.AddArc(92, 4, 32, 32, 270, 90)
  $shape.AddArc(92, 92, 32, 32, 0, 90)
  $shape.AddArc(4, 92, 32, 32, 90, 90)
  $shape.CloseFigure()
  $graphics.FillPath($brush, $shape)
  # 两条相反方向的箭头，对应“源地址与目标地址”的切换。
  $graphics.DrawLine($pen, 32, 48, 96, 48)
  $graphics.DrawLine($pen, 85, 36, 97, 48)
  $graphics.DrawLine($pen, 97, 48, 85, 60)
  $graphics.DrawLine($pen, 96, 80, 32, 80)
  $graphics.DrawLine($pen, 43, 68, 31, 80)
  $graphics.DrawLine($pen, 31, 80, 43, 92)
  foreach ($size in @(16, 32, 48, 96, 128)) {
    $output = [System.Drawing.Bitmap]::new($size, $size)
    $scaled = [System.Drawing.Graphics]::FromImage($output)
    try {
      $scaled.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $scaled.DrawImage($bitmap, 0, 0, $size, $size)
      $output.Save((Join-Path $iconDirectory "$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $scaled.Dispose(); $output.Dispose() }
  }
} finally {
  $pen.Dispose(); $brush.Dispose(); $shape.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
