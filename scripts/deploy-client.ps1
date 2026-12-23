param (
    [string]$Name = "",
    [string]$ShortName = "",
    [string]$Address = "",
    [string]$Phone = "",
    [string]$Email = "",
    [string]$Currency = "NGN",
    [string]$Logo = ""
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  DWSA Business Manager - Client Deployment Configuration" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$configPath = Join-Path $PSScriptRoot "..\client.config.json"
$config = Get-Content $configPath -Raw | ConvertFrom-Json

if ($Name) { $config.clientName = $Name }
if ($ShortName) { $config.shortName = $ShortName }
if ($Address) { $config.address = $Address }
if ($Phone) { $config.phone = $Phone }
if ($Email) { $config.email = $Email }
if ($Currency) { $config.currency = $Currency }

# Process Logo if provided
if ($Logo -and (Test-Path $Logo)) {
    Write-Host "`n[1/3] Processing client logo: $Logo" -ForegroundColor Yellow
    Add-Type -AssemblyName System.Drawing

    $img = [System.Drawing.Image]::FromFile((Resolve-Path $Logo).Path)
    Write-Host "  Source dimension: $($img.Width)x$($img.Height)"

    function Save-ResizedPng($image, $size, $targetPath) {
        $bmp = New-Object System.Drawing.Bitmap($size, $size)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.DrawImage($image, 0, 0, $size, $size)
        $bmp.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose()
        $bmp.Dispose()
        Write-Host "  Generated: $targetPath ($size x $size)" -ForegroundColor Green
    }

    $pubDir = Join-Path $PSScriptRoot "..\public"
    $appDir = Join-Path $PSScriptRoot "..\app"

    Save-ResizedPng $img 512 (Join-Path $pubDir "icon-512.png")
    Save-ResizedPng $img 192 (Join-Path $pubDir "icon-192.png")
    Save-ResizedPng $img 180 (Join-Path $appDir "icon.png")
    $img.Save((Join-Path $pubDir "logo.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "  Generated: public\logo.png (original format)" -ForegroundColor Green

    # Favicon generation
    $bmp32 = New-Object System.Drawing.Bitmap(32, 32)
    $g32 = [System.Drawing.Graphics]::FromImage($bmp32)
    $g32.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g32.DrawImage($img, 0, 0, 32, 32)
    $pngMs = New-Object System.IO.MemoryStream
    $bmp32.Save($pngMs, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBytes = $pngMs.ToArray()
    $g32.Dispose(); $bmp32.Dispose(); $pngMs.Dispose()

    $icoMs = New-Object System.IO.MemoryStream
    $icoMs.Write([byte[]](0,0, 1,0, 1,0), 0, 6)
    $icoMs.WriteByte(32); $icoMs.WriteByte(32); $icoMs.WriteByte(0); $icoMs.WriteByte(0)
    $icoMs.Write([System.BitConverter]::GetBytes([uint16]1), 0, 2)
    $icoMs.Write([System.BitConverter]::GetBytes([uint16]32), 0, 2)
    $icoMs.Write([System.BitConverter]::GetBytes([uint32]$pngBytes.Length), 0, 4)
    $icoMs.Write([System.BitConverter]::GetBytes([uint32]22), 0, 4)
    $icoMs.Write($pngBytes, 0, $pngBytes.Length)
    [System.IO.File]::WriteAllBytes((Join-Path $appDir "favicon.ico"), $icoMs.ToArray())
    $icoMs.Dispose()
    Write-Host "  Generated: app\favicon.ico (32x32 ICO)" -ForegroundColor Green

    $img.Dispose()
    $config.logoPath = "/icon-192.png"
}

# Save updated client.config.json
Write-Host "`n[2/3] Writing updated client.config.json..." -ForegroundColor Yellow
$jsonContent = $config | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($configPath, $jsonContent)

Write-Host "`n[3/3] Client Configuration Applied:" -ForegroundColor Cyan
Write-Host "  Client Name : $($config.clientName)" -ForegroundColor White
Write-Host "  Short Name  : $($config.shortName)" -ForegroundColor White
Write-Host "  Address     : $($config.address)" -ForegroundColor White
Write-Host "  Phone       : $($config.phone)" -ForegroundColor White
Write-Host "  Email       : $($config.email)" -ForegroundColor White
Write-Host "  Currency    : $($config.currency)" -ForegroundColor White
Write-Host "  Logo Path   : $($config.logoPath)" -ForegroundColor White

Write-Host "`nReady for client deployment build (run 'pnpm run build')." -ForegroundColor Green
