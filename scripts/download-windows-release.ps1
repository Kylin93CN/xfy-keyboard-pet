[CmdletBinding()]
param(
    [switch]$UseGhProxy,
    [string]$OutputDirectory = '.'
)

$ErrorActionPreference = 'Stop'
$version = '0.1.0'
$archive = "xfy-keyboard-pet-v$version-windows-x64-portable.zip"
$expected = '2aa4f38cab266516a34ebc566deac93e98671b3281181fde4b644e900f1af7ff'
$github = "https://github.com/Kylin93CN/xfy-keyboard-pet/releases/download/v$version/$archive"
$urls = if ($UseGhProxy) {
    "https://gh-proxy.org/$github"
} else {
    "https://gitee.com/kylin93/xfy-keyboard-pet/releases/download/v$version/$archive"
    $github
}

$directory = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$destination = Join-Path $directory $archive
if ((Test-Path -LiteralPath $destination -PathType Leaf) -and
    (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash -eq $expected) {
    Write-Output $destination
    return
}

foreach ($url in $urls) {
    $temporary = Join-Path $directory ('.' + $archive + '.' + [guid]::NewGuid().ToString('N') + '.part')
    try {
        try {
            curl.exe --fail --silent --show-error --location --retry 2 --connect-timeout 20 --max-time 300 --proto '=https' --proto-redir '=https' --output $temporary $url
            if ($LASTEXITCODE -ne 0) { throw "Release download failed ($LASTEXITCODE): $url" }
            if ((Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash -ne $expected) {
                throw "SHA-256 mismatch for $archive from $url"
            }
        } catch {
            if ($UseGhProxy -or $url -eq $github) { throw }
            Write-Warning "$($_.Exception.Message). Trying GitHub."
            continue
        }

        Move-Item -LiteralPath $temporary -Destination $destination -Force
        Write-Output $destination
        return
    } finally {
        if (Test-Path -LiteralPath $temporary -PathType Leaf) {
            Remove-Item -LiteralPath $temporary -Force
        }
    }
}
