// Puts the bridge's live inverter values on top of the saved DessMonitor readings, for display only (nothing is stored).
const MAP: Record<string, string> = {
  solar_power: 'pvPower', home_power: 'outputActivePower', battery_soc: 'batteryCapacity', battery_voltage: 'batteryVoltage',
  battery_charge_current: 'batteryChargeCurrent', battery_discharge_current: 'batteryDischargeCurrent', pv_voltage: 'pvVoltage', pv_current: 'pvCurrent',
  grid_voltage: 'gridVoltage', grid_frequency: 'gridFrequency', output_voltage: 'outputVoltage', output_frequency: 'outputFrequency',
  output_apparent_power: 'outputApparentPower', output_load: 'loadPercent',
};
type Reading = { metric: string; value: number | null; sourceTimestamp?: string; quality?: string };

export function overlayLive<T extends { readings: Reading[]; updatedAt: string }>(snapshot: T, values: Record<string, number>, atMillis: number): T {
  const stamp = new Date(atMillis).toISOString();
  return {
    ...snapshot,
    updatedAt: stamp,
    readings: snapshot.readings.map(r => {
      const key = MAP[r.metric], value = key ? values[key] : undefined;
      return typeof value === 'number' ? { ...r, value, sourceTimestamp: stamp, quality: 'good' } : r;
    }),
  };
}

/** Windows PowerShell line that points the logger at the bridge (what a browser cannot do by itself). */
export const linkCommand = (bridge: string) =>
  '$u=New-Object System.Net.Sockets.UdpClient;$u.EnableBroadcast=$true;$b=[Text.Encoding]::ASCII.GetBytes("set>server=' + bridge + ';`r`n");$u.Send($b,$b.Length,"192.168.1.255",58899);$u.Close()';
