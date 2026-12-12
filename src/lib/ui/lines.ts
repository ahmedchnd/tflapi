/**
 * Line colour swatches for quick recognition. These are the widely used,
 * publicly documented line colours, used only as small identifiers next to
 * line names; the app's own visual identity is separate.
 */
const LINE_COLOURS: Record<string, string> = {
  bakerloo: "#B36305",
  central: "#E32017",
  circle: "#FFD300",
  district: "#00782A",
  "hammersmith-city": "#F3A9BB",
  jubilee: "#A0A5A9",
  metropolitan: "#9B0056",
  northern: "#000000",
  piccadilly: "#003688",
  victoria: "#0098D4",
  "waterloo-city": "#95CDBA",
  elizabeth: "#6950A1",
  dlr: "#00A4A7",
  tram: "#84B817",
  "london-cable-car": "#E21836",
  liberty: "#676767",
  lioness: "#FAA61A",
  mildmay: "#0071FD",
  suffragette: "#5BBD72",
  weaver: "#823A62",
  windrush: "#ED1B00",
};

const MODE_COLOURS: Record<string, string> = {
  bus: "#C8102E",
  "river-bus": "#039BE5",
  "national-rail": "#475569",
  overground: "#EE7C0E",
  walking: "#94A3B8",
};

export function lineColour(lineId: string | undefined, mode?: string): string {
  return (lineId && LINE_COLOURS[lineId]) || (mode && MODE_COLOURS[mode]) || "#64748B";
}
