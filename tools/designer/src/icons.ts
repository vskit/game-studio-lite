const paths: Record<string, string> = {
  return: "M20 12H4m7-7-7 7 7 7",
  landscape: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Z",
  portrait: "M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2Z",
  swap: "M3 8h18l-4-4M21 16H3l4 4",
  smart: "M3 9V3h6M3 15v6h6M21 15v6h-6M21 9V3h-6M12 6q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6Z",
  line: "M4 20 20 4",
  triangle: "M12 3 22 20H2Z",
  diamond: "M12 2 22 12 12 22 2 12Z",
  hexagon: "M7 4h10l5 8-5 8H7l-5-8Z",
  star: "M12 2 15 9 22 9.6 17 14.8 18.3 22 12 18.4 5.7 22 7 14.8 2 9.6 9 9Z",
  erase: "M3 14 14 3l7 7-11 11H9l-6-6ZM8 9l7 7M10 21h11",
  settings: "M3 7h5m4 0h9M3 17h10m4 0h4M8 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  split: "M11 4H4v16h7M9 12h12m-5-5 5 5-5 5",
  select: "M4 3l16 8-7 2-3 8z",
  pan: "M7 12V6a1.6 1.6 0 0 1 3.2 0v4-6.5a1.6 1.6 0 0 1 3.2 0V10 5a1.6 1.6 0 0 1 3.2 0v6-3a1.7 1.7 0 0 1 3.4 0v6q0 7-7 7H12q-3 0-5-3l-4-6q-1-3 2-2l2 2",
  undo: "M9 5 3 11l6 6M4 11h10q7 0 7 8",
  redo: "M15 5l6 6-6 6M20 11H10q-7 0-7 8",
  minus: "M5 12h14",
  help: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3v.1",
  remove: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  group: "M3 3h4v4H3zM17 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4zM7 5h10M5 7v10M7 19h10M19 7v10M10 10h4v4h-4z",
  ungroup: "M3 3h7v7H3zM14 14h7v7h-7zM14 10l6-6m-5 0h5v5M10 14l-6 6m0-5v5h5",
  front: "M4 4h16M12 8v13M6 14l6-6 6 6",
  back: "M4 20h16M12 16V3M6 10l6 6 6-6",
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
