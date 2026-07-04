param(
  [Parameter(Mandatory=$true)][string]$InputPath,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [Parameter(Mandatory=$false)][int]$Width = 1920,
  [Parameter(Mandatory=$false)][int]$MaxPages = 300
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$powerPoint = $null
$presentation = $null

try {
  $powerPoint = New-Object -ComObject PowerPoint.Application
  $powerPoint.Visible = -1
  $presentation = $powerPoint.Presentations.Open($InputPath, $true, $true, $false)
  $count = $presentation.Slides.Count
  if ($count -gt $MaxPages) {
    throw "Slide count $count exceeds max $MaxPages"
  }

  $height = [int][Math]::Round($Width * $presentation.PageSetup.SlideHeight / $presentation.PageSetup.SlideWidth)
  Write-Output (@{ event = "start"; totalPages = $count } | ConvertTo-Json -Compress)

  for ($i = 1; $i -le $count; $i++) {
    $target = Join-Path $OutDir ("slide-{0:D4}.png" -f $i)
    $presentation.Slides.Item($i).Export($target, "PNG", $Width, $height)
    Write-Output (@{ event = "page"; completedPages = $i; totalPages = $count; path = $target; width = $Width; height = $height } | ConvertTo-Json -Compress)
  }

  Write-Output (@{ event = "done"; totalPages = $count; width = $Width; height = $height } | ConvertTo-Json -Compress)
}
finally {
  if ($presentation -ne $null) {
    $presentation.Close()
  }
  if ($powerPoint -ne $null) {
    $powerPoint.Quit()
  }
}
