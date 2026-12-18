export function formatCoords(lat: number, lon: number, decimals = 3): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(decimals)}° ${latDir}, ${Math.abs(lon).toFixed(decimals)}° ${lonDir}`;
}
