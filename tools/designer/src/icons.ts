const paths: Record<string, string> = {
  save: "M4 3h13l4 4v14H3V3z M8 3v6h8V3 M7 21v-8h10v8",
  export: "M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5",
  assistant: "M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6M16 5h6",
  rect: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z",
  ellipse: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Z",
  arrow: "M4 20 20 4M8 4h12v12",
  text: "M4 7V4h16v3M12 4v16m-4 0h8",
  frame: "M6 3v18M18 3v18M3 6h18M3 18h18",
  layers: "m2 8 10-5 10 5-10 5z M2 12l10 5 10-5M2 16l10 5 10-5",
  copy: "M8 8h13v13H8z M15 5V3H3v12h2",
  stroke: "M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  board: "M5 3v18M19 3v18M3 5h18M3 19h18",
  notes: "M5 3h10l4 4v14H5z M14 3v5h5M9 12h6m-6 4h4",
  folder: "M2 5h8l2 3h10v12H2z",
  image: "M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M15 8h1",
  plus: "M5 12h14M12 5v14",
  close: "M6 6l12 12M6 18 18 6",
};

export function icon(name: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]!);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("fill", "none");
  svg.append(path);
  return svg;
}
