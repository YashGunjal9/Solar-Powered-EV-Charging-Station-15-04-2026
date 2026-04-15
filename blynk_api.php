<?php
/**
 * blynk_api.php — Secure proxy for Blynk Cloud API
 * Returns Battery Voltage (V0) and Solar Voltage (V1) as JSON.
 * Auth token is kept server-side only.
 *
 * NOTE: The website now calls the Blynk API directly from JavaScript.
 *       This file is kept as a backup / for use behind a PHP server.
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$TOKEN = 'tegrEqANf2-eLbpQ9_ThRjmKiE_K9on6';
$BASE  = "https://blynk.cloud/external/api/get?token={$TOKEN}";

/* Fetch each pin individually (Blynk /get requires &pin=Vx) */
function fetchPin($base, $pin) {
    $url = $base . '&pin=' . $pin;
    $ch  = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 8,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err      = curl_error($ch);
    curl_close($ch);

    if ($err || $httpCode !== 200) return null;
    return $response;
}

$battery = fetchPin($BASE, 'V0');
$solar   = fetchPin($BASE, 'V1');

echo json_encode([
    'battery' => $battery !== null ? floatval($battery) : null,
    'solar'   => $solar   !== null ? floatval($solar)   : null,
    'timestamp' => date('c'),
]);
