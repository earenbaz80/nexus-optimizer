# Generates build/icon.ico (16/24/32/48/64/128/256, 32bpp DIB entries) from the
# PWA source PNG, so NSIS and the app exe have an explicit icon instead of
# relying on electron-builder's implicit SVG->ICO conversion.
param(
    [string]$Source = (Join-Path $PSScriptRoot '../public/pwa-512x512.png'),
    [string]$Out = (Join-Path $PSScriptRoot '../build/icon.ico')
)

Add-Type -AssemblyName System.Drawing

$sizes = @(16, 24, 32, 48, 64, 128, 256)
$sourceImage = [System.Drawing.Image]::FromFile((Resolve-Path $Source))
$entries = New-Object System.Collections.Generic.List[object]

foreach ($size in $sizes) {
    $bitmap = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.DrawImage($sourceImage, 0, 0, $size, $size)
    $graphics.Dispose()

    $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
    $locked = $bitmap.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $stride = $locked.Stride
    $pixels = New-Object byte[] ($stride * $size)
    [System.Runtime.InteropServices.Marshal]::Copy($locked.Scan0, $pixels, 0, $pixels.Length)
    $bitmap.UnlockBits($locked)
    $bitmap.Dispose()

    # BMP/DIB rows are bottom-up; the AND mask marks fully transparent pixels.
    $xor = New-Object byte[] ($size * $size * 4)
    $maskStride = [int]([math]::Ceiling($size / 32.0) * 4)
    $mask = New-Object byte[] ($maskStride * $size)
    for ($y = 0; $y -lt $size; $y++) {
        $sourceRow = ($size - 1 - $y) * $stride
        [Array]::Copy($pixels, $sourceRow, $xor, $y * ($size * 4), $size * 4)
        for ($x = 0; $x -lt $size; $x++) {
            if ($pixels[$sourceRow + $x * 4 + 3] -eq 0) {
                $byteIndex = $y * $maskStride + [int][math]::Floor($x / 8)
                $mask[$byteIndex] = $mask[$byteIndex] -bor (1 -shl (7 - ($x % 8)))
            }
        }
    }

    $stream = New-Object System.IO.MemoryStream
    $writer = New-Object System.IO.BinaryWriter($stream)
    $writer.Write([uint32]40)                     # biSize
    $writer.Write([int32]$size)                   # biWidth
    $writer.Write([int32]($size * 2))             # biHeight = XOR + AND
    $writer.Write([uint16]1)                      # biPlanes
    $writer.Write([uint16]32)                     # biBitCount
    $writer.Write([uint32]0)                      # biCompression = BI_RGB
    $writer.Write([uint32]($xor.Length + $mask.Length))
    $writer.Write([int32]0)                       # biXPelsPerMeter
    $writer.Write([int32]0)                       # biYPelsPerMeter
    $writer.Write([uint32]0)                      # biClrUsed
    $writer.Write([uint32]0)                      # biClrImportant
    $writer.Write($xor)
    $writer.Write($mask)
    $writer.Flush()
    $entries.Add([PSCustomObject]@{ Size = $size; Data = $stream.ToArray() })
    $writer.Dispose()
    $stream.Dispose()
}
$sourceImage.Dispose()

$outDir = Split-Path -Parent $Out
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }

$fileStream = [System.IO.File]::Create($Out)
$ico = New-Object System.IO.BinaryWriter($fileStream)
$ico.Write([uint16]0)                 # reserved
$ico.Write([uint16]1)                 # type = icon
$ico.Write([uint16]$entries.Count)
$offset = 6 + 16 * $entries.Count
foreach ($entry in $entries) {
    $dimension = if ($entry.Size -ge 256) { 0 } else { $entry.Size }
    $ico.Write([byte]$dimension)
    $ico.Write([byte]$dimension)
    $ico.Write([byte]0)               # color count
    $ico.Write([byte]0)               # reserved
    $ico.Write([uint16]1)             # planes
    $ico.Write([uint16]32)            # bit count
    $ico.Write([uint32]$entry.Data.Length)
    $ico.Write([uint32]$offset)
    $offset += $entry.Data.Length
}
foreach ($entry in $entries) { $ico.Write($entry.Data) }
$ico.Flush()
$ico.Dispose()
$fileStream.Dispose()

Write-Output ("icon.ico: {0} bytes, {1} sizes -> {2}" -f (Get-Item $Out).Length, $entries.Count, $Out)
