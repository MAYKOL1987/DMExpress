$ErrorActionPreference = 'Stop'

$root = (Resolve-Path -LiteralPath $PSScriptRoot).Path.TrimEnd('\')
$port = 5500
$hostAddress = '127.0.0.1'
$prefix = "http://${hostAddress}:$port/"
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)

$contentTypes = @{
    '.css' = 'text/css; charset=utf-8'
    '.csv' = 'text/csv; charset=utf-8'
    '.html' = 'text/html; charset=utf-8'
    '.ico' = 'image/x-icon'
    '.jpeg' = 'image/jpeg'
    '.jpg' = 'image/jpeg'
    '.js' = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.png' = 'image/png'
    '.svg' = 'image/svg+xml'
    '.txt' = 'text/plain; charset=utf-8'
    '.webp' = 'image/webp'
    '.woff' = 'font/woff'
    '.woff2' = 'font/woff2'
}

try {
    $listener.Start()
    Write-Host "DMExpress está disponible en $prefix"
    Write-Host 'Presiona Ctrl+C para detener el servidor.'
    Start-Process $prefix

    while ($true) {
        $client = $listener.AcceptTcpClient()
        $stream = $client.GetStream()
        $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)

        try {
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }
            $requestParts = $requestLine.Split(' ')
            $method = $requestParts[0]
            $requestTarget = $requestParts[1]
            while (-not [string]::IsNullOrEmpty($reader.ReadLine())) { }

            $status = '200 OK'
            $body = [byte[]]::new(0)
            $contentType = 'text/plain; charset=utf-8'
            if ($method -notin @('GET', 'HEAD')) {
                $status = '405 Method Not Allowed'
                $body = [System.Text.Encoding]::UTF8.GetBytes('Method not allowed')
            } else {
                $rawPath = $requestTarget.Split('?')[0].TrimStart('/')
                $requestPath = [Uri]::UnescapeDataString($rawPath)
                if ([string]::IsNullOrWhiteSpace($requestPath)) {
                    $requestPath = 'index.html'
                }

                $filePath = [System.IO.Path]::GetFullPath((Join-Path $root $requestPath))
                if (-not $filePath.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) {
                    $status = '403 Forbidden'
                    $body = [System.Text.Encoding]::UTF8.GetBytes('Forbidden')
                } elseif (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
                    $status = '404 Not Found'
                    $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
                } else {
                    $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
                    if ($contentTypes.ContainsKey($extension)) {
                        $contentType = $contentTypes[$extension]
                    } else {
                        $contentType = 'application/octet-stream'
                    }
                    $body = [System.IO.File]::ReadAllBytes($filePath)
                }
            }
        } catch {
            $status = '500 Internal Server Error'
            $body = [System.Text.Encoding]::UTF8.GetBytes('Internal server error')
            Write-Warning "Error al atender una solicitud local: $_"
        } finally {
            $length = if ($method -eq 'HEAD') { 0 } else { $body.Length }
            $header = "HTTP/1.1 $status`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
            $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($headerBytes, 0, $headerBytes.Length)
            if ($method -ne 'HEAD' -and $body.Length -gt 0) {
                $stream.Write($body, 0, $body.Length)
            }
            $stream.Dispose()
            $client.Dispose()
        }
    }
} finally {
    $listener.Stop()
}
