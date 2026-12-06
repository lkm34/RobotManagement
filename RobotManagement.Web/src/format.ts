/** Formats an operating temperature for display. The API does not specify a unit; Celsius is assumed. */
export function formatTemperature(value: number): string {
  return `${value} °C`
}
